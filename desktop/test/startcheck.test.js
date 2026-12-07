'use strict';
// Tests für Start-Checks, Doctor, Launcher und Fenster-Startposition – reines Node, kein Electron-Fenster.
// Aufruf (im Ordner desktop):  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const sc = require('../scripts/lib/startcheck');
const prestart = require('../scripts/prestart');
const doctor = require('../scripts/doctor');
const { childEnv } = require('../scripts/launch');
const { pickInitialBounds, visibleOn } = require('../lib/window-bounds');

// Baut ein Schein-Repo: <tmp>/repo/{soullink-tracker.html, desktop/{package.json, node_modules/electron/…}}
function fakeRepo(o) {
  o = o || {};
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix start test ')); // absichtlich mit Leerzeichen
  const repo = path.join(root, 'Pokemon_ FireRed Version');
  const desk = path.join(repo, 'desktop');
  fs.mkdirSync(desk, { recursive: true });
  fs.writeFileSync(path.join(desk, 'package.json'), JSON.stringify({ productName: 'Jonix Soullink Tracker', devDependencies: { electron: '^44.4.5' } }));
  if (o.html !== false) fs.writeFileSync(path.join(repo, 'soullink-tracker.html'), '<!doctype html>');
  if (o.electron !== false) {
    const el = path.join(desk, 'node_modules', 'electron');
    fs.mkdirSync(path.join(el, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(el, 'package.json'), JSON.stringify({ name: 'electron', version: '44.4.5', scripts: o.postinstall ? { postinstall: 'node install.js' } : {} }));
    if (o.binary !== false) {
      fs.writeFileSync(path.join(el, 'path.txt'), o.pathTxt || 'electron.exe');
      fs.writeFileSync(path.join(el, 'dist', 'version'), 'v' + (o.distVersion || '44.4.5'));
      if (o.exe !== false) fs.writeFileSync(path.join(el, 'dist', 'electron.exe'), '');
    }
  } else if (o.nodeModules) fs.mkdirSync(path.join(desk, 'node_modules'));
  return { root, repo, desk, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('Versionen: Vergleich und npm-User-Agent', () => {
  assert.equal(sc.versionAtLeast('v22.12.0', sc.MIN_NODE), true);
  assert.equal(sc.versionAtLeast('v22.11.9', sc.MIN_NODE), false);
  assert.equal(sc.versionAtLeast('v24.0.0', sc.MIN_NODE), true);
  assert.equal(sc.npmVersionFromUserAgent('npm/11.16.0 node/v22.12.0 win32 x64 workspaces/false'), '11.16.0');
  assert.equal(sc.npmVersionFromUserAgent(undefined), null);
  assert.equal(sc.majorOf('12.1.0'), 12);
});

test('electronStatus: alle Zustände', () => {
  const cases = [
    [{ electron: false }, 'no-node-modules'],
    [{ electron: false, nodeModules: true }, 'no-package'],
    [{ binary: false }, 'no-binary'],
    [{ exe: false }, 'exe-missing'],
    [{ distVersion: '43.0.0' }, 'version-mismatch'],
    [{ pathTxt: 'electron' }, 'wrong-platform'],
    [{}, null]
  ];
  for (const [opts, problem] of cases) {
    const f = fakeRepo(opts);
    try {
      const st = sc.electronStatus(f.desk, 'win32', {});
      assert.equal(st.problem, problem, JSON.stringify(opts));
      assert.equal(st.ok, problem === null);
    } finally { f.cleanup(); }
  }
});

test('electronFix: Download-Befehl; approve-scripts nur bei postinstall + npm >= 12', () => {
  const f = fakeRepo({ binary: false });
  try {
    const st = sc.electronStatus(f.desk, 'win32', {});
    const fix = sc.electronFix(st, 12).join('\n');
    assert.match(fix, /node node_modules\\electron\\install\.js/);
    assert.doesNotMatch(fix, /approve-scripts/, 'Electron 44 hat kein postinstall');
  } finally { f.cleanup(); }
  const g = fakeRepo({ binary: false, postinstall: true });
  try {
    const st = sc.electronStatus(g.desk, 'win32', {});
    assert.match(sc.electronFix(st, 12).join('\n'), /npm approve-scripts electron[\s\S]*npm rebuild electron/);
    assert.doesNotMatch(sc.electronFix(st, 11).join('\n'), /approve-scripts/);
  } finally { g.cleanup(); }
  assert.match(sc.electronFix({ problem: 'no-package' }, 11).join(''), /npm install/);
});

test('ELECTRON_RUN_AS_NODE erkennen', () => {
  assert.equal(sc.runAsNodeSet({ ELECTRON_RUN_AS_NODE: '1' }), true);
  assert.equal(sc.runAsNodeSet({ ELECTRON_RUN_AS_NODE: 'true' }), true);
  assert.equal(sc.runAsNodeSet({ ELECTRON_RUN_AS_NODE: '' }), false);
  assert.equal(sc.runAsNodeSet({ ELECTRON_RUN_AS_NODE: '0' }), false);
  assert.equal(sc.runAsNodeSet({}), false);
  const e = childEnv({ ELECTRON_RUN_AS_NODE: '1', PATH: 'x' });
  assert.equal('ELECTRON_RUN_AS_NODE' in e, false, 'Launcher entfernt die Variable');
  assert.equal(e.PATH, 'x');
  assert.equal(e.JONIX_LAUNCHER, '1');
});

test('userDataDir wie Electron (Windows/macOS/Linux, JONIX_USER_DATA)', () => {
  assert.equal(sc.userDataDir({ platform: 'win32', env: { APPDATA: 'C:\\Users\\player\\AppData\\Roaming' }, productName: 'Jonix Soullink Tracker' }),
    'C:\\Users\\player\\AppData\\Roaming\\Jonix Soullink Tracker');
  assert.equal(sc.userDataDir({ platform: 'linux', env: {}, home: '/home/j', productName: 'X' }), '/home/j/.config/X');
  assert.equal(sc.userDataDir({ platform: 'linux', env: { XDG_CONFIG_HOME: '/c' }, home: '/home/j', productName: 'X' }), '/c/X');
  assert.equal(sc.userDataDir({ platform: 'darwin', env: {}, home: '/Users/j', productName: 'X' }), '/Users/j/Library/Application Support/X');
  assert.equal(sc.userDataDir({ platform: 'win32', env: { JONIX_USER_DATA: '/tmp/ud' } }), path.resolve('/tmp/ud'));
});

test('webRootStatus: Repo, fehlendes Repo, staged', () => {
  const f = fakeRepo();
  try {
    const w = sc.webRootStatus(f.desk, {});
    assert.equal(w.ok, true); assert.equal(w.mode, 'dev'); assert.equal(w.root, f.repo);
    const s = sc.webRootStatus(f.desk, { JONIX_WEB: 'staged' });
    assert.equal(s.ok, false); assert.match(s.fix.join(''), /npm run stage/);
  } finally { f.cleanup(); }
  const g = fakeRepo({ html: false });
  try {
    const w = sc.webRootStatus(g.desk, {});
    assert.equal(w.ok, false); assert.equal(w.mode, 'staged');
    assert.match(w.fix.join(' '), /im Repo liegen/);
  } finally { g.cleanup(); }
});

test('pathHints: Leerzeichen/Unterstrich harmlos, & und OneDrive gemeldet', () => {
  assert.deepEqual(sc.pathHints('C:\\Users\\player\\Desktop\\Soullink Maze\\Pokemon_ FireRed Version\\desktop'), []);
  assert.equal(sc.pathHints('C:\\A & B\\desktop').length, 1);
  assert.equal(sc.pathHints('C:\\Users\\j\\OneDrive\\x').length, 1);
});

test('explainExit: Codes verständlich', () => {
  assert.equal(sc.explainExit(0, null, 60000), null, 'normales Beenden nach langer Laufzeit: kein Hinweis');
  assert.match(sc.explainExit(0, null, 800), /läuft die App wahrscheinlich schon/);
  assert.match(sc.explainExit(4), /soullink-tracker\.html/);
  assert.match(sc.explainExit(5), /ELECTRON_RUN_AS_NODE/);
  assert.match(sc.explainExit(6), /npm run doctor/);
  assert.match(sc.explainExit(3221225781), /0xC0000135[\s\S]*Media Feature Pack/);
  assert.match(sc.explainExit(-1073741819), /0xC0000005[\s\S]*--disable-gpu/, 'negativ gemeldeter NTSTATUS');
  assert.match(sc.explainExit(null, 'SIGKILL'), /Signal SIGKILL/);
  assert.match(sc.explainExit(42), /Code 42/);
});

test('Einstellungen: lesen, Hinweise, Fenster zurücksetzen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix-settings-'));
  try {
    const file = path.join(dir, 'settings.json');
    assert.equal(sc.readSettingsFile(file).exists, false);
    fs.writeFileSync(file, '{kaputt');
    const bad = sc.readSettingsFile(file);
    assert.equal(bad.ok, false); assert.ok(bad.error);
    fs.writeFileSync(file, JSON.stringify({ port: 7788, startInTray: true, window: { x: -32000, y: -32000, width: 900, height: 700, maximized: true } }));
    const good = sc.readSettingsFile(file);
    assert.equal(good.ok, true);
    const hints = sc.windowHints(good.data).join('\n');
    assert.match(hints, /Fensterposition wirkt ungültig/);
    assert.match(hints, /Im Hintergrund starten/);
    const r = sc.resetWindowSettings(file);
    assert.equal(r.changed, true); assert.ok(fs.existsSync(r.backup));
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(after.window.x, null); assert.equal(after.window.y, null);
    assert.equal(after.window.width, 900, 'Größe bleibt');
    assert.equal(after.startInTray, false); assert.equal(after.port, 7788);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('tailLines liefert die letzten Zeilen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix-log-'));
  try {
    const f = path.join(dir, 'main.log');
    fs.writeFileSync(f, Array.from({ length: 50 }, (_, i) => 'Zeile ' + i).join('\n') + '\n');
    assert.deepEqual(sc.tailLines(f, 3), ['Zeile 47', 'Zeile 48', 'Zeile 49']);
    assert.equal(sc.tailLines(path.join(dir, 'fehlt.log'), 3), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('probePort erkennt belegten Port', async () => {
  const srv = net.createServer();
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const p = srv.address().port;
  try {
    assert.equal((await sc.probePort(p, '127.0.0.1')).free, false);
  } finally { await new Promise(r => srv.close(r)); }
  assert.equal((await sc.probePort(p, '127.0.0.1')).free, true);
});

test('prestart: alles da -> ok, keine Installation', () => {
  const f = fakeRepo();
  try {
    let called = 0;
    const r = prestart.check({ desktopDir: f.desk, env: {}, platform: 'win32', nodeVersion: 'v22.12.0', install: () => { called++; } });
    assert.equal(r.ok, true); assert.equal(called, 0);
    assert.deepEqual(r.warnings, []);
  } finally { f.cleanup(); }
});

test('prestart: fehlende Programmdatei wird nachgeladen', () => {
  const f = fakeRepo({ binary: false });
  try {
    const r = prestart.check({
      desktopDir: f.desk, env: {}, platform: 'win32', nodeVersion: 'v22.12.0',
      install: st => { // simuliert install.js
        fs.writeFileSync(path.join(st.dir, 'path.txt'), 'electron.exe');
        fs.writeFileSync(path.join(st.dir, 'dist', 'electron.exe'), '');
        return { status: 0 };
      }
    });
    assert.equal(r.ok, true); assert.equal(r.downloaded, true);
    assert.match(r.infos.join(''), /heruntergeladen/);
  } finally { f.cleanup(); }
});

test('prestart: Download scheitert -> Fehler mit konkreter Lösung; RUN_AS_NODE + alte Node-Version gewarnt', () => {
  const f = fakeRepo({ binary: false });
  try {
    const r = prestart.check({ desktopDir: f.desk, env: { ELECTRON_RUN_AS_NODE: '1', npm_config_user_agent: 'npm/12.1.0 node/v20.0.0' }, platform: 'win32', nodeVersion: 'v20.0.0', install: () => ({ status: 1 }) });
    assert.equal(r.ok, false);
    assert.match(r.errors[0].msg, /nicht geladen werden/);
    assert.match(r.errors[0].fix.join('\n'), /install\.js/);
    assert.match(r.warnings.join('\n'), /ELECTRON_RUN_AS_NODE/);
    assert.match(r.warnings.join('\n'), /älter als 22\.12\.0/);
    const out = [];
    prestart.print(r, s => out.push(s), s => out.push(s));
    assert.match(out.join('\n'), /FEHLER[\s\S]*Lösung:[\s\S]*npm run doctor/);
  } finally { f.cleanup(); }
});

test('prestart: node_modules fehlt / Web-Dateien fehlen', () => {
  const f = fakeRepo({ electron: false, html: false });
  try {
    const r = prestart.check({ desktopDir: f.desk, env: {}, platform: 'win32', nodeVersion: 'v22.12.0', install: () => assert.fail('darf nicht laden') });
    assert.equal(r.ok, false);
    const all = r.errors.map(e => e.msg + ' ' + e.fix.join(' ')).join('\n');
    assert.match(all, /npm install/);
    assert.match(all, /soullink-tracker\.html/);
  } finally { f.cleanup(); }
});

test('doctor: Bericht mit Fehlern und Lösungen (ohne echte Ports/Prozesse)', async () => {
  const f = fakeRepo({ binary: false });
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix-ud-'));
  try {
    fs.mkdirSync(path.join(ud, 'logs'));
    fs.writeFileSync(path.join(ud, 'logs', 'main.log'), 'a\nb\nletzte Zeile\n');
    fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ port: 7800, relayPort: 7777, startInTray: true }));
    const probed = [];
    const rep = await doctor.diagnose({
      desktopDir: f.desk, platform: 'win32', nodeVersion: 'v22.12.0', npmVersion: '11.16.0',
      env: { ELECTRON_RUN_AS_NODE: '1', JONIX_USER_DATA: ud },
      probePort: async p => { probed.push(p); return p === 7777 ? { free: false, code: 'EADDRINUSE' } : { free: true }; },
      listProcesses: () => ['JonixSoullinkTracker.exe']
    });
    assert.equal(rep.ok, false);
    assert.deepEqual(probed, [7800, 7777], 'Port aus settings.json');
    const text = doctor.format(rep);
    assert.match(text, /\[FEHLER\] ELECTRON_RUN_AS_NODE=1/);
    assert.match(text, /set ELECTRON_RUN_AS_NODE=/);
    assert.match(text, /\[FEHLER\] Electron-Programmdatei fehlt/);
    assert.match(text, /install\.js/);
    assert.match(text, /Es läuft schon: JonixSoullinkTracker\.exe/);
    assert.match(text, /taskkill/);
    assert.match(text, /Port 7777 belegt[\s\S]*netstat -ano \| findstr :7777/);
    assert.match(text, /Im Hintergrund starten/);
    assert.match(text, /letzte Zeile/);
    assert.match(text, /Pfad unproblematisch/, 'Leerzeichen + Unterstrich im Pfad sind ok');
  } finally { f.cleanup(); fs.rmSync(ud, { recursive: true, force: true }); }
});

test('doctor: gesundes System -> ok', async () => {
  const f = fakeRepo();
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'jonix-ud-'));
  try {
    const rep = await doctor.diagnose({
      desktopDir: f.desk, platform: 'win32', nodeVersion: 'v22.12.0', npmVersion: '11.16.0',
      env: { JONIX_USER_DATA: ud }, probePort: async () => ({ free: true }), listProcesses: () => []
    });
    assert.equal(rep.ok, true, doctor.format(rep));
    assert.match(doctor.format(rep), /Keine Fehler gefunden/);
  } finally { f.cleanup(); fs.rmSync(ud, { recursive: true, force: true }); }
});

test('parseTasklist findet nur die App-Prozesse', () => {
  const csv = '"System","4","Services","0","144 K"\r\n"electron.exe","1234","Console","1","90.000 K"\r\n"JonixSoullinkTracker.exe","99","Console","1","1 K"\r\n"notepad.exe","5","Console","1","1 K"\r\n';
  assert.deepEqual(doctor.parseTasklist(csv).sort(), ['JonixSoullinkTracker.exe', 'electron.exe']);
});

// --- Fenster-Startposition -------------------------------------------------------------------------
const PRIMARY = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const SECOND = { workArea: { x: 1920, y: 0, width: 2560, height: 1400 } };

test('Fenster: gespeicherte sichtbare Position gewinnt (auch Zweitmonitor)', () => {
  const r = pickInitialBounds({ saved: { x: 2000, y: 50, width: 1280, height: 860 }, displays: [PRIMARY, SECOND], primary: PRIMARY, cursor: PRIMARY });
  assert.equal(r.reason, 'saved'); assert.deepEqual(r.bounds, { x: 2000, y: 50, width: 1280, height: 860 });
});

test('Fenster: Monitor abgesteckt -> Dev-Start zentriert auf Hauptbildschirm', () => {
  const r = pickInitialBounds({ saved: { x: 2000, y: 50, width: 1280, height: 860 }, displays: [PRIMARY], primary: PRIMARY, cursor: PRIMARY, isDev: true });
  assert.equal(r.reason, 'invalid-saved'); assert.equal(r.display, 'primary');
  assert.ok(visibleOn(r.bounds, [PRIMARY]));
  assert.deepEqual(r.bounds, { width: 1280, height: 860, x: 320, y: 90 });
});

test('Fenster: installierte App mit ungültiger Position -> Bildschirm mit Mauszeiger', () => {
  const r = pickInitialBounds({ saved: { x: -32000, y: -32000, width: 1280, height: 860 }, displays: [PRIMARY, SECOND], primary: PRIMARY, cursor: SECOND, isDev: false });
  assert.equal(r.display, 'cursor'); assert.ok(visibleOn(r.bounds, [SECOND]));
});

test('Fenster: erster Start immer Hauptbildschirm, Größe auf Arbeitsbereich begrenzt', () => {
  const small = { workArea: { x: 0, y: 0, width: 1024, height: 700 } };
  const r = pickInitialBounds({ saved: { x: null, y: null, width: 1280, height: 860 }, displays: [small, SECOND], primary: small, cursor: SECOND, isDev: false });
  assert.equal(r.reason, 'first-start'); assert.equal(r.display, 'primary');
  assert.deepEqual(r.bounds, { width: 1024, height: 700, x: 0, y: 0 });
});

test('Fenster: nur ein Streifen sichtbar zählt als unsichtbar', () => {
  assert.equal(visibleOn({ x: 1900, y: 0, width: 1280, height: 860 }, [PRIMARY]), false); // 20 px
  assert.equal(visibleOn({ x: 1700, y: 0, width: 1280, height: 860 }, [PRIMARY]), true);
});
