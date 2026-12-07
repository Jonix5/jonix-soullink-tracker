'use strict';
// "npm run doctor": Diagnose, warum die Desktop-App nicht startet – reines Node, öffnet KEIN Fenster.
// Prüft Node/npm, Electron-Programmdatei, ELECTRON_RUN_AS_NODE, Ports, Web-Dateien, laufende Instanzen,
// settings.json und zeigt die letzten Log-Zeilen. Zu jedem Problem steht eine konkrete Lösung dabei.
//   npm run doctor                    Bericht
//   npm run doctor -- --reset-window  Fensterposition + "Im Hintergrund starten" zurücksetzen (Backup .bak)
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sc = require('./lib/startcheck');

// Sammelt Ergebnisse als {level:'ok'|'info'|'warn'|'error', title, detail, fix[]}.
async function diagnose(opts) {
  opts = opts || {};
  const desktopDir = opts.desktopDir || sc.DESKTOP;
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const nodeVersion = opts.nodeVersion || process.version;
  const probe = opts.probePort || sc.probePort;
  const listProcesses = opts.listProcesses || defaultListProcesses;
  const npmVersion = opts.npmVersion !== undefined ? opts.npmVersion : (sc.npmVersionFromUserAgent(env.npm_config_user_agent) || npmFromCli());
  const npmMajor = sc.majorOf(npmVersion);
  const R = [];
  const add = (level, title, detail, fix) => R.push({ level, title, detail: detail || '', fix: fix || [] });

  // 1) Node / npm
  if (sc.versionAtLeast(nodeVersion, sc.MIN_NODE)) add('ok', 'Node ' + nodeVersion);
  else add('warn', 'Node ' + nodeVersion + ' ist zu alt', 'Electron 44 verlangt Node >= ' + sc.MIN_NODE.join('.'), ['Node LTS von https://nodejs.org installieren, neues cmd-Fenster öffnen.']);
  if (npmVersion) {
    add(npmMajor >= 12 ? 'info' : 'ok', 'npm ' + npmVersion,
      npmMajor >= 11 ? 'npm >= 11.16 warnt bei Installations-Skripten ("allowScripts"), npm >= 12 blockiert sie. Electron 44 braucht KEIN Installations-Skript (lädt beim ersten Start); die Warnung zu electron-winstaller ist für "npm start" egal.' : '');
  } else add('info', 'npm-Version unbekannt');

  // 2) Umgebungsvariablen
  if (sc.runAsNodeSet(env)) add('error', 'ELECTRON_RUN_AS_NODE=' + env.ELECTRON_RUN_AS_NODE + ' ist gesetzt', 'Electron läuft damit als reines Node – kein Fenster.', sc.RUN_AS_NODE_FIX);
  else add('ok', 'ELECTRON_RUN_AS_NODE nicht gesetzt');
  if (env.ELECTRON_OVERRIDE_DIST_PATH) add('warn', 'ELECTRON_OVERRIDE_DIST_PATH=' + env.ELECTRON_OVERRIDE_DIST_PATH, 'Electron wird aus diesem Ordner statt aus node_modules gestartet.', ['cmd:  set ELECTRON_OVERRIDE_DIST_PATH=']);
  if (env.JONIX_USER_DATA) add('info', 'JONIX_USER_DATA=' + env.JONIX_USER_DATA, 'Eigener Einstellungs-Ordner (Testmodus).');

  // 3) Electron
  const el = sc.electronStatus(desktopDir, platform, env);
  if (el.ok) add('ok', 'Electron ' + el.version + ' vorhanden', el.exe);
  else if (el.problem === 'no-node-modules' || el.problem === 'no-package') add('error', 'Electron nicht installiert', el.dir + ' fehlt', sc.electronFix(el, npmMajor));
  else add('error', 'Electron-Programmdatei fehlt (' + el.problem + ')', 'Paket ' + el.version + ' ist da, aber ' + (el.pathTxt ? el.exe : 'path.txt') + ' fehlt. "npm start" lädt sie normalerweise beim ersten Start nach.', sc.electronFix(el, npmMajor));

  // 4) Web-Dateien
  const web = sc.webRootStatus(desktopDir, env);
  if (web.ok) add('ok', 'Web-Dateien gefunden (' + (web.mode === 'dev' ? 'aus dem Repo' : 'app-web') + ')', web.root);
  else add('error', 'Web-Dateien fehlen: ' + web.missing.join(', '), web.root, web.fix);

  // 5) Pfad
  const hints = sc.pathHints(desktopDir);
  if (hints.length) for (const h of hints) add('warn', 'Pfad: ' + desktopDir, h);
  else add('ok', 'Pfad unproblematisch', desktopDir + ' (Leerzeichen/Unterstriche sind kein Problem)');

  // 6) Einstellungen
  const ud = sc.userDataDir({ env, platform, desktopDir });
  const settingsFile = path.join(ud, 'settings.json');
  const s = sc.readSettingsFile(settingsFile);
  let webPort = 7788, relayPort = 7777;
  if (!s.exists) add('ok', 'settings.json noch nicht angelegt (erster Start)', settingsFile);
  else if (!s.ok) add('warn', 'settings.json unlesbar', settingsFile + ': ' + s.error, ['Die App nimmt dann Standardwerte. Datei umbenennen/löschen:  del "' + settingsFile + '"']);
  else {
    add('ok', 'settings.json lesbar', settingsFile);
    if (Number.isInteger(s.data.port)) webPort = s.data.port;
    if (Number.isInteger(s.data.relayPort)) relayPort = s.data.relayPort;
    for (const h of sc.windowHints(s.data)) add('info', 'Einstellung', h);
  }

  // 7) Laufende Instanz (Einzelinstanz-Sperre!)
  const procs = listProcesses(platform);
  if (procs && procs.length) {
    add('warn', 'Es läuft schon: ' + procs.join(', '),
      'Ein zweiter Start beendet sich sofort und holt nur das vorhandene Fenster nach vorn. Die installierte App und "npm start" teilen sich dieselbe Sperre (' + ud + ').',
      ['Tray-Symbol unten rechts (Pfeil ^) -> Rechtsklick -> Beenden', 'oder:  taskkill /im JonixSoullinkTracker.exe /f   bzw.   taskkill /im electron.exe /f']);
  } else if (procs) add('ok', 'Keine laufende Instanz gefunden');

  // 8) Ports
  for (const [p, what] of [[webPort, 'Tracker/Overlay'], [relayPort, 'mGBA-/DS-Bridge']]) {
    const r = await probe(p, '127.0.0.1');
    if (r.free) add('ok', 'Port ' + p + ' frei (' + what + ')');
    else add('warn', 'Port ' + p + ' belegt (' + what + ', ' + r.code + ')',
      procs && procs.length ? 'Wahrscheinlich von der schon laufenden App – dann ist das richtig.' : 'Ein anderes Programm (z.B. alte bridge.js / start.bat) nutzt den Port.',
      ['Wer? cmd:  netstat -ano | findstr :' + p + '   dann   tasklist /fi "PID eq <PID>"',
        p === webPort ? 'Die App fragt beim Start nach einem anderen Port (Dialog).' : 'Alte bridge.js (start.bat) schließen – die App bringt die Bridge selbst mit.']);
  }

  // 9) Log
  const logFile = path.join(ud, 'logs', 'main.log');
  const tail = sc.tailLines(logFile, opts.logLines || 12);
  if (tail === null) add('info', 'Noch kein Log', logFile + ' fehlt – Electron hat die App vermutlich nie erreicht (siehe Punkte oben).');
  else add('info', 'Letzte Log-Zeilen (' + logFile + ')', tail.join('\n'));

  return { results: R, ok: !R.some(r => r.level === 'error'), settingsFile, logFile, userData: ud };
}

function npmFromCli() {
  try {
    return execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], { encoding: 'utf8', timeout: 15000, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) { return null; }
}
function defaultListProcesses(platform) {
  if (platform !== 'win32') return null; // Nur unter Windows sinnvoll (tasklist)
  try {
    const out = execFileSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    return parseTasklist(out);
  } catch (e) { return null; }
}
function parseTasklist(csv) {
  const names = new Set();
  for (const line of String(csv).split(/\r?\n/)) {
    const m = line.match(/^"([^"]+)","(\d+)"/);
    if (m && /^(electron\.exe|JonixSoullinkTracker\.exe)$/i.test(m[1])) names.add(m[1]);
  }
  return [...names];
}

const MARK = { ok: '[ OK ]', info: '[INFO]', warn: '[WARN]', error: '[FEHLER]' };
function format(report) {
  const lines = ['Jonix Soullink Tracker – Start-Diagnose (npm run doctor)', ''];
  for (const r of report.results) {
    lines.push(MARK[r.level] + ' ' + r.title);
    if (r.detail) for (const d of r.detail.split('\n')) lines.push('        ' + d);
    for (const f of r.fix) lines.push('        -> Lösung: ' + f);
  }
  const errs = report.results.filter(r => r.level === 'error').length;
  const warns = report.results.filter(r => r.level === 'warn').length;
  lines.push('', errs ? errs + ' Fehler, ' + warns + ' Warnung(en) – erst die [FEHLER]-Punkte beheben, dann  npm start'
    : 'Keine Fehler gefunden' + (warns ? ' (' + warns + ' Warnung(en))' : '') + '. Startet "npm start" trotzdem nicht, die komplette Ausgabe von  npm start  und diesen Bericht schicken.');
  return lines.join('\n');
}

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--reset-window')) {
      const file = path.join(sc.userDataDir({}), 'settings.json');
      const r = sc.resetWindowSettings(file);
      console.log(r.changed ? 'Fensterposition und "Im Hintergrund starten" zurückgesetzt (' + file + (r.backup ? ', Backup: ' + r.backup : '') + ').' : 'Nichts zurückzusetzen (' + r.reason + ').');
      console.log('');
    }
    const rep = await diagnose();
    console.log(format(rep));
    process.exit(rep.ok ? 0 : 1);
  })();
}

module.exports = { diagnose, format, parseTasklist };
