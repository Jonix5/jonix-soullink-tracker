// Regressionstest "feature-interplay": Fehler, die erst im Zusammenspiel mehrerer Features auftraten.
// Je Fall ein Szenario:
//  1) (entfallen: Zuschauer-Modus 14 wurde entfernt)
//  2) OBS-Overlay escaped Kampfname/Level (kein HTML aus dem Raum-Stand im Overlay)
//  3) Kern escaped Spielernamen/Routen/Level (Banner, Team-Builder, Pokédex-Check, Friedhof, Team-Bewertung)
//  4) mergeStates: Tod ist endgültig (lokal begraben + remote bearbeitet und umgekehrt)
//  5) Todesdaten aus 06 (cause-Schlüssel, levels je Seite) werden von 05/07 richtig gelesen, Altformat auch
//  6) Archiv (07) behält levels (und Altdaten wie epitaphs/candles) und routeKey (mit Längen-Begrenzung)
//  7) Desktop-Hotkey newRoute (23) respektiert die Kürzel-Sperre (10)
//  8) kbBlocked() gilt unter der "Geschafft!"-Textbox (07)
//  9) Navigation (03): [ / ] wechseln hinter jxModal / "Geschafft!" nicht die Tab-Gruppe
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/feature-interplay.mjs soullink-tracker.html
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
function ok(cond, label, extra){ if(cond){ passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

const base = (extra) => Object.assign({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 0,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Vertania-Wald', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [], team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [], events: [], archive: []
}, extra || {});

// jsdom-Seite mit gestubbtem Supabase (verkettbares update().eq().eq()/is(), optional rev-sicher wie der echte Server)
async function makeDom(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const rooms = { TESTROOM: clone(opts.state || base()) };
  const io = { writes: [], conflicts: 0, fetches: [], sent: [] };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''), runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      window.fetch = async (u) => { io.fetches.push(String(u)); return { ok: true, status: 204, headers: { get(){ return null; } }, json: async () => ({}), text: async () => '' }; };
      const table = () => {
        let code = null;
        const q = { eq(col, v){ if(col === 'id') code = v; return q; }, is(){ return q; },
          single: async () => rooms[code] ? ({ data: { state: clone(rooms[code]) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }),
          select(){ return q; } };
        return {
          select(){ return q; },
          update(row){
            let id = null, rev = null, revSet = false;
            const u = { eq(col, v){ if(col === 'id') id = v; else if(col === 'state->>rev'){ rev = v; revSet = true; } return u; },
              is(col){ if(col === 'state->>rev'){ rev = null; revSet = true; } return u; },
              select: async () => {
                const cur = rooms[id]; const curRev = cur && typeof cur.rev === 'number' ? String(cur.rev) : null;
                if(opts.honorRev && revSet && curRev !== rev){ io.conflicts++; return { data: [], error: null }; }
                io.writes.push('update'); rooms[id] = clone(row.state); return { data: [{ id }], error: null };
              } };
            return u;
          },
          upsert: async (row) => { io.writes.push('upsert'); rooms[row.id] = clone(row.state); return { error: null }; },
          insert: async () => ({ error: null }),
        };
      };
      window.supabase = { createClient: () => ({ from: () => table(), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async (m) => { io.sent.push(m); return 'ok'; }, track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkMotion', '0');
      if(opts.who){ window.localStorage.setItem('soullinkWho_TESTROOM', opts.who); window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1'); }
      if(opts.jonixDesktop) window.jonixDesktop = opts.jonixDesktop;
    }
  });
  const { window } = dom;
  const doc = window.document;
  const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
  for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  const G = e => window.__G(e);
  const key = (k, target) => (target || doc.body).dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const toasts = () => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);
  const S = { window, doc, G, key, toasts, rooms, io, errors };
  if(!opts.noBoot){
    await sleep(100);
    const bs = doc.getElementById('bootScreen'); if (bs) bs.click();
    for (let i = 0; i < 120 && !G('appReady'); i++) await sleep(50);
    await sleep(200);
  }
  return S;
}
const jsErrors = S => S.errors.filter(e => !/Not implemented|scrollIntoView/.test(e));

try {
  // ---------------- 2) Overlay-XSS ----------------
  console.log('[2] OBS-Overlay escaped Kampfname/Level');
  // Overlay 2.0: layout=compact ist jetzt die Leiste (ohne Kampfnamen), der Kampfname steht im Baustein element=cap
  for (const q of ['?overlay=1&room=TESTROOM', '?overlay=1&room=TESTROOM&layout=compact', '?overlay=1&room=TESTROOM&layout=fullscreen', '?overlay=1&room=TESTROOM&element=runinfo', '?overlay=1&room=TESTROOM&element=cap']) {
    const st = base({ fights: [{ name: '<img id="xssFight" src="x">', nameEn: '<img id="xssFight" src="x">', levels: [14, 12] }] });
    st.links[0].p1.level = '<img id="xssLv" src="x">';
    const S = await makeDom({ query: q, state: st, noBoot: true });
    await sleep(900);
    const root = S.doc.getElementById('overlayRoot');
    ok(root && !root.querySelector('#xssFight') && !root.querySelector('#xssLv'), q + ': kein eingeschleustes <img>');
    if(/element=cap|layout=fullscreen|overlay=1&room=TESTROOM$/.test(q)) ok(root && root.textContent.includes('<img id="xssFight"'), q + ': Kampfname als Text sichtbar', root && root.textContent.slice(0, 200));
    S.window.close();
  }

  // ---------------- 3) Kern-XSS ----------------
  console.log('[3] Kern escaped Spielernamen/Routen/Level');
  {
    const st = base({ players: ['<img id="xssName" src="x">', 'Maze'] });
    st.links[1] = { id: 'l2', route: '<img id="xssRoute" src="x">', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: true, level: '' } };
    st.deadLinks = [{ id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '<img id="xssLv" src="x">' }, p2: { dex: 29, caught: true, level: '4' } }];
    const S = await makeDom({ state: st, who: 'p1' });
    const { doc, G } = S;
    G('renderAll()'); await sleep(50);
    ok(!doc.querySelector('#pkmnBanner #xssName') && doc.getElementById('pkmnBanner').textContent.includes('<img id="xssName"'), 'Banner: Name als Text');
    ok(!doc.querySelector('#teamAvailableWrap #xssRoute') && !doc.querySelector('#teamAvailableWrap #xssName'), 'Team-Builder: Route/Name escaped');
    ok(doc.getElementById('teamAvailableWrap').textContent.includes('<img id="xssRoute"'), 'Team-Builder: Route als Text');
    // Name der Art #13 in der aktuell geladenen Sprache (Datenbestand kann je nach Boot-Pfad de/en sein)
    const term = G('POKEMON.find(p=>p[0]===13)[1].toLowerCase()');
    const ds = doc.getElementById('dexSearch'); ds.value = term; ds.dispatchEvent(new S.window.Event('input', { bubbles: true })); await sleep(50);
    ok(!doc.querySelector('#checkResult #xssRoute') && !doc.querySelector('#checkResult #xssName'), 'Pokédex-Check: Route/Name escaped');
    ok(doc.getElementById('checkResult').textContent.includes('<img id="xssRoute"'), 'Pokédex-Check: Route als Text', doc.getElementById('checkResult').textContent.slice(0, 200));
    ok(!doc.querySelector('#graveyardBody #xssLv'), 'Friedhof: Level escaped');
    ok(!doc.querySelector('#teamRatingTop #xssName') && !doc.querySelector('#teamWeaknessWrap #xssName'), 'Team-Bewertung: Name escaped');
    ok(!doc.querySelector('#xssName, #xssRoute, #xssLv'), 'nirgends eingeschleustes <img>', [...doc.querySelectorAll('#xssName, #xssRoute, #xssLv')].map(e => (e.parentElement.closest('[id]') || {}).id));
    ok(jsErrors(S).length === 0, '[3] keine JS-Fehler', jsErrors(S).slice(0, 3));
    S.window.close();
  }

  // ---------------- 4–6, 8, 9) Spieler-Raum ----------------
  {
    const st = base({ rev: 5 });
    const S = await makeDom({ state: st, who: 'p1', honorRev: true });
    const { G, doc, key, rooms } = S;
    ok(G('appReady') && G('roomCode') === 'TESTROOM', 'Spieler-Raum gebootet');

    console.log('[4] mergeStates: Tod ist endgültig');
    // Partner ändert gleichzeitig l1 (Level) und speichert (rev 6), wir begraben l1 über die Todes-Zeremonie
    const remote = clone(rooms.TESTROOM); remote.links.find(l => l.id === 'l1').p2.level = '13'; remote.rev = 6; rooms.TESTROOM = remote;
    await G("dcBury('l1', { victim:'both', cause:'crit', killer:'Rocko', levels:{p1:'12',p2:'11'}, fightIndex:0 })");
    await sleep(1500);
    const db = rooms.TESTROOM;
    ok(S.io.conflicts >= 1, 'Konflikt ist aufgetreten (Szenario greift)', S.io.conflicts);
    ok(!db.links.some(l => l.id === 'l1') && db.deadLinks.some(l => l.id === 'l1'), 'DB: l1 bleibt im Friedhof', { links: db.links.map(l => l.id), dead: db.deadLinks.map(l => l.id) });
    const dl = db.deadLinks.find(l => l.id === 'l1') || {};
    ok(dl.p2 && dl.p2.level === '13', 'DB: Remote-Feldänderung übernommen', dl.p2);
    ok(dl.death && dl.death.cause === 'crit' && dl.death.victim === 'both', 'DB: death von der begrabenden Seite', dl.death);
    ok(!db.team.includes('l1'), 'DB: Team-Slot leer', db.team);
    ok(!G("state.links.some(l=>l.id==='l1')"), 'lokal: l1 nicht wieder lebendig');
    // Symmetrisch: remote tot, lokal nur bearbeitet ⇒ tot, lokale Feldänderung bleibt
    const m = G(`(function(){
      const b = { players:['A','B'], team:['x',null,null,null,null,null], links:[{ id:'x', route:'R', p1:{dex:1,caught:true,level:'5'}, p2:{dex:4,caught:true,level:'5'} }], deadLinks:[], events:[] };
      const l = JSON.parse(JSON.stringify(b)); l.links[0].p1.nick = 'Blubb';
      const r = JSON.parse(JSON.stringify(b)); const x = r.links.pop(); x.death = { at:'t', by:'p2', cause:'Freitext' }; r.deadLinks.push(x); r.team[0] = null; r.rev = 9;
      return JSON.stringify(mergeStates(b, l, r));
    })()`);
    const mo = JSON.parse(m);
    ok(mo.links.length === 0 && mo.deadLinks.length === 1 && mo.deadLinks[0].p1.nick === 'Blubb' && mo.deadLinks[0].death.cause === 'Freitext', 'Merge symmetrisch: remote tot + lokale Änderung', mo);
    ok(mo.team[0] === null, 'Merge symmetrisch: Team-Slot leer', mo.team);

    console.log('[5] Todesdaten beider Formate');
    const ev = JSON.parse(G("JSON.stringify(state.events.filter(e=>e.type==='death').slice(-1)[0] || null)"));
    ok(ev && ev.death && ev.death.cause === 'crit', 'Death-Event im Format von 06', ev && ev.death);
    const mt = S.window.eventText(ev, 'de');
    ok(/Volltreffer/.test(mt) && !/Ursache: crit/.test(mt), '05 Momente: Ursache übersetzt', mt);
    ok(/12/.test(mt) && !/Ruhe sanft/.test(mt), '05 Momente: Level aus levels, kein Epitaph mehr', mt);
    const det = G("aahDetailsHtml(aahBuildEntry('other',''))");
    ok(/aah-det-cause[^>]*><svg[^>]*px-ic-grave[\s\S]*?<\/svg>Volltreffer</.test(det), '07 Archiv-Detail: Ursache übersetzt (Grab-Icon statt ✝)', (det.match(/aah-det-cause[\s\S]{0,40}/) || [])[0]);
    // Altformat (Freitext) bleibt lesbar
    const legacy = { id: 'lg', ts: new Date().toISOString(), try: 2, type: 'death', by: 'p1', linkId: 'zz', route: 'Route 9', dex: { p1: 16, p2: 19 }, death: { cause: 'Selbstzerstörung', level: '7', epitaph: 'War schön' } };
    const mt2 = S.window.eventText(legacy, 'de');
    ok(/Selbstzerstörung/.test(mt2) && /7/.test(mt2), '05 Momente: Altformat', mt2);
    ok(G("typeof deathCauseText === 'function'") && G("deathCauseText({cause:'misplay'})") === G("dcCauseLabel('misplay')") && G("deathLevelText({victim:'p2', levels:{p1:'5', p2:'6'}})") === '6' && G("deathLevelText({level:'9'})") === '9' && G("typeof deathEpitaphText") === 'undefined', 'Kern-Helfer: Schlüssel, Opfer-Seite, Altformat');

    console.log('[6] Archiv behält Todes-Details und routeKey');
    const cl = JSON.parse(G(`JSON.stringify(aahCompactLink({ id:'d9', route:'Route 22', routeKey:'3-40', p1:{dex:21,caught:true,level:'5'}, p2:{dex:29,caught:true,level:'4'},
      death:{ at:'2026-09-01T10:00:00Z', by:'p1', victim:'p1', cause:'crit', killer:'Rocko', levels:{p1:'5',p2:'4'}, epitaphs:{p1:'${'x'.repeat(200)}', p2:'Nie vergessen'}, candles:{p1:3,p2:2}, fightIndex:0 } }, false))`));
    ok(cl.routeKey === '3-40', 'aahCompactLink: routeKey', cl.routeKey);
    ok(cl.death && cl.death.levels && cl.death.levels.p1 === '5' && cl.death.candles && cl.death.candles.p2 === 2 && cl.death.epitaphs && cl.death.epitaphs.p2 === 'Nie vergessen', 'aahCompactDeath: levels/epitaphs/candles', cl.death);
    const ep1 = (cl.death && cl.death.epitaphs && cl.death.epitaphs.p1) || '';
    ok(ep1.length === 80, 'aahCompactDeath: Länge begrenzt', ep1.length);
    const ex = JSON.parse(G(`JSON.stringify(aahExpandLink(${JSON.stringify(cl)}, true))`));
    ok(ex.routeKey === '3-40' && ex.death && ex.death.epitaphs && ex.death.epitaphs.p2 === 'Nie vergessen' && ex.death.levels.p2 === '4', 'aahExpandLink: routeKey + Details zurück', ex);

    console.log('[8] "Geschafft!" sperrt Kürzel');
    G("aahShowHof(aahBuildEntry('champion',''))"); await sleep(60);
    ok(doc.body.classList.contains('jx-modal-active') && !!doc.querySelector('#jxModalRoot .aah-done'), 'HoF offen');
    ok(G('kbBlocked()') === true, 'kbBlocked() unter HoF');
    const nh = G('state.links.length'), tabH = G('currentTabId');
    key('n'); key('g'); key('?'); await sleep(60);
    ok(G('state.links.length') === nh, '"n" unter HoF wirkungslos', G('state.links.length'));
    ok(G('currentTabId') === tabH, 'Tab-Kürzel unter HoF wirkungslos', G('currentTabId'));

    console.log('[9] [ / ] hinter HoF und jxModal');
    key(']'); await sleep(40);
    ok(G('currentTabId') === tabH, '"]" unter HoF wechselt nicht', G('currentTabId'));
    G('aahCloseHof()'); await sleep(200);
    ok(!doc.body.classList.contains('jx-modal-active') && !doc.querySelector('#jxModalRoot .aah-done'), 'HoF geschlossen');
    const t0 = G('currentTabId');
    key(']'); await sleep(40);
    ok(G('currentTabId') !== t0, 'Gegenprobe: "]" wechselt ohne Dialog', [t0, G('currentTabId')]);
    G("jxConfirm('Test?')"); await sleep(80);
    ok(doc.body.classList.contains('jx-modal-active'), 'jxModal offen');
    const t1 = G('currentTabId');
    key(']', doc.querySelector('#jxModalRoot button') || doc.body); await sleep(40);
    ok(G('currentTabId') === t1, '"]" hinter jxModal wirkungslos', [t1, G('currentTabId')]);
    key('[', doc.body); await sleep(40);
    ok(G('currentTabId') === t1, '"[" hinter jxModal wirkungslos', [t1, G('currentTabId')]);
    ok(jsErrors(S).length === 0, 'keine JS-Fehler', jsErrors(S).slice(0, 3));
    S.window.close();
  }

  // ---------------- 7) Desktop-Hotkeys ----------------
  console.log('[7] Desktop-Hotkey newRoute respektiert die Kürzel-Sperre');
  {
    let hotkeyCb = null;
    const stub = { version: '2', overlayBase: 'http://127.0.0.1:7788', port: 7788, onHotkey: cb => { hotkeyCb = cb; }, onNotice(){}, onUpdate(){},
      getSettings: async () => ({ settings: { port: 7788, hotkeys: {} }, hotkeyStatus: {}, info: {} }), setSettings: async () => ({}), suspendHotkeys: async () => ({}), setContext: async () => true,
      relayStatus: async () => ({ running: true, port: 7777 }), updateStatus: async () => ({ state: 'disabled', reason: 'dev' }) };
    const S = await makeDom({ who: 'p1', jonixDesktop: stub });
    const { G, doc } = S;
    ok(typeof hotkeyCb === 'function' && G('appReady'), 'Desktop-Stub verbunden, Raum gebootet');
    // Todes-Zeremonie (jxModal) offen
    const row = doc.querySelector('#linksBody .lrow[data-link-id="l1"]');
    const skull = row && row.querySelector('[data-uc-act="kill"]');
    if(skull) skull.click(); else G("jxConfirm('Test?')");
    await sleep(100);
    ok(doc.body.classList.contains('jx-modal-active'), 'Dialog offen');
    const n0 = G('state.links.length');
    hotkeyCb('newRoute'); await sleep(150);
    ok(G('state.links.length') === n0, 'newRoute hinter Dialog wirkungslos', G('state.links.length'));
    ok(jsErrors(S).length === 0, '[7] keine JS-Fehler', jsErrors(S).slice(0, 3));
    S.window.close();
  }
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}
console.log(`cross-review: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
