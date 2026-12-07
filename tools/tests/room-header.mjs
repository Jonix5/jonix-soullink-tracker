// Raum-Sicherheit: Jede Abfrage auf soullink_rooms muss über roomQuery(...) laufen, damit sie die Kopfzeile
// x-room-code trägt. Die Datenbank (Row Level Security) liefert/nimmt eine Zeile nur bei passendem Code –
// eine Abfrage ohne Kopfzeile würde nach dem Sperren der Tabelle still nichts finden bzw. nichts speichern.
// Zusätzlich: roomQuery setzt die Kopfzeile wirklich (mit der festen supabase-js-Kopie aus data/vendor/).
// Aufruf: node tools/tests/room-header.mjs soullink-tracker.html
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const file = process.argv[2] || 'soullink-tracker.html';
const html = fs.readFileSync(file, 'utf8');
let ok = 0, fail = 0;
const check = (name, cond, info) => { if (cond) { ok++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, info !== undefined ? JSON.stringify(info).slice(0, 300) : ''); } };

// 1) Jede Fundstelle von sb.from('soullink_rooms') steht direkt in roomQuery(
const uses = [...html.matchAll(/sb\.from\('soullink_rooms'\)/g)].map(m => m.index);
check('soullink_rooms wird abgefragt', uses.length >= 5, uses.length);
const unwrapped = uses.filter(i => !/roomQuery\(\s*$/.test(html.slice(Math.max(0, i - 20), i))).map(i => html.slice(i - 40, i + 60));
check('jede Abfrage läuft über roomQuery(...)', unwrapped.length === 0, unwrapped);

// 2) Jeder roomQuery-Aufruf übergibt als zweites Argument code bzw. roomCode
const calls = [...html.matchAll(/roomQuery\(sb\.from\('soullink_rooms'\)[\s\S]*?\),\s*(code|roomCode)\)/g)];
check('roomQuery bekommt den Raumcode', calls.length === uses.length, { calls: calls.length, uses: uses.length });

// 3) roomQuery setzt die Kopfzeile wirklich (echte supabase-js-Kopie, ohne Netzwerk)
const def = html.match(/function roomQuery\(q, code\)\{[^\n]*\}/);
check('roomQuery ist definiert', !!def);
const vendor = path.join(path.dirname(path.resolve(file)), 'data', 'vendor');
const lib = fs.readdirSync(vendor).find(f => /^supabase-js-[\d.]+\.js$/.test(f));
check('supabase-js liegt in data/vendor', !!lib, fs.readdirSync(vendor));
if (def && lib) {
  const ctx = { window: {}, self: {}, globalThis: {}, console, setTimeout, clearTimeout, fetch: async () => { throw new Error('kein Netzwerk im Test'); }, Headers: globalThis.Headers, URL, URLSearchParams, AbortController, TextEncoder, TextDecoder, WebSocket: globalThis.WebSocket };
  ctx.globalThis = ctx; ctx.self = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(vendor, lib), 'utf8') + '\n;globalThis.__sb = (typeof supabase !== "undefined" ? supabase : globalThis.supabase);', ctx);
  vm.runInContext(def[0] + '\n;globalThis.__rq = roomQuery;', ctx);
  const client = ctx.__sb.createClient('https://example.supabase.co', 'anon-key', { auth: { persistSession: false, autoRefreshToken: false } });
  const q = ctx.__rq(client.from('soullink_rooms').select('state').eq('id', 'ABC123').single(), 'ABC123');
  const h = q && q.headers;
  const val = h && (typeof h.get === 'function' ? h.get('x-room-code') : (h['x-room-code'] || h['X-Room-Code']));
  check('Kopfzeile x-room-code = Raumcode', val === 'ABC123', h && (typeof h.entries === 'function' ? [...h.entries()] : h));
  const up = ctx.__rq(client.from('soullink_rooms').upsert({ id: 'ABC123', state: {} }), 'ABC123');
  const hu = up && up.headers;
  const vu = hu && (typeof hu.get === 'function' ? hu.get('x-room-code') : hu['x-room-code']);
  check('auch beim Speichern (upsert)', vu === 'ABC123');
  check('Stub ohne setHeader bleibt unverändert', ctx.__rq(42, 'X') === 42);
}

console.log(`\n${ok} ok, ${fail} fail`);
if (fail) { console.log('ROOM-HEADER TEST FAILED'); process.exit(1); }
console.log('ROOM-HEADER TEST OK');
