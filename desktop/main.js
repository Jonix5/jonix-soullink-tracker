'use strict';
// =====================================================================================
// Jonix Soullink Tracker – Hauptprozess der Windows-Desktop-App (Electron)
//
// Idee: Die App ist ein "Rahmen" um genau dieselbe soullink-tracker.html wie früher im Web.
// Sie startet einen lokalen Webserver (127.0.0.1:7788), lädt dort den Tracker in ein Fenster und
// bringt mit, was eine Webseite nie konnte: eingebaute mGBA-Bridge (Relais auf 7777), lokales
// OBS-Overlay über denselben Server, globale Tastenkürzel, Tray-Symbol, Autostart, Auto-Update.
// Der Tracker selbst merkt davon nur window.jonixDesktop (preload.js) und reagiert in desktop-app.
// =====================================================================================
const path = require('node:path');
const fs = require('node:fs');

// --- Start-Absicherung --------------------------------------------------------------------------
// Grundsatz: Jeder Abbruch beim Start schreibt eine klare Meldung ins Terminal UND ins Log
// (userData/logs/main.log). "Es passiert gar nichts" darf es nicht geben. Diagnose: "npm run doctor".
// Exit-Codes (erklärt von scripts/launch.js): 3 Port belegt (Selbsttest), 4 Web-Dateien fehlen,
// 5 ELECTRON_RUN_AS_NODE, 6 Fehler beim Start.
const PRODUCT = 'Jonix Soullink Tracker';
let log = null;        // Logger, sobald userData bekannt ist
let started = false;   // true, sobald das Fenster erzeugt wurde – danach beenden Ausnahmen die App nicht mehr

// Log-Datei, bevor der Logger steht (gleicher Pfad wie später, damit alles in main.log landet).
function bootLogFile() {
  try {
    const e = require('electron');
    if (e && e.app && e.app.getPath) return path.join(e.app.getPath('userData'), 'logs', 'main.log');
  } catch (err) {}
  const env = process.env;
  if (env.JONIX_USER_DATA) return path.join(path.resolve(env.JONIX_USER_DATA), 'logs', 'main.log');
  const home = require('node:os').homedir();
  const base = process.platform === 'win32' ? (env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : (env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(base, PRODUCT, 'logs', 'main.log');
}
// Abbruch mit Meldung: Terminal + Log (+ Fehlerdialog, damit auch die installierte App ohne Konsole etwas zeigt).
function fatal(code, lines, dialogTitle) {
  const text = [].concat(lines).join('\n');
  if (log) log.error(text);
  else {
    console.error('[' + PRODUCT + '] ' + text);
    try {
      const f = bootLogFile();
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.appendFileSync(f, new Date().toISOString() + ' [ERROR] ' + text + '\n');
    } catch (e) {}
  }
  const e = (() => { try { return require('electron'); } catch (err) { return null; } })();
  const hasApp = e && typeof e === 'object' && e.app;
  if (dialogTitle && hasApp && process.env.JONIX_SMOKE !== '1') {
    try { e.dialog.showErrorBox(dialogTitle, text); } catch (err) {}
  }
  if (hasApp) e.app.exit(code); else process.exit(code);
}

// Unerwartete Fehler: vor dem ersten Fenster = Start gescheitert -> klar abbrechen statt still/halb zu laufen.
function onUnexpected(kind, e) {
  const msg = (e && e.stack) || String(e);
  if (!started) fatal(6, ['Start fehlgeschlagen (' + kind + '):', msg, 'Diagnose: im Ordner desktop  npm run doctor'], PRODUCT + ' – Startfehler');
  else if (log) log.error(kind + ':', msg);
  else console.error(msg);
}
process.on('uncaughtException', e => onUnexpected('Unbehandelte Ausnahme', e));
process.on('unhandledRejection', e => onUnexpected('Unbehandelte Promise-Ablehnung', e));

// ELECTRON_RUN_AS_NODE=1: electron.exe läuft als reines Node, require('electron') liefert dann nur den Pfad
// zur electron.exe (String) – ohne diese Prüfung käme nur ein kryptischer TypeError.
const electron = require('electron');
if (typeof electron === 'string' || !electron || !electron.app) {
  fatal(5, [
    'FEHLER: Electron läuft als reines Node (ELECTRON_RUN_AS_NODE=' + (process.env.ELECTRON_RUN_AS_NODE || '?') + ') – so kann kein Fenster aufgehen.',
    'Lösung (cmd):  set ELECTRON_RUN_AS_NODE=   und dann  npm start',
    'Dauerhaft: Windows-Umgebungsvariable ELECTRON_RUN_AS_NODE löschen. Diagnose:  npm run doctor'
  ]);
}
const {
  app, BrowserWindow, ipcMain, shell, dialog, Tray, Menu, globalShortcut, clipboard, screen, session
} = electron;

const SMOKE = process.env.JONIX_SMOKE === '1';
// Eigener userData-Ordner (Smoke-Test, parallele Test-Instanzen). Muss vor allem anderen passieren,
// weil Einzelinstanz-Sperre, Log und Einstellungen daran hängen.
if (process.env.JONIX_USER_DATA) app.setPath('userData', path.resolve(process.env.JONIX_USER_DATA));

const { createLogger } = require('./lib/logger');
const { createSettingsStore, validPort, HOTKEY_ACTIONS } = require('./lib/settings');
const { createStaticServer, probePort } = require('./lib/server');
const { startRelay, stopRelay, publicStatus } = require('./lib/relay-host');
const { initUpdater } = require('./lib/updater');
const { tr } = require('./lib/texts');
const { pickInitialBounds, visibleOn } = require('./lib/window-bounds');

log = createLogger(path.join(app.getPath('userData'), 'logs'));
log('Hauptprozess geladen: v' + app.getVersion() + ', Electron ' + process.versions.electron + ', Ordner ' + __dirname + ', Einstellungen ' + app.getPath('userData'));
const settings = createSettingsStore(app.getPath('userData'), log);

// --- Woher kommen die Web-Dateien? ------------------------------------------------------
// Gepackt (oder JONIX_WEB=staged): desktop/app-web (per "npm run stage" befüllt, liegt im asar).
// Entwicklung ("npm start"): direkt aus dem Repo-Root, damit Änderungen an der HTML sofort
// nach einem Neuladen (F5) sichtbar sind – ohne stage.
const REPO_ROOT = path.resolve(__dirname, '..');
const STAGED_ROOT = path.join(__dirname, 'app-web');
const USE_STAGED = app.isPackaged || process.env.JONIX_WEB === 'staged' ||
  !fs.existsSync(path.join(REPO_ROOT, 'soullink-tracker.html'));
const WEB_ROOT = USE_STAGED ? STAGED_ROOT : REPO_ROOT;
const RELAY_CANDIDATES = [
  process.env.JONIX_RELAY_PATH ? path.resolve(process.env.JONIX_RELAY_PATH) : null,
  ...(USE_STAGED
    ? [path.join(STAGED_ROOT, 'relay.js'), path.join(STAGED_ROOT, 'bridge', 'relay.js')]
    : [path.join(REPO_ROOT, 'bridge', 'relay.js'), path.join(STAGED_ROOT, 'relay.js')])
];
const LUA_NAME = 'soullink-frlg-ram-test.lua';
const LUA_SOURCE = USE_STAGED ? path.join(STAGED_ROOT, LUA_NAME) : path.join(REPO_ROOT, 'ram-reader-test', LUA_NAME);
// DS (BizHawk): ganzer Ordner lua/ (soullink-ds.lua + ds_core/ds_transport + gen4/gen5-Adress-Module),
// gepackt unter app-web/lua (stage.js)
const DS_LUA_NAME = 'soullink-ds.lua';
// Diagnose-Skript (liest nur, sendet nichts) – liegt im selben Ordner, braucht ds_core/gen4/gen5 daneben
const DS_DIAG_NAME = 'soullink-ds-diagnose.lua';
const DS_SOURCE_DIR = USE_STAGED ? path.join(STAGED_ROOT, 'lua') : path.join(REPO_ROOT, 'lua');
const DS_COPY_DIR = path.join(app.getPath('userData'), 'bizhawk');
const ICON_ICO = path.join(__dirname, 'build', 'icon.ico');
const ICON_PNG = path.join(__dirname, 'build', 'icon.png');

let win = null;
let tray = null;
let web = null;          // lokaler Webserver
let relay = null;        // Relais-Status (lib/relay-host)
let updater = null;
let quitting = false;
let hotkeyStatus = {};
let hotkeysSuspended = false;
let suspendedBy = null;     // webContents-ID, die gerade eine Tastenkombination aufnimmt
let suspendTimer = null;    // Notbremse: Aufnahme endet spätestens nach SUSPEND_MAX_MS
const SUSPEND_MAX_MS = 20000;
// Wertname im Registry-Schlüssel HKCU\...\Run. Fest vorgegeben (statt Electron-Default), damit der
// Deinstaller (build/installer.nsh) genau diesen Eintrag wieder entfernen kann.
const LOGIN_ITEM_NAME = 'com.jonix.soullinktracker';
let rendererReady = false; // Tracker hat onNotice abonniert -> Hinweise direkt senden
const pendingNotices = [];
const ctx = { lang: '', room: '' }; // vom Tracker gemeldet (Sprache, Raum) – für Tray/Dialoge
const smokeLog = { blocked: 0, external: [], consoleErrors: [] };

function lang() {
  if (ctx.lang) return ctx.lang;
  const s = settings.get().uiLang;
  if (s) return s;
  return String(app.getLocale() || '').toLowerCase().startsWith('de') ? 'de' : 'en';
}
function port() { return web ? web.port : settings.get().port; }
function origin() { return 'http://127.0.0.1:' + port(); }
function isLocalUrl(u) {
  try { const x = new URL(u); return x.protocol === 'http:' && (x.host === '127.0.0.1:' + port() || x.host === 'localhost:' + port()); }
  catch (e) { return false; }
}
function isHttpUrl(u) { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; } catch (e) { return false; } }
function openExternalSafe(u) {
  if (!isHttpUrl(u)) { log.warn('Externer Link blockiert (kein http/https):', String(u).slice(0, 200)); return false; }
  if (SMOKE) { smokeLog.external.push(u); return true; } // im Selbsttest keinen echten Browser öffnen
  shell.openExternal(u).catch(e => log.warn('openExternal fehlgeschlagen:', e.message));
  return true;
}

// --- Einzelinstanz ------------------------------------------------------------------------
// Zweiter Start (Doppelklick auf die Verknüpfung) holt nur das laufende Fenster nach vorn –
// zwei Instanzen würden sich um Port 7788/7777 streiten.
// Achtung: installierte App und "npm start" teilen sich userData und damit dieselbe Sperre.
if (!app.requestSingleInstanceLock()) {
  log.warn(PRODUCT + ' läuft bereits – Fenster wird nach vorne geholt. Dieser zweite Start beendet sich.');
  log.warn('Kein Fenster zu sehen? Die laufende Instanz sitzt evtl. nur im Tray (Pfeil ^ unten rechts) oder ist die installierte JonixSoullinkTracker.exe. Prüfen:  npm run doctor');
  app.exit(0);
} else {
  app.on('second-instance', () => { log('Zweiter Start erkannt – hole das Fenster nach vorn.'); showWindow(true); });
  main();
}

// --- Hinweise an den Tracker (Toasts) ----------------------------------------------------
// notice = {code, kind, de, en, ms}; wird gepuffert, bis der Tracker zuhört (onNotice).
function notify(notice) {
  log('Hinweis:', notice.code, '-', notice.de);
  if (rendererReady && win && !win.isDestroyed()) win.webContents.send('notice', notice);
  else pendingNotices.push(notice);
}
function noticeFrom(code, key, params, kind, ms) {
  const p = params || {};
  const actName = l => (p.action ? tr(l, 'act' + p.action.charAt(0).toUpperCase() + p.action.slice(1)) : '');
  return {
    code, kind: kind || 'info', ms: ms || 7000,
    de: tr('de', key, Object.assign({}, p, { action: actName('de') })),
    en: tr('en', key, Object.assign({}, p, { action: actName('en') }))
  };
}

// --- Lokaler Webserver mit Port-Dialog ------------------------------------------------------
async function startWebServer() {
  // Absichtlich KEIN automatischer Ausweich-Port: localStorage hängt am Origin inkl. Port.
  // Ein stiller Wechsel würde Raumcode, Sprache und Anzeige "verlieren" und die OBS-URL brechen.
  for (;;) {
    const s = settings.get();
    web = createStaticServer({ root: WEB_ROOT, log });
    try {
      await web.listen(s.port, '127.0.0.1');
      log('Webserver läuft: http://127.0.0.1:' + web.port + '  (Wurzel: ' + WEB_ROOT + ')');
      return true;
    } catch (e) {
      log.warn('Webserver-Port ' + s.port + ' nicht nutzbar:', e.code || e.message);
      web = null;
      if (SMOKE) { console.log('SMOKE-PORT-BUSY ' + s.port); app.exit(3); return false; }
      const free = [];
      for (let p = s.port + 1; p < s.port + 40 && free.length < 3; p++) if (await probePort(p)) free.push(p);
      const L = lang();
      const buttons = free.map(p => tr(L, 'portUse', { port: p })).concat([tr(L, 'portRetry'), tr(L, 'portQuit')]);
      const r = await dialog.showMessageBox({
        type: 'warning', title: tr(L, 'portBusyTitle'), message: tr(L, 'portBusyMsg', { port: s.port }),
        detail: tr(L, 'portBusyDetail', { port: s.port }) + (e.code && e.code !== 'EADDRINUSE' ? '\n\n(' + e.code + ')' : ''),
        buttons, defaultId: free.length ? 0 : buttons.length - 2, cancelId: buttons.length - 1, noLink: true
      });
      if (r.response < free.length) { settings.patch({ port: free[r.response] }); continue; }
      if (r.response === buttons.length - 2) continue;
      log.warn('Beendet: Port ' + s.port + ' ist belegt und im Dialog wurde "Beenden" gewählt. Wer den Port hat: netstat -ano | findstr :' + s.port);
      app.exit(0);
      return false;
    }
  }
}

// --- Fenster ----------------------------------------------------------------------------------
// Gespeicherte Position nur übernehmen, wenn sie auf einem aktuell angeschlossenen Bildschirm
// sichtbar ist (abgesteckter Zweitmonitor würde das Fenster sonst "unsichtbar" öffnen).
// Regeln in lib/window-bounds.js: gespeicherte Position nur, wenn sie auf einem angeschlossenen Bildschirm
// sichtbar ist; sonst zentriert – erster Start/Dev-Start auf dem Hauptbildschirm, installierte App auf dem
// Bildschirm mit dem Mauszeiger (nicht stur über dem Spiel).
function visibleOnSomeDisplay(b) { return visibleOn(b, screen.getAllDisplays()); }
function initialBounds() {
  let cursor = null;
  try { cursor = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); } catch (e) {}
  const r = pickInitialBounds({
    saved: settings.get().window, displays: screen.getAllDisplays(), primary: screen.getPrimaryDisplay(),
    cursor, isDev: !app.isPackaged
  });
  if (r.reason === 'invalid-saved') log.warn('Gespeicherte Fensterposition liegt auf keinem angeschlossenen Bildschirm – öffne zentriert (' + r.display + ').');
  return r.bounds;
}
let saveBoundsTimer = null;
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  const maximized = win.isMaximized();
  // Bei maximiert/minimiert/Vollbild die "normale" Größe merken, damit Wiederherstellen stimmt.
  const nb = (maximized || win.isMinimized() || win.isFullScreen()) ? win.getNormalBounds() : win.getBounds();
  settings.patch({ window: { x: nb.x, y: nb.y, width: nb.width, height: nb.height, maximized } });
}
function scheduleSaveBounds() { clearTimeout(saveBoundsTimer); saveBoundsTimer = setTimeout(saveWindowState, 600); }

function secureWebPreferences() {
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    spellcheck: false,
    // Im unsichtbaren Selbsttest dürfen Timer/Rendering nicht gedrosselt werden.
    backgroundThrottling: !SMOKE,
    preload: path.join(__dirname, 'preload.js')
  };
}

function createWindow(startHidden) {
  const b = initialBounds();
  win = new BrowserWindow(Object.assign({}, b, {
    minWidth: 380, minHeight: 600,
    backgroundColor: '#1d1a30',
    title: 'Jonix Soullink Tracker',
    icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG,
    autoHideMenuBar: true,
    show: false,
    webPreferences: secureWebPreferences()
  }));
  // maximize() würde ein verstecktes Fenster sofort sichtbar machen – deshalb erst beim Zeigen.
  const wantMaximized = settings.get().window.maximized;
  let shownOnce = false;
  win.once('show', () => {
    shownOnce = true;
    const sb = win.getBounds();
    log('Fenster sichtbar (' + sb.width + 'x' + sb.height + ' bei ' + sb.x + ',' + sb.y + ').');
  });
  const reveal = why => {
    if (!win || win.isDestroyed() || shownOnce) return;
    if (why) log.warn(why);
    if (wantMaximized) win.maximize();
    win.show();
  };
  win.once('ready-to-show', () => {
    // Selbsttest (npm run smoke) läuft komplett unsichtbar: sonst poppen bei jedem Testlauf Fenster
    // über dem laufenden Spiel auf und holen sich den Fokus.
    if (SMOKE || startHidden) return;
    reveal();
  });
  // Notnagel: Kommt ready-to-show nicht (Seite hängt, Server antwortet nicht), Fenster trotzdem zeigen –
  // ein leeres Fenster ist besser als "es passiert nichts".
  if (!SMOKE && !startHidden) setTimeout(() => reveal('Seite noch nicht fertig geladen – zeige das Fenster trotzdem.'), 10000);
  // Titel bleibt fest – der Tracker setzt document.title ggf. um, die Taskleiste soll stabil sein.
  win.on('page-title-updated', e => e.preventDefault());
  win.on('resize', scheduleSaveBounds);
  win.on('move', scheduleSaveBounds);
  win.on('maximize', scheduleSaveBounds);
  win.on('unmaximize', scheduleSaveBounds);
  win.on('close', e => {
    saveWindowState();
    if (!quitting && settings.get().closeToTray && !SMOKE) {
      e.preventDefault();
      win.hide();
      if (!settings.get().trayHintShown && tray) {
        try { tray.displayBalloon({ iconType: 'info', title: tr(lang(), 'trayHintTitle'), content: tr(lang(), 'trayHintBody') }); } catch (err) {}
        settings.patch({ trayHintShown: true });
      }
    }
  });
  win.on('closed', () => { win = null; });

  wireWebContents(win.webContents);
  win.webContents.on('did-start-loading', () => { rendererReady = false; });
  win.webContents.on('render-process-gone', async (e, d) => {
    log.error('Renderer beendet:', d.reason, d.exitCode);
    if (SMOKE || d.reason === 'clean-exit' || !win) return;
    const L = lang();
    const r = await dialog.showMessageBox(win, { type: 'error', title: tr(L, 'crashTitle'), message: tr(L, 'crashMsg'), buttons: [tr(L, 'reload'), tr(L, 'quit')], defaultId: 0, cancelId: 1, noLink: true });
    if (r.response === 0 && win) win.webContents.reload(); else { quitting = true; app.quit(); }
  });
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain) log.error('Laden fehlgeschlagen:', code, desc, url); });

  win.loadURL(origin() + '/soullink-tracker.html');
}

// Regeln für jedes Fenster mit Tracker-Inhalt (Hauptfenster + evtl. Overlay-Vorschau-Popups).
function wireWebContents(wc) {
  // Neue Fenster: lokale Seiten (z.B. Overlay-Vorschau) dürfen als App-Fenster aufgehen,
  // alles andere (Buy-me-a-coffee, PokéAPI, Hilfe) im Standardbrowser.
  wc.setWindowOpenHandler(({ url }) => {
    if (isLocalUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000, height: 700, backgroundColor: '#1d1a30', autoHideMenuBar: true,
          icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG, webPreferences: secureWebPreferences()
        }
      };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', child => wireWebContents(child.webContents));
  wc.on('will-navigate', (e, url) => {
    if (isLocalUrl(url)) return;
    e.preventDefault();
    openExternalSafe(url);
  });
  wc.on('will-attach-webview', e => e.preventDefault());
  // Aufnahme einer Tastenkombination darf nie "hängen bleiben": Neuladen (F5), Absturz oder Schließen
  // des aufnehmenden Fensters geben die globalen Kürzel sofort wieder frei.
  const wcId = wc.id;
  wc.on('did-start-loading', () => resumeHotkeysFor(wcId, 'Seite lädt neu'));
  wc.on('render-process-gone', () => resumeHotkeysFor(wcId, 'Renderer beendet'));
  wc.on('destroyed', () => resumeHotkeysFor(wcId, 'Fenster geschlossen'));
  // Tastatur ohne sichtbares Menü: DevTools (auch gepackt – hilft bei Bug-Reports), Neuladen, Zoom, Vollbild.
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    // Während der Tracker eine Kombination aufnimmt, gehören ALLE Tasten ihm – sonst würde F5/Strg+R
    // mitten in der Aufnahme neu laden und F11/F12/Strg+Umschalt+I ließen sich nie als Kürzel wählen.
    if (hotkeysSuspended && suspendedBy === wcId) return;
    const ctrl = input.control || input.meta;
    const key = String(input.key || '').toLowerCase();
    const w = BrowserWindow.fromWebContents(wc);
    if ((ctrl && input.shift && key === 'i') || input.key === 'F12') { wc.toggleDevTools(); e.preventDefault(); }
    else if (input.key === 'F5' || (ctrl && !input.shift && key === 'r')) { wc.reload(); e.preventDefault(); }
    else if (ctrl && input.shift && key === 'r') { wc.reloadIgnoringCache(); e.preventDefault(); }
    else if (ctrl && (key === '+' || key === '=' || input.code === 'NumpadAdd')) { wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4)); e.preventDefault(); }
    else if (ctrl && (key === '-' || input.code === 'NumpadSubtract')) { wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)); e.preventDefault(); }
    else if (ctrl && (key === '0' || input.code === 'Numpad0')) { wc.setZoomLevel(0); e.preventDefault(); }
    else if (input.key === 'F11' && w) { w.setFullScreen(!w.isFullScreen()); e.preventDefault(); }
  });
  if (SMOKE) wc.on('console-message', (...args) => {
    // Electron 44: (event) mit event.level/message; ältere Signaturen (event, level, message) abfangen.
    const ev = args[0] || {};
    const level = ev.level !== undefined ? ev.level : args[1];
    const message = ev.message !== undefined ? ev.message : args[2];
    if (level === 'error' || level === 3) smokeLog.consoleErrors.push(String(message).slice(0, 300));
  });
}

function showWindow(forceFront) {
  if (!web) return; // noch im Start (z.B. Port-Dialog offen) – Fenster kommt gleich von selbst
  if (!win || win.isDestroyed()) { createWindow(false); return; }
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) {
    if (settings.get().window.maximized && !win.isMaximized()) win.maximize();
    win.show();
  }
  if (forceFront) {
    // Windows verhindert "Fokus-Diebstahl" – kurz always-on-top holt das Fenster zuverlässig nach vorn.
    win.setAlwaysOnTop(true);
    win.focus();
    win.setAlwaysOnTop(false);
  } else win.focus();
}

// --- Globale Tastenkürzel -------------------------------------------------------------------
function onHotkey(action) {
  log('Tastenkürzel:', action);
  if (action === 'toggle') {
    if (win && win.isVisible() && win.isFocused() && !win.isMinimized()) win.hide();
    else showWindow(true);
  } else if (action === 'timerToggle') {
    // Run-Timer Pause/Weiter: der Streamer ist gerade im Spiel – Fenster bleibt, wo es ist.
  } else {
    showWindow(true);
  }
  if (win && !win.isDestroyed()) win.webContents.send('hotkey', action);
}
// Aufnahme beginnen/beenden und die globalen Kürzel ab- bzw. wieder anmelden.
function setHotkeysSuspended(on, wcId, reportConflicts) {
  clearTimeout(suspendTimer); suspendTimer = null;
  hotkeysSuspended = !!on;
  suspendedBy = on ? wcId : null;
  if (on) suspendTimer = setTimeout(() => resumeHotkeysFor(null, 'Zeitlimit ' + (SUSPEND_MAX_MS / 1000) + ' s'), SUSPEND_MAX_MS);
  // Nach einem Abbruch (Neuladen, Zeitlimit …) Konflikte melden – sonst fiele ein inzwischen
  // belegtes Kürzel still aus. Normales Ende (Esc/gespeichert) zeigt der Einstellungs-Block selbst.
  registerHotkeys(!on && !!reportConflicts);
  return hotkeyStatus;
}
// Aufnahme hart beenden (Neuladen, Absturz, Fenster zu, Zeitlimit). wcId null = egal von wem.
function resumeHotkeysFor(wcId, why) {
  if (!hotkeysSuspended || (wcId !== null && suspendedBy !== wcId)) return;
  log('Tastenkürzel-Aufnahme abgebrochen (' + why + ') – Kürzel wieder aktiv');
  setHotkeysSuspended(false, null, true);
}
function registerHotkeys(reportConflicts) {
  globalShortcut.unregisterAll();
  hotkeyStatus = {};
  if (hotkeysSuspended) return hotkeyStatus;
  const hk = settings.get().hotkeys;
  const seen = {};
  for (const action of HOTKEY_ACTIONS) {
    const accel = hk[action] || '';
    if (!accel) { hotkeyStatus[action] = { accel: '', ok: true, disabled: true }; continue; }
    const norm = accel.toLowerCase().replace(/\s+/g, '').replace(/control/g, 'ctrl').replace(/commandorcontrol|cmdorctrl/g, 'ctrl');
    if (seen[norm]) { hotkeyStatus[action] = { accel, ok: false, error: 'duplicate', with: seen[norm] }; continue; }
    seen[norm] = action;
    let ok = false, error = null;
    try { ok = globalShortcut.register(accel, () => onHotkey(action)); if (!ok) error = 'conflict'; }
    catch (e) { ok = false; error = 'invalid'; }
    hotkeyStatus[action] = { accel, ok, error };
    if (!ok) {
      // Konflikte werden gemeldet, nicht verschwiegen (Log + Toast im Tracker).
      log.warn('Tastenkürzel nicht registriert:', action, accel, error);
      if (reportConflicts) notify(noticeFrom('hotkey-' + error, error === 'invalid' ? 'hotkeyInvalid' : 'hotkeyConflict', { accel, action }, 'danger', 9000));
    }
  }
  return hotkeyStatus;
}

// --- Tray -----------------------------------------------------------------------------------------
function overlayUrlHasRoom(u) { try { return !!new URL(u).searchParams.get('room'); } catch (e) { return false; } }
async function copyOverlayUrl() {
  let url = null; // null = Tracker nicht erreichbar; '' = Tracker sagt: kein Raum offen
  try {
    // buildOverlayUrl() des Trackers kennt Layout/Stil/Theme – die URL ist dann exakt die aus dem Stream-Tab.
    if (win && !win.isDestroyed()) url = await win.webContents.executeJavaScript('typeof buildOverlayUrl==="function" ? buildOverlayUrl() : null', true);
  } catch (e) {}
  // Ersatz nur, wenn der Tracker selbst nicht antwortet – sonst könnte ein veralteter ctx.room in die URL rutschen.
  if (typeof url !== 'string') url = origin() + '/soullink-tracker.html?overlay=1' + (ctx.room ? '&room=' + encodeURIComponent(ctx.room) + '&lang=' + lang() : '');
  else if (!url) url = origin() + '/soullink-tracker.html?overlay=1';
  if (!SMOKE) clipboard.writeText(url); // Selbsttest überschreibt nicht die echte Zwischenablage
  // Die Meldung richtet sich nach dem, was WIRKLICH kopiert wurde – nicht nach einem evtl. veralteten ctx.room.
  const key = overlayUrlHasRoom(url) ? 'overlayCopied' : 'overlayCopiedNoRoom';
  if (!SMOKE) try { tray && tray.displayBalloon({ iconType: 'info', title: 'Jonix Soullink Tracker', content: tr(lang(), key) + '\n' + url }); } catch (e) {}
  notify({ code: 'overlay-copied', kind: key === 'overlayCopied' ? 'ok' : 'info', de: tr('de', key), en: tr('en', key), ms: 3500 });
  return { url, key };
}
function buildTrayMenu() {
  if (!tray) return;
  const L = lang();
  tray.setToolTip(tr(L, 'trayTooltip'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr(L, 'trayOpen'), click: () => showWindow(true) },
    { label: tr(L, 'trayCopyOverlay'), click: () => copyOverlayUrl() },
    { label: tr(L, 'trayShowLua'), click: () => showItem('lua') },
    { label: tr(L, 'trayShowLuaDs'), click: () => showItem('lua-ds') },
    { label: tr(L, 'trayShowLuaDsDiag'), click: () => showItem('lua-ds-diag') },
    { type: 'separator' },
    { label: tr(L, 'trayQuit'), click: () => { quitting = true; app.quit(); } }
  ]));
}
function createTray() {
  try {
    tray = new Tray(fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG);
    tray.on('click', () => showWindow(true));
    tray.on('double-click', () => showWindow(true));
    buildTrayMenu();
    return true;
  } catch (e) { log.error('Tray konnte nicht erstellt werden:', e.message); tray = null; return false; }
}

// --- mGBA-Skript & Explorer -----------------------------------------------------------------
// Gepackt liegt das Lua-Skript im asar (nicht im Explorer sichtbar) – deshalb wird es nach
// userData/mgba kopiert, von dort kann man es in mGBA laden. In der Entwicklung zeigen wir das
// Original im Repo, damit Änderungen dort ankommen.
function luaPath() {
  if (!USE_STAGED) return fs.existsSync(LUA_SOURCE) ? LUA_SOURCE : null;
  try {
    if (!fs.existsSync(LUA_SOURCE)) return null;
    const dir = path.join(app.getPath('userData'), 'mgba');
    const dest = path.join(dir, LUA_NAME);
    const src = fs.readFileSync(LUA_SOURCE);
    let same = false;
    try { same = fs.readFileSync(dest).equals(src); } catch (e) {}
    if (!same) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dest, src); }
    return dest;
  } catch (e) { log.warn('Lua-Skript kopieren fehlgeschlagen:', e.message); return null; }
}
// DS-Skript: soullink-ds.lua lädt ds_core/ds_transport und gen4/gen5 aus seinem eigenen Ordner – deshalb den
// ganzen Ordner kopieren. Die Kopie ist zugleich ein Rückfall-Ordner der Datei-Warteschlange (siehe startRelay).
function copyDirSync(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'test') continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDirSync(s, d);
    else if (e.isFile() && /\.lua$/i.test(e.name)) {
      const buf = fs.readFileSync(s);
      let same = false;
      try { same = fs.readFileSync(d).equals(buf); } catch (err) {}
      if (!same) fs.writeFileSync(d, buf);
    }
  }
}
function dsLuaPath(name = DS_LUA_NAME) {
  const src = path.join(DS_SOURCE_DIR, name);
  if (!USE_STAGED) return fs.existsSync(src) ? src : null;
  try {
    if (!fs.existsSync(src)) return null;
    copyDirSync(DS_SOURCE_DIR, DS_COPY_DIR);
    return path.join(DS_COPY_DIR, name);
  } catch (e) { log.warn('DS-Skript kopieren fehlgeschlagen:', e.message); return null; }
}
// Diagnose-Skript: gleicher Ordner (die Log-Datei landet daneben, z. B. %APPDATA%\Jonix Soullink Tracker\bizhawk\)
function dsDiagPath() { return dsLuaPath(DS_DIAG_NAME); }
function showItem(which) {
  let p = null;
  if (which === 'lua') p = luaPath();
  else if (which === 'lua-ds') p = dsLuaPath();
  else if (which === 'lua-ds-diag') p = dsDiagPath();
  else if (which === 'logs') p = log.file;
  else if (which === 'settings') p = settings.file;
  if (!p || !fs.existsSync(p)) { log.warn('showItem: nichts zu zeigen für', which); return false; }
  if (!SMOKE) shell.showItemInFolder(p);
  return true;
}

// --- Autostart -------------------------------------------------------------------------------------
function applyLoginItem(enabled) {
  // In der Entwicklung würde sonst electron.exe beim Windows-Start geöffnet – nur gepackt anwenden.
  if (!app.isPackaged || SMOKE) { log('Autostart übersprungen (nicht gepackt):', enabled); return false; }
  try { app.setLoginItemSettings({ openAtLogin: !!enabled, args: ['--hidden'], name: LOGIN_ITEM_NAME }); return true; }
  catch (e) { log.error('Autostart setzen fehlgeschlagen:', e.message); return false; }
}

// --- IPC (nur whitelisted Kanäle, nur vom lokalen Origin) -----------------------------------------
function trusted(e) {
  try { return isLocalUrl(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (err) { return false; }
}
function desktopInfo() {
  const s = settings.get();
  return {
    version: app.getVersion(),
    platform: process.platform,
    port: port(),
    overlayBase: origin(),
    isPackaged: app.isPackaged,
    loginItemSupported: app.isPackaged,
    settingsFile: settings.file,
    logFile: log.file,
    hasLua: fs.existsSync(LUA_SOURCE),
    hasDsLua: fs.existsSync(path.join(DS_SOURCE_DIR, DS_LUA_NAME)),
    hasDsDiag: fs.existsSync(path.join(DS_SOURCE_DIR, DS_DIAG_NAME)),
    configuredPort: s.port
  };
}
function publicSettings() {
  const s = settings.get();
  return {
    settings: { port: s.port, closeToTray: s.closeToTray, startWithWindows: s.startWithWindows, startInTray: s.startInTray, hotkeys: s.hotkeys },
    hotkeyStatus,
    info: desktopInfo(),
    needsRestart: s.port !== port()
  };
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!trusted(e)) { log.warn('IPC abgelehnt (fremder Absender):', channel); throw new Error('forbidden'); }
    return fn(e, ...args);
  });
}
function setupIpc() {
  // Synchron, einmal beim Laden der Preload: Version/Port stehen dem Tracker sofort zur Verfügung.
  ipcMain.on('desktop:info', e => {
    // Auch dieser Kanal nur vom lokalen Origin (die Regel gilt für ALLE Kanäle).
    if (!trusted(e)) { log.warn('IPC abgelehnt (fremder Absender): desktop:info'); e.returnValue = {}; return; }
    e.returnValue = desktopInfo();
  });
  handle('desktop:getSettings', () => publicSettings());
  handle('desktop:setSettings', (e, patch) => {
    patch = patch && typeof patch === 'object' ? patch : {};
    const allowed = {};
    if ('port' in patch && validPort(patch.port)) allowed.port = validPort(patch.port);
    if (typeof patch.closeToTray === 'boolean') allowed.closeToTray = patch.closeToTray;
    if (typeof patch.startWithWindows === 'boolean') allowed.startWithWindows = patch.startWithWindows;
    if (typeof patch.startInTray === 'boolean') allowed.startInTray = patch.startInTray;
    if (patch.hotkeys && typeof patch.hotkeys === 'object') allowed.hotkeys = patch.hotkeys;
    settings.patch(allowed);
    if (allowed.hotkeys) registerHotkeys(false);
    if ('startWithWindows' in allowed) applyLoginItem(allowed.startWithWindows);
    return publicSettings();
  });
  handle('desktop:suspendHotkeys', (e, on) => {
    // Während der Tracker eine neue Tastenkombination aufnimmt, dürfen die globalen Kürzel sie
    // nicht "wegschnappen" – deshalb kurz alle abmelden. Wieder frei: Esc/Aufnahme fertig (Tracker),
    // Neuladen/Absturz/Schließen des Fensters oder spätestens nach SUSPEND_MAX_MS (Hauptprozess).
    if (!on && !hotkeysSuspended) return hotkeyStatus;
    return setHotkeysSuspended(!!on, e.sender.id);
  });
  handle('desktop:context', (e, c) => {
    c = c || {};
    const newLang = c.lang === 'en' || c.lang === 'de' ? c.lang : ctx.lang;
    ctx.room = typeof c.room === 'string' ? c.room.slice(0, 16) : ctx.room;
    if (newLang !== ctx.lang) {
      ctx.lang = newLang;
      if (settings.get().uiLang !== newLang) settings.patch({ uiLang: newLang });
      buildTrayMenu();
    }
    return true;
  });
  handle('desktop:copyText', (e, text) => { clipboard.writeText(String(text == null ? '' : text).slice(0, 20000)); return true; });
  handle('desktop:openExternal', (e, url) => openExternalSafe(String(url || '')));
  handle('desktop:showItem', (e, which) => showItem(String(which || '')));
  handle('desktop:luaPath', () => luaPath());
  handle('desktop:dsLuaPath', () => dsLuaPath());
  handle('desktop:dsDiagPath', () => dsDiagPath());
  handle('desktop:relayStatus', () => publicStatus(relay));
  handle('desktop:updateStatus', () => (updater ? updater.status() : { state: 'disabled', reason: 'dev' }));
  handle('desktop:installUpdate', () => { if (updater && updater.status().state === 'downloaded') { quitting = true; return updater.install(); } return false; });
  handle('desktop:pullNotices', e => {
    // Nur das Hauptfenster bekommt Hinweise (nicht z.B. ein Overlay-Vorschaufenster).
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return [];
    rendererReady = true;
    return pendingNotices.splice(0);
  });
  handle('desktop:restart', () => { quitting = true; app.relaunch(); setTimeout(() => app.quit(), 50); return true; });
  handle('desktop:smokeInfo', () => (SMOKE ? { blocked: smokeLog.blocked, external: smokeLog.external.slice(), consoleErrors: smokeLog.consoleErrors.slice(0, 20) } : null));
}

// --- Start ---------------------------------------------------------------------------------------------
function main() {
  // Kein Standard-Menü (Datei/Bearbeiten/Ansicht auf Englisch) – Kürzel regelt before-input-event.
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('com.jonix.soullinktracker'); // Taskleisten-Gruppierung + Benachrichtigungen
  setupIpc();

  app.whenReady().then(async () => {
    log('Start v' + app.getVersion() + ' (Electron ' + process.versions.electron + ', gepackt: ' + app.isPackaged + ', Smoke: ' + SMOKE + ')');
    const ses = session.defaultSession;
    // Cloudflare Web Analytics lädt im App-Kontext nur CORS-Fehler – blockieren.
    ses.webRequest.onBeforeRequest({ urls: ['*://*.cloudflareinsights.com/*', '*://cloudflareinsights.com/*'] }, (d, cb) => { smokeLog.blocked++; cb({ cancel: true }); });
    // Berechtigungen: nur was der Tracker braucht (Zwischenablage, Vollbild), alles andere ablehnen.
    const okPerms = new Set(['clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'notifications']);
    ses.setPermissionRequestHandler((wc, perm, cb, details) => cb(okPerms.has(perm) && isLocalUrl((details && details.requestingUrl) || wc.getURL())));
    ses.setPermissionCheckHandler((wc, perm, reqOrigin) => okPerms.has(perm) && isLocalUrl(String(reqOrigin || '') + '/'));

    // Selbsttest Phase F: Startfehler simulieren -> muss mit Code 6 + Meldung enden, nicht still.
    if (SMOKE && process.env.JONIX_SMOKE_FAIL === 'startup') throw new Error('Simulierter Startfehler (Selbsttest)');
    // Web-Dateien vorhanden? Sonst lieferte der Server nur 404 – lieber sofort klar abbrechen.
    if (!fs.existsSync(path.join(WEB_ROOT, 'soullink-tracker.html'))) {
      if (SMOKE) console.log('SMOKE-WEBROOT-MISSING');
      fatal(4, [
        'FEHLER: soullink-tracker.html nicht gefunden in ' + WEB_ROOT + '.',
        USE_STAGED && !app.isPackaged
          ? 'Lösung: Der Ordner desktop muss im Repo liegen (daneben soullink-tracker.html) – oder vorher im Ordner desktop  npm run stage  ausführen.'
          : 'Lösung: App neu installieren.',
        'Diagnose:  npm run doctor'
      ], PRODUCT + ' – Dateien fehlen');
      return;
    }

    if (!(await startWebServer())) { log.warn('Start abgebrochen: Webserver nicht gestartet.'); return; }

    // Unsichtbar starten: bei Autostart mit Windows (--hidden) oder wenn "Im Hintergrund starten" an ist.
    // Beim Dev-Start ("npm start") wird die Einstellung ignoriert – dort soll IMMER ein Fenster erscheinen.
    let startHidden = false;
    if (!SMOKE) {
      if (process.argv.includes('--hidden')) startHidden = true;
      else if (settings.get().startInTray) {
        if (app.isPackaged) startHidden = true;
        else log('Einstellung "Im Hintergrund starten" wird beim Dev-Start ignoriert – das Fenster wird gezeigt.');
      }
    }
    // Tray zuerst: ohne Tray-Symbol darf das Fenster nie versteckt starten (sonst wäre die App unerreichbar).
    const hasTray = createTray();
    if (startHidden && !hasTray) { log.warn('Kein Tray-Symbol möglich – zeige das Fenster trotz "unsichtbar starten".'); startHidden = false; }
    if (startHidden) log('Start im Hintergrund: nur Tray-Symbol (unten rechts). Öffnen per Klick darauf oder mit ' + (settings.get().hotkeys.toggle || 'dem Tastenkürzel') + '.');
    createWindow(startHidden);
    started = true;
    registerHotkeys(true);
    if (settings.get().startWithWindows) applyLoginItem(true);

    // Relais parallel starten – das Fenster soll nicht darauf warten.
    const rp = settings.get().relayPort;
    // DS-Datei-Warteschlange: TEMP-Ordner (Standard des BizHawk-Skripts) + Rückfall-Ordner neben dem Skript
    const dsDirs = [require('node:os').tmpdir(), USE_STAGED ? DS_COPY_DIR : DS_SOURCE_DIR];
    startRelay({ candidates: RELAY_CANDIDATES, port: rp, host: '127.0.0.1', log, relayOptions: { dsQueueDirs: dsDirs } }).then(st => {
      relay = st;
      if (st.error === 'busy') notify(noticeFrom('relay-busy', 'relayBusy', { port: rp }, 'danger', 12000));
      else if (st.error === 'failed') notify(noticeFrom('relay-failed', 'relayFailed', { msg: st.message }, 'danger', 10000));
    });

    updater = initUpdater({
      app, log,
      send: s => {
        if (win && !win.isDestroyed()) win.webContents.send('update', s);
        if (s.state === 'downloaded') notify(noticeFrom('update-ready', 'updateReady', { version: s.version || '' }, 'ok', 12000));
      }
    });

    // Monitor abgesteckt, während die App läuft -> Fenster zurück auf einen sichtbaren Bildschirm.
    screen.on('display-removed', () => {
      if (win && !win.isDestroyed() && !win.isMaximized() && !visibleOnSomeDisplay(win.getBounds())) win.center();
    });

    if (SMOKE) require('./lib/selftest').run({ app, win: () => win, log, origin, port, relay: () => relay, hotkeyStatus: () => hotkeyStatus, hotkeysSuspended: () => hotkeysSuspended, context: () => Object.assign({}, ctx), copyOverlayUrl, settings });
  });

  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { if (!settings.get().closeToTray || SMOKE) app.quit(); });
  app.on('will-quit', () => {
    try { globalShortcut.unregisterAll(); } catch (e) {}
    try { web && web.close(); } catch (e) {}
    stopRelay(relay);
    log('Beendet.');
  });
}
