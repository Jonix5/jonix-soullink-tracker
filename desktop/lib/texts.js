'use strict';
// Texte des Hauptprozesses (Dialoge, Tray, Hinweise) auf Deutsch und Englisch.
// Die Sprache kommt vom Tracker (zuletzt gewählte Sprache, in settings.json gemerkt);
// beim allerersten Start entscheidet die Windows-Sprache.
const TEXTS = {
  de: {
    trayOpen: 'Öffnen',
    trayCopyOverlay: 'Overlay-URL kopieren',
    trayShowLua: 'mGBA-Skript im Explorer zeigen',
    trayShowLuaDs: 'DS-Skript (BizHawk) im Explorer zeigen',
    trayShowLuaDsDiag: 'DS-Diagnose-Skript (BizHawk) im Explorer zeigen',
    trayQuit: 'Beenden',
    trayTooltip: 'Jonix Soullink Tracker',
    trayHintTitle: 'Läuft im Hintergrund weiter',
    trayHintBody: 'Der Tracker ist in den Infobereich minimiert. Das OBS-Overlay und die mGBA-Bridge laufen weiter. Beenden über Rechtsklick auf das Symbol.',
    overlayCopied: 'Overlay-URL kopiert',
    overlayCopiedNoRoom: 'Overlay-Adresse kopiert – öffne zuerst einen Raum, dann enthält sie auch den Raumcode.',
    portBusyTitle: 'Port belegt',
    portBusyMsg: 'Port {port} ist schon belegt.',
    portBusyDetail: 'Der Tracker braucht einen lokalen Port für sich und für das OBS-Overlay (http://127.0.0.1:{port}). Ein anderes Programm benutzt ihn gerade.\n\nWichtig: Der Browser-Speicher des Trackers (zuletzt benutzter Raumcode, Sprache, Anzeige-Einstellungen) hängt am Port. Nach einem Wechsel musst du Raumcode und Sprache einmal neu eingeben – eure Daten im Raum bleiben erhalten. Auch die OBS-Browserquelle braucht dann die neue Adresse.',
    portUse: 'Port {port} verwenden',
    portRetry: 'Erneut versuchen',
    portQuit: 'Beenden',
    relayBusy: 'mGBA-Bridge: Port {port} ist belegt – läuft noch die alte bridge.js (start.bat)? Bitte dort schließen und die App neu starten, die Bridge ist jetzt eingebaut.',
    relayFailed: 'mGBA-Bridge konnte nicht starten: {msg}',
    hotkeyConflict: 'Tastenkürzel {accel} ({action}) ist schon von einem anderen Programm belegt. In Einstellungen → Desktop-App änderbar.',
    hotkeyInvalid: 'Tastenkürzel {accel} ({action}) ist ungültig.',
    actToggle: 'Fenster zeigen/verstecken',
    actNewRoute: 'Neue Route',
    updateReady: 'Update {version} ist bereit – wird beim nächsten Neustart installiert.',
    crashTitle: 'Ansicht abgestürzt',
    crashMsg: 'Die Tracker-Ansicht ist unerwartet beendet worden. Neu laden?',
    reload: 'Neu laden',
    quit: 'Beenden'
  },
  en: {
    trayOpen: 'Open',
    trayCopyOverlay: 'Copy overlay URL',
    trayShowLua: 'Show mGBA script in Explorer',
    trayShowLuaDs: 'Show DS script (BizHawk) in Explorer',
    trayShowLuaDsDiag: 'Show DS diagnostic script (BizHawk) in Explorer',
    trayQuit: 'Quit',
    trayTooltip: 'Jonix Soullink Tracker',
    trayHintTitle: 'Still running in the background',
    trayHintBody: 'The tracker was minimized to the notification area. The OBS overlay and the mGBA bridge keep running. Quit via right-click on the icon.',
    overlayCopied: 'Overlay URL copied',
    overlayCopiedNoRoom: 'Overlay address copied – open a room first so it includes the room code.',
    portBusyTitle: 'Port in use',
    portBusyMsg: 'Port {port} is already in use.',
    portBusyDetail: 'The tracker needs a local port for itself and for the OBS overlay (http://127.0.0.1:{port}). Another program is using it right now.\n\nImportant: the tracker\'s browser storage (last room code, language, display settings) is tied to the port. After switching you have to enter room code and language once more – your room data stays safe. Your OBS browser source also needs the new address.',
    portUse: 'Use port {port}',
    portRetry: 'Try again',
    portQuit: 'Quit',
    relayBusy: 'mGBA bridge: port {port} is in use – is the old bridge.js (start.bat) still running? Please close it and restart the app, the bridge is built in now.',
    relayFailed: 'mGBA bridge could not start: {msg}',
    hotkeyConflict: 'Shortcut {accel} ({action}) is already taken by another program. Change it in Settings → Desktop app.',
    hotkeyInvalid: 'Shortcut {accel} ({action}) is invalid.',
    actToggle: 'Show/hide window',
    actNewRoute: 'New route',
    updateReady: 'Update {version} is ready – it will be installed on the next restart.',
    crashTitle: 'View crashed',
    crashMsg: 'The tracker view stopped unexpectedly. Reload?',
    reload: 'Reload',
    quit: 'Quit'
  }
};

function fmt(s, params) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (params && k in params ? String(params[k]) : m));
}

function tr(lang, key, params) {
  const L = TEXTS[lang] || TEXTS.de;
  return fmt(L[key] !== undefined ? L[key] : (TEXTS.de[key] || key), params);
}

// Hinweis in beiden Sprachen – der Tracker wählt beim Anzeigen die aktuelle Sprache.
function both(key, params) { return { de: tr('de', key, params), en: tr('en', key, params) }; }

module.exports = { tr, both, TEXTS };
