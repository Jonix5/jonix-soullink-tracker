// Integrations-Test "room-change": Nach einem Raumwechsel (zweites boot()) feuert nur afterRoomChange (Fix 19).
// Prüft, dass die pro-Raum-Teile der Features dort wiederholt werden (Momente 05, "Geschafft!"-Merker 07, Cockpit-Zeile 03,
// Gamedata-Hinweis 18) und Listener/Timer sich nicht verdoppeln (Tastenkürzel 10).
// Aufruf: node tools/tests/room-change.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
setTimeout(() => { console.log("TIMEOUT: test did not finish in 180s"); process.exit(2); }, 180000);
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const __here = path.dirname(fileURLToPath(import.meta.url));
const __harness = process.env.SOULLINK_HARNESS || path.join(__here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(__harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(__here, '..', '/'))('jsdom')); }
const file = process.argv[2] || 'soullink-tracker.html';
const html = fs.readFileSync(file, 'utf8');
let failed = 0, passed = 0;
function ok(cond, label, extra){ if(cond){ passed++; } else { failed++; console.log('  FAIL: ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ago = min => new Date(Date.now() - min*60000).toISOString();

const base = (extra) => Object.assign({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
  links: [ { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 19, caught: true, level: '5' } } ],
  deadLinks: [], team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: [], archive: []
}, extra || {});
const rooms = {
  ROOMAA: base({ integrations: { discordWebhook: '' } }),
  ROOMBB: base({ players: ['Ash', 'Misty'], integrations: { discordWebhook: 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789ABCD' },
    archive: [ { try: 1, won: true, endedAt: ago(600), players: ['Ash','Misty'], links: [], deadLinks: [] } ] }),
};

const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    const table = () => {
      let code = null;
      const q = { eq(col, v){ if(col === 'id') code = v; return q; }, is(){ return q; },
        single: async () => rooms[code] ? ({ data: { state: JSON.parse(JSON.stringify(rooms[code])) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }),
        select(){ return q; } };
      return {
        select(){ return q; },
        update(row){ const u = { eq(col, v){ if(col === 'id') rooms[v] = row.state; return u; }, is(){ return u; }, select: async () => ({ data: [{ id: 'x' }], error: null }) }; return u; },
        upsert: async (row) => { rooms[row.id] = row.state; return { error: null }; },
        insert: async () => ({ error: null }),
      };
    };
    window.supabase = { createClient: () => ({ from: () => table(), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'ROOMAA');
    window.localStorage.setItem('soullinkWho_ROOMAA', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_ROOMAA', '1');
    window.localStorage.setItem('soullinkWho_ROOMBB', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_ROOMBB', '1');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
const G = e => window.__G(e);

try {
  await sleep(100);
  const bs = doc.getElementById('bootScreen'); if (bs) bs.click();
  for (let i = 0; i < 60 && !G('appReady'); i++) await sleep(50);
  await sleep(150);
  ok(G('appReady') && G('roomCode') === 'ROOMAA', 'Raum A gebootet');
  ok(G('aah.seenRoom') === 'ROOMAA', 'HoF-Merker Raum A');

  // Zähler für Hook-Aufrufe
  const counts = { afterBoot: 0, afterRoomChange: 0 };
  G("hook('afterBoot', ()=>{ window.__cnt.afterBoot++; }); hook('afterRoomChange', ()=>{ window.__cnt.afterRoomChange++; });");
  window.__cnt = counts;
  // Momente: künstlich "schon gesehen" setzen, damit der Reset sichtbar wird
  G("mtShowMax = 999;");

  // Raumwechsel wie im Hauptmenü: roomCode setzen, freshState, boot()
  G("roomCode = 'ROOMBB'; localStorage.setItem('soullink_room', 'ROOMBB');");
  await window.boot();
  await sleep(200);
  ok(G('roomCode') === 'ROOMBB' && G('state.players[0]') === 'Ash', 'Raum B geladen', [G('roomCode'), G('state.players')]);
  ok(counts.afterBoot === 0 && counts.afterRoomChange === 1, 'nur afterRoomChange gefeuert', counts);
  ok(G('aah.seenRoom') === 'ROOMBB', '07: HoF-Merker auf Raum B', G('aah.seenRoom'));
  ok(G('aah.seen.size') === 1, '07: bestehender Sieg in Raum B als gesehen gemerkt (keine Alt-HoF)', G('aah.seen.size'));
  ok(G('mtShowMax') === G('MT_PAGE'), '05: Momente-Seitenlänge zurückgesetzt', G('mtShowMax'));
  ok(G('ncSince.room') === 'ROOMBB', '03: "neu seit letztem Besuch" auf Raum B', G('ncSince.room'));
  ok(G('state.integrations') === undefined, 'Alt-Feld integrations (Discord-Webhook) beim Laden entfernt');

  // Partner-Sieg in Raum B wird erkannt (vorher: seenRoom blieb A -> stumm)
  const fresh = { try: 2, won: true, endedAt: new Date().toISOString(), players: ['Ash','Misty'], links: [], deadLinks: [] };
  G('state.archive.push(' + JSON.stringify(fresh) + ')');
  G('aahCheckPartnerWins()');
  await sleep(50);
  ok(G('aah.seen.size') === 2, '07: frischer Partner-Sieg in Raum B erkannt', G('aah.seen.size'));

  // Listener verdoppeln sich nicht: "?" öffnet die Kurzhilfe genau einmal (Feature 10)
  // Die Partner-HoF von eben ist noch offen – unter ihr sind Kürzel bewusst gesperrt (kbBlocked). Erst schließen.
  ok(!!doc.querySelector('#jxModalRoot.jx-modal-open .aah-done'), '07: Partner-"Geschafft!" offen');
  G('aahCloseHof()');
  await sleep(200);
  G('window.__kh = 0; const __origHelp = kbShowHelp; kbShowHelp = function(){ window.__kh++; return true; }; window.__restoreHelp = function(){ kbShowHelp = __origHelp; };');
  if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
  doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }));
  const opens = window.__kh || 0;
  G('window.__restoreHelp()');
  ok(opens === 1, '10: Tastenkürzel nach Raumwechsel genau einmal', opens);

  const errs = errors.filter(e => !/Not implemented|scrollIntoView/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler', errs.slice(0, 3));
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}
console.log(`room-change: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
