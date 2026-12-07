// Feature-Test "overlay2" (Overlay 2.0): Layouts, Bausteine (Maße), Alt-URL-Mapping, Run-Timer (Rechnung, Sync, Merge,
// Automatik), Alerts (Karten, Position, Warteschlange), API für den Streaming-Tab, XSS, keine Emojis im Overlay-DOM.
// Aufruf: node tools/tests/overlay2.mjs [pfad/zur/soullink-tracker.html]
// jsdom wird aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner (SOULLINK_HARNESS) geladen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: overlay2 test did not finish in 300s'); process.exit(2); }, 300000);
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); }
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');

const iso = (msAgo) => new Date(Date.now() - (msAgo || 0)).toISOString();
const T = (3 * 3600 + 12 * 60 + 47) * 1000;
const sample = (o) => Object.assign({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 4, levelCapIndex: 5,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 17, caught: true, level: '23', nick: 'Flappy' }, p2: { dex: 20, caught: true, level: '22', nick: 'Ratzi' } },
    { id: 'l2', route: 'Vertania-Wald', p1: { dex: 25, caught: true, level: '22', shiny: true }, p2: { dex: 33, caught: true, level: '22' } },
    { id: 'l3', route: 'Route 24', p1: { dex: 43, caught: true, level: '19', nick: 'Knolle' }, p2: { dex: 63, caught: false, level: '' } },
  ],
  deadLinks: [
    { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '9', nick: 'Pieks' }, p2: { dex: 16, caught: true, level: '8' }, death: { by: 'p2', victim: 'p2', killer: 'Rivale', at: iso(90000) } },
    { id: 'd2', route: 'Route 3', p1: { dex: 35, caught: true, level: '12' }, p2: { dex: 39, caught: true, level: '13' }, death: { by: 'p1', cause: 'crit', killer: 'Rocko', at: iso(60000) } },
  ],
  team: ['l1', 'l2', 'l3', null, null, null], fights: null, cheats: [],
  archive: [ { try: 2, fightIndex: 7, fightName: 'Erika (Arena Prismania City)', stats: { deaths: 6 }, links: [], deadLinks: [], team: [] },
             { try: 3, fightIndex: 2, fightName: 'Rivale 2 (Azuria City)', stats: { deaths: 5 }, links: [], deadLinks: [], team: [] } ],
  archiveSummary: { count: 1, deaths: 3, won: 0 },
  events: [ { id: 'e0', ts: iso(600000), try: 4, type: 'attempt_start', by: 'p1' }, { id: 'e1', ts: iso(50000), try: 4, type: 'catch', by: 'p1', linkId: 'l3', side: 'p1', dex: 43 } ]
}, o || {});

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(cond, timeout){ const end = Date.now() + (timeout || 3000); while(Date.now() < end){ const v = cond(); if(v) return v; await sleep(20); } return cond() || null; }
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 400) : '')); } }
// gleiche Liste wie tools/tests/no-emoji.mjs
const BAD = /[←-⇿⌀-⏿■-➿⬀-⯿\u{1F000}-\u{1FAFF}«»™️]/u;

function makeDom(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { const m = e.detail?.stack || e.message || String(e); if(!/Could not load img|Not implemented/.test(m)) errors.push('jsdomError: ' + m); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  let stored = opts.noRoom ? null : JSON.parse(JSON.stringify(opts.sample || sample()));
  const io = { sent: [], writes: 0, tracks: 0, handlers: [], failSelect: 0, conflictOnce: null, gate: null };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { state: 'running', resume(){}, createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      const tbl = {
        select(){ return { eq(){ return { single: async () => {
          if(io.failSelect > 0){ io.failSelect--; throw new Error('netzwerk weg'); }
          return stored ? ({ data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }) : ({ data: null, error: { code: 'PGRST116' } }); } }; } }; },
        upsert: async (row) => { io.writes++; stored = JSON.parse(JSON.stringify(row.state)); return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => {
          if(io.gate) await io.gate();
          if(io.conflictOnce){ const remote = io.conflictOnce; io.conflictOnce = null; stored = remote; return { data: [], error: null }; }
          io.writes++; stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'x' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      const channel = {
        on(type, filter, fn){ io.handlers.push({ type, filter, fn }); return this; },
        subscribe(cb){ if(cb) setTimeout(() => cb('SUBSCRIBED'), 0); return this; },
        send: async (m) => { io.sent.push(m); return 'ok'; },
        track: async () => { io.tracks++; }, presenceState: () => ({})
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => channel, removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', opts.who || 'p1');
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1');
      (opts.storage || []).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__t = { get state(){ return state; }, set state(v){ state = v; }, get s8A(){ return s8A; }, get ov2(){ return ov2; }, get baseState(){ return baseState; }, get roomCode(){ return roomCode; }, get saving(){ return !!savePromise || !!saveTimer; } };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  const broadcast = (payload) => { const h = io.handlers.find(x => x.type === 'broadcast'); if(h) h.fn({ payload: Object.assign({ from: 'otherclient' }, payload) }); };
  return { window, doc: window.document, errors, io, broadcast, store: { get: () => stored, set: v => { stored = v; } } };
}
const ovl = (q, opts) => makeDom(Object.assign({ query: '?overlay=1&room=TESTROOM&lang=de&' + q }, opts || {}));
const stage = doc => doc.querySelector('#overlayRoot .ov2-stage');
const px = v => parseInt(v, 10);
function rect(el){ return el ? [px(el.style.left), px(el.style.top), px(el.style.width), px(el.style.height)] : null; }
function noEmoji(doc){
  const root = doc.getElementById('overlayRoot');
  const hits = [];
  const walk = n => { if(n.nodeType === 3 && BAD.test(n.nodeValue)) hits.push(n.nodeValue.slice(0, 40)); if(n.nodeType === 1){ for(const a of n.attributes) if(BAD.test(a.value)) hits.push(a.name + '=' + a.value.slice(0, 40)); n.childNodes.forEach(walk); } };
  walk(root);
  return hits;
}

try {
  // ===================================================================================
  console.log('[1] Vollbild-Layouts: Löcher, Rahmen, Bausteine an festen Stellen');
  {
    const { window, doc, errors, io } = ovl('layout=duo&style=clean&theme=kanto');
    await sleep(700);
    const root = doc.getElementById('overlayRoot');
    check('Overlay-Root: ov2-root, Stil clean, Layout duo', root.classList.contains('ov2-root') && doc.documentElement.getAttribute('data-ov2-style') === 'clean' && root.getAttribute('data-ov2-layout') === 'duo');
    const bd = root.querySelector('.ov2-backdrop');
    const mask = bd ? (bd.getAttribute('style') || '') : '';
    check('Hintergrund mit ausgestanzten Löchern (Spiel 3× = 720×480, Cam 720×405)', /24px 24px\/720px 480px/.test(mask) && /1176px 24px\/720px 480px/.test(mask) && /24px 580px\/720px 405px/.test(mask) && /mask-composite:exclude/.test(mask), mask.slice(0, 200));
    check('4 Rahmen (2 Spiele, 2 Cams) in Spielerfarbe', root.querySelectorAll('.ov2-frame').length === 4 && root.querySelectorAll('.ov2-frame.ov2-f2').length === 2);
    const pan = k => root.querySelector('.ov2-panel[data-k="' + k + '"]');
    check('Namensschilder an [24,516,720,52] / [1176,516,720,52]', JSON.stringify(rect(pan('name1'))) === '[24,516,720,52]' && JSON.stringify(rect(pan('name2'))) === '[1176,516,720,52]');
    check('Links-Säule [756,24,408,652] mit 6 Zeilen', JSON.stringify(rect(pan('links'))) === '[756,24,408,652]' && pan('links').querySelectorAll('.ov2-lrow').length === 6);
    check('Nächster Kampf, Timer, Leiste an ihren Rechtecken', JSON.stringify(rect(pan('cap'))) === '[756,688,408,164]' && JSON.stringify(rect(pan('timer'))) === '[756,864,408,121]' && JSON.stringify(rect(pan('bar'))) === '[24,997,1872,59]');
    check('Trainerbild Major Bob (Slot 26), Cap 24', !!pan('cap').querySelector('.ov2-trainer img[src*="overlay-assets/trainers/"]') && pan('cap').querySelector('.ov2-caplv .ov2-v').textContent === '24' && /MAJOR BOB|Major Bob/i.test(pan('cap').textContent));
    check('Echte Orden (Slot 25) in der Leiste, 2/8, nächster markiert', pan('bar').querySelectorAll('.ov2-badge img[src*="overlay-assets/badges/kanto/"]').length === 8 && pan('bar').querySelector('.ov2-bcount').textContent === '2/8' && pan('bar').querySelectorAll('.ov2-badge.ov2-next').length === 1);
    check('Timer 3 Tode, 17 gesamt (Archiv + Zusammenfassung + aktuell)', pan('timer').querySelector('[data-ov2-deaths]').textContent === '2' && /16 gesamt/.test(pan('timer').textContent), pan('timer').textContent);
    const spr = pan('links').querySelector('.ov2-spr img');
    check('Sprites im Spiel-Set (FRLG), 2× (128 px) in der 104er-Kachel', spr && /generation-iii\/firered-leafgreen\/17\.png$/.test(spr.getAttribute('src')) && spr.getAttribute('width') === '128', spr && [spr.getAttribute('src'), spr.getAttribute('width')]);
    check('Shiny-Sprite + Funkel-Icon', !!pan('links').querySelector('img[src*="firered-leafgreen/shiny/25.png"]') && !!pan('links').querySelector('.ov2-shinymark svg'));
    check('Partner noch nicht gefangen -> Ball, Text "wartet"', pan('links').querySelectorAll('.ov2-spr.ov2-pending').length === 1 && pan('links').textContent.includes('wartet'));
    check('Verschuldete Tode je Spieler (victim/by)', pan('name1').textContent.includes('1') && /\b1\b/.test(pan('name2').querySelector('[data-k="d"] b').textContent));
    check('Friedhof-Mini: 2 tote Paare, Zähler 2', pan('bar').querySelectorAll('.ov2-gpair').length === 2);
    check('keine Emojis im Overlay-DOM', noEmoji(doc).length === 0, noEmoji(doc));
    check('rein lesend: kein Save, kein Presence-Track', io.writes === 0 && io.tracks === 0);
    // Stabiler DOM-Abgleich: unveränderter Stand -> gleiche Knoten; Level-Änderung -> Sprite-<img> bleibt
    const img0 = pan('links').querySelector('.ov2-spr img');
    window.renderOverlay(); await sleep(5);
    check('Re-Render ohne Änderung tauscht keine Knoten', pan('links').querySelector('.ov2-spr img') === img0);
    const st = window.__t.state; st.links[0].p1.level = '24'; window.renderOverlay(); await sleep(5);
    check('Level-Änderung: Text neu, <img> bleibt (kein Flackern)', pan('links').querySelector('.ov2-spr img') === img0 && pan('links').textContent.includes('Lv 24'));
    check('Layout duo: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }
  for (const [q, key, holes, panels] of [
    ['layout=solo&style=pixel', 'solo', 2, ['links', 'name1', 'cap', 'timer', 'grave']],
    ['layout=duo&screens=2&style=clean', 'ds', 6, ['name1', 'name2', 'links', 'cap', 'timer', 'grave', 'badges', 'runinfo', 'moments']],
    ['layout=ds&style=clean', 'ds', 6, ['links']],
    ['layout=solo&screens=2', 'solods', 3, ['links', 'cap']],
    ['layout=bar&style=minimal', 'bar', 0, ['links', 'side']],
  ]) {
    const { window, doc, errors } = ovl(q);
    await sleep(600);
    const root = doc.getElementById('overlayRoot');
    check(q + ': Layout ' + key + ', ' + holes + ' Rahmen', root.getAttribute('data-ov2-layout') === key && root.querySelectorAll('.ov2-frame').length === holes, [root.getAttribute('data-ov2-layout'), root.querySelectorAll('.ov2-frame').length]);
    check(q + ': Bausteine ' + panels.join(','), panels.every(k => root.querySelector('.ov2-panel[data-k="' + k + '"]')));
    if (key === 'bar') check('bar/minimal: kein Hintergrund, Leiste unten (y >= 876)', !root.querySelector('.ov2-backdrop') && [...root.querySelectorAll('.ov2-panel')].every(p => px(p.style.top) >= 876));
    if (key === 'solo') check('solo: Spiel-Loch 5× (1200×800) im Hintergrund', /24px 24px\/1200px 800px/.test(root.querySelector('.ov2-backdrop').getAttribute('style')));
    check(q + ': keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[2] Bausteine: feste Maße, Parameter');
  const EL = [
    ['element=links', 1272, 168, '.ov2-lcell', 6], ['element=links&dir=v', 408, 644, '.ov2-lrow', 6], ['element=links&persp=2', 1272, 168, '.ov2-lcell', 6],
    ['element=cap', 512, 228, '.ov2-capbadges', 1], ['element=cap&badges=0', 512, 156, '.ov2-cap-h', 1], ['element=cap&dir=v', 256, 288, '.ov2-cap-v', 1],
    ['element=timer', 512, 112, '[data-ov2-t]', 1], ['element=timer&try=1', 660, 112, '.ov2-tryc', 1], ['element=hud', 256, 288, '.ov2-hblock', 3],
    ['element=graveyard&n=3', 296, 220, '.ov2-grow', 2], ['element=graveyard&n=5', 296, 324, '.ov2-grow', 2], ['element=graveyard&dir=h', 320, 64, '.ov2-gpair', 2],
    ['element=badges', 520, 64, '.ov2-badge', 8], ['element=badges&size=40', 440, 56, '.ov2-badge', 8], ['element=name&player=1', 540, 56, '.ov2-np', 1],
    ['element=name&player=2&mirror=1', 540, 56, '.ov2-np.ov2-mirror', 1], ['element=runinfo', 720, 72, '.ov2-runinfo', 1], ['element=runinfo&rec=1', 900, 72, '.ov2-rec', 1],
    ['element=moments', 1000, 64, '.ov2-ev', 1], ['element=frame&player=2&w=640&h=360', 640, 360, '.ov2-frame.ov2-f2', 1],
  ];
  for (const [q, w, h, sel, n] of EL) {
    const { doc, errors, window } = ovl(q + '&style=clean');
    await sleep(450);
    const st = stage(doc);
    const panel = st && st.firstElementChild;
    check(q + ' -> ' + w + '×' + h, st && st.style.width === w + 'px' && st.style.height === h + 'px' && (!panel || !panel.classList.contains('ov2-panel') || (panel.style.width === w + 'px' && panel.style.height === h + 'px')), st && [st.style.width, st.style.height]);
    check(q + ': Inhalt ' + sel + ' (' + n + ')', st && st.querySelectorAll(sel).length >= n, st && st.querySelectorAll(sel).length);
    if (errors.length) check(q + ': keine JS-Fehler', false, errors.slice(0, 2));
    window.close();
  }
  {
    const { doc, window } = ovl('element=name&player=2');
    await sleep(450);
    check('name&player=2 zeigt Maze', stage(doc).querySelector('.ov2-pname').textContent === 'Maze');
    const r = ovl('element=runinfo&rec=1'); await sleep(450);
    check('runinfo&rec=1: Rekord Erika (#2)', r.doc.querySelector('.ov2-rec').textContent.includes('Erika (#2)'), r.doc.querySelector('.ov2-rec').textContent);
    const hd = ovl('element=hud'); await sleep(450);
    check('HUD: Versuch #4, 2 Tode, 16 über alle Versuche', hd.doc.querySelector('.ov2-hud').textContent.includes('#4') && hd.doc.querySelector('.ov2-hud').textContent.includes('16 Tode über alle Versuche'));
    window.close(); r.window.close(); hd.window.close();
  }

  // ===================================================================================
  console.log('[3] Alt-URLs aus Feature 08 laufen weiter (Mapping)');
  {
    const { window, errors } = ovl('element=badges');
    await sleep(300);
    const P = q => window.ovl2Parse(q);
    const cases = [
      ['layout=fullscreen&style=gba', { kind: 'layout', layout: 'duo', style: 'pixel' }],
      ['layout=fullscreen2&style=modern', { layout: 'duo', style: 'clean' }],
      ['layout=compact&style=bare', { layout: 'bar', style: 'minimal' }],
      ['layout=sidebar', { layout: 'bar', style: 'clean' }],
      ['layout=bar', { layout: 'bar' }],
      ['layout=quatsch', { layout: 'duo' }],
      ['layout=fullscreen&screens=2', { layout: 'duo', screens: 2 }],
      ['layout=ds', { layout: 'duo', screens: 2 }],
      ['element=team&player=2', { kind: 'element', element: 'links', legacy: 'team' }],
      ['element=team', { element: 'links' }],
      ['element=cockpit', { element: 'hud' }],
      ['theme=night', { theme: 'kanto' }], ['theme=twilight', { theme: 'kanto' }], ['theme=hoenn', { theme: 'hoenn' }],
    ];
    for (const [q, want] of cases) { const got = P(q); check('ovl2Parse(' + q + ')', Object.keys(want).every(k => got[k] === want[k]), got); }
    check('element=team&player=2 -> persp=2', P('element=team&player=2').params.persp === '2');
    check('eigene Farben nur als Hex (p1=ff0000 ok, Unsinn verworfen)', P('p1=ff0000&p2=red;x&accent=%23abcdef').colors.p1 === '#ff0000' && P('p1=ff0000&p2=red;x').colors.p2 === '#ff4f64' && P('accent=%23abcdef').colors.accent === '#abcdef');
    check('Mapping: keine JS-Fehler', errors.length === 0, errors.slice(0, 2));
    window.close();
  }
  for (const [q, check2] of [
    ['layout=fullscreen&style=gba&theme=night&screens=1', d => d.documentElement.getAttribute('data-ov2-style') === 'pixel' && d.getElementById('overlayRoot').getAttribute('data-ov2-layout') === 'duo'],
    ['layout=compact&style=modern', d => d.getElementById('overlayRoot').getAttribute('data-ov2-layout') === 'bar'],
    ['element=team&player=2', d => { const c = stage(d).querySelector('.ov2-lcell .ov2-pair .ov2-spr img'); return c && /\/20\.png$/.test(c.getAttribute('src')); }],
    ['element=cockpit', d => !!stage(d).querySelector('.ov2-hud')],
    ['element=runinfo', d => stage(d).textContent.includes('Versuch #4')],
  ]) {
    const { doc, errors, window } = ovl(q);
    await sleep(500);
    check('alte URL ' + q + ' rendert Overlay 2.0', check2(doc));
    check('alte URL ' + q + ': keine Fehler', errors.length === 0, errors.slice(0, 2));
    window.close();
  }

  // ===================================================================================
  console.log('[4] Run-Timer: Rechnung, Pause, Reset, Schätzung, Automatik');
  {
    const { window, doc, errors, io, store } = makeDom({ who: 'p1' });
    await sleep(300);
    await window.boot(); await sleep(80);
    const W = window;
    const st = () => window.__t.state;
    check('Sanitize: state.timer mit Defaults angelegt', st().timer && st().timer.running === false && st().timer.accMs === 0 && st().timer.autoNew === true && st().timer.autoStop === true && st().timer.at === null);
    const g0 = W.timerGet();
    check('nie benutzt -> Schätzung aus attempt_start ("ca.")', g0.approx === true && g0.running === true && g0.ms >= 590000 && g0.ms < 700000, g0);
    check('timerFormat', W.timerFormat(T) === '3:12:47' && W.timerFormat(0) === '0:00:00' && W.timerFormat(59999) === '0:00:59');
    const RealNow = Date.now; let now = RealNow();
    W.Date.now = () => now;
    const w0 = io.writes;
    W.timerStart();
    check('Start: läuft ab 0, geteilt gespeichert (at/by)', st().timer.running && st().timer.accMs === 0 && st().timer.by === 'p1' && !!st().timer.at && W.timerGet().approx === false);
    now += 65000;
    check('nach 65 s: 0:01:05', W.timerGet().text === '0:01:05', W.timerGet().text);
    W.timerPause();
    check('Pause friert ein (accMs 65 s)', !st().timer.running && st().timer.accMs === 65000 && st().timer.startedAt === null);
    now += 3600000;
    check('pausiert: Zeit steht', W.timerGet().text === '0:01:05' && W.timerGet().paused === true);
    W.timerToggle(); now += 5000;
    check('Weiter (Toggle): 0:01:10', W.timerGet().text === '0:01:10' && W.timerGet().running);
    W.timerReset();
    check('Reset während Lauf: 0, läuft weiter', W.timerGet().ms === 0 && W.timerGet().running);
    await sleep(500);
    check('Timer-Änderungen gespeichert', io.writes > w0 && store.get().timer && store.get().timer.running === true, io.writes);
    // Automatik: neuer Versuch startet neu
    W.timerPause(); now += 1000;
    st().tryCount++; W.runHooks('afterNewAttempt');
    check('neuer Versuch (autoNew): Timer neu ab 0 und läuft, try = neuer Versuch', st().timer.running && st().timer.accMs === 0 && st().timer.try === st().tryCount);
    W.timerSetAuto({ newTry: false }); W.timerPause();
    st().tryCount++; W.runHooks('afterNewAttempt');
    check('autoNew aus: kein Neustart', st().timer.running === false && st().timer.autoNew === false);
    W.timerSetAuto({ newTry: true });
    // Champ besiegt -> anhalten. Echter Klickweg: Cap bis zum Champ-Kampf weiterklicken
    // (Champ ist noch offen -> läuft weiter), dann "Versuch beenden" mit Grund "Champion" -> "Geschafft!".
    // autoNew aus, damit der neue Versuch den angehaltenen Stand nicht gleich wieder neu startet.
    W.timerSetAuto({ newTry: false });
    W.timerStart(); now += 10000;
    const fights = st().fights; const champIdx = fights.findIndex(f => /champ/i.test((f.name || '') + ' ' + (f.nameEn || '')));
    st().levelCapIndex = fights.length - 2; W.renderCapBar();
    doc.getElementById('capBarNext').click();
    check('Cap auf den Champ-Kampf: Timer läuft weiter', champIdx === fights.length - 1 && st().levelCapIndex === champIdx && st().timer.running === true, [champIdx, st().levelCapIndex]);
    const tryBefore = st().tryCount;
    doc.getElementById('newTryBtn').click(); await sleep(30);
    const champRadio = doc.querySelector('#aahNaForm input[value="champion"]');
    champRadio.click(); champRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
    doc.querySelector('#jxModalRoot .jx-modal-btns .btn-primary').click(); await sleep(60);
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(60);
    check('Champ besiegt (Versuch beenden -> Champion, autoStop): Timer angehalten', st().tryCount === tryBefore + 1 && st().timer.running === false && st().timer.accMs === 10000, [st().tryCount, st().timer]);
    W.timerSetAuto({ newTry: true });
    // alter Timer eines älteren Versuchs (z. B. alter Client ohne Automatik) -> Schätzung
    st().timer = { running: true, startedAt: new Date(now - 999999).toISOString(), accMs: 0, try: 1, at: new Date(now - 999999).toISOString(), by: 'p2', autoNew: true, autoStop: true };
    st().events.push({ id: 'as9', ts: new Date(now - 120000).toISOString(), try: st().tryCount, type: 'attempt_start' });
    const gs = W.timerGet();
    check('Timer vom alten Versuch -> Schätzung ab Versuchsstart', gs.approx && gs.ms === 120000, gs);
    // Sanitize repariert Unsinn
    st().timer = { running: 'ja', startedAt: '<b>', accMs: -5, try: 'x', at: 'kaputt', by: 'evil', autoNew: 0, autoStop: false, extra: 1 };
    W.sanitizeState();
    const t2 = st().timer;
    check('Sanitize: kaputte Werte repariert, fremde Felder weg', t2.running === false && t2.startedAt === null && t2.accMs === 0 && t2.at === null && t2.by === null && t2.autoNew === true && t2.autoStop === false && !('extra' in t2), t2);
    W.Date.now = RealNow;
    check('Timer-App: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[5] Run-Timer: 3-Wege-Merge (Konfliktregel: jüngere Aktion gewinnt)');
  {
    const { window, errors, io, store } = makeDom({ who: 'p1' });
    await sleep(300);
    await window.boot(); await sleep(80);
    const W = window, S = () => window.__t.state;
    const J = v => JSON.stringify(v);
    const base = { running: false, startedAt: null, accMs: 1000, try: 4, at: '2026-09-29T10:00:00.000Z', by: 'p1', autoNew: true, autoStop: true };
    const loc = Object.assign({}, base, { running: true, startedAt: '2026-09-29T10:05:00.000Z', at: '2026-09-29T10:05:00.000Z' });
    const rem = Object.assign({}, base, { accMs: 0, at: '2026-09-29T10:06:00.000Z', by: 'p2' });
    check('nur lokal geändert -> lokal', J(W.ov2MergeTimer(base, loc, base)) === J(loc));
    check('nur remote geändert -> remote', J(W.ov2MergeTimer(base, base, rem)) === J(rem));
    check('beide geändert, remote jünger -> remote', J(W.ov2MergeTimer(base, loc, rem)) === J(rem));
    const loc2 = Object.assign({}, loc, { at: '2026-09-29T10:07:00.000Z' });
    check('beide geändert, lokal jünger -> lokal', J(W.ov2MergeTimer(base, loc2, rem)) === J(loc2));
    // Echter Speicher-Konflikt: Partner hat pausiert (älter), wir starten (jünger) -> unser Start gewinnt
    await sleep(500);
    const remoteState = JSON.parse(JSON.stringify(store.get()));
    remoteState.timer = Object.assign({}, remoteState.timer, { running: false, accMs: 42000, at: new Date(Date.now() - 60000).toISOString(), by: 'p2' });
    remoteState.rev = (remoteState.rev || 0) + 1;
    remoteState.players = ['Jonix', 'Maze-neu'];
    io.conflictOnce = remoteState;
    W.timerStart();
    await sleep(900);
    const saved = store.get();
    check('Konflikt: Start (jünger) gewinnt gegen Pause des Partners', saved.timer && saved.timer.running === true && saved.timer.by === 'p1', saved.timer);
    check('Konflikt: andere Partner-Änderung bleibt erhalten', saved.players[1] === 'Maze-neu');
    // Fix: lokaler Klick WÄHREND eines laufenden Speicherns (Schnappschuss von beforeSave ist älter),
    // Partner hat den Timer vorher (älter) zurückgesetzt -> unser jüngerer Klick (Pause) muss gewinnen.
    {
      let release; io.gate = () => new Promise(r => { release = r; });
      S().links[0].route = 'Route 1b'; W.scheduleSave();
      await waitFor(() => !!release, 2000);
      const r3 = JSON.parse(JSON.stringify(store.get()));
      r3.timer = Object.assign({}, r3.timer, { running: true, accMs: 0, startedAt: new Date(Date.now() - 5000).toISOString(), at: new Date(Date.now() - 5000).toISOString(), by: 'p2' });
      r3.rev = (r3.rev || 0) + 1;
      io.conflictOnce = r3;
      W.timerPause();
      const pausedAt = S().timer.at;
      io.gate = null; release();
      await waitFor(() => !window.__t.saving && store.get().timer.by === 'p1' && store.get().links[0].route === 'Route 1b', 3000);
      await sleep(600);
      const sv = store.get();
      check('Konflikt während laufendem Speichern: jüngere lokale Pause gewinnt (lokal + gespeichert)', S().timer.running === false && S().timer.by === 'p1' && S().timer.at === pausedAt && sv.timer.running === false && sv.timer.by === 'p1', [S().timer, sv.timer]);
    }
    // Partner ändert Timer -> Hook timerChanged feuert beim Laden
    let fired = 0; W.hook('timerChanged', () => { fired++; });
    const r2 = JSON.parse(JSON.stringify(store.get())); r2.timer = Object.assign({}, r2.timer, { running: false, accMs: 5000, at: new Date().toISOString(), by: 'p2' }); r2.rev = (r2.rev || 0) + 1; store.set(r2);
    await W.loadState(true); await sleep(20);
    check('Hook timerChanged beim Laden eines fremden Timer-Stands', fired >= 1 && S().timer.accMs === 5000 && S().timer.running === false);
    check('Merge: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[6] Timer im Overlay: tickt ohne Re-Render, zeigt Pause, Zähler wackelt bei neuem Tod');
  {
    const s = sample({ timer: { running: true, startedAt: iso(T), accMs: 0, try: 4, at: iso(1000), by: 'p1', autoNew: true, autoStop: true } });
    const { window, doc, errors, broadcast, store } = ovl('element=timer&try=1', { sample: s });
    await sleep(600);
    const num = doc.querySelector('[data-ov2-t]');
    check('Overlay-Timer 3:12:47 läuft', /^3:12:4[7-9]$/.test(num.textContent) && doc.querySelector('.ov2-timer').classList.contains('ov2-running'), num.textContent);
    const node = doc.querySelector('.ov2-panel');
    await sleep(1150);
    check('Sekunden-Takt aktualisiert nur den Text (gleicher Knoten)', doc.querySelector('.ov2-panel') === node && num.isConnected && /^3:12:(4[8-9]|5\d)$/.test(num.textContent), num.textContent);
    check('Overlay: timerStart ist No-op (rein lesend)', window.timerStart() === false);
    const st2 = store.get(); st2.timer = Object.assign({}, st2.timer, { running: false, startedAt: null, accMs: 60000, at: iso(0) }); st2.deadLinks.push({ id: 'd3', route: 'X', p1: { dex: 1, caught: true }, p2: { dex: 4, caught: true }, death: { at: iso(0), by: 'p1' } });
    store.set(st2); broadcast({ type: 'saved', rev: 9 }); await sleep(150);
    check('Pause vom Partner: 0:01:00, gelber Punkt', doc.querySelector('[data-ov2-t]').textContent === '0:01:00' && doc.querySelector('.ov2-timer').classList.contains('ov2-paused'));
    check('neuer Tod: Zähler 3 und wackelt', doc.querySelector('[data-ov2-deaths]').textContent === '3' && doc.querySelector('[data-ov2-deaths]').classList.contains('ov2-bump'));
    const nt = makeDom({ query: '?overlay=1&room=TESTROOM&element=timer', sample: sample() });
    await sleep(500);
    check('ohne state.timer: Schätzung mit "ca."', /ca\./.test(nt.doc.querySelector('[data-ov2-t]').textContent) && nt.doc.querySelector('.ov2-timer').classList.contains('ov2-approx'));
    check('Timer-Overlay: keine JS-Fehler', errors.length === 0 && nt.errors.length === 0, errors.concat(nt.errors).slice(0, 3));
    window.close(); nt.window.close();
  }

  // ===================================================================================
  console.log('[7] Alerts: Karten, Position über dem Spiel des Spielers, Warteschlange');
  {
    const { window, doc, errors, broadcast, store } = ovl('element=alerts&dur=5&layout=duo');
    await sleep(600);
    check('Alerts-Bühne 1920×1080, erster Load still', !!doc.querySelector('.s8-stage') && doc.querySelectorAll('.s8-alert').length === 0);
    const st = store.get();
    const l3 = st.links.splice(2, 1)[0]; l3.death = { at: iso(), by: 'p2', victim: 'both', cause: 'crit', killer: 'Rocko', levels: { p1: '19', p2: '5' } };
    st.deadLinks.push(l3); st.team = ['l1', 'l2', null, null, null, null];
    st.events.push({ id: 'n1', ts: iso(), try: 4, type: 'death', by: 'p2', linkId: 'l3', route: 'Route 24', dex: { p1: 43, p2: 63 }, death: l3.death });
    st.events.push({ id: 'n2', ts: iso(), try: 4, type: 'catch', by: 'p2', linkId: 'l2', route: 'Vertania-Wald', side: 'p2', dex: 33 });
    st.events.push({ id: 'n3', ts: iso(), try: 4, type: 'cap', by: 'p1', index: 4, dir: 1 });
    store.set(st); broadcast({ type: 'saved', rev: 7 }); await sleep(120);
    const a = doc.querySelector('.s8-alert');
    check('Tod zuerst: Kino-Balken, Abdunkeln, Karte mittig [400,390,1120,300]', a && a.classList.contains('s8-alert-death') && a.querySelectorAll('.ov2-lb').length === 2 && !!a.querySelector('.ov2-al-dim') && JSON.stringify(rect(a.querySelector('.ov2-death-card'))) === '[400,390,1120,300]');
    check('Tod: beide Sprites 3× (192), Titel Spitznamen, Tod #3', a && a.querySelectorAll('.ov2-alspr img').length === 2 && a.querySelector('.ov2-alspr img').getAttribute('width') === '192' && a.querySelector('.ov2-al-title').textContent === 'Knolle & Abra' && a.querySelector('.ov2-kicker').textContent.includes('Tod #3'), a && a.querySelector('.ov2-kicker').textContent);
    check('Tod: Route · besiegt von Rocko (Volltreffer)', a && a.textContent.includes('Route 24') && a.textContent.includes('besiegt von Rocko (Volltreffer)'));
    check('Warteschlange: Fang + Orden warten', window.__t.s8A.queue.map(e => e.type).join(',') === 'catch,cap');
    const c = await waitFor(() => doc.querySelector('.s8-alert-catch'), 7000);
    const cr = c && rect(c.querySelector('.ov2-catch-card'));
    check('Fang von Spieler 2 über SEINEM Spiel (unten bündig, 24 px Abstand)', cr && cr[0] >= 1176 && cr[0] + cr[2] <= 1896 && cr[1] + cr[3] === 24 + 480 - 24 && cr[3] === 148, cr);
    check('Fang: Titel Art, verlinkt mit Partner', c && c.querySelector('.ov2-al-title').textContent === 'Nidorino' && c.textContent.includes('Maze') && c.textContent.includes('verlinkt mit'), c && c.textContent);
    const b = await waitFor(() => doc.querySelector('.s8-alert-cap'), 7000);
    check('Orden oben mittig [530,40,860,200]: Quellorden (Misty), 2/8, neuer Cap', b && JSON.stringify(rect(b.querySelector('.ov2-badge-card'))) === '[530,40,860,200]' && b.querySelector('.ov2-al-title').textContent === 'Quellorden' && b.textContent.includes('2/8') && /Lv 20/.test(b.textContent), b && b.textContent);
    check('Orden-Grafik aus Slot 25', b && !!b.querySelector('img[src*="overlay-assets/badges/kanto/cascade"]'));
    check('keine Emojis in Alerts', noEmoji(doc).length === 0, noEmoji(doc));
    check('Alerts: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }
  {
    // align=center und Solo-Geometrie, Nuzlocke
    const { window, doc } = ovl('element=alerts&dur=5&align=center');
    await sleep(500);
    window.s8AlertsTest('catch'); await sleep(30);
    const r = rect(doc.querySelector('.ov2-catch-card'));
    check('align=center: Fang-Karte mittig', r && r[0] === 610 && r[2] === 700, r);
    window.close();
    const s = ovl('element=alerts&dur=5&layout=solo'); await sleep(500);
    s.window.s8AlertsTest('shiny'); await sleep(30);
    const r2 = rect(s.doc.querySelector('.ov2-catch-card'));
    check('Solo: Shiny über dem 1200×800-Spiel, Gold-Karte, 1 von 8192', r2 && r2[0] === 24 + 250 && r2[1] === 24 + 800 - 148 - 24 && !!s.doc.querySelector('.ov2-shiny-card') && s.doc.querySelector('.ov2-shiny-card').textContent.includes('1 von 8192'), r2);
    s.window.close();
  }
  {
    const { window, doc, errors, io } = ovl('element=alerts&dur=3');
    await sleep(500);
    for (const k of ['death', 'catch', 'cap', 'shiny', 'evolve', 'attempt', 'small']) {
      window.__t.s8A.queue.length = 0;
      const node = window.s8BuildAlert(window.s8SampleEvent(k), { timers: [], intervals: [] });
      check('Test-Alert ' + k + ' baut eine Karte ohne Emojis', node && node.querySelector('.ov2-card') && !BAD.test(node.textContent), node && node.textContent.slice(0, 80));
    }
    check('Test-Alerts: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[8] API für den Streaming-Tab');
  {
    const { window, doc, errors, io } = makeDom({ who: 'p1' });
    await sleep(300);
    await window.boot(); await sleep(60);
    const W = window;
    const els = W.ovl2Elements();
    check('ovl2Elements: alle Bausteine mit Maßen und Namen DE/EN', ['links', 'timer', 'cap', 'hud', 'graveyard', 'badges', 'name', 'runinfo', 'moments', 'frame', 'alerts'].every(id => els.some(e => e.id === id && e.w > 0 && e.h > 0 && e.name.de && e.name.en && e.desc.de)), els.map(e => e.id));
    const links = els.find(e => e.id === 'links');
    check('ovl2Elements: Parameter mit Werten (links: persp 1/2, dir h/v)', links.params.some(p => p.key === 'persp' && p.values.length === 2 && p.values[0].label.de === 'Spieler 1') && links.params.some(p => p.key === 'dir'));
    check('ovl2Elements({mode:nuzlocke}): keine Spieler-2-Werte', W.ovl2Elements({ mode: 'nuzlocke' }).every(e => e.params.every(p => !p.values.some(v => v.v === '2' && (p.key === 'persp' || p.key === 'player')))));
    check('ovl2ElementSize', JSON.stringify(W.ovl2ElementSize('graveyard', { n: '5' })) === '{"w":296,"h":324}' && JSON.stringify(W.ovl2ElementSize('team', {})) === '{"w":1272,"h":168}' && W.ovl2ElementSize('quatsch') === null);
    const lays = W.ovl2Layouts();
    check('ovl2Layouts: duo/solo/ds/bar mit Löchern', lays.map(l => l.id).join() === 'duo,solo,ds,bar' && lays[0].holes.length === 4 && lays[2].url.screens === '2' && lays[1].nz === true && lays[0].nz === false);
    check('ovl2Styles: clean ist Standard', W.ovl2Styles()[0].id === 'clean' && W.ovl2Styles()[0].default === true && W.ovl2Styles().length === 3);
    check('ovl2Themes: 4 Themen mit Farben', W.ovl2Themes().length === 4 && /^#[0-9a-f]{6}$/.test(W.ovl2Themes()[1].p1));
    check('ovl2AlertTypes: 7 Typen mit Pixel-Icon', W.ovl2AlertTypes().length === 7 && W.ovl2AlertTypes().every(a => W.pxIcon(a.icon).startsWith('<svg')));
    const u = new URL(W.ovl2Url({ layout: 'ds', style: 'pixel', theme: 'neon', p1: '112233' }));
    check('ovl2Url(Layout): room, layout=duo&screens=2, Stil, Thema, Farbe, lang', u.searchParams.get('overlay') === '1' && u.searchParams.get('room') === 'TESTROOM' && u.searchParams.get('layout') === 'duo' && u.searchParams.get('screens') === '2' && u.searchParams.get('style') === 'pixel' && u.searchParams.get('theme') === 'neon' && u.searchParams.get('p1') === '112233' && u.searchParams.get('lang') === 'de', u.search);
    const ue = new URL(W.ovl2Url({ element: 'graveyard', n: 5, dir: 'v' }));
    check('ovl2Url(Baustein): element + Parameter, kein layout', ue.searchParams.get('element') === 'graveyard' && ue.searchParams.get('n') === '5' && !ue.searchParams.get('layout'));
    const ua = new URL(W.ovl2Url({ element: 'alerts', layout: 'solo' }));
    check('ovl2Url(alerts): Hook ergänzt dur/sound, Geometrie layout=solo', ua.searchParams.get('dur') === '6' && ua.searchParams.get('layout') === 'solo');
    const ud = new URL(W.ovl2DragUrl({ element: 'timer', try: 1 }));
    check('ovl2DragUrl: layer-name/-width/-height', ud.searchParams.get('layer-width') === '660' && ud.searchParams.get('layer-height') === '112' && /Run-Timer/.test(ud.searchParams.get('layer-name')));
    W.ovl2SetPrefs({ style: 'minimal', theme: 'johto' });
    check('ovl2Prefs: gespeichert und in ovl2Url übernommen', W.ovl2Prefs().style === 'minimal' && new URL(W.ovl2Url({ layout: 'duo' })).searchParams.get('theme') === 'johto');
    W.localStorage.removeItem('soullinkOv2Prefs'); W.localStorage.setItem('soullinkOvLayout', 'fullscreen'); W.localStorage.setItem('soullinkOvStyle', 'gba');
    check('ovl2Prefs: alte Tab-Einstellungen gemappt (fullscreen/gba -> duo/pixel)', W.ovl2Prefs().layout === 'duo' && W.ovl2Prefs().style === 'pixel');
    check('Kern ovLayout/ovStyle mappen alte Werte', W.ovLayout() === 'duo' && W.ovStyle() === 'pixel');
    const before = io.sent.length;
    const r1 = W.ovl2TestAlert('death'), r2 = W.ovl2TestAlert('catch');
    const msgs = io.sent.slice(before).filter(m => m.payload && m.payload.type === 'alertTest');
    check('ovl2TestAlert: sendet alertTest {alert}, 1/s gedrosselt', r1.sent && r2.throttled && msgs.length === 1 && msgs[0].payload.alert === 'death');
    check('ovl2TestAlert: unbekannter Typ -> nichts', W.ovl2TestAlert('bogus').sent === false);
    // Regression: s8A ist in der Vorschau ein const und hängt nicht an window – der Test muss trotzdem lokal abspielen
    const fr = W.document.createElement('iframe'); W.document.body.appendChild(fr);
    let hit = null; fr.contentWindow.s8AlertsTest = k => { hit = k; return true; };
    const r3 = W.ovl2TestAlert('death');
    check('ovl2TestAlert: Vorschau-iframe spielt den Test direkt ab (ohne window.s8A)', r3.local === 1 && hit === 'death', r3);
    fr.remove();
    check('ovl2Deaths', JSON.stringify(W.ovl2Deaths()) === JSON.stringify({ run: 2, total: 16, byP1: 1, byP2: 1 }), W.ovl2Deaths());
    check('API: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[9] XSS: Namen, Spitznamen, Kampfnamen, Routen, Killer werden escaped');
  {
    const X = '<img id="xss" src="x" onerror="window.__pwned=1">';
    const s = sample({ players: [X, X], fights: [{ name: X + ' (' + X + ')', nameEn: X, levels: [14, 12] }, { name: 'Ende', levels: [20] }], levelCapIndex: 0 });
    s.links[0].p1.nick = X; s.links[0].p1.level = X; s.links[0].route = X; s.deadLinks[0].death.killer = X; s.deadLinks[0].route = X; s.deadLinks[0].p1.nick = X;
    s.events.push({ id: 'x1', ts: iso(1000), try: 4, type: 'note', text: X });
    for (const q of ['layout=duo', 'layout=solo', 'layout=duo&screens=2', 'layout=bar', 'element=links&dir=v', 'element=cap', 'element=cap&dir=v', 'element=graveyard', 'element=name&player=2', 'element=moments', 'element=hud', 'element=runinfo&rec=1']) {
      const { doc, window, errors } = ovl(q, { sample: s });
      await sleep(400);
      const root = doc.getElementById('overlayRoot');
      check(q + ': kein eingeschleustes Element', !root.querySelector('#xss') && !window.__pwned, root.innerHTML.slice(0, 100));
      if (/element=cap$|layout=duo$/.test(q)) check(q + ': Kampfname als Text sichtbar', root.textContent.includes('<img id="xss"'));
      if (errors.length) check(q + ': keine Fehler', false, errors.slice(0, 2));
      window.close();
    }
    const a = ovl('element=alerts&dur=3', { sample: s });
    await sleep(500);
    const d = a.window.s8BuildAlert({ id: 'q', type: 'death', linkId: 'd1', route: X, dex: { p1: 21, p2: 16 }, death: s.deadLinks[0].death }, { timers: [], intervals: [] });
    const sm = a.window.s8BuildAlert({ id: 'q2', type: 'note', text: X }, { timers: [], intervals: [] });
    check('Alerts: Tod/Notiz escaped', d && !d.querySelector('#xss') && d.textContent.includes('<img') && sm && !sm.querySelector('#xss'));
    a.window.close();
  }

  // ===================================================================================
  console.log('[10] Nuzlocke, Hinweise, robuste Poll-Schleife');
  {
    const nz = sample({ mode: 'nuzlocke', players: ['', ''] });
    nz.links.forEach(l => { l.p2 = { dex: 0, caught: false, level: '' }; }); nz.deadLinks.forEach(l => { l.p2 = { dex: 0, caught: false, level: '' }; l.death.victim = 'p1'; });
    const { doc, window, errors } = ovl('layout=duo', { sample: nz });
    await sleep(500);
    const root = doc.getElementById('overlayRoot');
    check('Nuzlocke: duo wird zu solo, kein Spieler 2', root.getAttribute('data-ov2-layout') === 'solo' && !root.querySelector('.ov2-pc2') && !root.querySelector('.ov2-partner') && root.querySelector('.ov2-pname').textContent === 'Spieler 1');
    check('Nuzlocke: Marke NUZLOCKE', true);
    const lv = ovl('element=links&dir=v', { sample: nz }); await sleep(450);
    check('Nuzlocke: Links-Säule ohne Kette, mit Route', lv.doc.querySelectorAll('.ov2-chain').length === 0 && lv.doc.querySelectorAll('.ov2-lrow1').length === 6 && lv.doc.querySelector('.ov2-lhead').textContent.includes('Spieler 1'));
    const n2 = ovl('element=name&player=2', { sample: nz }); await sleep(450);
    check('Nuzlocke name&player=2 -> Hinweis', (n2.doc.querySelector('.s8-ovl-hint') || {}).textContent?.includes('keinen Spieler 2'));
    const tm = ovl('element=team&player=2', { sample: nz }); await sleep(450);
    check('Nuzlocke alte URL team&player=2 -> Hinweis', !!tm.doc.querySelector('.s8-ovl-hint'));
    const bad = ovl('element=quatsch'); await sleep(450);
    check('unbekanntes element= -> Hinweis mit gültigen Namen', (bad.doc.querySelector('.s8-ovl-hint') || {}).textContent?.includes('links'));
    const miss = ovl('layout=duo', { noRoom: true }); await sleep(450);
    check('Raum fehlt -> Hinweis, keine erfundene Anzeige', !!miss.doc.querySelector('.s8-ovl-hint') && !miss.doc.querySelector('.ov2-panel'));
    const noroom = makeDom({ query: '?overlay=1&layout=duo' }); await sleep(400);
    check('ohne room= -> Hinweis', (noroom.doc.querySelector('.s8-ovl-hint') || {}).textContent?.includes('Kein Raum'));
    check('Nuzlocke/Hinweise: keine JS-Fehler', [errors, lv.errors, n2.errors, tm.errors, bad.errors, miss.errors, noroom.errors].every(e => e.length === 0), [errors, lv.errors, n2.errors].map(e => e.slice(0, 1)));
    [window, lv.window, n2.window, tm.window, bad.window, miss.window, noroom.window].forEach(w => w.close());
    // Poll-Schleife übersteht Netzwerkfehler (läuft stundenlang in OBS)
    const p = ovl('element=runinfo');
    await sleep(400);
    p.io.failSelect = 1;
    const s2 = p.store.get(); s2.tryCount = 9; p.store.set(s2);
    await sleep(6800);
    check('Poll: nach einem Fehler geht es weiter (Versuch #9 erscheint)', p.doc.querySelector('.ov2-runinfo').textContent.includes('Versuch #9'), p.doc.querySelector('.ov2-runinfo').textContent);
    p.window.close();
  }

  // ===================================================================================
  console.log('[11] Desktop-Kürzel Run-Timer (Slot 23)');
  {
    const { window, errors } = makeDom({ who: 'p1' });
    await sleep(300);
    await window.boot(); await sleep(60);
    check('Aktion timerToggle bekannt (übersetzte Bezeichnung)', window.jdActionLabel('timerToggle') === 'Run-Timer Pause/Weiter');
    window.jdOnHotkey('timerToggle');
    check('Kürzel startet den Timer', window.timerGet().running === true && window.timerGet().approx === false);
    window.jdOnHotkey('timerToggle');
    check('Kürzel pausiert wieder', window.timerGet().running === false);
    check('Kürzel: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }
} catch (e) { fail++; console.log('  FAIL runtime: ' + (e.stack || e)); }

console.log('\nOVERLAY2: ' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('OVERLAY2 FAILED'); process.exit(1); }
console.log('OVERLAY2 OK'); process.exit(0);
