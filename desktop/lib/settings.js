'use strict';
// Einstellungsdatei der Desktop-App: userData/settings.json
// (Windows: %APPDATA%\Jonix Soullink Tracker\settings.json).
// Warum eine eigene Datei statt localStorage: Port, Tastenkürzel, Fenstergröße und Autostart braucht
// der Hauptprozess, bevor überhaupt eine Seite geladen ist.
const fs = require('node:fs');
const path = require('node:path');

// 'palette' (Befehlspalette, Feature 10) gibt es seit dem Entrümpeln 2026-09-28 nicht mehr – ein alter Eintrag
// in settings.json wird von normalize() einfach ignoriert.
// 'timerToggle' (Overlay 2.0): Run-Timer Pause/Weiter, ohne das Fenster nach vorn zu holen.
const HOTKEY_ACTIONS = ['toggle', 'newRoute', 'timerToggle'];

const DEFAULTS = Object.freeze({
  port: 7788,          // Tracker + OBS-Overlay. Achtung: localStorage hängt am Port (Origin)!
  relayPort: 7777,     // mGBA-Bridge (Lua-Skript sendet fest an 7777) – nur für Tests änderbar
  closeToTray: false,  // Fenster-X minimiert in den Tray statt zu beenden
  startWithWindows: false,
  startInTray: false,  // beim Start nur das Tray-Symbol zeigen (z.B. wenn gerade gespielt wird)
  uiLang: '',          // zuletzt vom Tracker gemeldete Sprache (für Dialoge/Tray vor dem Laden)
  trayHintShown: false,
  hotkeys: { toggle: 'Ctrl+Alt+S', newRoute: 'Ctrl+Alt+N', timerToggle: 'Ctrl+Alt+P' },
  window: { width: 1280, height: 860, x: null, y: null, maximized: false }
});

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function validPort(p) {
  const n = Number(p);
  // Unter 1024 braucht unter Windows zwar keine Adminrechte, kollidiert aber oft mit Systemdiensten.
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null;
}

// Accelerator-Syntax von Electron grob prüfen (Details prüft globalShortcut.register selbst).
function validAccel(a) {
  if (a === '' || a === null) return '';
  if (typeof a !== 'string' || a.length > 60) return null;
  return /^[A-Za-z0-9+ =\-\[\];',./`\\]+$/.test(a) ? a.trim() : null;
}

// Führt geladene/übergebene Werte mit den Defaults zusammen und verwirft alles Ungültige.
function normalize(raw) {
  const s = clone(DEFAULTS);
  if (!raw || typeof raw !== 'object') return s;
  if (validPort(raw.port)) s.port = validPort(raw.port);
  if (validPort(raw.relayPort)) s.relayPort = validPort(raw.relayPort);
  if (typeof raw.closeToTray === 'boolean') s.closeToTray = raw.closeToTray;
  if (typeof raw.startWithWindows === 'boolean') s.startWithWindows = raw.startWithWindows;
  if (typeof raw.startInTray === 'boolean') s.startInTray = raw.startInTray;
  if (raw.uiLang === 'de' || raw.uiLang === 'en') s.uiLang = raw.uiLang;
  if (typeof raw.trayHintShown === 'boolean') s.trayHintShown = raw.trayHintShown;
  if (raw.hotkeys && typeof raw.hotkeys === 'object') {
    for (const k of HOTKEY_ACTIONS) {
      if (k in raw.hotkeys) { const v = validAccel(raw.hotkeys[k]); if (v !== null) s.hotkeys[k] = v; }
    }
  }
  if (raw.window && typeof raw.window === 'object') {
    const w = raw.window;
    if (Number.isFinite(w.width) && w.width >= 380) s.window.width = Math.round(w.width);
    if (Number.isFinite(w.height) && w.height >= 600) s.window.height = Math.round(w.height);
    if (Number.isFinite(w.x)) s.window.x = Math.round(w.x);
    if (Number.isFinite(w.y)) s.window.y = Math.round(w.y);
    s.window.maximized = !!w.maximized;
  }
  return s;
}

function createSettingsStore(dir, log) {
  const file = path.join(dir, 'settings.json');
  let data;
  try {
    data = normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    if (e.code !== 'ENOENT') log && log.warn('settings.json unlesbar, nehme Defaults:', e.message);
    data = normalize(null);
  }

  function save() {
    try {
      fs.mkdirSync(dir, { recursive: true });
      // Erst in eine Temp-Datei schreiben, dann umbenennen: ein Absturz mitten im Schreiben
      // hinterlässt so nie eine halbe (kaputte) settings.json.
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, file);
    } catch (e) { log && log.error('settings.json speichern fehlgeschlagen:', e.message); }
  }

  return {
    file,
    get() { return clone(data); },
    // Patch = Teil-Objekt; hotkeys/window werden feldweise gemischt. Gibt die neuen Einstellungen zurück.
    patch(p) {
      if (!p || typeof p !== 'object') return clone(data);
      const merged = clone(data);
      for (const k of Object.keys(p)) {
        if (k === 'hotkeys' || k === 'window') merged[k] = Object.assign({}, merged[k], p[k] || {});
        else merged[k] = p[k];
      }
      data = normalize(merged);
      save();
      return clone(data);
    },
    save
  };
}

module.exports = { createSettingsStore, normalize, validPort, validAccel, DEFAULTS, HOTKEY_ACTIONS };
