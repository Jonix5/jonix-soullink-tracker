// Test DS-Auto-Tracking, Transport: lua/soullink-ds.lua (BizHawk) + lua/gen4.lua/gen5.lua -> bridge/relay.js -> Tracker.
// Prüft: BizHawk-Formular-POST (comm.httpPost), Dedupe über (sid, seq), Datei-Warteschlange im TEMP-Ordner
// (frisch/alt, Lebenszeichen), Status luaSource/luaCode, PKM-Entschlüsselung (Node-Portierung gegen Lua-Vektoren),
// Lua-Unit-Tests + Ende-zu-Ende mit nachgebautem BizHawk und dem ECHTEN gen5.lua (nur wenn lua5.4 installiert ist),
// Tracker: die so erzeugten Events -> Dialog -> Link mit Feature-11-Schlüssel "route-1"; Status "aktiv (BizHawk · …)".
// Aufruf: node tools/tests/ds-bridge.mjs soullink-tracker.html   (jsdom über SOULLINK_HARNESS wie die anderen Tests)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
setTimeout(() => { console.log('TIMEOUT: ds-bridge test did not finish in 90s'); process.exit(2); }, 90000);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..', '..');
const require = createRequire(import.meta.url);
const { createRelayServer, parseLuaBody, DS_QUEUE_FILE, DS_ALIVE_FILE } = require(path.join(repo, 'bridge', 'relay.js'));
const port45 = await import(pathToFileURL(path.join(repo, 'tools', 'tests', 'ds-bridge', 'pkm45-port.mjs')).href);
const dsTest = path.join(repo, 'tools', 'tests', 'ds-bridge');

let pass = 0, fail = 0;
const errors = [];
let e2eEvents = null; // Events aus dem Lua-Ende-zu-Ende-Lauf (für den Tracker-Teil)
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const j = (r) => r.json();
const nowS = () => Math.floor(Date.now() / 1000);
// BizHawk HttpCommunication.ExecPostAsForm: FormUrlEncodedContent([("payload", text)])
const bizhawkForm = (text) => new URLSearchParams([['payload', text]]).toString();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-test-'));

try {
  console.log('[1] Body-Parser');
  check('JSON (mGBA)', parseLuaBody('{"type":"heartbeat"}', 'application/json').type === 'heartbeat');
  const f = bizhawkForm('{"type":"encounter","dex":396,"location":"Route 201 & Co+"}');
  check('Formular payload= (BizHawk), Sonderzeichen', parseLuaBody(f, 'application/x-www-form-urlencoded; charset=utf-8').location === 'Route 201 & Co+', f);
  check('Formular ohne Content-Type an "payload=" erkannt', parseLuaBody(f, '').dex === 396);
  let threw = false; try { parseLuaBody('payload=kaputt', 'application/x-www-form-urlencoded'); } catch (e) { threw = true; }
  check('kaputtes Formular -> Fehler', threw);

  console.log('[2] Relay: BizHawk-POST, Felder, Dedupe, Status');
  const relay = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [tmp], dsPollMs: 60000, luaTimeoutMs: 800 });
  const { port } = await relay.ready;
  const base = 'http://127.0.0.1:' + port;
  const post = (body, ct) => fetch(base + '/', { method: 'POST', headers: { 'Content-Type': ct }, body });
  let st = await fetch(base + '/status').then(j);
  check('Status: luaSource/luaCode anfangs null, Version 2.1.0', st.luaSource === null && st.luaCode === null && st.version === '2.1.0', st);
  // Event so, wie lua/gen4.lua es baut (+ src/code/sid/seq/t aus lua/ds_transport.lua)
  const enc1 = { type: 'encounter', gen: 4, game: 'platinum', edition: 'platinum', gameCode: 'CPUD', lang: 'DE', species: 396, dex: 396, pid: 123456, level: 3,
    zoneId: 342, mapId: 342, routeKey: 'route-201', location: 'Route 201', locationDe: 'Route 201', double: true, dex2: 399, level2: 2,
    src: 'bizhawk', code: 'CPUD', sid: 'abc', seq: 1, t: nowS(), junk: { a: 1 } };
  let r = await post(bizhawkForm(JSON.stringify(enc1)), 'application/x-www-form-urlencoded');
  let rj = await r.json();
  check('BizHawk-Formular-POST -> Event id 1', r.status === 200 && rj.ok === true && rj.id === 1, rj);
  let ev = await fetch(base + '/events?since=0').then(j);
  const e1 = ev.events[0];
  check('Event: gen/species/dex/level/routeKey/location/locationDe/zoneId/dex2/game/gameCode/code/src durchgereicht', e1 && e1.gen === 4 && e1.species === 396 && e1.dex === 396 && e1.level === 3
    && e1.routeKey === 'route-201' && e1.location === 'Route 201' && e1.locationDe === 'Route 201' && e1.zoneId === 342 && e1.dex2 === 399
    && e1.game === 'platinum' && e1.gameCode === 'CPUD' && e1.code === 'CPUD' && e1.src === 'bizhawk', e1);
  check('… ohne sid/seq/t, ohne Objekte/Booleans (junk, double)', !('sid' in e1) && !('seq' in e1) && !('t' in e1) && !('junk' in e1) && !('double' in e1), e1);
  rj = await post(bizhawkForm(JSON.stringify(enc1)), 'application/x-www-form-urlencoded').then(j);
  check('gleiches (sid, seq) nochmal -> duplicate, kein zweites Event', rj.duplicate === true && relay.events().length === 1, rj);
  rj = await post(bizhawkForm(JSON.stringify(Object.assign({}, enc1, { sid: 'other' }))), 'application/x-www-form-urlencoded').then(j);
  check('andere Sitzung, gleiche seq -> neues Event', rj.id === 2);
  st = await fetch(base + '/status').then(j);
  check('Status: luaConnected, luaSource bizhawk, luaCode CPUD, luaGame platinum, via http', st.luaConnected && st.luaSource === 'bizhawk' && st.luaCode === 'CPUD' && st.luaGame === 'platinum' && st.luaVia === 'http', st);
  await post(JSON.stringify({ type: 'heartbeat' }), 'application/json').then((x) => x.text());
  st = await fetch(base + '/status').then(j);
  check('mGBA-Heartbeat danach -> luaSource mgba, Code/Spiel zurückgesetzt', st.luaSource === 'mgba' && st.luaCode === null && st.luaGame === null, st);
  r = await post(bizhawkForm('{"type":"hack"}'), 'application/x-www-form-urlencoded');
  check('unbekannter Typ im Formular -> 400', r.status === 400); await r.text();
  r = await fetch(base + '/', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/x-www-form-urlencoded' }, body: bizhawkForm(JSON.stringify(enc1)) });
  check('Formular-POST von fremder Webseite -> 403', r.status === 403); await r.text();
  const page = await fetch(base + '/').then((x) => x.text());
  check('Statusseite erklärt BizHawk/DS', page.includes('BizHawk') && page.includes('soullink-ds.lua'));

  console.log('[3] Datei-Warteschlange (TEMP-Ordner)');
  const q = path.join(tmp, DS_QUEUE_FILE), a = path.join(tmp, DS_ALIVE_FILE);
  const line = (o) => JSON.stringify(o) + '\n';
  fs.writeFileSync(q, line({ type: 'encounter', dex: 1, mapId: 5, src: 'bizhawk', sid: 'old', seq: 1, t: nowS() - 3 * 3600 })
    + line({ type: 'encounter', gen: 4, species: 387, dex: 387, level: 5, mapId: 20, location: 'Twinleaf Town', locationDe: 'Zweiblattdorf', game: 'platinum', code: 'CPUD', src: 'bizhawk', sid: 'q1', seq: 1, t: nowS() })
    + 'kein json\n' + line({ type: 'hack', sid: 'q1', seq: 9, t: nowS() }));
  relay.pollDsQueue();
  let list = relay.events();
  check('frische Zeile übernommen, alte (3 h) / kaputte / unbekannte ignoriert', list.length === 3 && list[2].dex === 387 && list[2].locationDe === 'Zweiblattdorf', list.map((e) => e.dex));
  st = relay.stats();
  check('Status nach Datei: via file, bizhawk', st.luaVia === 'file' && st.luaSource === 'bizhawk');
  relay.pollDsQueue();
  check('unveränderte Datei -> nichts doppelt', relay.events().length === 3);
  fs.appendFileSync(q, line({ type: 'caught', dex: 387, mapId: 20, src: 'bizhawk', sid: 'q1', seq: 2, t: nowS() }));
  relay.pollDsQueue();
  list = relay.events();
  check('angehängte Zeile -> genau 1 neues Event', list.length === 4 && list[3].type === 'caught');
  fs.writeFileSync(q, line({ type: 'static', dex: 133, src: 'bizhawk', sid: 'q2', seq: 1, t: nowS() }));
  relay.pollDsQueue();
  check('Datei neu begonnen (neue Sitzung) -> neues Event, keine Wiederholung', relay.events().length === 5 && relay.events()[4].dex === 133);
  // HTTP und Datei mit demselben Event (HTTP-Ausfall-Rückfall) -> einmal
  const dup = { type: 'encounter', dex: 399, mapId: 18, src: 'bizhawk', sid: 'q2', seq: 2, t: nowS() };
  await post(bizhawkForm(JSON.stringify(dup)), 'application/x-www-form-urlencoded').then(j);
  fs.appendFileSync(q, line(dup));
  relay.pollDsQueue();
  check('gleiches Event per HTTP und Datei -> nur einmal', relay.events().filter((e) => e.dex === 399).length === 1);
  await wait(900);
  check('ohne Lebenszeichen -> luaConnected fällt ab', relay.stats().luaConnected === false);
  fs.writeFileSync(a, line({ type: 'heartbeat', src: 'bizhawk', code: 'IREO', game: 'b2w2', sid: 'q3', t: nowS() - 600 }));
  relay.pollDsQueue();
  check('altes Lebenszeichen (10 min) -> nicht verbunden', relay.stats().luaConnected === false);
  fs.writeFileSync(a, line({ type: 'hello', src: 'bizhawk', code: 'IREO', game: 'b2w2', sid: 'q3', t: nowS() }));
  relay.pollDsQueue();
  st = relay.stats();
  check('frisches Lebenszeichen -> verbunden, IREO/b2w2, kein Event', st.luaConnected && st.luaCode === 'IREO' && st.luaGame === 'b2w2' && relay.events().length === 6, st);
  await relay.close();

  const r2 = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [], log: () => {} });
  await r2.ready;
  check('dsQueueDirs: [] -> Warteschlange aus', r2.dsQueueDirs().length === 0);
  await r2.close();
  const r3 = createRelayServer({ port: 0, host: '127.0.0.1', log: () => {} });
  await r3.ready;
  check('Standard: TEMP-Ordner (os.tmpdir) wird gelesen', r3.dsQueueDirs()[0] === os.tmpdir());
  await r3.close();

  console.log('[3b] Neustart der Bridge: keine Doppel-Events, Zeitstempel aus t, nur reguläre Dateien');
  {
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-restart-'));
    const q2 = path.join(tmp2, DS_QUEUE_FILE);
    const tOld = nowS() - 12 * 60;
    fs.writeFileSync(q2, line({ type: 'encounter', gen: 4, dex: 396, level: 3, src: 'bizhawk', sid: 'rs1', seq: 1, t: tOld })
      + line({ type: 'caught', gen: 4, dex: 396, level: 3, src: 'bizhawk', sid: 'rs1', seq: 2, t: nowS() }));
    const mk = () => createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [tmp2], dsPollMs: 60000, log: () => {} });
    const ra = mk(); await ra.ready; ra.pollDsQueue();
    const evA = ra.events();
    check('1. Start: beide Zeilen der Warteschlange ausgeliefert', evA.length === 2, evA.map((e) => e.type));
    check('Datei-Event: ts = t des Lua (nicht Empfangszeit)', evA[0] && Math.abs(evA[0].ts - tOld * 1000) < 1500 && Date.now() - evA[0].ts > 10 * 60 * 1000, evA[0] && evA[0].ts);
    check('gesehene (sid, seq) liegen in einer Datei neben der Warteschlange', fs.existsSync(path.join(tmp2, 'soullink-ds-seen.json')));
    // HTTP-Event derselben Sitzung (nicht in der Datei) zählt ebenfalls als gesehen
    const pa = ra.port();
    await fetch('http://127.0.0.1:' + pa + '/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bizhawkForm(JSON.stringify({ type: 'encounter', dex: 25, src: 'bizhawk', sid: 'rs1', seq: 3, t: nowS() })) }).then(j);
    await ra.close();
    fs.appendFileSync(q2, line({ type: 'encounter', dex: 25, src: 'bizhawk', sid: 'rs1', seq: 3, t: nowS() }));
    const rb = mk(); await rb.ready; rb.pollDsQueue();
    check('2. Start (gleiche Warteschlange): keine Doppel-Events', rb.events().length === 0, rb.events().map((e) => e.type + ':' + e.dex));
    fs.appendFileSync(q2, line({ type: 'encounter', dex: 399, src: 'bizhawk', sid: 'rs1', seq: 4, t: nowS() }));
    rb.pollDsQueue();
    check('… neue Zeile danach kommt normal an', rb.events().length === 1 && rb.events()[0].dex === 399);
    await rb.close();
    fs.writeFileSync(path.join(tmp2, 'soullink-ds-seen.json'), '{kaputt');
    const rc = mk(); await rc.ready; rc.pollDsQueue();
    check('kaputte Gesehen-Datei -> kein Absturz (liefert dann wie bisher aus)', rc.events().length === 4);
    await rc.close();
    const rd = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [tmp2], dsSeenFile: null, dsPollMs: 60000, log: () => {} });
    await rd.ready; rd.pollDsQueue(); await rd.close();
    check('dsSeenFile: null -> nur im Speicher', rd.events().length === 4);

    // Nicht-Datei als Warteschlange: FIFO (blockiert sonst den Event-Loop) und Symlink werden ignoriert
    const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-fifo-'));
    const q3 = path.join(tmp3, DS_QUEUE_FILE);
    const logs3 = [];
    const fifoOk = process.platform !== 'win32' && spawnSync('mkfifo', [q3]).status === 0;
    if (fifoOk) {
      const rf = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [tmp3], dsPollMs: 50, log: (m) => logs3.push(m) });
      const { port: pf } = await rf.ready;
      await wait(250);
      const t0 = Date.now();
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 2000);
      let stOk = false; try { stOk = (await fetch('http://127.0.0.1:' + pf + '/status', { signal: ac.signal }).then(j)).ok === true; } catch (e) {}
      clearTimeout(to);
      check('Named Pipe als Warteschlange: Bridge bleibt ansprechbar', stOk && Date.now() - t0 < 1500, Date.now() - t0);
      check('… einmal geloggt (nicht alle 50 ms)', logs3.filter((m) => /reguläre Datei/.test(m)).length === 1, logs3);
      await rf.close();
      fs.unlinkSync(q3);
    } else console.log('  --   mkfifo nicht verfügbar – FIFO-Teil übersprungen');
    const target = path.join(tmp3, 'ziel.jsonl');
    fs.writeFileSync(target, line({ type: 'encounter', dex: 1, src: 'bizhawk', sid: 'sym', seq: 1, t: nowS() }));
    let symOk = false; try { fs.symlinkSync(target, q3); symOk = true; } catch (e) {}
    if (symOk) {
      const rs = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [tmp3], dsPollMs: 60000, log: () => {} });
      await rs.ready; rs.pollDsQueue();
      check('Symlink als Warteschlange wird nicht gelesen', rs.events().length === 0);
      fs.unlinkSync(q3); fs.copyFileSync(target, q3); rs.pollDsQueue();
      check('… danach echte Datei -> gelesen (Signatur nicht vom Fehlversuch blockiert)', rs.events().length === 1);
      await rs.close();
    } else console.log('  --   Symlink nicht möglich – Symlink-Teil übersprungen');
    fs.rmSync(tmp2, { recursive: true, force: true });
    fs.rmSync(tmp3, { recursive: true, force: true });
  }

  console.log('[4] PKM-Entschlüsselung: Node-Portierung (PKHeX-Algorithmus) gegen Lua-Testvektoren');
  const vectors = JSON.parse(fs.readFileSync(path.join(dsTest, 'vectors.json'), 'utf8'));
  let same = 0;
  const svs = new Set();
  for (const v of vectors) {
    const d = port45.decode(port45.fromHex(v.enc));
    if (port45.toHex(d.data) === v.plain && d.species === v.species && d.level === v.level && d.checksumOk && d.pid === v.pid) same++;
    svs.add(v.sv);
  }
  check('alle ' + vectors.length + ' Vektoren (24 Shuffle-Werte, 220/236 Bytes) identisch entschlüsselt', same === vectors.length && svs.size === 24, same);
  check('LCRNG Node: next(0)=0x6073, next(1)=0x41C6AEE0', port45.lcrngNext(0) === 0x6073 && port45.lcrngNext(1) === 0x41C6AEE0);

  console.log('[5] Lua (falls installiert): Unit-Tests + Ende-zu-Ende mit nachgebautem BizHawk');
  const luaBin = ['lua5.4', 'lua54', 'lua'].find((b) => { try { const x = spawnSync(b, ['-v'], { encoding: 'utf8' }); return x.status === 0 && /Lua 5\.4/.test((x.stdout || '') + (x.stderr || '')); } catch (e) { return false; } });
  if (!luaBin) {
    console.log('  --   lua5.4 nicht gefunden – Lua-Teil übersprungen (Node-Portierung oben deckt die Entschlüsselung ab)');
  } else {
    const ut = spawnSync(luaBin, [path.join(dsTest, 'run-tests.lua')], { encoding: 'utf8' });
    const m = /(\d+) ok, (\d+) fail/.exec(ut.stdout || '');
    check('Lua-Unit-Tests grün (' + (m ? m[1] : '?') + ' Checks, inkl. Gegenprobe gen4/gen5-Entschlüsselung)', ut.status === 0 && m && m[2] === '0' && Number(m[1]) >= 40, (ut.stdout || '').split('\n').filter((l) => l.includes('FAIL')).concat(ut.stderr || ''));
    for (const f of ['soullink-ds.lua', 'soullink-ds-diagnose.lua', 'ds_core.lua', 'ds_transport.lua', 'gen4.lua', 'gen5.lua']) {
      const c = spawnSync(luaBin, ['-e', 'assert(loadfile(arg[1]))', '-', path.join(repo, 'lua', f)], { encoding: 'utf8' });
      check('Syntax ok: lua/' + f, c.status === 0, c.stderr);
    }
    const fake = path.join(dsTest, 'fake-bizhawk.lua');
    // E2E Gen 5: Lua schreibt in die Warteschlange, echte Bridge liest
    const e2e = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-e2e-'));
    const relay2 = createRelayServer({ port: 0, host: '127.0.0.1', dsQueueDirs: [e2e], dsPollMs: 60000 });
    const { port: p2 } = await relay2.ready;
    const run = spawnSync(luaBin, [fake, 'gen5', e2e, 'nohttp'], { encoding: 'utf8' });
    check('Fake-BizHawk (Schwarz, echtes gen5.lua) läuft 700 Frames ohne Fehler', run.status === 0 && /frames=700/.test(run.stdout), (run.stderr || '') + run.stdout);
    relay2.pollDsQueue();
    const evs = await fetch('http://127.0.0.1:' + p2 + '/events?since=0').then(j);
    e2eEvents = evs.events;
    const types = evs.events.map((e) => e.type + ':' + e.dex).join(',');
    check('E2E: encounter #504, caught #504, static #511 kommen in der Bridge an', types === 'encounter:504,caught:504,static:511', types);
    const en = evs.events[0] || {};
    check('E2E: gen 5, species 504, level 3, routeKey route-1, Route 1, game bw, gameCode/code IRBO, src bizhawk', en.gen === 5 && en.species === 504 && en.level === 3 && en.routeKey === 'route-1'
      && en.location === 'Route 1' && en.game === 'bw' && en.gameCode === 'IRBO' && en.code === 'IRBO' && en.src === 'bizhawk', en);
    const st2 = relay2.stats();
    check('E2E: Lebenszeichen per Datei -> luaConnected, IRBO, bw', st2.luaConnected && st2.luaCode === 'IRBO' && st2.luaGame === 'bw' && st2.luaVia === 'file', st2);
    const logTxt = fs.readFileSync(path.join(e2e, 'soullink-ds-log.txt'), 'utf8');
    check('E2E: Log nennt Spiel, Modul und Transport', logTxt.includes('Schwarz (IRBO, Sprache en, Gen 5) – Modul gen5.lua') && logTxt.includes('Transport: file'), logTxt.slice(0, 400));
    check('E2E: keine Modul-Fehler im Log', !logTxt.includes('Fehler im Adress-Modul'), logTxt);
    await relay2.close();
    // Gen 4 (Platin, leeres RAM) + HTTP: Modul wird geladen, nur hello/heartbeat per comm.httpPost
    const e2e2 = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-e2e-'));
    const run2 = spawnSync(luaBin, [fake, 'gen4', e2e2, 'http'], { encoding: 'utf8' });
    const posts = fs.existsSync(path.join(e2e2, 'http-posts.txt')) ? fs.readFileSync(path.join(e2e2, 'http-posts.txt'), 'utf8') : '';
    const log2 = fs.readFileSync(path.join(e2e2, 'soullink-ds-log.txt'), 'utf8');
    check('Gen 4 + HTTP: hello + Heartbeats per comm.httpPost an 127.0.0.1:7777 mit code CPUD, game platinum', run2.status === 0 && posts.startsWith('http://127.0.0.1:7777/ {"type":"hello"')
      && posts.includes('"game":"platinum"') && posts.includes('"code":"CPUD"') && !posts.includes('"encounter"'), posts.slice(0, 300));
    check('Gen 4: gen4.lua geladen (CPUD erkannt), keine Modul-Fehler', log2.includes('Platin (CPUD, Sprache de, Gen 4) – Modul gen4.lua') && log2.includes('[gen4] CPUD erkannt') && !log2.includes('Fehler im Adress-Modul'), log2);
    const e2e3 = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-ds-e2e-'));
    const run3 = spawnSync(luaBin, [fake, 'other', e2e3, 'nohttp'], { encoding: 'utf8' });
    const log3 = fs.readFileSync(path.join(e2e3, 'soullink-ds-log.txt'), 'utf8');
    check('fremdes Spiel (AMCE): "nicht unterstützt", Heartbeat per Datei', run3.status === 0 && log3.includes('nicht unterstützt') && fs.existsSync(path.join(e2e3, DS_ALIVE_FILE)), log3);
    for (const d of [e2e, e2e2, e2e3]) fs.rmSync(d, { recursive: true, force: true });
  }
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
fs.rmSync(tmp, { recursive: true, force: true });

// ============================ Tracker (jsdom) ============================
const file = process.argv[2] || path.join(repo, 'soullink-tracker.html');
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { try { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); } catch (e2) { JSDOM = null; } }
if (!JSDOM) {
  fail++; console.log('  FAIL jsdom nicht gefunden (SOULLINK_HARNESS setzen)');
} else {
  try {
    console.log('[6] Tracker: DS-Events im LIVE-Tab');
    const html = fs.readFileSync(file, 'utf8');
    const bridge = { events: [], nextId: 1, calls: [], src: 'bizhawk', code: 'IRBO' };
    bridge.push = (e) => { const x = Object.assign({ id: bridge.nextId++, ts: Date.now() }, e); bridge.events.push(x); return x; };
    bridge.fetch = async (url) => {
      bridge.calls.push(String(url));
      const u = new URL(String(url));
      const lastId = bridge.nextId - 1;
      let data;
      if (u.pathname === '/status') data = { ok: true, version: '2.1.0', bootId: 'b1', eventsTotal: bridge.events.length, lastId, lastEventAt: null, luaConnected: true, luaSource: bridge.src, luaCode: bridge.code, serverTime: Date.now() };
      else if (u.pathname === '/events') { const since = parseInt(u.searchParams.get('since'), 10) || 0; data = { events: bridge.events.filter((e) => e.id > since), serverTime: Date.now(), bootId: 'b1', lastId, reset: false }; }
      else return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(data)) };
    };
    const sample = {
      mode: 'soullink', players: ['Jonix', 'Maze'], game: 'bw', generations: [1, 2, 3, 4, 5], tryCount: 1, levelCapIndex: 0,
      links: [{ id: 'm1', route: 'Route 2', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 506, caught: true, level: '4' } }],
      deadLinks: [], team: [null, null, null, null, null, null], fights: null, cheats: []
    };
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
    vc.on('error', (...x) => errors.push('console.error: ' + x.map(String).join(' ')));
    vc.on('warn', () => {}); vc.on('log', () => {});
    const dom = new JSDOM(html, {
      url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(window) {
        window.HTMLCanvasElement.prototype.getContext = () => null;
        window.AudioContext = function () { return { createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {} }, type: '' }; }, createGain() { return { connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }; }, destination: {}, currentTime: 0, state: 'running', resume() {} }; };
        window.webkitAudioContext = window.AudioContext;
        window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
        window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
        window.requestAnimationFrame = (cb) => setTimeout(() => cb(0), 0);
        window.fetch = bridge.fetch;
        let stored = JSON.parse(JSON.stringify(sample));
        const tbl = {
          select() { return { eq() { return { single: async () => ({ data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }) }; } }; },
          update(row) { const qq = { eq() { return qq; }, is() { return qq; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'TESTROOM' }], error: null }; } }; return qq; },
          upsert: async (row) => { stored = JSON.parse(JSON.stringify(row.state)); return { error: null }; },
          insert: async () => ({ error: null }),
        };
        window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on() { return this; }, subscribe() { return this; }, send: async () => 'ok', track: async () => {}, presenceState: () => ({}) }), removeChannel() {} }) };
        window.localStorage.setItem('soullink_lang', 'de');
        window.localStorage.setItem('soullink_room', 'TESTROOM');
        window.localStorage.setItem('soullinkLive', '1');
        window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      }
    });
    const w = dom.window, doc = w.document;
    const EXPOSE = '\n;window.__t = { get state(){ return state; } };';
    for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { w.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
    if (typeof w.afterBootSequence === 'function') w.afterBootSequence = () => {};
    await wait(300);
    await w.boot(); await wait(80);
    w.liveStop(true);
    const st = () => w.__t.state;
    const modal = () => doc.querySelector('#jxModalRoot.jx-modal-open .jx-modal');
    const modalText = () => { const m = modal(); if (!m) return ''; if (!m.classList.contains('jx-modal-typed')) m.click(); return m.textContent; };
    const clickBtn = (label) => { const b = [...doc.querySelectorAll('#jxModalRoot .jx-modal-btns button')].find((x) => x.textContent.trim() === label); if (b) b.click(); return !!b; };
    async function waitFor(fn, ms = 10000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (fn()) return true; } catch (e) {} await wait(20); } return false; }

    await w.livePollStatus();
    w.nav.showTab('live'); await wait(30);
    check('Status-Karte: "aktiv (BizHawk · IRBO)"', doc.getElementById('lvTxtLua').textContent === 'aktiv (BizHawk · IRBO)', doc.getElementById('lvTxtLua').textContent);
    check('Anleitung nennt BizHawk + lua/soullink-ds.lua', doc.getElementById('lvHowCard').textContent.includes('BizHawk') && doc.getElementById('lvHowCard').textContent.includes('lua/soullink-ds.lua'));
    check('kein "kein Auto-Tracking"-Hinweis in einem SW-Raum', !(doc.getElementById('lvTargetHint').textContent || '').includes('kein Auto-Tracking'));
    check('Desktop-Knopf "DS-Skript (BizHawk) zeigen" vorhanden (im Browser ohne Wirkung)', !!doc.getElementById('jdShowLuaDs'));
    bridge.src = 'mgba'; bridge.code = null; await w.livePollStatus();
    check('mGBA-Status bleibt "aktiv" ohne Zusatz', doc.getElementById('lvTxtLua').textContent === 'aktiv');
    bridge.src = 'bizhawk'; bridge.code = 'IRBO'; await w.livePollStatus();

    // Genau die Events, die das echte gen5.lua im Fake-BizHawk erzeugt hat (ohne Lua: gleicher Inhalt von Hand)
    const src = e2eEvents && e2eEvents.length === 3 ? e2eEvents.map((e) => { const c = Object.assign({}, e); delete c.id; delete c.ts; return c; }) : [
      { type: 'encounter', gen: 5, game: 'bw', gameCode: 'IRBO', lang: 'en', species: 504, dex: 504, pid: 287454020, level: 3, zoneId: 317, placeId: 14, routeKey: 'route-1', location: 'Route 1', locationDe: 'Route 1', src: 'bizhawk', code: 'IRBO' },
      { type: 'caught', gen: 5, game: 'bw', gameCode: 'IRBO', lang: 'en', species: 504, dex: 504, pid: 287454020, level: 3, zoneId: 317, placeId: 14, routeKey: 'route-1', location: 'Route 1', locationDe: 'Route 1', src: 'bizhawk', code: 'IRBO' },
      { type: 'static', gen: 5, game: 'bw', gameCode: 'IRBO', lang: 'en', species: 511, dex: 511, pid: 1432778632, level: 10, zoneId: 317, placeId: 14, routeKey: 'route-1', location: 'Route 1', locationDe: 'Route 1', src: 'bizhawk', code: 'IRBO' },
    ];
    console.log('  --   Events für den Tracker: ' + (e2eEvents && e2eEvents.length === 3 ? 'aus dem Lua-Lauf (gen5.lua)' : 'von Hand (kein lua5.4)'));
    bridge.push(src[0]);
    await w.livePollEvents();
    check('Dialog: #504 (nicht über Gen-3-Index umgerechnet), Ort Route 1, Lv. 3', await waitFor(() => modalText().includes('(#504)') && modalText().includes('Route 1') && modalText().includes('Lv. 3')), modalText());
    clickBtn('Eintragen');
    check('neuer Link: Route "Route 1", routeKey "route-1", p1.dex 504, Level "3"', await waitFor(() => st().links.some((l) => l.routeKey === 'route-1' && l.route === 'Route 1' && l.p1.dex === 504 && l.p1.level === '3')), st().links);
    bridge.push(src[1]);
    await w.livePollEvents();
    check('Fang-Dialog', await waitFor(() => modalText().includes('wurde gefangen')), modalText());
    clickBtn('Als gefangen');
    check('p1.caught = true', await waitFor(() => st().links.find((l) => l.routeKey === 'route-1').p1.caught === true));
    bridge.push(src[2]);
    await w.livePollEvents();
    check('Geschenk-Dialog (#511)', await waitFor(() => modalText().includes('#511') || modalText().toLowerCase().includes(w.nameForDex(511).toLowerCase())), modalText());
    clickBtn('Eintragen');
    check('Geschenk-Link mit p1.dex 511 gefangen', await waitFor(() => st().links.some((l) => l.p1.dex === 511 && l.p1.caught === true)));
    // bestehender, von Hand angelegter Link "Route 2" wird über den Routen-Schlüssel/Namen gefunden und gefüllt
    bridge.push({ type: 'encounter', gen: 5, game: 'bw', species: 506, dex: 506, level: 4, zoneId: 319, routeKey: 'route-2', location: 'Route 2', locationDe: 'Route 2', src: 'bizhawk', code: 'IRBO' });
    await w.livePollEvents();
    await waitFor(() => modal());
    clickBtn('Eintragen');
    check('bestehender Link Route 2 bekommt p1 = #506 (kein zweiter Link)', await waitFor(() => { const l = st().links.find((x) => x.id === 'm1'); return l && l.p1.dex === 506; }) && st().links.filter((l) => /^Route 2$/.test(l.route)).length === 1, st().links);
    // Gen 5 DE: unsureWild/confirm -> immer Dialog (auch im Auto-Modus) mit Hinweis "Wild oder Trainer?"
    w.localStorage.setItem('soullinkLiveAuto', '1');
    bridge.push({ type: 'encounter', gen: 5, game: 'bw', species: 519, dex: 519, level: 4, zoneId: 321, routeKey: 'route-3', location: 'Route 3', locationDe: 'Route 3', unsureWild: 1, confirm: 1, src: 'bizhawk', code: 'IRBD' });
    await w.livePollEvents();
    check('DE-Event mit confirm: Dialog trotz Auto-Modus, Hinweis "Wild oder Trainer?"', await waitFor(() => modalText().includes('Wild oder Trainer?') && modalText().includes('(#519)')), modalText());
    clickBtn('Ignorieren');
    await wait(50);
    check('… Ignorieren -> kein Link für #519', !st().links.some((l) => l.p1.dex === 519));
    w.localStorage.setItem('soullinkLiveAuto', '0');
    // mGBA-Events funktionieren weiter (Gen-3-Index 355 -> #303)
    bridge.push({ type: 'encounter', species: 355, mapBank: 3, mapNumber: 21, level: 7 });
    await w.livePollEvents();
    check('mGBA-Event unverändert: species 355 -> #303', await waitFor(() => modalText().includes('(#303)')), modalText());
  } catch (e) { errors.push('runtime: ' + (e.stack || e)); }
}

await wait(200);
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach((e) => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); }
console.log(`\n${pass} ok, ${fail} fail`);
if (fail || errors.length) process.exit(1);
console.log('DS-BRIDGE TEST OK');
process.exit(0);
