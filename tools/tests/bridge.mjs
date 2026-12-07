// Test Bridge v2 (bridge/relay.js): echter Server-Roundtrip auf einem freien Port.
// POST (Lua-Event), GET /events?since, GET /status, CORS-Preflight, Heartbeat, Origin-Schutz, Ringpuffer, bridge.js-Start.
// Aufruf: node tools/tests/bridge.mjs   (keine Abhängigkeiten, Node >= 18 wegen fetch)
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
setTimeout(() => { console.log('TIMEOUT: bridge test did not finish in 30s'); process.exit(2); }, 30000);
const here = path.dirname(fileURLToPath(import.meta.url));
const bridgeDir = path.join(here, '..', '..', 'bridge');
const require = createRequire(import.meta.url);
const { createRelayServer, VERSION } = require(path.join(bridgeDir, 'relay.js'));

let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const logs = [];
const relay = createRelayServer({ port: 0, host: '127.0.0.1', log: (m) => logs.push(m), bufferSize: 5, luaTimeoutMs: 400 });
const { port } = await relay.ready;
const base = 'http://127.0.0.1:' + port;
const j = (r) => r.json();
try {
  console.log('[1] Status & Statusseite');
  let st = await fetch(base + '/status').then(j);
  check('GET /status ok + version', st.ok === true && st.version === VERSION, st);
  check('luaConnected=false vor erstem POST', st.luaConnected === false && st.eventsTotal === 0 && st.lastEventAt === null);
  const page = await fetch(base + '/');
  const html = await page.text();
  check('GET / liefert HTML mit Anleitung, ohne Formular', page.headers.get('content-type').includes('text/html') && html.includes('LIVE') && !html.includes('<form'));
  check('GET / ohne onStop: kein Stopp-Knopf', !html.includes('id="stopBtn"'));

  console.log('[2] CORS');
  const pre = await fetch(base + '/events?since=0', { method: 'OPTIONS', headers: { Origin: 'https://jonix-soullinktracker.com', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Private-Network': 'true' } });
  check('Preflight 204', pre.status === 204, pre.status);
  check('Preflight Allow-Origin *', pre.headers.get('access-control-allow-origin') === '*');
  check('Preflight Allow-Methods enthält GET/POST', /GET/.test(pre.headers.get('access-control-allow-methods')) && /POST/.test(pre.headers.get('access-control-allow-methods')));
  check('Preflight Private-Network erlaubt', pre.headers.get('access-control-allow-private-network') === 'true');
  const g = await fetch(base + '/status', { headers: { Origin: 'https://jonix-soullinktracker.com' } });
  check('GET mit Origin: Allow-Origin *', g.headers.get('access-control-allow-origin') === '*');
  await g.text();

  console.log('[3] POST vom Lua -> Event im Puffer');
  let r = await fetch(base + '/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'encounter', species: 355, mapBank: 3, mapNumber: 19, level: 4, junk: { a: 1 } }) });
  let rj = await r.json();
  check('POST encounter -> id 1', r.status === 200 && rj.id === 1, rj);
  check('POST-Antwort mit CORS', r.headers.get('access-control-allow-origin') === '*');
  let ev = await fetch(base + '/events?since=0').then(j);
  check('GET /events?since=0 -> 1 Event', ev.events.length === 1 && ev.lastId === 1 && typeof ev.serverTime === 'number' && ev.bootId, ev);
  const e1 = ev.events[0];
  check('Event-Felder normalisiert (id, ts, type, species, map, level; kein junk)', e1.id === 1 && e1.type === 'encounter' && e1.species === 355 && e1.mapBank === 3 && e1.mapNumber === 19 && e1.level === 4 && typeof e1.ts === 'number' && !('junk' in e1), e1);
  await fetch(base + '/', { method: 'POST', body: JSON.stringify({ type: 'caught', species: 355, mapBank: 3, mapNumber: 19 }) }).then(j);
  ev = await fetch(base + '/events?since=1').then(j);
  check('since=1 liefert nur das neue caught-Event', ev.events.length === 1 && ev.events[0].id === 2 && ev.events[0].type === 'caught', ev.events);
  ev = await fetch(base + '/events?since=2').then(j);
  check('since=lastId -> leer', ev.events.length === 0 && ev.reset === false);
  ev = await fetch(base + '/events?since=99').then(j);
  check('since > lastId (alte Bridge-Instanz) -> reset + alles', ev.reset === true && ev.events.length === 2);
  st = await fetch(base + '/status').then(j);
  check('Status: eventsTotal 2, lastEventAt gesetzt, luaConnected', st.eventsTotal === 2 && st.lastEventAt > 0 && st.luaConnected === true, st);

  console.log('[4] Heartbeat, Fehler, Origin-Schutz');
  await new Promise(res => setTimeout(res, 450));
  st = await fetch(base + '/status').then(j);
  check('luaConnected fällt nach Timeout ab', st.luaConnected === false);
  r = await fetch(base + '/', { method: 'POST', body: JSON.stringify({ type: 'heartbeat' }) }); await r.text();
  st = await fetch(base + '/status').then(j);
  check('Heartbeat -> luaConnected, aber kein Event', st.luaConnected === true && st.eventsTotal === 2);
  r = await fetch(base + '/', { method: 'POST', body: 'kein json' });
  check('ungültiges JSON -> 400', r.status === 400); await r.text();
  r = await fetch(base + '/', { method: 'POST', body: JSON.stringify({ type: 'hack' }) });
  check('unbekannter Typ -> 400', r.status === 400); await r.text();
  r = await fetch(base + '/', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: JSON.stringify({ type: 'encounter', species: 1, mapBank: 3, mapNumber: 19 }) });
  check('POST von fremder Webseite (Origin) -> 403', r.status === 403); await r.text();
  r = await fetch(base + '/', { method: 'POST', headers: { Origin: base }, body: JSON.stringify({ type: 'static', species: 133 }) });
  check('POST von eigener Statusseite erlaubt', r.status === 200); await r.text();
  r = await fetch(base + '/stop', { method: 'POST' });
  check('POST /stop ohne onStop -> 404', r.status === 404); await r.text();
  r = await fetch(base + '/gibtsnicht');
  check('unbekannter Pfad -> 404 mit CORS', r.status === 404 && r.headers.get('access-control-allow-origin') === '*'); await r.text();

  console.log('[5] Ringpuffer');
  for (let i = 0; i < 6; i++) await fetch(base + '/', { method: 'POST', body: JSON.stringify({ type: 'encounter', species: 10 + i, mapBank: 3, mapNumber: 20 + i }) }).then(j);
  ev = await fetch(base + '/events?since=0').then(j);
  check('Ringpuffer hält nur bufferSize (5) Events, IDs laufen weiter', ev.events.length === 5 && ev.lastId === 9 && ev.events[0].id === 5, ev.events.map(e => e.id));
  check('stats() direkt', relay.stats().eventsTotal === 9);
  check('Log-Callback bekommt Events', logs.some(l => l.includes('encounter')));

  console.log('[6] Lua-artiger Roh-Request (HTTP/1.1, Connection: close, Socket sofort zu)');
  const net = await import('node:net');
  await new Promise((resolve) => {
    const s = net.createConnection(port, '127.0.0.1', () => {
      const body = '{"type":"encounter","species":16,"mapBank":3,"mapNumber":19}';
      s.end('POST / HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ' + body.length + '\r\nConnection: close\r\n\r\n' + body);
    });
    s.on('error', () => {}); s.on('close', resolve); s.resume();
  });
  await new Promise(res => setTimeout(res, 50));
  ev = await fetch(base + '/events?since=9').then(j);
  check('Roh-POST kommt an, Server lebt weiter', ev.events.length === 1 && ev.events[0].species === 16);
} catch (e) { fail++; console.log('  FAIL Ausnahme: ' + (e.stack || e)); }
await relay.close();

console.log('[7] bridge.js startet als Prozess (Port 0 geht nicht über CLI -> freier Port)');
{
  const tmp = createRelayServer({ port: 0 }); const { port: freePort } = await tmp.ready; await tmp.close();
  const child = spawn(process.execPath, [path.join(bridgeDir, 'bridge.js'), '--no-open', '--port=' + freePort], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => { out += d; });
  const t0 = Date.now();
  while (!out.includes('läuft') && Date.now() - t0 < 5000) await new Promise(res => setTimeout(res, 50));
  let okStatus = false;
  try { const s = await fetch('http://127.0.0.1:' + freePort + '/status').then(j); okStatus = s.ok === true; } catch (e) {}
  check('bridge.js meldet Start und beantwortet /status', out.includes('läuft') && okStatus, out);
  const page = await fetch('http://127.0.0.1:' + freePort + '/').then(r => r.text());
  check('bridge.js-Statusseite hat Stopp-Knopf', page.includes('id="stopBtn"'));
  const exited = new Promise(res => child.on('exit', res));
  const sr = await fetch('http://127.0.0.1:' + freePort + '/stop', { method: 'POST' }).then(j);
  const code = await Promise.race([exited, new Promise(res => setTimeout(() => res('timeout'), 3000))]);
  check('POST /stop beendet bridge.js', sr.stopping === true && code === 0, code);
  if (code === 'timeout') child.kill();
}

console.log(`\n${pass} ok, ${fail} fail`);
if (fail) process.exit(1);
console.log('BRIDGE TEST OK');
process.exit(0);
