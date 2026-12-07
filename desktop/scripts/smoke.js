'use strict';
// "npm run smoke": startet die App mehrfach im Selbsttest-Modus (JONIX_SMOKE=1) mit eigenem,
// temporärem userData-Ordner und eigenen Ports – stört also eine laufende echte App nicht.
//   A) normal, mit Test-Relais (test/fake-relay.js)      -> Relais "running"
//   B) Relais-Port vorher belegt (wie alte bridge.js)     -> Relais "busy" + Hinweis-Toast, kein Absturz
//   C) ohne Relais-Modul                                   -> Relais "missing", App läuft trotzdem
//   D) Webserver-Port belegt                               -> sauberer Abbruch mit Code 3 (kein Absturz)
//   E) Web-Dateien fehlen (nur Dev, ohne app-web/)          -> Abbruch mit Code 4 + Lösungshinweis
//   F) simulierter Startfehler                              -> Abbruch mit Code 6 + Meldung (nie still)
// Option --staged: lädt aus desktop/app-web (wie die gepackte App) statt aus dem Repo-Root.
// Option --packaged: testet die fertig gebaute dist/win-unpacked/JonixSoullinkTracker.exe (nach "npm run dist").
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DESKTOP = path.resolve(__dirname, '..');
const electronPath = require('electron'); // liefert im Node-Kontext den Pfad zu electron.exe
const packaged = process.argv.includes('--packaged');
const staged = process.argv.includes('--staged') || packaged;
const PACKAGED_EXE = path.join(DESKTOP, 'dist', 'win-unpacked', 'JonixSoullinkTracker.exe');
const WEB_PORT = 7791, RELAY_PORT = 7797;

function tmpUserData(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix-smoke-' + tag + '-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({
    port: WEB_PORT, relayPort: RELAY_PORT,
    // Ungewöhnliche Kombinationen, damit der Test keine echten Kürzel anderer Programme stört.
    hotkeys: { toggle: 'Ctrl+Alt+Shift+F9', newRoute: 'Ctrl+Alt+Shift+F11' },
    uiLang: 'de'
  }));
  return dir;
}
function occupy(port) {
  return new Promise((resolve, reject) => {
    const s = net.createServer(c => c.destroy());
    s.once('error', reject);
    s.listen(port, '127.0.0.1', () => resolve(s));
  });
}
function runApp(tag, env) {
  return new Promise(resolve => {
    const userData = tmpUserData(tag);
    const child = spawn(packaged ? PACKAGED_EXE : electronPath, packaged ? [] : ['.'], {
      cwd: DESKTOP,
      env: Object.assign({}, process.env, { JONIX_SMOKE: '1', JONIX_USER_DATA: userData, ELECTRON_ENABLE_LOGGING: '' }, staged ? { JONIX_WEB: 'staged' } : {}, env),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const kill = setTimeout(() => child.kill(), 90000);
    child.on('exit', code => {
      clearTimeout(kill);
      const line = out.split(/\r?\n/).find(l => l.startsWith('SMOKE-RESULT '));
      let result = null;
      try { result = line ? JSON.parse(line.slice(13)) : null; } catch (e) {}
      try { fs.rmSync(userData, { recursive: true, force: true }); } catch (e) {}
      resolve({ code, result, out });
    });
  });
}
function printChecks(tag, r) {
  console.log('\n== Phase ' + tag + ' (Exit ' + r.code + ') ==');
  if (!r.result) { console.log(r.out.split(/\r?\n/).slice(-25).join('\n')); return; }
  for (const c of r.result.checks) console.log((c.ok ? '  ok   ' : '  FAIL ') + c.name + (c.detail !== '' ? '  [' + c.detail + ']' : ''));
}

(async () => {
  if (packaged && !fs.existsSync(PACKAGED_EXE)) { console.error('Gebaute App fehlt – zuerst "npm run dist".'); process.exit(1); }
  if (staged && !fs.existsSync(path.join(DESKTOP, 'app-web', 'soullink-tracker.html'))) {
    console.error('app-web fehlt – zuerst "npm run stage".'); process.exit(1);
  }
  const fake = path.join(DESKTOP, 'test', 'fake-relay.js');
  const missing = path.join(DESKTOP, 'test', 'does-not-exist-relay.js');
  let allOk = true;

  const a = await runApp('A', { JONIX_RELAY_PATH: fake, JONIX_SMOKE_EXPECT_RELAY: 'running' });
  printChecks('A normal + Relais', a); allOk = allOk && a.code === 0 && a.result && a.result.ok;

  const blocker = await occupy(RELAY_PORT);
  const b = await runApp('B', { JONIX_RELAY_PATH: fake, JONIX_SMOKE_EXPECT_RELAY: 'busy' });
  blocker.close();
  printChecks('B Relais-Port belegt', b); allOk = allOk && b.code === 0 && b.result && b.result.ok;

  // C: Relais-Modul fehlt. Im Dev-Modus sucht die App zusätzlich bridge/relay.js – existiert das
  // schon (Feature 12 gemerged), ist "running" ebenfalls richtig.
  const realRelays = staged
    ? [path.join(DESKTOP, 'app-web', 'relay.js'), path.join(DESKTOP, 'app-web', 'bridge', 'relay.js')]
    : [path.join(DESKTOP, '..', 'bridge', 'relay.js'), path.join(DESKTOP, 'app-web', 'relay.js')];
  const expectC = realRelays.some(p => fs.existsSync(p)) ? 'running' : 'missing';
  const c = await runApp('C', { JONIX_RELAY_PATH: missing, JONIX_SMOKE_EXPECT_RELAY: expectC });
  printChecks('C ohne Relais-Modul (erwartet ' + expectC + ')', c); allOk = allOk && c.code === 0 && c.result && c.result.ok;

  const webBlocker = await occupy(WEB_PORT);
  const d = await runApp('D', {});
  webBlocker.close();
  const dOk = d.code === 3 && d.out.includes('SMOKE-PORT-BUSY ' + WEB_PORT);
  console.log('\n== Phase D Webserver-Port belegt ==\n  ' + (dOk ? 'ok  ' : 'FAIL') + ' sauberer Abbruch mit Code 3 (bekam ' + d.code + ')');
  if (!dOk) console.log(d.out.split(/\r?\n/).slice(-15).join('\n'));
  allOk = allOk && dOk;

  // E: Web-Dateien fehlen -> Abbruch mit Code 4 + Meldung (nur im Dev-Modus prüfbar, solange app-web/ fehlt).
  if (!staged && !fs.existsSync(path.join(DESKTOP, 'app-web', 'soullink-tracker.html'))) {
    const e = await runApp('E', { JONIX_WEB: 'staged' });
    const eOk = e.code === 4 && e.out.includes('SMOKE-WEBROOT-MISSING') && e.out.includes('npm run stage');
    console.log('\n== Phase E Web-Dateien fehlen ==\n  ' + (eOk ? 'ok  ' : 'FAIL') + ' Abbruch mit Code 4 und Lösungshinweis (bekam ' + e.code + ')');
    if (!eOk) console.log(e.out.split(/\r?\n/).slice(-15).join('\n'));
    allOk = allOk && eOk;
  } else console.log('\n== Phase E Web-Dateien fehlen ==\n  – übersprungen (app-web/ vorhanden bzw. staged)');

  // F: unerwarteter Fehler beim Start -> Code 6 + Meldung auf der Konsole (nie still beenden).
  const f = await runApp('F', { JONIX_SMOKE_FAIL: 'startup' });
  const fOk = f.code === 6 && f.out.includes('Start fehlgeschlagen') && f.out.includes('Simulierter Startfehler');
  console.log('\n== Phase F Startfehler ==\n  ' + (fOk ? 'ok  ' : 'FAIL') + ' Abbruch mit Code 6 und Meldung (bekam ' + f.code + ')');
  if (!fOk) console.log(f.out.split(/\r?\n/).slice(-15).join('\n'));
  allOk = allOk && fOk;

  console.log('\nSMOKE ' + (allOk ? 'BESTANDEN' : 'FEHLGESCHLAGEN') + (packaged ? ' (gepackte App)' : staged ? ' (staged)' : ' (dev)'));
  process.exit(allOk ? 0 : 1);
})();
