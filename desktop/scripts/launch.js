'use strict';
// "npm start": startet Electron mit dem Ordner desktop/ – wie früher "electron .", aber selbsterklärend:
//  - entfernt ELECTRON_RUN_AS_NODE (sonst liefe electron.exe als reines Node, ohne Fenster)
//  - prüft vorher nochmal kurz (falls "prestart" wegen ignore-scripts nicht lief)
//  - meldet nach dem Ende IMMER, wie Electron beendet wurde, und erklärt Fehlercodes auf Deutsch
// Zusätzliche Argumente gehen an Electron durch:  npm start -- --disable-gpu
// Das alte Verhalten gibt es als  npm run start:raw  (= electron .).
const { spawn } = require('node:child_process');
const sc = require('./lib/startcheck');
const prestart = require('./prestart');

function childEnv(env) {
  const e = Object.assign({}, env);
  delete e.ELECTRON_RUN_AS_NODE;
  e.JONIX_LAUNCHER = '1'; // main.js weiß damit, dass jemand im Terminal zuschaut
  return e;
}

function main() {
  const res = prestart.check();
  // Hinweise/Warnungen hat "prestart" schon gezeigt – hier nur noch harte Fehler.
  if (!res.ok) { prestart.print({ ok: false, infos: [], warnings: [], errors: res.errors }); process.exit(1); }
  const exe = res.electron.exe;
  const args = ['.'].concat(process.argv.slice(2));
  console.log('[Start] Electron ' + res.electron.version + ' startet … (Fenster erscheint gleich; Beenden: Fenster schließen oder Strg+C hier)');
  const t0 = Date.now();
  let child;
  try {
    child = spawn(exe, args, { cwd: sc.DESKTOP, env: childEnv(process.env), stdio: 'inherit', windowsHide: false });
  } catch (e) {
    fail(e); return;
  }
  child.on('error', fail);
  let closed = false;
  child.on('close', (code, signal) => {
    closed = true;
    const ms = Date.now() - t0;
    const why = sc.explainExit(code, signal, ms);
    const line = '[Start] Electron beendet (Code ' + (code === null ? '-' : code) + (signal ? ', Signal ' + signal : '') + ', nach ' + (ms / 1000).toFixed(1) + ' s).';
    if (why) { console.error(line); console.error('[Start] ' + why); }
    else console.log(line);
    process.exit(code === null ? 1 : code);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { if (!closed) child.kill(sig); });

  function fail(e) {
    console.error('[Start] FEHLER: electron konnte nicht gestartet werden: ' + (e.code || '') + ' ' + e.message);
    console.error('    Datei: ' + exe);
    if (e.code === 'EPERM' || e.code === 'EACCES' || e.code === 'UNKNOWN') console.error('    Lösung: Virenscanner/Smart App Control blockiert electron.exe – Ausnahme für den Ordner node_modules\\electron eintragen.');
    else if (e.code === 'ENOENT') console.error('    Lösung:  node node_modules\\electron\\install.js');
    console.error('    Ausführliche Diagnose:  npm run doctor');
    process.exit(1);
  }
}

if (require.main === module) main();
module.exports = { childEnv };
