'use strict';
// Gemeinsame Prüf-Logik für "npm start" (prestart.js, launch.js) und "npm run doctor" (doctor.js).
// Reines Node, KEIN Electron: läuft auch dann, wenn Electron gar nicht startet. Alle Funktionen bekommen
// ihre Umgebung (Ordner, env, Plattform) als Parameter, damit die Tests (desktop/test) sie ohne echtes
// Windows prüfen können.
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const DESKTOP = path.resolve(__dirname, '..', '..');
const MIN_NODE = [22, 12, 0]; // engines von electron@44 (">= 22.12.0")

// Exit-Codes, die main.js bewusst setzt (launch.js erklärt sie).
const EXIT = Object.freeze({ PORT_BUSY_SMOKE: 3, WEB_ROOT_MISSING: 4, RUN_AS_NODE: 5, STARTUP_ERROR: 6 });

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}
function readPkg(desktopDir) { return readJson(path.join(desktopDir || DESKTOP, 'package.json')) || {}; }

// --- Versionen ---------------------------------------------------------------------------------
function parseVersion(v) {
  const m = String(v || '').match(/(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function versionAtLeast(v, min) {
  const p = parseVersion(v);
  if (!p) return false;
  for (let i = 0; i < 3; i++) { if (p[i] > min[i]) return true; if (p[i] < min[i]) return false; }
  return true;
}
// npm schreibt beim "npm run …" z.B. "npm/11.16.0 node/v22.12.0 win32 x64 workspaces/false" in die Umgebung.
function npmVersionFromUserAgent(ua) {
  const m = String(ua || '').match(/\bnpm\/(\d+\.\d+\.\d+)/);
  return m ? m[1] : null;
}
function majorOf(v) { const p = parseVersion(v); return p ? p[0] : null; }

// --- Electron-Programmdatei ---------------------------------------------------------------------
// Seit Electron 44 gibt es KEIN postinstall mehr: "npm install" legt nur das npm-Paket ab, die ~100 MB große
// electron.exe lädt erst der erste Start (node_modules/electron/index.js -> install.js). Ältere Electron-
// Versionen laden per postinstall – das blockiert npm >= 12 ohne allowScripts-Freigabe.
function electronPlatformPath(platform) {
  switch (platform) {
    case 'win32': return 'electron.exe';
    case 'darwin': case 'mas': return 'Electron.app/Contents/MacOS/Electron';
    default: return 'electron';
  }
}
function electronStatus(desktopDir, platform, env) {
  desktopDir = desktopDir || DESKTOP;
  platform = platform || process.platform;
  env = env || process.env;
  const nm = path.join(desktopDir, 'node_modules');
  const dir = path.join(nm, 'electron');
  const st = { dir, nodeModules: fs.existsSync(nm), installed: false, version: null, wanted: null,
    pathTxt: null, exe: null, exeExists: false, distVersion: null, hasPostinstall: false,
    override: env.ELECTRON_OVERRIDE_DIST_PATH || null, ok: false, problem: null };
  const wanted = readPkg(desktopDir);
  st.wanted = (wanted.devDependencies && wanted.devDependencies.electron) || (wanted.dependencies && wanted.dependencies.electron) || null;
  if (!st.nodeModules) { st.problem = 'no-node-modules'; return st; }
  const pkg = readJson(path.join(dir, 'package.json'));
  if (!pkg) { st.problem = 'no-package'; return st; }
  st.installed = true;
  st.version = pkg.version || null;
  st.hasPostinstall = !!(pkg.scripts && (pkg.scripts.postinstall || pkg.scripts.install));
  try { st.pathTxt = fs.readFileSync(path.join(dir, 'path.txt'), 'utf8').trim(); } catch (e) { st.pathTxt = null; }
  try { st.distVersion = fs.readFileSync(path.join(dir, 'dist', 'version'), 'utf8').trim().replace(/^v/, ''); } catch (e) {}
  const rel = st.pathTxt || electronPlatformPath(platform);
  st.exe = st.override ? path.join(st.override, rel) : path.join(dir, 'dist', rel);
  st.exeExists = fs.existsSync(st.exe);
  if (!st.pathTxt) st.problem = 'no-binary';
  else if (st.pathTxt !== electronPlatformPath(platform)) st.problem = 'wrong-platform';
  else if (!st.exeExists) st.problem = 'exe-missing';
  else if (st.distVersion && st.version && st.distVersion !== st.version) st.problem = 'version-mismatch';
  st.ok = !st.problem;
  return st;
}
// Konkrete Lösung (Windows-cmd-Schreibweise) für ein Problem aus electronStatus.
function electronFix(st, npmMajor) {
  switch (st.problem) {
    case 'no-node-modules':
    case 'no-package':
      return ['Im Ordner desktop ausführen:  npm install'];
    case 'no-binary':
    case 'exe-missing':
    case 'version-mismatch':
    case 'wrong-platform': {
      const out = [];
      if (st.hasPostinstall && npmMajor && npmMajor >= 12) {
        out.push('npm ' + npmMajor + ' führt Installations-Skripte nur nach Freigabe aus:  npm approve-scripts electron',
          'danach:  npm rebuild electron');
      }
      out.push('Electron-Programmdatei nachladen (~100 MB, Internet nötig):  node node_modules\\electron\\install.js');
      out.push('Klappt das nicht: Ordner node_modules\\electron löschen (rmdir /s /q node_modules\\electron), dann  npm install  und nochmal  npm start');
      out.push('Hinter Firmen-Proxy/Virenscanner: Download von github.com/electron/electron/releases muss erlaubt sein.');
      return out;
    }
    default: return [];
  }
}

// --- Umgebungsvariablen -------------------------------------------------------------------------
// ELECTRON_RUN_AS_NODE=1 lässt electron.exe als reines Node laufen: kein Fenster, require('electron') liefert
// nur einen Pfad-String. Wird gern von Editoren/Tools (VS Code-Tasks, manche Terminals) vererbt.
function runAsNodeSet(env) {
  const v = (env || process.env).ELECTRON_RUN_AS_NODE;
  return v !== undefined && v !== '' && v !== '0' && String(v).toLowerCase() !== 'false';
}
const RUN_AS_NODE_FIX = [
  'Nur für dieses cmd-Fenster:  set ELECTRON_RUN_AS_NODE=',
  'PowerShell:  Remove-Item Env:ELECTRON_RUN_AS_NODE',
  'Dauerhaft: Windows-Suche "Umgebungsvariablen" -> Benutzer- und Systemvariablen -> ELECTRON_RUN_AS_NODE löschen, dann neues cmd-Fenster.',
  '"npm start" entfernt die Variable für den Start inzwischen selbst – "npx electron ." und "npm run start:raw" nicht.'
];

// --- Pfade --------------------------------------------------------------------------------------
// Wie Electron app.getPath('userData') bildet: <appData>/<productName>.
function userDataDir(opts) {
  opts = opts || {};
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const home = opts.home || os.homedir();
  const name = opts.productName || readPkg(opts.desktopDir).productName || 'Jonix Soullink Tracker';
  if (env.JONIX_USER_DATA) return path.resolve(env.JONIX_USER_DATA);
  // Trennzeichen nach Zielplattform, nicht nach dem Rechner, auf dem das läuft (sonst Linux-Pfade mit "\" unter Windows)
  const p = platform === 'win32' ? path.win32 : path.posix;
  let base;
  if (platform === 'win32') base = env.APPDATA || p.join(home, 'AppData', 'Roaming');
  else if (platform === 'darwin') base = p.join(home, 'Library', 'Application Support');
  else base = env.XDG_CONFIG_HOME || p.join(home, '.config');
  return p.join(base, name);
}

// Web-Dateien wie main.js (ungepackt): Repo-Root, falls dort soullink-tracker.html liegt, sonst desktop/app-web.
function webRootStatus(desktopDir, env) {
  desktopDir = desktopDir || DESKTOP;
  env = env || process.env;
  const repo = path.resolve(desktopDir, '..');
  const staged = path.join(desktopDir, 'app-web');
  const useStaged = env.JONIX_WEB === 'staged' || !fs.existsSync(path.join(repo, 'soullink-tracker.html'));
  const root = useStaged ? staged : repo;
  const need = ['soullink-tracker.html'];
  const missing = need.filter(n => !fs.existsSync(path.join(root, n)));
  const fix = [];
  if (missing.includes('soullink-tracker.html')) {
    if (useStaged && env.JONIX_WEB !== 'staged') {
      fix.push('Der Ordner desktop muss im Repo liegen (daneben soullink-tracker.html, data\\, overlay-assets\\).',
        'Wurde nur desktop\\ kopiert? Dann das ganze Repo holen – oder im Repo einmal  npm run stage  ausführen und app-web\\ mitnehmen.');
    } else fix.push('Im Ordner desktop ausführen:  npm run stage');
  }
  return { mode: useStaged ? 'staged' : 'dev', root, ok: missing.length === 0, missing, fix };
}

// Zeichen, die cmd.exe/npm-Shims tatsächlich stören. Leerzeichen und Unterstrich sind harmlos.
function pathHints(dir) {
  const hints = [];
  if (/[&%!^]/.test(dir)) hints.push('Pfad enthält & % ! oder ^ – das kann cmd.exe/npm-Skripte stören. Ordner ohne diese Zeichen verwenden.');
  if (/[^\x20-\x7e]/.test(dir)) hints.push('Pfad enthält Sonderzeichen/Umlaute – meist harmlos; bei Problemen testweise nach C:\\soullink kopieren.');
  if (/onedrive/i.test(dir)) hints.push('Ordner liegt in OneDrive – "Nur online verfügbare" Dateien können den Start bremsen/blockieren. "Immer auf diesem Gerät behalten" wählen.');
  if (dir.length > 200) hints.push('Pfad ist sehr lang (' + dir.length + ' Zeichen) – Windows-Grenze 260; kürzeren Ordner wählen.');
  return hints;
}

// --- Einstellungen / Log ------------------------------------------------------------------------
function readSettingsFile(file) {
  if (!fs.existsSync(file)) return { exists: false, ok: true, data: null, error: null };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data || typeof data !== 'object') throw new Error('kein JSON-Objekt');
    return { exists: true, ok: true, data, error: null };
  } catch (e) { return { exists: true, ok: false, data: null, error: e.message }; }
}
// Grober Plausibilitäts-Check ohne Bildschirm-Info (die hat nur Electron): sehr weit draußen = verdächtig.
function windowHints(s) {
  const out = [];
  if (!s || typeof s !== 'object') return out;
  const w = s.window || {};
  if (Number.isFinite(w.x) && Number.isFinite(w.y) && (Math.abs(w.x) > 16000 || Math.abs(w.y) > 16000 || w.x < -8000)) {
    out.push('Gespeicherte Fensterposition wirkt ungültig (x=' + w.x + ', y=' + w.y + '). Die App korrigiert das beim Start; zur Sicherheit:  npm run doctor -- --reset-window');
  }
  if (s.startInTray === true) out.push('"Im Hintergrund starten" ist AN: die installierte App zeigt beim Start nur das Tray-Symbol (npm start ignoriert das). Aus:  npm run doctor -- --reset-window');
  if (s.closeToTray === true) out.push('"In den Tray minimieren" ist AN: nach dem X läuft die App im Infobereich (Pfeil ^ unten rechts) weiter.');
  return out;
}
function resetWindowSettings(file) {
  const r = readSettingsFile(file);
  if (!r.exists) return { changed: false, reason: 'keine settings.json' };
  const data = r.ok ? r.data : {};
  if (r.ok) fs.copyFileSync(file, file + '.bak');
  data.window = Object.assign({}, data.window || {}, { x: null, y: null, maximized: false });
  data.startInTray = false;
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  return { changed: true, backup: r.ok ? file + '.bak' : null };
}
function tailLines(file, n) {
  try {
    const st = fs.statSync(file);
    const len = Math.min(st.size, 64 * 1024);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    return buf.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-n);
  } catch (e) { return null; }
}

// --- Ports --------------------------------------------------------------------------------------
function probePort(port, host) {
  return new Promise(resolve => {
    const s = net.createServer();
    s.once('error', e => resolve({ free: false, code: e.code || 'ERR' }));
    s.listen(port, host || '127.0.0.1', () => s.close(() => resolve({ free: true, code: null })));
  });
}

// --- Exit-Codes erklären -------------------------------------------------------------------------
// Windows meldet Abstürze als NTSTATUS (z.B. 0xC0000005); Node liefert sie mal vorzeichenlos, mal negativ.
function hex(code) { return '0x' + (code >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
function explainExit(code, signal, runtimeMs) {
  if (signal) return 'Electron wurde durch Signal ' + signal + ' beendet (abgestürzt oder abgeschossen). Details:  npm run doctor';
  if (code === null || code === undefined) return null;
  const u = code >>> 0;
  switch (u) {
    case 0:
      return runtimeMs !== undefined && runtimeMs < 5000
        ? 'Electron hat sich nach ' + (runtimeMs / 1000).toFixed(1) + ' s ohne Fehler beendet. Steht oben kein Grund, läuft die App wahrscheinlich schon ' +
          '(auch die installierte JonixSoullinkTracker.exe, evtl. nur als Tray-Symbol unten rechts). Prüfen:  npm run doctor'
        : null;
    case EXIT.PORT_BUSY_SMOKE: return 'Abbruch: Webserver-Port belegt (Selbsttest).';
    case EXIT.WEB_ROOT_MISSING: return 'Abbruch: Web-Dateien (soullink-tracker.html) nicht gefunden – siehe Meldung oben bzw.  npm run doctor';
    case EXIT.RUN_AS_NODE: return 'Abbruch: ELECTRON_RUN_AS_NODE ist gesetzt – Electron lief als reines Node. Lösung: ' + RUN_AS_NODE_FIX[0];
    case EXIT.STARTUP_ERROR:
    case 1: return 'Electron meldet einen Fehler beim Start (Code ' + code + '). Meldung steht oben; Log + Lösungen:  npm run doctor';
    case 0xC0000135: return 'Windows-Fehler ' + hex(u) + ' (DLL nicht gefunden). Windows "N"-Edition? -> "Media Feature Pack" installieren. Sonst Microsoft Visual C++ Redistributable (x64) installieren.';
    case 0xC0000142: return 'Windows-Fehler ' + hex(u) + ' (DLL-Initialisierung fehlgeschlagen) – oft Virenscanner/Sicherheitssoftware. Ordner desktop\\node_modules\\electron als Ausnahme eintragen oder PC neu starten.';
    case 0xC0000005:
    case 0xC0000409:
    case 0x80000003:
      return 'Electron ist abgestürzt (' + hex(u) + '). Versuch mit abgeschalteter Grafikbeschleunigung:  npm start -- --disable-gpu   ' +
        'Hilft das, Grafiktreiber aktualisieren. Sonst Virenscanner-Ausnahme für node_modules\\electron.';
    case 0xC0000022: return 'Zugriff verweigert (' + hex(u) + ') – Virenscanner oder "Überwachter Ordnerzugriff" blockiert electron.exe. Ausnahme eintragen.';
    default:
      return 'Electron wurde mit Code ' + code + ' (' + hex(u) + ') beendet. Log + Lösungen:  npm run doctor';
  }
}

module.exports = {
  DESKTOP, MIN_NODE, EXIT, readPkg, parseVersion, versionAtLeast, npmVersionFromUserAgent, majorOf,
  electronPlatformPath, electronStatus, electronFix, runAsNodeSet, RUN_AS_NODE_FIX, userDataDir,
  webRootStatus, pathHints, readSettingsFile, windowHints, resetWindowSettings, tailLines, probePort,
  explainExit, hex
};
