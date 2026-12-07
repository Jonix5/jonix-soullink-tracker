// Feature-Test 11 "route-db": Routen-Datenbank, Datalist, Nächste-Route-Button, Routen-Board, routeKey-Matching.
// Aufruf: node tools/tests/route-db.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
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
function ok(cond, label){ if(cond){ passed++; } else { failed++; console.log('  FAIL: '+label); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const FULL = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '' }, p2: { dex: 19, caught: true, level: '' } },
    { id: 'l2', route: 'R2', p1: { dex: 10, caught: true, level: '' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '' }, p2: { dex: 4, caught: true, level: '' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: []
};

async function run(sample, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html',
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.HTMLElement.prototype.scrollIntoView = function(){};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = sample ? JSON.parse(JSON.stringify(sample)) : null;
      window.__stored = () => stored;
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: stored }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return ({ data: [{id:'TESTROOM'}], error: null }); } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', 'p1');
    }
  });
  const { window } = dom;
  const scripts = [...window.document.querySelectorAll('script:not([src])')];
  for (const s of scripts) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, set state(v){ state = v; }, get tab(){ return currentTabId; }, renderLinks, renderAll, applyLanguage, t, ROUTE_DB, routeKeyFor, routeLabel, rdbNextEntry, rdbStatusMap, GAME_ORDER };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (typeof window.boot === 'function') { try{ await window.boot(); }catch(e){ errors.push('boot: '+(e.stack||e)); } }
  await sleep(50);
  return { window, errors, api: window.__t };
}
const nodeByLabel = (d, label) => [...d.querySelectorAll('#rdbBoardBody .rdb-node')].find(n => n.querySelector('.rdb-n')?.firstChild?.textContent === label);
// Zeilenvertrag Paket B: Routenfeld im Inline-Editor der Zeile (wird bei Bedarf geöffnet)
const rowRoute = (d, id) => { if(!d.querySelector('#linksBody .lrow-editor[data-link-id="'+id+'"]')) d.defaultView.ucOpenEditor(id); return d.querySelector('#linksBody .lrow-editor[data-link-id="'+id+'"] .route-input'); };
const rowOf = (d, id) => d.querySelector('#linksBody .lrow[data-link-id="'+id+'"]');

// ---------- Daten (ohne DOM) ----------
{
  console.log('0: Daten & Matching');
  const { window, errors, api } = await run(FULL);
  for (const g of api.GAME_ORDER) {
    const list = api.ROUTE_DB[g];
    ok(Array.isArray(list) && list.length >= 40, 'ROUTE_DB.'+g+' hat >= 40 Orte (ist: '+(list && list.length)+')');
    ok(list && new Set(list.map(e => e.k)).size === list.length, 'ROUTE_DB.'+g+' eindeutige Schlüssel');
    ok(list && list.every(e => e.k && e.de && e.en && /^(route|city|cave|water|other)$/.test(e.kind)), 'ROUTE_DB.'+g+' Felder k/de/en/kind gültig');
  }
  ok(api.ROUTE_DB.rb === api.ROUTE_DB.yellow && api.ROUTE_DB.gs === api.ROUTE_DB.crystal && api.ROUTE_DB.dp === api.ROUTE_DB.platinum, 'Doppel-Editionen teilen sich eine Liste');
  const K = (x, g) => api.routeKeyFor(x, g);
  ok(K('Route 3','frlg') === '3-21' && K('R3','frlg') === '3-21' && K('rt. 3','frlg') === '3-21', 'R3 = Route 3 (FRLG-Map-Key 3-21)');
  ok(K('Vertania-Wald','frlg') === '1-0' && K('viridian forest','frlg') === '1-0', 'de/en gleichwertig');
  ok(K('Map 1-2','frlg') === '1-1' && K('Mondberg (B1F)','frlg') === '1-1', 'Bridge-Map-Key und Etage -> Mondberg');
  ok(K('digdas hohle','frlg') === '1-37' && K('Digda-Höhle','frlg') === '1-37', 'Umlaute/Alias');
  ok(K('Kesselberg','crystal') === 'mt-mortar' && K('Zinnturm','hgss') === 'bell-tower', 'Johto-Namen');
  ok(K('quatsch','frlg') === null && K('Route 3', 'lgpe') === null && K('', 'frlg') === null, 'unbekannt -> null');
  ok(api.routeLabel('1-0','de') === 'Vertania-Wald' && api.routeLabel('1-0','en') === 'Viridian Forest', 'routeLabel de/en');
  ok(api.routeLabel('mt-coronet','de') === 'Kraterberg', 'routeLabel sucht in allen Editionen');
  ok(errors.length === 0, 'keine JS-Fehler (0): '+errors.slice(0,3).join(' | '));
  window.close();
}

// ---------- A: FRLG-Raum mit Beispiel-Stand ----------
{
  console.log('A: FRLG Beispiel-Stand');
  const { window, errors, api } = await run(FULL);
  const d = window.document;
  const dl = d.getElementById('rdb-datalist');
  const vals = dl ? [...dl.querySelectorAll('option')].map(o => o.value) : [];
  ok(dl && vals.includes('Route 1') && vals.includes('Vertania-Wald') && vals.includes('Mondberg'), 'Datalist enthält FRLG-Routen (de)');
  ok(vals.length === api.ROUTE_DB.frlg.length, 'Datalist: ein Eintrag je Ort');
  ok(rowRoute(d, 'l1').getAttribute('list') === 'rdb-datalist', 'Routenfeld im Editor hat list=rdb-datalist');
  ok(rowOf(d, 'l1').querySelector('.route-kind')?.textContent === 'Route' && rowOf(d, 'l3').querySelector('.route-kind')?.textContent === 'Gebiet', 'Lesezeile zeigt die Ortsart (Route/Gebiet) aus der Routen-DB', [rowOf(d, 'l1').querySelector('.route-kind')?.textContent, rowOf(d, 'l3').querySelector('.route-kind')?.textContent]);
  window.ucCloseEditor();
  const btn = d.getElementById('rdb-nextBtn');
  ok(btn && btn.previousElementSibling?.id === 'addLinkBtn', 'Nächste-Route-Button steht neben #addLinkBtn');
  ok(btn && /Nächste: Route 3/.test(btn.textContent) && !/[▶→]/.test(btn.textContent), 'Button schlägt Route 3 vor, ohne Pfeil-Symbol (ist: '+(btn && btn.textContent)+')');
  btn.click(); await sleep(20);
  const last = api.state.links[api.state.links.length - 1];
  ok(last.route === 'Route 3' && last.routeKey === '3-21', 'Klick legt Link "Route 3" mit routeKey 3-21 an');
  ok(/Mondberg/.test(d.getElementById('rdb-nextBtn').textContent), 'danach wird Mondberg vorgeschlagen');
  ok(rowOf(d, last.id)?.classList.contains('rdb-flash'), 'neue Zeile wird hervorgehoben');
  ok(d.activeElement && d.activeElement.classList.contains('mon-input') && d.activeElement.closest('.lrow-editor')?.dataset.linkId === last.id, 'Editor der neuen Zeile offen, Pokémon-Feld fokussiert');
  // routeKey bevorzugt (Bridge-Format), Text leer
  api.state.links.push({ id: 'b1', route: '', routeKey: '1-2', p1: { dex: 41, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } });
  api.renderLinks(); await sleep(10);
  ok(api.rdbStatusMap('frlg').get('1-1')?.status === 'open', 'routeKey "1-2" (Bridge) zählt als Mondberg, Status offen');
  ok(/Route 4/.test(d.getElementById('rdb-nextBtn').textContent), 'Nächste Route überspringt den per routeKey belegten Mondberg');
  // Board
  window.nav.showTab('routes'); await sleep(20);
  ok(api.tab === 'routes' && d.getElementById('panel-routes').classList.contains('active'), 'Tab "Routen" aktiv');
  ok(d.querySelector('.tab[data-tab="routes"]')?.dataset.group === 'run', 'Tab gehört zur Gruppe run');
  const nodes = d.querySelectorAll('#rdbBoardBody .rdb-node');
  ok(nodes.length === api.ROUTE_DB.frlg.length, 'Board: ein Knoten pro Ort ('+nodes.length+')');
  const st = l => nodeByLabel(d, l)?.className || '';
  ok(/st-active/.test(st('Route 1')), 'Route 1 aktiv (grün)');
  ok(/st-failed/.test(st('Route 2')), 'Route 2 nicht gefangen (R2-Schreibweise erkannt)');
  ok(/st-active/.test(st('Vertania-Wald')), 'Vertania-Wald aktiv (englisch eingetragen)');
  ok(/st-dead/.test(st('Route 22')), 'Route 22 tot (Friedhof)');
  ok(/st-open/.test(st('Route 3')), 'Route 3 offen (leer angelegt)');
  ok(/st-open/.test(st('Mondberg')), 'Mondberg offen (eine Seite)');
  ok(/st-none/.test(st('Route 4')) && /is-next/.test(st('Route 4')), 'Route 4 unbesucht + als nächste markiert');
  ok(/is-opt/.test(st('Alabastia')), 'Städte gestrichelt/optional');
  const main = api.ROUTE_DB.frlg.filter(e => !e.opt).length;
  ok(d.querySelector('.rdb-prog-num')?.textContent === '6 / '+main+' Orte besucht', 'Fortschritt "6 / '+main+' Orte besucht" (ist: '+d.querySelector('.rdb-prog-num')?.textContent+')');
  ok(d.querySelectorAll('.rdb-bar > i').length === 4, 'Fortschrittsbalken mit 4 Status-Segmenten');
  ok(nodeByLabel(d, 'Route 1').querySelectorAll('.rdb-mon').length === 2, 'Knoten zeigt beide Pokémon');
  // Optionale ausblenden
  const opt = d.getElementById('rdbShowOpt'); opt.checked = false; opt.dispatchEvent(new window.Event('change'));
  ok(!nodeByLabel(d, 'Alabastia') && window.localStorage.getItem('soullinkRdbShowOpt') === '0', 'Optionale Orte ausblendbar (localStorage)');
  opt.checked = true; opt.dispatchEvent(new window.Event('change'));
  // Ohne Auswahl zeigt das Detail die nächste Route
  const det = () => d.getElementById('rdbDetail');
  ok(/Route 4/.test(det().querySelector('.up-card-h')?.textContent || '') && nodeByLabel(d, 'Route 4').classList.contains('sel'), 'Detail zeigt ohne Auswahl die nächste Route (Route 4)');
  ok(!!det().querySelector('[data-rdb-act="create"]'), 'Detail: "Link hier anlegen" für unbesuchten Ort');
  // Klick auf vorhandenen Ort -> Auswahl + Detail, dann "Link anzeigen" -> Links-Tab + Zeile
  nodeByLabel(d, 'Route 2').querySelector('.rdb-node-btn').click(); await sleep(20);
  ok(api.tab === 'routes' && nodeByLabel(d, 'Route 2').classList.contains('sel') && /Route 2/.test(det().textContent), 'Klick auf Route 2 wählt den Ort aus (Detail rechts)');
  ok(det().querySelectorAll('.rdb-det-mon').length === 2 && !det().querySelector('[data-rdb-act="create"]'), 'Detail: beide Pokémon, kein zweites Anlegen');
  det().querySelector('[data-rdb-act="show"]').click(); await sleep(20);
  ok(api.tab === 'links' && rowOf(d, 'l2').classList.contains('rdb-flash'), '"Link anzeigen" -> Links-Tab, Zeile hervorgehoben');
  // Unbesuchter Ort -> Auswahl, dann "Link hier anlegen" -> neuer Link
  window.nav.showTab('routes'); await sleep(10);
  const before = api.state.links.length;
  nodeByLabel(d, 'Felstunnel').querySelector('.rdb-node-btn').click(); await sleep(20);
  ok(api.state.links.length === before && api.tab === 'routes', 'Klick auf Felstunnel legt noch nichts an (nur Auswahl)');
  det().querySelector('[data-rdb-act="create"]').click(); await sleep(20);
  const nl = api.state.links[api.state.links.length - 1];
  ok(api.state.links.length === before + 1 && nl.route === 'Felstunnel' && nl.routeKey === '1-81' && api.tab === 'links', '"Link hier anlegen" bei Felstunnel legt Link an und wechselt zu Links');
  // Toter Ort -> "Im Friedhof ansehen" statt neuem Link
  window.nav.showTab('routes'); await sleep(10);
  const b2 = api.state.links.length;
  nodeByLabel(d, 'Route 22').querySelector('.rdb-node-btn').click(); await sleep(20);
  ok(!!det().querySelector('[data-rdb-act="grave"]') && det().querySelector('.up-chip.danger'), 'Detail toter Ort: Status tot + Friedhof-Knopf');
  det().querySelector('[data-rdb-act="grave"]').click(); await sleep(20);
  ok(api.state.links.length === b2 && api.tab === 'graveyard', 'Toter Ort -> Friedhof, kein neuer Link');
  // Routenfeld manuell ändern -> routeKey folgt, unbekannt markiert
  window.nav.showTab('links'); await sleep(10);
  let inp = rowRoute(d, 'l2');
  inp.value = 'Mt. Moon'; inp.dispatchEvent(new window.Event('input')); inp.dispatchEvent(new window.Event('change'));
  const l2 = api.state.links.find(l => l.id === 'l2');
  ok(l2.route === 'Mt. Moon' && l2.routeKey === '1-1', 'Eingabe "Mt. Moon" setzt routeKey 1-1');
  ok(inp.classList.contains('rdb-dupe') && rowOf(d, 'l2').querySelector('.route-name').classList.contains('rdb-dupe'), 'Mondberg jetzt doppelt -> Dupe-Markierung (Feld und Lesezeile)');
  inp.value = 'Irgendwo'; inp.dispatchEvent(new window.Event('input')); inp.dispatchEvent(new window.Event('change'));
  ok(!('routeKey' in l2) && inp.classList.contains('rdb-unknown'), 'unbekannter Text entfernt routeKey + Unbekannt-Markierung');
  // Sprachwechsel
  api.applyLanguage('en'); await sleep(20);
  const vals2 = [...d.querySelectorAll('#rdb-datalist option')].map(o => o.value);
  ok(vals2.includes('Viridian Forest') && !vals2.includes('Vertania-Wald'), 'Sprachwechsel baut Datalist englisch neu');
  ok(/^Next: /.test(d.getElementById('rdb-nextBtn').textContent.trim()), 'Button englisch');
  ok(d.querySelector('.tab[data-tab="routes"]').textContent === 'Routes', 'Tab-Beschriftung englisch');
  window.nav.showTab('routes'); await sleep(10);
  ok(!!nodeByLabel(d, 'Viridian Forest') && /locations visited/.test(d.querySelector('.rdb-prog-num').textContent) && /Create /.test(d.getElementById('rdbBoardNextBtn').textContent), 'Board englisch');
  await sleep(600);
  const stored = window.__stored();
  ok(stored && stored.links.some(l => l.routeKey === '3-21'), 'routeKey wird gespeichert');
  ok(errors.length === 0, 'keine JS-Fehler (A): '+errors.slice(0,3).join(' | '));
  window.close();
}

// ---------- B: leerer FRLG-Raum -> Route 1, dann nächste laut Liste ----------
{
  console.log('B: leerer Raum');
  const { window, errors, api } = await run({ mode:'soullink', players:['',''], game:'frlg', generations:[1,2,3], links:[], deadLinks:[], team:[null,null,null,null,null,null], fights:null, cheats:[] });
  const d = window.document;
  const btn = d.getElementById('rdb-nextBtn');
  ok(btn && /Route 1$/.test(btn.textContent.trim()), 'leerer Raum: Nächste Route: Route 1');
  btn.click(); await sleep(10);
  ok(api.state.links[0]?.route === 'Route 1', 'erster Klick legt Route 1 an');
  const expected = api.ROUTE_DB.frlg.filter(e => !e.opt)[1].de;
  ok(d.getElementById('rdb-nextBtn').textContent.trim().endsWith(expected), 'danach nächste Route laut Liste ('+expected+')');
  d.getElementById('rdb-nextBtn').click(); await sleep(10);
  ok(api.state.links[1]?.route === expected, 'zweiter Klick legt '+expected+' an');
  ok(errors.length === 0, 'keine JS-Fehler (B): '+errors.slice(0,3).join(' | '));
  window.close();
}

// ---------- C: Spiel ohne Daten ----------
{
  console.log('C: Spiel ohne Daten');
  const { window, errors, api } = await run({ mode:'soullink', players:['A','B'], game:'lgpe', generations:[1], links:[{ id:'x1', route:'Route 3', p1:{dex:1,caught:true,level:''}, p2:{dex:4,caught:true,level:''} }], deadLinks:[], team:[null,null,null,null,null,null], fights:null, cheats:[] });
  const d = window.document;
  ok(d.getElementById('rdb-nextBtn')?.hidden === true, 'Button versteckt');
  ok(!rowRoute(d, 'x1').hasAttribute('list') && !rowRoute(d, 'x1').classList.contains('rdb-unknown'), 'Eingabe bleibt frei (keine Datalist, keine Markierung)');
  window.nav.showTab('routes'); await sleep(10);
  ok(!!d.querySelector('#rdbBoardBody .rdb-nodata'), 'Board zeigt Hinweis');
  ok(api.rdbNextEntry('lgpe') === null, 'rdbNextEntry -> null');
  ok(errors.length === 0, 'keine JS-Fehler (C): '+errors.slice(0,3).join(' | '));
  window.close();
}

// ---------- D: alter Nuzlocke-Raum (Rot/Blau, ohne neue Felder) ----------
{
  console.log('D: Nuzlocke Rot/Blau');
  const { window, errors, api } = await run({ mode:'nuzlocke', players:['Solo',''], game:'rb', links:[
    { id:'n1', route:'Route 1', p1:{dex:16,caught:true}, p2:{dex:0,caught:false} },
    { id:'n2', route:'route 22', p1:{dex:19,caught:false}, p2:{dex:0,caught:false} } ], deadLinks:[], team:[], cheats:[] });
  const d = window.document;
  ok(/Route 2$/.test(d.getElementById('rdb-nextBtn').textContent.trim()), 'Rot/Blau: nach Route 1 + 22 folgt Route 2');
  window.nav.showTab('routes'); await sleep(10);
  ok(/st-active/.test(nodeByLabel(d, 'Route 1')?.className), 'Nuzlocke: p1 gefangen = aktiv');
  ok(/st-failed/.test(nodeByLabel(d, 'Route 22')?.className), 'Nuzlocke: p1 nicht gefangen = nicht gefangen');
  ok(nodeByLabel(d, 'Route 1').querySelectorAll('.rdb-mon').length === 1, 'Nuzlocke: nur ein Sprite');
  ok(errors.length === 0, 'keine JS-Fehler (D): '+errors.slice(0,3).join(' | '));
  window.close();
}

// ---------- E: Overlay-Modus bleibt ruhig ----------
{
  console.log('E: Overlay');
  const vc = new VirtualConsole(); const errors = [];
  vc.on('jsdomError', e => errors.push(String(e.message || e))); vc.on('error', (...a) => errors.push(a.join(' '))); vc.on('warn', ()=>{}); vc.on('log', ()=>{});
  const dom = new JSDOM(html, { url: 'http://localhost:8791/soullink-tracker.html?overlay=1&room=TESTROOM', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window){ window.HTMLCanvasElement.prototype.getContext = () => null; window.matchMedia = () => ({ matches:false, addEventListener(){}, addListener(){} }); window.requestAnimationFrame = cb => setTimeout(()=>cb(0),0);
      const st = JSON.parse(JSON.stringify(FULL));
      window.supabase = { createClient: () => ({ from: () => ({ select(){ return { eq(){ return { single: async () => ({ data:{ state: st }, error:null }) }; } }; } }), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) }; } });
  for (const s of [...dom.window.document.querySelectorAll('script:not([src])')]) { try { dom.window.eval(s.textContent); } catch (e) { errors.push('eval: '+e.message); } }
  await sleep(400);
  ok(errors.length === 0, 'Overlay ohne Fehler: '+errors.slice(0,3).join(' | '));
  dom.window.close();
}

console.log(`route-db: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
