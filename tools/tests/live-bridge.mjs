// Feature-Test 12 "live-bridge": jsdom-Boot wie tools/smoke.mjs mit GEMOCKTEM fetch (Bridge v2 auf 127.0.0.1:7777).
// Prüft: LIVE-Tab/Header-Punkt, Status-Poll, Encounter-Event -> GBA-Dialog -> "Eintragen" -> Link mit routeKey + dex,
// Fang, Überschreiben-Rückfrage, Dedupe über Event-IDs, Auto-Modus, Geschenk, Zielspieler, Bridge-Neustart (bootId),
// Bridge offline, Sprachwechsel, Gen-3-Artindex -> National-Dex, Nuzlocke (immer p1) + alter Raum, Overlay-Modus.
// Aufruf: node tools/tests/live-bridge.mjs soullink-tracker.html
// jsdom wird aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner geladen (SOULLINK_HARNESS).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: feature test did not finish in 180s'); process.exit(2); }, 180000);
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); }

const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');
const errors = [];
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const wait = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 8000){ const t0 = Date.now(); while(Date.now() - t0 < ms){ try{ if(fn()) return true; }catch(e){} await wait(20); } return false; }

// Mock-Bridge: gleiche Antworten wie bridge/relay.js
function makeBridge(){
  const b = { up: true, bootId: 'bootA', lua: true, events: [], calls: [], nextId: 1 };
  b.push = (ev) => { const e = Object.assign({ id: b.nextId++, ts: Date.now() }, ev); b.events.push(e); return e; };
  b.restart = (bootId) => { b.bootId = bootId; b.events = []; b.nextId = 1; };
  b.fetch = async (url) => {
    // Relative Daten-Dateien anderer Features (z. B. data/encounters/*.json aus Feature 24) sind keine Bridge-Aufrufe
    if(/^data\//.test(String(url))) return { ok: false, status: 404, json: async () => ({}) };
    b.calls.push(String(url));
    if(!b.up) throw new TypeError('Failed to fetch');
    const u = new URL(String(url));
    if(u.origin !== 'http://127.0.0.1:7777') throw new TypeError('unexpected host ' + u.origin);
    let data;
    const lastId = b.nextId - 1;
    if(u.pathname === '/status') data = { ok: true, version: '2.0.0', bootId: b.bootId, eventsTotal: b.events.length, lastId, lastEventAt: b.events.length ? b.events[b.events.length - 1].ts : null, luaConnected: b.lua, serverTime: Date.now() };
    else if(u.pathname === '/events'){ const since = parseInt(u.searchParams.get('since'), 10) || 0; const reset = since > lastId; data = { events: b.events.filter(e => e.id > (reset ? 0 : since)), serverTime: Date.now(), bootId: b.bootId, lastId, reset }; }
    else return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(data)) };
  };
  return b;
}

async function makeApp(sample, opts = {}){
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const bridge = makeBridge();
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''), runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){} }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      window.fetch = bridge.fetch;
      let stored = JSON.parse(JSON.stringify(sample));
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }) }; } }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
        upsert: async (row) => { stored = JSON.parse(JSON.stringify(row.state)); return { error: null }; },
        insert: async () => ({ error: null }),
      };
      window.__stored = () => stored;
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      Object.entries(opts.ls || {}).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__t = { get state(){ return state; }, get live(){ return live; } };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  // Die Boot-Animation würde nach ~5 s selbst noch einmal boot() aufrufen (zweiter Boot mitten im Test ->
  // Cockpit-Tab, neue Timer). Der Test bootet selbst, deshalb wird der Abschluss der Animation stillgelegt.
  if(typeof window.afterBootSequence === 'function') window.afterBootSequence = () => {};
  await wait(300);
  return { window, doc: window.document, bridge };
}
const modal = (doc) => doc.querySelector('#jxModalRoot.jx-modal-open .jx-modal');
// Tipp-Effekt überspringen (Klick in die Box = "A drücken"), dann den vollständigen Text liefern
const modalText = (doc) => { const m = modal(doc); if(!m) return ''; if(!m.classList.contains('jx-modal-typed')) m.click(); return m.textContent; };
function clickModalBtn(doc, label){ const b = [...doc.querySelectorAll('#jxModalRoot .jx-modal-btns button')].find(x => x.textContent.trim() === label); if(b) b.click(); return !!b; }
const cards = (w) => JSON.parse(w.localStorage.getItem('soullinkLiveLog') || '[]');

const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};

try {
  // ===================== Soullink-Raum, Auto-Tracking an, Gerät = Spieler 1 =====================
  const { window: w, doc, bridge } = await makeApp(sample, { ls: { soullinkLive: '1', soullinkWho_TESTROOM: 'p1' } });
  await w.boot(); await wait(80);
  w.liveStop(true);   // Timer anhalten, der Test treibt die Polls selbst (deterministisch)
  const st = () => w.__t.state;

  console.log('[1] Tab, Panel, Header-Punkt, Status');
  const tab = doc.querySelector('.tab[data-tab="live"]');
  check('Tab "live" mit data-group="connect"', tab && tab.dataset.group === 'connect' && tab.textContent.trim() === 'Live');
  check('Panel #panel-live vorhanden', !!doc.getElementById('panel-live'));
  check('Status wurde beim Boot abgefragt (fetch /status)', bridge.calls.some(c => c.endsWith('/status')), bridge.calls);
  await w.livePollStatus();
  const dot = doc.getElementById('lvDot');
  check('LIVE-Pille in der Kopfzeile, grün (Bridge+Lua)', dot && dot.closest('#uiTopbar') && !dot.hidden && dot.classList.contains('lv-dot-on'), dot && dot.className);
  bridge.lua = false; await w.livePollStatus();
  check('Lua ohne Signal -> Punkt gelb (idle)', dot.classList.contains('lv-dot-idle'));
  bridge.lua = true; await w.livePollStatus();
  dot.click(); await wait(30);
  check('Klick auf LIVE-Punkt öffnet den LIVE-Tab', doc.getElementById('panel-live').classList.contains('active') && tab.classList.contains('active'));
  check('Status-Karte: Bridge verbunden (v2.0.0)', doc.getElementById('lvTxtBridge').textContent.includes('verbunden (v2.0.0)'), doc.getElementById('lvTxtBridge').textContent);
  check('Status-Karte: Lua aktiv, LEDs grün', doc.getElementById('lvTxtLua').textContent === 'aktiv' && doc.getElementById('lvLedBridge').classList.contains('lv-on'));
  check('Schalter Auto-Tracking an', doc.getElementById('lvEnable').checked === true);
  const segBtns = [...doc.querySelectorAll('#lvTargetSeg [data-lv-target]')];
  check('Zielspieler-Auswahl: Ich (Jonix) | Jonix | Maze, "Ich" aktiv', segBtns.length === 3 && segBtns[0].textContent === 'Ich (Jonix)' && segBtns[0].classList.contains('lv-seg-on'), segBtns.map(b => b.textContent));
  check('Anleitung mit 3 Schritten', doc.querySelectorAll('#lvHowCard .lv-steps li').length === 3);
  check('leere Vorschlagsliste zeigt Hinweis', doc.querySelector('#lvFeed .lv-empty') !== null);

  console.log('[2] Gen-3-Artindex -> National-Dex');
  check('#1..251 unverändert', w.liveDexFromG3(25) === 25 && w.liveDexFromG3(251) === 251);
  check('intern 277 Treecko -> 252, 355 Mawile -> 303, 411 Chimecho -> 358', w.liveDexFromG3(277) === 252 && w.liveDexFromG3(355) === 303 && w.liveDexFromG3(411) === 358);
  check('Unown-Platzhalter 252-276 / >411 -> 0', w.liveDexFromG3(260) === 0 && w.liveDexFromG3(412) === 0 && w.liveDexFromG3(0) === 0);
  const all = []; for(let i = 277; i <= 411; i++) all.push(w.liveDexFromG3(i));
  check('alle 135 Hoenn-Indizes auflösbar und eindeutig (252..386)', all.every(x => x >= 252 && x <= 386) && new Set(all).size === 135);

  console.log('[3] Encounter-Event -> GBA-Dialog -> Eintragen');
  bridge.push({ type: 'encounter', species: 355, mapBank: 3, mapNumber: 21, level: 7, flags: 4 });
  const added = await w.livePollEvents();
  check('Poll holt 1 neues Event', added === 1);
  const mawile = w.nameForDex(303).toLocaleUpperCase('de');
  check('Dialog erscheint', await waitFor(() => modal(doc)), modalText(doc));
  await waitFor(() => modalText(doc).includes('Jonix'));
  const txt = modalText(doc);
  check('Dialog: "Ein wildes ' + mawile + ' (#303) erscheint!"', txt.includes('Ein wildes ' + mawile + ' (#303) erscheint!'), txt);
  check('Dialog: Ort Route 3 (Map 3-21), Lv. 7, "Eintragen für Jonix?"', txt.includes('Ort: Route 3 (Map 3-21)') && txt.includes('Lv. 7') && txt.includes('Eintragen für Jonix?'), txt);
  check('Dialog-Knöpfe Ignorieren / Eintragen', [...doc.querySelectorAll('#jxModalRoot .jx-modal-btns button')].map(b => b.textContent).join('|') === 'Ignorieren|Eintragen');
  check('Karte in der Liste ist offen', doc.querySelector('#lvFeed .lv-item.lv-pending') !== null);
  const evCount = st().events.length;
  clickModalBtn(doc, 'Eintragen');
  const okLink = await waitFor(() => st().links.some(l => l.routeKey === '3-21'));
  const l3 = st().links.find(l => l.routeKey === '3-21');
  check('neuer Link mit routeKey "3-21" und Route "Route 3"', okLink && l3.route === 'Route 3', l3);
  check('dex 303 auf Spieler 1, Level "7", nicht gefangen, p2 leer', l3 && l3.p1.dex === 303 && l3.p1.level === '7' && l3.p1.caught === false && !l3.p2.dex, l3);
  const encEv = st().events.slice(evCount).find(e => e.type === 'encounter');
  check('logEvent("encounter") mit linkId/side/dex/src', encEv && encEv.linkId === l3.id && encEv.side === 'p1' && encEv.dex === 303 && encEv.src === 'live', encEv);
  await waitFor(() => cards(w)[0] && cards(w)[0].st === 'accepted');
  check('Karte -> EINGETRAGEN', cards(w)[0].st === 'accepted' && doc.querySelector('#lvFeed .lv-item .status-pill.status-ok')?.textContent === 'EINGETRAGEN');
  check('Toast bestätigt', [...doc.querySelectorAll('.jx-toast')].some(t => t.textContent.includes('LIVE:') && t.textContent.includes('Route 3')));
  check('Link wird in der Links-Tabelle gerendert', !!doc.querySelector('#linksBody .lrow[data-link-id="' + l3.id + '"]'));
  await waitFor(() => (w.__stored().links || []).some(l => l.routeKey === '3-21'), 1500);
  check('gespeichert (Supabase-Stub hat den Link)', (w.__stored().links || []).some(l => l.routeKey === '3-21' && l.p1.dex === 303));

  console.log('[4] Fang-Event -> gefangen');
  bridge.push({ type: 'caught', species: 355, mapBank: 3, mapNumber: 21 });
  await w.livePollEvents();
  check('Fang-Dialog', await waitFor(() => modalText(doc).includes('wurde gefangen')), modalText(doc));
  clickModalBtn(doc, 'Als gefangen');
  check('p1.caught = true', await waitFor(() => st().links.find(l => l.routeKey === '3-21').p1.caught === true));
  check('logEvent("catch")', st().events.some(e => e.type === 'catch' && e.dex === 303 && e.src === 'live'));

  console.log('[5] Bestehender Link (Name-Match "Viridian Forest") -> Überschreiben-Rückfrage, Ignorieren');
  bridge.push({ type: 'encounter', species: 10, mapBank: 1, mapNumber: 0 });
  await w.livePollEvents();
  check('Dialog warnt vor Überschreiben', await waitFor(() => modalText(doc).includes('überschreiben')), modalText(doc));
  check('Knopf "Überschreiben" (danger)', !!doc.querySelector('#jxModalRoot .jx-modal-btns .btn-danger'));
  // Enter = Standardknopf; beim Überschreiben muss das "Ignorieren" sein
  modalText(doc);
  modal(doc).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await waitFor(() => !modal(doc));
  await waitFor(() => cards(w)[0].st === 'ignored');
  check('Enter beim Überschreiben = Ignorieren: Karte -> IGNORIERT, Link unverändert', cards(w)[0].st === 'ignored' && st().links.find(l => l.id === 'l3').p1.dex === 25);
  check('Link l3 bekam keinen routeKey (ignoriert)', !st().links.find(l => l.id === 'l3').routeKey);

  console.log('[6] Dedupe über Event-IDs');
  const before = cards(w).length;
  w.localStorage.setItem('soullinkLiveLastId', '0');   // als hätte ein anderer Tab die ID zurückgesetzt
  const dup = await w.livePollEvents();
  check('gleiche Events werden nicht doppelt übernommen', dup === 0 && cards(w).length === before, { dup, before, now: cards(w).length });
  check('lastId wieder auf Stand', w.localStorage.getItem('soullinkLiveLastId') === String(bridge.nextId - 1));

  console.log('[7] Auto-Modus + Geschenk');
  doc.getElementById('lvAuto').click();
  check('Einstellung "automatisch" gespeichert', w.localStorage.getItem('soullinkLiveAuto') === '1');
  // Menki #56: keine Linie, die Jonix schon hat (Taubsi wäre seit der Dupes-Clause ein Reroll, siehe [17])
  bridge.push({ type: 'encounter', species: 56, mapBank: 3, mapNumber: 22, level: 5 });
  await w.livePollEvents();
  check('Auto: Link Route 4 ohne Dialog', await waitFor(() => st().links.some(l => l.routeKey === '3-22' && l.p1.dex === 56)) && !modal(doc));
  await waitFor(() => cards(w)[0].st === 'auto');
  check('Karte -> AUTO', cards(w)[0].st === 'auto');
  bridge.push({ type: 'static', species: 133, mapBank: 4, mapNumber: 3 });
  await w.livePollEvents();
  const giftName = 'Geschenk: ' + w.nameForDex(133);
  // Geschenke werden auch im Auto-Modus NIE ohne Nachfrage eingetragen (Box-Tausch-Fehlalarme)
  check('Auto + Geschenk: Dialog trotzdem', await waitFor(() => modalText(doc).includes('Geschenk')), modalText(doc));
  check('Geschenk vor Bestätigung noch nicht eingetragen', !st().links.some(l => l.route === giftName));
  clickModalBtn(doc, 'Eintragen');
  check('Geschenk-Link "' + giftName + '" gefangen', await waitFor(() => st().links.some(l => l.route === giftName && l.p1.dex === 133 && l.p1.caught === true)), st().links.map(l => l.route));
  await waitFor(() => cards(w)[0].st !== 'pending');
  check('bestätigtes Geschenk im Auto-Modus -> EINGETRAGEN (nicht AUTO)', cards(w)[0].st === 'accepted', cards(w)[0].st);
  bridge.push({ type: 'static', species: 133, mapBank: 4, mapNumber: 3 });
  await w.livePollEvents();
  await waitFor(() => cards(w)[0].st !== 'pending');
  check('zweites gleiches Geschenk -> SCHON DA, kein zweiter Link', cards(w)[0].st === 'dupe' && st().links.filter(l => l.route === giftName).length === 1);
  // Box-Tausch: Art (oder Entwicklungsreihe) steht auf der Zielseite schon in einem Link / im Friedhof
  const linksBefore = st().links.length;
  for(const [sp, why] of [[16, 'Taubsi auf Route 1'], [18, 'Tauboss = Reihe von Taubsi'], [21, 'Habitak im Friedhof']]){
    bridge.push({ type: 'static', species: sp, mapBank: 3, mapNumber: 5 });
    await w.livePollEvents();
    await waitFor(() => cards(w)[0].st !== 'pending');
    check('Geschenk-Event für bekanntes Mon (' + why + ') -> SCHON DA, kein Dialog', cards(w)[0].st === 'dupe' && !modal(doc), cards(w)[0].st);
  }
  check('Box-Tausch legt keine Links an', st().links.length === linksBefore);
  bridge.push({ type: 'encounter', species: 19, mapBank: 3, mapNumber: 41 });
  await w.livePollEvents();
  check('Auto + Route im Friedhof (Route 22) fragt trotzdem nach', await waitFor(() => modalText(doc).includes('Friedhof')), modalText(doc));
  clickModalBtn(doc, 'Ignorieren');
  await waitFor(() => cards(w)[0].st === 'ignored');
  doc.getElementById('lvAuto').click();

  console.log('[8] Zielspieler Spieler 2');
  doc.querySelector('#lvTargetSeg [data-lv-target="p2"]').click();
  check('Ziel p2 gespeichert + aktiv', w.localStorage.getItem('soullinkLiveTarget') === 'p2' && doc.querySelector('#lvTargetSeg [data-lv-target="p2"]').classList.contains('lv-seg-on'));
  bridge.push({ type: 'encounter', species: 19, mapBank: 3, mapNumber: 19 });
  await w.livePollEvents();
  await waitFor(() => cards(w)[0].st !== 'pending');
  check('Route 1 hat für Maze schon #19 -> SCHON DA, ohne Dialog', cards(w)[0].st === 'dupe' && !modal(doc));
  bridge.push({ type: 'caught', species: 13, mapBank: 3, mapNumber: 20 });
  await w.livePollEvents();
  check('Fang-Dialog nennt Maze', await waitFor(() => modalText(doc).includes('Maze')), modalText(doc));
  clickModalBtn(doc, 'Als gefangen');
  check('Route 2: p2 (Hornliu #13) gefangen, routeKey nachgetragen', await waitFor(() => { const l = st().links.find(x => x.id === 'l2'); return l.p2.caught === true && l.routeKey === '3-20'; }));
  doc.querySelector('#lvTargetSeg [data-lv-target="me"]').click();

  console.log('[9] Dialog weggeklickt -> Vorschlag bleibt offen, Knopf in der Liste');
  bridge.push({ type: 'encounter', species: 41, mapBank: 1, mapNumber: 1 });
  await w.livePollEvents();
  await waitFor(() => modal(doc));
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await waitFor(() => cards(w)[0].df === 1);
  check('Escape: Karte offen + zurückgestellt', cards(w)[0].st === 'pending' && cards(w)[0].df === 1 && !modal(doc));
  const accBtn = doc.querySelector('#lvFeed .lv-item.lv-pending [data-lv-act="accept"]');
  check('Karte hat Eintragen-Knopf', !!accBtn);
  accBtn.click();
  check('Knopf -> Dialog erneut', await waitFor(() => modal(doc)));
  clickModalBtn(doc, 'Eintragen');
  check('Mondberg-Link angelegt (routeKey 1-1, dex 41, Gebietsname aus route-db)', await waitFor(() => st().links.some(l => l.routeKey === '1-1' && l.p1.dex === 41 && l.route === 'Mondberg')));

  console.log('[10] Bridge-Neustart (neue bootId) und Bridge offline');
  bridge.restart('bootB');
  bridge.push({ type: 'encounter', species: 74, mapBank: 1, mapNumber: 2 });
  await w.livePollEvents();
  check('Event der neuen Instanz (id 1) wird erkannt', await waitFor(() => modal(doc)) && cards(w)[0].k === 'bootB:1');
  clickModalBtn(doc, 'Ignorieren');
  await waitFor(() => cards(w)[0].st === 'ignored');
  check('bootId gespeichert', w.localStorage.getItem('soullinkLiveBoot') === 'bootB' && w.localStorage.getItem('soullinkLiveLastId') === '1');
  bridge.up = false;
  await w.livePollStatus();
  check('offline: Punkt rot, Text "nicht erreichbar"', dot.classList.contains('lv-dot-down') && doc.getElementById('lvTxtBridge').textContent.includes('nicht erreichbar'));
  const callsBefore = bridge.calls.length;
  check('offline: Events-Poll fragt nicht', (await w.livePollEvents()) === 0 && bridge.calls.length === callsBefore);
  // Backoff: nach 3 Fehlschlägen alle 10 s, danach bleibt das Intervall stabil (gemerkt in live.statusMs,
  // nicht am Timer-Handle – das ist im Browser eine Zahl)
  const L = w.__t.live;
  L.statusTimer = w.setInterval(() => {}, 3000); L.statusMs = 3000; L.fails = 0;
  await w.livePollStatus(); await w.livePollStatus(); await w.livePollStatus();
  const tid = L.statusTimer;
  check('Backoff: nach 3 Fehlschlägen statusMs = 10000', L.statusMs === 10000, L.statusMs);
  await w.livePollStatus();
  check('Backoff: Intervall wird nicht bei jedem Poll neu angelegt', L.statusTimer === tid);
  bridge.up = true; await w.livePollStatus();
  check('Bridge wieder da: zurück auf 3000 ms', L.statusMs === 3000, L.statusMs);
  w.liveStop(true);

  console.log('[10b] Überschreiben eines gefangenen Mons: uncatch, kein zweites encounter');
  const evBefore = st().events.length;
  bridge.push({ type: 'encounter', species: 10, mapBank: 1, mapNumber: 0 });
  await w.livePollEvents();
  check('Überschreiben-Dialog', await waitFor(() => modalText(doc).includes('überschreiben')), modalText(doc));
  clickModalBtn(doc, 'Überschreiben');
  check('Vertania-Wald p1 -> #10, nicht gefangen, routeKey 1-0', await waitFor(() => { const l = st().links.find(x => x.id === 'l3'); return l.p1.dex === 10 && l.p1.caught === false && l.routeKey === '1-0'; }));
  const newEv = st().events.slice(evBefore).filter(e => e.linkId === 'l3');
  check('logEvent uncatch fürs alte Mon (#25)', newEv.some(e => e.type === 'uncatch' && e.dex === 25 && e.side === 'p1'), newEv.map(e => e.type));
  check('kein zweites encounter, stattdessen live_replace (from 25, replaced)', !newEv.some(e => e.type === 'encounter') && newEv.some(e => e.type === 'live_replace' && e.from === 25 && e.replaced === true), newEv.map(e => e.type));
  await waitFor(() => cards(w)[0].st !== 'pending');
  check('bestätigtes Überschreiben -> EINGETRAGEN', cards(w)[0].st === 'accepted');

  console.log('[10c] Offene Karte aus einem anderen Raum');
  const foreign = { k: 'bootX:9', id: 9, type: 'encounter', sp: 41, dex: 41, ts: Date.now(), rx: Date.now(), st: 'pending', room: 'OTHERROOM', bank: 3, num: 26 };
  w.localStorage.setItem('soullinkLiveLog', JSON.stringify([foreign].concat(cards(w))));
  w.liveRenderFeed();
  const fItem = doc.querySelector('#lvFeed [data-lv-key="bootX:9"]');
  check('fremde Karte: keine Eintragen/Ignorieren-Knöpfe, Status OFFEN', fItem && !fItem.querySelector('[data-lv-act]') && fItem.querySelector('.status-pill')?.textContent === 'OFFEN');
  await w.liveHandle(foreign, true);
  check('fremde Karte wird nicht in den aktuellen Raum geschrieben', !modal(doc) && !st().links.some(l => l.routeKey === '3-26'));

  console.log('[11] Sprachwechsel');
  w.applyLanguage('en'); await wait(30);
  check('Panel englisch (LIVE TRACKING, HOW IT WORKS)', doc.querySelector('#lvStatusCard .lv-title span').textContent === 'LIVE TRACKING' && doc.querySelector('#lvHowCard .lv-title span').textContent === 'HOW IT WORKS');
  check('Status englisch', doc.getElementById('lvTxtBridge').textContent.includes('connected'), [doc.getElementById('lvTxtBridge').textContent, doc.getElementById('panel-live').classList.contains('active'), doc.querySelector('.tab.active')?.dataset.tab, [...doc.querySelectorAll('.panel.active')].map(p=>p.id)]);
  check('Karten englisch (ADDED/IGNORED)', [...doc.querySelectorAll('#lvFeed .status-pill')].some(p => p.textContent === 'IGNORED'));
  bridge.push({ type: 'encounter', species: 27, mapBank: 3, mapNumber: 25 });
  await w.livePollEvents();
  check('Dialog englisch', await waitFor(() => modalText(doc).includes('A wild') && modalText(doc).includes('Add it for')), modalText(doc));
  clickModalBtn(doc, 'Add');
  check('englischer Routenname beim Anlegen (Route 7)', await waitFor(() => st().links.some(l => l.routeKey === '3-25' && l.route === 'Route 7')));
  w.applyLanguage('de'); await wait(30);

  console.log('[11b] DS-Events (Gen 4/5): National-Dex, Ort über routeKey / Ortsname');
  check('liveDexNational: 280 bleibt 280, 0/9999 ungültig', w.liveDexNational(280) === 280 && w.liveDexNational(0) === 0 && w.liveDexNational(9999) === 0);
  bridge.push({ type: 'encounter', gen: 4, game: 'platinum', gameCode: 'CPUD', lang: 'DE', species: 280, dex: 280, pid: 1, level: 5,
    zoneId: 342, mapId: 342, routeKey: 'route-201', location: 'Route 201', locationDe: 'Route 201' });
  await w.livePollEvents();
  const ralts = w.nameForDex(280).toLocaleUpperCase('de');
  check('Gen-4-Dialog: Art NICHT über Gen-3-Index umgerechnet (#280 ' + ralts + '), Ort Route 201 (route-201)', await waitFor(() => modalText(doc).includes('(#280)') && modalText(doc).includes('Route 201 (Map route-201)')), modalText(doc));
  clickModalBtn(doc, 'Eintragen');
  check('Link mit routeKey "route-201", Route "Route 201", dex 280', await waitFor(() => st().links.some(l => l.routeKey === 'route-201' && l.route === 'Route 201' && l.p1.dex === 280)), st().links.map(l => [l.route, l.routeKey, l.p1.dex, l.p2.dex]));
  bridge.push({ type: 'caught', gen: 4, game: 'platinum', species: 280, dex: 280, zoneId: 342, routeKey: 'route-201', location: 'Route 201', locationDe: 'Route 201' });
  await w.livePollEvents();
  check('Gen-4-Fang-Dialog', await waitFor(() => modalText(doc).includes('wurde gefangen')), modalText(doc));
  clickModalBtn(doc, 'Als gefangen');
  check('Gen-4-Fang: p1.caught = true auf route-201', await waitFor(() => st().links.find(l => l.routeKey === 'route-201').p1.caught === true));
  bridge.push({ type: 'encounter', gen: 5, game: 'bw', species: 504, dex: 504, zoneId: 7777, location: 'Zone X', locationDe: 'Zone X' });
  await w.livePollEvents();
  check('DS-Ort ohne routeKey: Dialog mit Ortsname', await waitFor(() => modalText(doc).includes('Zone X (Map zone-7777)')), modalText(doc));
  clickModalBtn(doc, 'Eintragen');
  check('… neuer Link "Zone X" ohne routeKey (kein "zone-…" im Raum)', await waitFor(() => st().links.some(l => l.route === 'Zone X' && l.p1.dex === 504 && !l.routeKey)), st().links.map(l => [l.route, l.routeKey]));

  console.log('[12] Ausschalten');
  doc.getElementById('lvEnable').click(); await wait(20);
  check('aus: Pille grau (lv-dot-off, bleibt sichtbar), Status "aus", localStorage 0', dot.classList.contains('lv-dot-off') && !dot.hidden && doc.getElementById('lvTxtBridge').textContent === 'aus' && w.localStorage.getItem('soullinkLive') === '0');
  check('aus: keine Timer', w.__t.live.statusTimer === null && w.__t.live.eventsTimer === null);
  check('state enthält keine LIVE-Felder (alles gerätespezifisch)', !('live' in st()) && !Object.keys(st()).some(k => /^live/i.test(k)));

  // ===================== Nuzlocke-Raum (alt, ohne neue Felder), Einstellung "p2" =====================
  console.log('[13] Nuzlocke + alter Raum');
  const nuz = { mode: 'nuzlocke', players: ['Solo', ''], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
    links: [ { id: 'n1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 0, caught: false, level: '' } } ], deadLinks: [], team: [null,null,null,null,null,null], fights: null, cheats: [] };
  const app2 = await makeApp(nuz, { ls: { soullinkLive: '1', soullinkLiveTarget: 'p2' } });
  await app2.window.boot(); await wait(80); app2.window.liveStop(true);
  app2.window.nav.showTab('live'); await wait(20);
  check('Nuzlocke: Zielauswahl nur Spieler 1 + Hinweis', app2.doc.querySelectorAll('#lvTargetSeg [data-lv-target]').length === 1 && app2.doc.getElementById('lvTargetHint').textContent.includes('Nuzlocke'));
  app2.bridge.push({ type: 'encounter', species: 21, mapBank: 3, mapNumber: 20 });
  await app2.window.livePollStatus(); await app2.window.livePollEvents();
  check('Nuzlocke-Dialog nennt Solo', await waitFor(() => modalText(app2.doc).includes('Solo')), modalText(app2.doc));
  clickModalBtn(app2.doc, 'Eintragen');
  check('Nuzlocke: immer p1, p2 bleibt leer', await waitFor(() => app2.window.__t.state.links.some(l => l.routeKey === '3-20' && l.p1.dex === 21 && !l.p2.dex)));

  // ===================== Starter: beide Spieler teilen sich EINEN Link =====================
  console.log('[16] Starter-Link');
  const fresh = { mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
    links: [], deadLinks: [], team: [null,null,null,null,null,null], fights: null, cheats: [] };
  const app5 = await makeApp(fresh, { ls: { soullinkLive: '1', soullinkWho_TESTROOM: 'p1' } });
  const w5 = app5.window, d5 = app5.doc, st5 = () => w5.__t.state;
  await w5.boot(); await wait(80); w5.liveStop(true); await w5.livePollStatus();
  app5.bridge.push({ type: 'static', species: 1, mapBank: 4, mapNumber: 3, level: 5 });
  await w5.livePollEvents();
  check('erstes Team-Mitglied -> Dialog "Als Starter eintragen"', await waitFor(() => modalText(d5).includes('Als Starter eintragen')), modalText(d5));
  clickModalBtn(d5, 'Eintragen');
  check('Link "Starter" (p1 Bisasam, gefangen, ohne routeKey)', await waitFor(() => st5().links.some(l => l.route === 'Starter' && l.p1.dex === 1 && l.p1.caught && !l.routeKey)), st5().links.map(l => [l.route, l.p1.dex, l.p2.dex]));
  // Maze trägt seinen Starter ein (hier: dasselbe Gerät mit Ziel Spieler 2 = wie Maze' Tracker nach dem Nachladen)
  w5.localStorage.setItem('soullinkLiveTarget', 'p2');
  app5.bridge.push({ type: 'static', species: 4, mapBank: 4, mapNumber: 3, level: 5 });
  await w5.livePollEvents();
  check('Partner-Starter -> Dialog nennt Maze + Link "Starter"', await waitFor(() => { const t = modalText(d5); return t.includes('Maze') && t.includes('Starter'); }), modalText(d5));
  clickModalBtn(d5, 'Eintragen');
  check('… in DENSELBEN Link (Bisasam + Glumanda), kein zweiter Link', await waitFor(() => st5().links.length === 1 && st5().links[0].p2.dex === 4 && st5().links[0].p2.caught), st5().links.map(l => [l.route, l.p1.dex, l.p2.dex]));
  check('… Event "encounter" mit starter:true', (st5().events || []).some(e => e.type === 'encounter' && e.starter && e.side === 'p2'));
  // Script neu geladen -> derselbe Starter kommt noch einmal: SCHON DA
  app5.bridge.push({ type: 'static', species: 4, mapBank: 4, mapNumber: 3 });
  await w5.livePollEvents();
  await waitFor(() => cards(w5)[0].st !== 'pending');
  check('gleicher Starter noch einmal -> SCHON DA, kein Dialog', cards(w5)[0].st === 'dupe' && !modal(d5) && st5().links.length === 1);
  // DS: Starter-Event trägt einen Ort (route-201) – der Starter-Link bekommt ihn NICHT, Route 201 bleibt ein eigener Link
  w5.localStorage.setItem('soullinkLiveTarget', 'p1');
  app5.bridge.push({ type: 'encounter', gen: 4, game: 'platinum', species: 396, dex: 396, zoneId: 342, routeKey: 'route-201', location: 'Route 201', locationDe: 'Route 201' });
  await w5.livePollEvents();
  await waitFor(() => modal(d5));
  clickModalBtn(d5, 'Eintragen');
  check('erste Wildbegegnung danach -> eigener Link (Starter unberührt)', await waitFor(() => st5().links.length === 2 && st5().links[0].route === 'Starter' && st5().links[0].p1.dex === 1), st5().links.map(l => [l.route, l.p1.dex]));

  // Partner mit älterer Version: sein Starter steht als "Geschenk: Glumanda" im Raum
  const old = JSON.parse(JSON.stringify(fresh));
  old.links = [ { id: 'g1', route: 'Geschenk: Glumanda', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 4, caught: true, level: '5' } } ];
  const app6 = await makeApp(old, { ls: { soullinkLive: '1', soullinkWho_TESTROOM: 'p1' } });
  const w6 = app6.window, d6 = app6.doc;
  await w6.boot(); await wait(80); w6.liveStop(true); await w6.livePollStatus();
  app6.bridge.push({ type: 'static', species: 7, mapBank: 4, mapNumber: 3, level: 5 });
  await w6.livePollEvents();
  await waitFor(() => modal(d6));
  clickModalBtn(d6, 'Eintragen');
  check('alter Geschenk-Link des Partners wird zum gemeinsamen "Starter"-Link', await waitFor(() => { const ls = w6.__t.state.links; return ls.length === 1 && ls[0].id === 'g1' && ls[0].route === 'Starter' && ls[0].p1.dex === 7 && ls[0].p2.dex === 4; }), w6.__t.state.links);

  // ===================== Dupes-Clause: Reroll statt Eintragen =====================
  console.log('[17] Dupes-Clause / Reroll');
  const app7 = await makeApp(sample, { ls: { soullinkLive: '1', soullinkWho_TESTROOM: 'p1', soullinkLiveAuto: '1' } });
  const w7 = app7.window, d7 = app7.doc, st7 = () => w7.__t.state;
  await w7.boot(); await wait(80); w7.liveStop(true); await w7.livePollStatus();
  const nLinks = st7().links.length;
  // Jonix hat Taubsi (Route 1, gefangen) -> Tauboga auf Route 4 ist ein Dupe
  app7.bridge.push({ type: 'encounter', species: 17, mapBank: 3, mapNumber: 22, level: 9 });
  await w7.livePollEvents();
  await waitFor(() => cards(w7)[0].st !== 'pending');
  check('Auto: Dupe (Taubsi-Linie) -> kein Link, Karte DUPE', cards(w7)[0].st === 'reroll' && st7().links.length === nLinks && !modal(d7), [cards(w7)[0].st, st7().links.length]);
  check('… Hinweis nennt die Linie', /Taubsi-Linie schon gefangen/.test(cards(w7)[0].note || ''), cards(w7)[0].note);
  check('… Karte hat Knopf "Trotzdem eintragen"', !!d7.querySelector('#lvFeed [data-lv-act="force"]') || (w7.nav.showTab('live'), !!d7.querySelector('#lvFeed [data-lv-act="force"]')));
  // nächste Begegnung auf derselben Route (Lua v2: again=1) zählt
  app7.bridge.push({ type: 'encounter', species: 56, mapBank: 3, mapNumber: 22, level: 9, again: 1 });
  await w7.livePollEvents();
  check('Folgebegegnung nach Dupe (again) -> Link Route 4 mit Menki', await waitFor(() => st7().links.some(l => l.routeKey === '3-22' && l.p1.dex === 56)), st7().links.map(l => [l.route, l.p1.dex]));
  // weitere Kämpfe auf der jetzt belegten Route verschwinden still
  const nCards = cards(w7).length;
  app7.bridge.push({ type: 'encounter', species: 19, mapBank: 3, mapNumber: 22, level: 9, again: 1 });
  await w7.livePollEvents();
  await waitFor(() => cards(w7).length === nCards);
  check('weiterer Kampf auf belegter Route -> keine Karte, kein Dialog, Link unverändert', cards(w7).length === nCards && !modal(d7) && st7().links.find(l => l.routeKey === '3-22').p1.dex === 56, cards(w7).slice(0, 2));
  app7.bridge.push({ type: 'caught', species: 56, mapBank: 3, mapNumber: 22, again: 1 });
  await w7.livePollEvents();
  check('Fang des gezählten Mons (again) -> gefangen', await waitFor(() => st7().links.find(l => l.routeKey === '3-22').p1.caught === true));
  // Manuell: Dialog mit "Weiter suchen" als Standard
  w7.localStorage.setItem('soullinkLiveAuto', '0');
  app7.bridge.push({ type: 'encounter', species: 18, mapBank: 3, mapNumber: 23, level: 12 });
  await w7.livePollEvents();
  check('manuell: Dupe-Dialog', await waitFor(() => modalText(d7).includes('Dupe!')), modalText(d7));
  modal(d7).dispatchEvent(new w7.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await waitFor(() => !modal(d7));
  await waitFor(() => cards(w7)[0].st !== 'pending');
  check('Enter = Weiter suchen -> Karte DUPE, kein Link', cards(w7)[0].st === 'reroll' && !st7().links.some(l => l.routeKey === '3-23'), cards(w7)[0].st);
  w7.nav.showTab('live'); await wait(20);
  const force = d7.querySelector('#lvFeed [data-lv-act="force"]');
  check('Karte: Knopf "Trotzdem eintragen"', !!force && force.textContent === 'Trotzdem eintragen');
  force.click();
  check('Trotzdem eintragen -> normaler Dialog', await waitFor(() => modalText(d7).includes('Eintragen für')), modalText(d7));
  clickModalBtn(d7, 'Eintragen');
  check('… Link mit dem Dupe angelegt (z. B. Shiny)', await waitFor(() => st7().links.some(l => l.routeKey === '3-23' && l.p1.dex === 18)));
  // Partner-Linie zählt nur bei "gilt für beide"; "alle Begegnungen" zählt auch Ungefangene
  w7.__t.state.rules = Object.assign({}, w7.__t.state.rules || {}, { dupesScope: 'both', dupesMode: 'seen' });
  w7.localStorage.setItem('soullinkLiveAuto', '1');
  app7.bridge.push({ type: 'encounter', species: 14, mapBank: 3, mapNumber: 24 });
  await w7.livePollEvents();
  await waitFor(() => cards(w7)[0].st !== 'pending');
  check('für beide + alle Begegnungen: Kokuna = Hornliu-Linie von Maze (ungefangen) -> DUPE', cards(w7)[0].st === 'reroll' && /von Maze/.test(cards(w7)[0].note || ''), [cards(w7)[0].st, cards(w7)[0].note]);
  w7.__t.state.rules = Object.assign({}, w7.__t.state.rules, { dupes: false, species: false });
  app7.bridge.push({ type: 'encounter', species: 14, mapBank: 3, mapNumber: 25 });
  await w7.livePollEvents();
  check('Dupes-Clause aus -> wird eingetragen', await waitFor(() => st7().links.some(l => l.routeKey === '3-25' && l.p1.dex === 14)));

  // ===================== Overlay-Modus: Feature passiv =====================
  console.log('[14] Overlay');
  const app3 = await makeApp(sample, { query: '?overlay=1&room=TESTROOM', ls: { soullinkLive: '1' } });
  await wait(200);
  check('Overlay: kein LIVE-Punkt, keine Bridge-Abfragen', !app3.doc.getElementById('lvDot') && app3.bridge.calls.length === 0, app3.bridge.calls);

  // ===================== Standard: Auto-Tracking aus -> keine Netzwerkzugriffe =====================
  console.log('[15] Standard aus');
  const app4 = await makeApp(sample, { ls: { soullinkWho_TESTROOM: 'p1' } });
  await app4.window.boot(); await wait(100);
  check('ohne Einschalten: keine fetch-Aufrufe, Pille grau (aus)', app4.bridge.calls.length === 0 && app4.doc.getElementById('lvDot')?.classList.contains('lv-dot-off'));
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }

await wait(300);
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); }
console.log(`\n${pass} ok, ${fail} fail`);
if (fail || errors.length) process.exit(1);
console.log('LIVE-BRIDGE TEST OK');
process.exit(0);
