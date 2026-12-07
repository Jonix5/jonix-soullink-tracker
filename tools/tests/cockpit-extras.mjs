// Test "cockpit-extras": schlanke Cockpit-Ersatzfunktionen nach dem Entrümpeln (2026-09-28)
//  A) "N neue Ereignisse seit deinem letzten Besuch" (ersetzt Welcome-Back 22): nur Partner-Events, pro Gerät+Raum
//     gemerkt, Klick -> Momente, kein Modal; Nuzlocke/erster Besuch/ohne Spielerwahl: keine Zeile
//  B) "Bilanz kopieren" (ersetzt Share-Karten/Discord 13): kurze Text-Bilanz in die Zwischenablage
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/cockpit-extras.mjs soullink-tracker.html
setTimeout(() => { console.log('TIMEOUT: test did not finish in 120s'); process.exit(2); }, 120000);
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
function ok(cond, label, extra){ if(cond){ passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ago = min => new Date(Date.now() - min * 60000).toISOString();
const clone = o => JSON.parse(JSON.stringify(o));

export const ROOM = () => ({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: true, level: '8' } },
    { id: 'l3', route: 'Route 3', p1: { dex: 21, caught: true, level: '8' }, p2: { dex: 0, caught: false, level: '' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' }, death: { at: ago(60), by: 'p2', cause: 'crit' } } ],
  team: ['l1', null, null, null, null, null], fights: null, cheats: [],
  events: [
    { id:'old1', ts: ago(600), try:2, type:'catch', by:'p2', linkId:'l1', route:'Route 1', side:'p2', dex:19 },
    { id:'old2', ts: ago(590), try:2, type:'encounter', by:'p1', linkId:'l1', route:'Route 1', side:'p1', dex:16 },
    { id:'n1', ts: ago(90), try:2, type:'catch', by:'p2', linkId:'l2', route:'Route 2', side:'p2', dex:13 },
    { id:'n2', ts: ago(60), try:2, type:'death', by:'p2', linkId:'d1', route:'Route 22', dex:{p1:21,p2:29}, death:{ cause:'crit' } },
    { id:'n3', ts: ago(50), try:2, type:'cap', by:'p2', index:3, fight:null, dir:1 },
    { id:'own1', ts: ago(40), try:2, type:'catch', by:'p1', linkId:'l2', route:'Route 2', side:'p1', dex:10 },
    { id:'n5', ts: ago(35), try:2, type:'catch', by:'p2', linkId:'l1', route:'Route 1', side:'p2', dex:19 },
    { id:'u1', ts: ago(34), try:2, type:'undo', by:'p2', of:'n5', undoType:'catch' },
    { id:'n6', ts: ago(33), try:2, type:'cap', by:'p2', index:2, fight:null, dir:-1 },
    { id:'n7', ts: ago(32), try:2, type:'roulette', by:'p2', result:1, text:'x' },
  ],
});
const SEEN = ids => JSON.stringify({ at: Date.now() - 3600000, ids: ids.join(',') });

export async function makeDom(rooms, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const db = { rooms: {} };
  Object.keys(rooms || {}).forEach(k => { db.rooms[k] = clone(rooms[k]); });
  const clip = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (s) => { clip.push(String(s)); } }, configurable: true });
      const tbl = {
        select(){ let id = null; const q = { eq(k, v){ if(k === 'id') id = v; return q; }, single: async () => db.rooms[id] ? ({ data: { state: clone(db.rooms[id]) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; return q; },
        upsert: async (row) => { db.rooms[row.id] = clone(row.state); return { error: null }; },
        update(row){ let id = null; const q = { eq(k, v){ if(k === 'id') id = v; return q; }, is(){ return q; }, select: async () => { db.rooms[id] = clone(row.state); return { data: [{ id }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', opts.room || 'TESTROOM');
      Object.entries(opts.ls || {}).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) {
    try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  const G = e => window.__G(e);
  await sleep(100);
  const bs = window.document.getElementById('bootScreen'); if (bs) bs.click();
  for (let i = 0; i < 80 && !G('appReady'); i++) await sleep(50);
  await sleep(150);
  return { window, doc: window.document, G, errors, db, clip };
}
const jsErrors = errs => errs.filter(e => !/Not implemented|scrollIntoView/.test(e));
const line = d => d.getElementById('ncSinceLine');

// Nur ausführen, wenn direkt gestartet (legacy-rooms.mjs importiert makeDom/ROOM)
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    console.log('[A1] Partner-Events seit dem letzten Besuch');
    {
      const S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1', soullinkNcSeen_TESTROOM: SEEN(['old1', 'old2']) } });
      const { doc, G } = S;
      ok(G('appReady') && G('currentTabId') === 'cockpit', 'Raum gebootet, Cockpit offen');
      // gezählt: n1 (Fang), n2 (Tod), n3 (Orden) – nicht: eigenes Event, rückgängig gemachter Fang, Cap zurück, Strafen-Rad-Altlast
      ok(line(doc) && !line(doc).hidden && /^3 neue Ereignisse$/.test(line(doc).textContent) && doc.getElementById('ncSinceVal').textContent === '3 neue Ereignisse', 'Sync-Karte: "3 neue Ereignisse" (Seit deinem letzten Besuch)', line(doc) && line(doc).textContent);
      ok(!doc.querySelector('#jxModalRoot.jx-modal-open'), 'kein Modal');
      const seen = JSON.parse(S.window.localStorage.getItem('soullinkNcSeen_TESTROOM'));
      ok(seen && seen.ids.split(',').includes('n7') && seen.ids.split(',').includes('n1'), 'Stand sofort als gesehen gemerkt', seen);
      line(doc).click(); await sleep(50);
      ok(G('currentTabId') === 'moments', 'Klick öffnet die Momente', G('currentTabId'));
      ok(line(doc).hidden, 'Zeile danach ausgeblendet');
      // neues Partner-Event, während der Raum sichtbar offen ist: gilt als gesehen, keine Zeile
      G("state.events.push({ id:'live1', ts:new Date().toISOString(), try:2, type:'catch', by:'p2', linkId:'l2', side:'p2', dex:13 }); runHooks('afterLoadState', true);");
      G("nav.showTab('cockpit')"); await sleep(30);
      ok(line(doc).hidden, 'Live-Event im sichtbaren Raum erzeugt keine Zeile');
      ok(JSON.parse(S.window.localStorage.getItem('soullinkNcSeen_TESTROOM')).ids.split(',').includes('live1'), 'Live-Event als gesehen gemerkt');
      // Englisch, ein Ereignis
      G("ncSince.count = 1; applyLanguage('en'); ncRenderSince();");
      ok(line(doc).textContent === '1 new event', 'EN: Einzahl', line(doc).textContent);
      ok(jsErrors(S.errors).length === 0, '[A1] keine JS-Fehler', jsErrors(S.errors).slice(0, 3));
      S.window.close();
    }

    console.log('[A2] Erster Besuch, Nuzlocke, ohne Spielerwahl');
    {
      const S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
      ok(line(S.doc).hidden, 'erster Besuch auf dem Gerät: keine Zeile');
      ok(!!S.window.localStorage.getItem('soullinkNcSeen_TESTROOM'), 'erster Besuch legt den Merker an');
      S.window.close();
      const nz = ROOM(); nz.mode = 'nuzlocke';
      nz.events.forEach(e => { e.by = 'p1'; });
      const S2 = await makeDom({ TESTROOM: nz }, { ls: { soullinkNcSeen_TESTROOM: SEEN([]) } });
      ok(line(S2.doc).hidden, 'Nuzlocke: keine Zeile');
      ok(jsErrors(S2.errors).length === 0, 'Nuzlocke: keine JS-Fehler', jsErrors(S2.errors).slice(0, 3));
      S2.window.close();
      // p2 ohne Spielerwahl: erst nach der Wahl zählen (Partner = p1 hat old2 + own1 geloggt, old2 schon gesehen)
      const S3 = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkNcSeen_TESTROOM: SEEN(['old1', 'old2']) } });
      ok(line(S3.doc).hidden, 'ohne Spielerwahl: keine Zeile');
      ok(JSON.parse(S3.window.localStorage.getItem('soullinkNcSeen_TESTROOM')).ids === 'old1,old2', 'ohne Spielerwahl: Merker unverändert');
      S3.G("setWhoAmI('p2')"); await sleep(30);
      S3.G("nav.showTab('cockpit')"); await sleep(30);
      ok(!line(S3.doc).hidden && /^1 neues Ereignis/.test(line(S3.doc).textContent), 'nach Wahl p2: 1 neues Ereignis (eigener Fang von p1)', line(S3.doc).textContent);
      ok(jsErrors(S3.errors).length === 0, '[A2] keine JS-Fehler', jsErrors(S3.errors).slice(0, 3));
      S3.window.close();
    }

    console.log('[B] "Bilanz kopieren"');
    {
      const S = await makeDom({ TESTROOM: ROOM() }, { ls: { soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1' } });
      const { doc, G, clip } = S;
      const btn = doc.getElementById('ncActSummary');
      ok(btn && doc.querySelector('#uiPageAct #ncActSummary'), 'Knopf im Seitenkopf des Cockpits');
      btn.click(); await sleep(60);
      const txt = clip[clip.length - 1] || '';
      const lines = txt.split('\n');
      ok(lines.length === 5, 'fünf Zeilen', lines);
      ok(/^Soullink · .*FeuerRot.* · Jonix & Maze$/.test(lines[0]), 'Kopfzeile: Modus, Spiel, Spieler', lines[0]);
      ok(lines[1] === 'Versuch #2', 'Versuch', lines[1]);
      ok(lines[2] === 'Links: 2 aktiv · 1 tot', 'Links aktiv/tot (offene zählen nicht)', lines[2]);
      ok(/^Level-Cap: Lv\. \d+ \(.+\)$/.test(lines[3]), 'Level-Cap mit Kampf', lines[3]);
      ok(/^Orden & Kämpfe: 3\/\d+ geschafft$/.test(lines[4]), 'Orden-Fortschritt', lines[4]);
      ok([...doc.querySelectorAll('.jx-toast')].some(el => /Bilanz in die Zwischenablage kopiert/.test(el.textContent)), 'Toast "kopiert"');
      G("applyLanguage('en')");
      const en = G('ncSummaryText()').split('\n');
      ok(en[1] === 'Attempt #2' && en[2] === 'Links: 2 alive · 1 dead', 'EN-Text', en);
      G("state.mode = 'nuzlocke'");
      ok(/^Nuzlocke · .* · Jonix$/.test(G('ncSummaryText()').split('\n')[0]), 'Nuzlocke: nur ein Spieler');
      ok(jsErrors(S.errors).length === 0, '[B] keine JS-Fehler', jsErrors(S.errors).slice(0, 3));
      S.window.close();
    }
  } catch (e) {
    failed++; console.log('  FAIL Ausnahme ' + (e.stack || e));
  }
  console.log(`COCKPIT-EXTRAS: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
