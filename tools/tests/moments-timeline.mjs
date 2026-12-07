// Feature-Test 05 "moments-timeline": Momente-Tab, eventText/eventIcon, Filter, Versuch-Wähler, Ein-Schritt-Undo, Kopieren.
// Aufruf: node tools/tests/moments-timeline.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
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
const ago = min => new Date(Date.now() - min*60000).toISOString();

const FULL = () => ({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9', shiny: true } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' },
                 death: { at: ago(1440), by: 'p2', cause: 'Krit', killer: 'Brocks Onix', level: '5', epitaph: 'Ruhe in Frieden' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [],
  events: [
    { id:'e0', ts: ago(4320), try:1, type:'attempt_end', by:'p1', links:3, dead:2 },
    { id:'e1', ts: ago(4319), try:2, type:'attempt_start', by:'p1' },
    { id:'e2', ts: ago(2880), try:2, type:'encounter', by:'p1', linkId:'l1', route:'Route 1', side:'p1', dex:16 },
    { id:'e3', ts: ago(1440), try:2, type:'death', by:'p2', linkId:'d1', route:'Route 22', dex:{p1:21,p2:29}, death:{ at: ago(1440), by:'p2', cause:'Krit', killer:'Brocks Onix', level:'5', epitaph:'Ruhe in Frieden' } },
    { id:'e4', ts: ago(30), try:2, type:'cap', by:'p1', index:3, fight:null, dir:1 },
    { id:'e5', ts: ago(5), try:2, type:'custom_x', by:'p2', result:'Kein Heilen', spins:3 },
    { id:'e5r', ts: ago(4), try:2, type:'roulette', by:'p2', result:2, text:'Kein Heilen' },
    { id:'e6', ts: ago(2), try:2, type:'shiny', by:'p2', linkId:'l3', side:'p2', dex:4 },
    { id:'e7', ts: ago(1), try:2, type:'catch', by:'p1', linkId:'l2', route:'Route 2', side:'p1', dex:10 },
    { id:'eOld', ts: ago(5000), try:1, type:'catch', by:'p2', linkId:'gone', route:'Route 3', side:'p2', dex:21 },
  ],
});

async function run(sample, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const clip = { text: null };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){} }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      if(opts.clipboard !== false){
        Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { clip.text = t; } } });
      }
      let stored = sample ? JSON.parse(JSON.stringify(sample)) : null;
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: stored }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ stored = row.state || stored; const q = { eq(){ return q; }, is(){ return q; }, select: async () => ({ data: [{id:'TESTROOM'}], error: null }) }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
      else window.localStorage.setItem('soullinkIdpAsked_TESTROOM', 'spectator'); // "Wer bist du?"-Dialog nicht öffnen
    }
  });
  const { window } = dom;
  const scripts = [...window.document.querySelectorAll('script:not([src])')];
  for (const s of scripts) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, set state(v){ state = v; }, get tab(){ return currentTabId; }, logEvent, renderAll, whoAmI, t };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(100);
  // Boot-Screen per Klick überspringen, statt boot() direkt zu rufen: sonst läuft die Boot-Sequenz nach ~5 s
  // trotzdem noch einmal (applyLanguage(gespeichert) + zweites boot()) und macht spätere Prüfungen zeitabhängig.
  if (!opts.noBoot) {
    const bs = window.document.getElementById('bootScreen');
    if (bs) bs.click();
    for (let i = 0; i < 40 && !(window.__t && window.__t.state && Array.isArray(window.__t.state.fights) && window.document.getElementById('panel-cockpit')?.classList.contains('active')); i++) await sleep(50);
  }
  await sleep(50);
  // Dialog-Bestätigung im Test automatisch mit "Ja" beantworten (jxConfirm ist global neu zuweisbar)
  window.__confirms = [];
  window.jxConfirm = async (text, o) => { window.__confirms.push({ text, o }); return opts.confirmAnswer !== false; };
  return { window, errors, api: window.__t, clip };
}
const items = d => [...d.querySelectorAll('#mtTimeline .mt-item')];
const undoBtns = d => [...d.querySelectorAll('#mtTimeline [data-undo]')];

// ---------- A: voller Beispiel-Stand, ich bin p1 ----------
{
  console.log('A: Beispiel-Stand (p1)');
  const { window, errors, api, clip } = await run(FULL(), { who: 'p1' });
  const d = window.document;
  const tab = d.querySelector('.tab[data-tab="moments"]');
  ok(tab && tab.dataset.group === 'run', 'Tab "moments" mit data-group="run"');
  ok(tab && tab.textContent.trim() === 'Momente', 'Tab-Beschriftung deutsch');
  ok(typeof window.eventText === 'function' && typeof window.eventIcon === 'function', 'globale Helfer eventText/eventIcon');
  ok(typeof window.nav !== 'undefined', 'nav (Feature 03) vorhanden');
  window.nav.showTab('moments'); await sleep(10);
  ok(api.tab === 'moments' && d.getElementById('panel-moments').classList.contains('active'), 'nav.showTab("moments") aktiviert Panel');
  const its = items(d);
  ok(its.length === 7, 'aktueller Versuch: 7 Einträge (try 2), ist '+its.length);
  ok(its[0].dataset.evId === 'e7', 'neueste oben (e7)');
  ok(its[its.length-1].dataset.evId === 'e1', 'älteste unten (e1)');
  ok(d.querySelectorAll('#mtTimeline .mt-day').length >= 3, 'nach Tag gruppiert (Heute/Gestern/...)');
  ok(/HEUTE/.test(d.querySelector('#mtTimeline .mt-day').textContent), 'erster Tag = HEUTE');
  ok(!d.querySelector('#mtTimeline .mt-rail, #mtTimeline .mt-node, #mtTimeline .mt-new'), 'schlichte Liste: keine Pixel-Schiene, keine Einflug-Animation');
  ok(/^\d\d:\d\d$/.test(its[0].querySelector('.mt-time').textContent), 'Uhrzeit HH:MM');
  ok(its[0].querySelector('.mt-icon img')?.src.includes('generation-viii/icons/10.png'), 'Mini-Icon Gen 8');
  ok(its[0].querySelector('.mt-icon img')?.dataset.fb?.includes('/sprites/pokemon/10.png'), 'Fallback spriteUrl hinterlegt');
  const death = d.querySelector('#mtTimeline .mt-item[data-ev-id="e3"]');
  ok(death && death.classList.contains('mt-c-death'), 'Tod als Todes-Eintrag markiert');
  ok(death && /Route 22/.test(death.textContent) && /Krit/.test(death.textContent) && /Brocks Onix/.test(death.textContent) && !/Ruhe in Frieden/.test(death.textContent), 'Tod: Route, Ursache, Killer (altes Epitaph nicht angezeigt)');
  ok(death && death.querySelectorAll('.mt-icon img').length === 2, 'Tod (Soullink): zwei Icons');
  const cap = d.querySelector('#mtTimeline .mt-item[data-ev-id="e4"]');
  ok(cap && cap.classList.contains('mt-c-badge') && /Orden!/.test(cap.textContent) && /Misty/.test(cap.textContent), 'Cap: Orden-Eintrag mit Kampfname ('+(cap && cap.textContent)+')');
  const rou = d.querySelector('#mtTimeline .mt-item[data-ev-id="e5"]');
  ok(rou && /custom_x: result=Kein Heilen, spins=3/.test(rou.textContent), 'unbekannter Typ generisch "Typ: Daten"');
  ok(!d.querySelector('#mtTimeline .mt-item[data-ev-id="e5r"]'), 'Altes Strafen-Rad-Event (entferntes Feature) ausgeblendet');
  ok(/SHINY/.test(d.querySelector('#mtTimeline .mt-item[data-ev-id="e6"]')?.textContent || ''), 'Shiny-Text');
  ok(/Versuch #2 gestartet/.test(d.querySelector('#mtTimeline .mt-item[data-ev-id="e1"]')?.textContent || ''), 'attempt_start mit Nummer');
  ok(/1\s*Fänge/.test(d.getElementById('mtSummary').textContent) && /1\s*Tode/.test(d.getElementById('mtSummary').textContent) && /1\s*Orden/.test(d.getElementById('mtSummary').textContent), 'Bilanz: 1 Fang, 1 Tod, 1 Orden');

  // eventText de/en
  const ev7 = api.state.events.find(e => e.id === 'e7');
  const de = window.eventText(ev7, 'de'), en = window.eventText(ev7, 'en');
  ok(/^Jonix fängt .+ auf Route 2$/.test(de), 'eventText de: '+de);
  ok(/^Jonix catches .+ on Route 2$/.test(en), 'eventText en: '+en);
  ok(window.eventText(api.state.events.find(e => e.id === 'e3'), 'en').includes('died') && window.eventText(api.state.events.find(e => e.id === 'e3'), 'en').includes('Cause: Krit'), 'eventText en: death');
  ok(/^Jemand/.test(window.eventText({ type:'revive', linkId:'x', route:'R', dex:{p1:1} }, 'de')), 'ohne ev.by: "Jemand"');
  ok(/^Someone/.test(window.eventText({ type:'revive', linkId:'x', route:'R', dex:{p1:1} }, 'en')), 'ohne ev.by: "Someone"');
  ok(window.eventText(null) === '' && typeof window.eventText({type:'x'}) === 'string', 'eventText robust bei null/leer');
  ok(window.eventIcon(ev7).endsWith('/icons/10.png') && window.eventIcon({type:'cap'}) === null, 'eventIcon: URL bzw. null');
  ok(window.eventIcon({type:'evolve', from:172, to:25}).endsWith('/25.png'), 'eventIcon evolve -> Zielart');
  ok(window.eventText(api.state.events.find(e => e.id === 'e6')).includes('eingetragen') === false, 'eigene Seite: kein "eingetragen von"');
  ok(/eingetragen von Jonix/.test(window.eventText({ type:'catch', by:'p1', side:'p2', linkId:'l1', route:'Route 1', dex:19 }, 'de')), 'für Partner eingetragen: "eingetragen von"');

  // Undo-Button nur am neuesten eigenen Eintrag
  ok(undoBtns(d).length === 1 && undoBtns(d)[0].dataset.undo === 'e7', 'Undo-Button genau einmal, am neuesten eigenen Eintrag');
  ok(!d.querySelector('#mtTimeline .mt-item[data-ev-id="e6"] [data-undo]'), 'kein Undo an fremdem Eintrag (e6)');
  // Undo catch
  undoBtns(d)[0].click(); await sleep(30);
  ok(window.__confirms.length === 1 && /Rückgängig|rückgängig/.test(window.__confirms[0].text), 'jxConfirm vor dem Undo');
  const l2 = api.state.links.find(l => l.id === 'l2');
  ok(l2.p1.caught === false, 'Undo catch: caught=false');
  const last = api.state.events[api.state.events.length - 1];
  ok(last.type === 'undo' && last.of === 'e7' && last.undoType === 'catch' && last.by === 'p1', 'undo-Event {of, undoType} erzeugt');
  ok(undoBtns(d).length === 0, 'undo-Event selbst ist nicht umkehrbar (kein Button)');
  const e7item = d.querySelector('#mtTimeline .mt-item[data-ev-id="e7"]');
  ok(e7item && e7item.classList.contains('mt-undone') && /RÜCKGÄNGIG/.test(e7item.textContent), 'rückgängig gemachter Eintrag markiert');
  ok(/Jonix macht rückgängig: „Jonix fängt/.test(d.querySelector('#mtTimeline .mt-item').textContent), 'undo-Zeile zitiert das Original');
  ok(/0\s*Fänge/.test(d.getElementById('mtSummary').textContent), 'Bilanz zählt Rückgängiges nicht');

  // Fremdes neuestes Event -> kein Button
  api.logEvent('catch', { linkId:'l2', route:'Route 2', side:'p2', dex:13 }); api.state.events[api.state.events.length-1].by = 'p2';
  api.state.links.find(l => l.id === 'l2').p2.caught = true;
  api.renderAll(); await sleep(10);
  ok(undoBtns(d).length === 0, 'Undo-Button fehlt bei fremdem neuesten Event');

  // Tod über killLink (☠) + Undo: Link zurück, Team-Slot wiederhergestellt
  const l1 = api.state.links.find(l => l.id === 'l1');
  window.killLink(l1, { cause: 'Selbstzerstörung' }); await sleep(10);
  ok(api.state.deadLinks.includes(l1) && api.state.team[0] === null, 'killLink: im Friedhof, Team-Slot frei');
  const dEv = api.state.events[api.state.events.length-1];
  ok(dEv.type === 'death' && Array.isArray(dEv.mtTeam) && dEv.mtTeam[0] === 0, 'killLink-Wrapper merkt Team-Slot (mtTeam)');
  window.nav.showTab('moments'); await sleep(10);
  ok(undoBtns(d).length === 1 && undoBtns(d)[0].dataset.undo === dEv.id, 'Undo-Button am eigenen Tod');
  undoBtns(d)[0].click(); await sleep(30);
  ok(api.state.links.includes(l1) && !api.state.deadLinks.includes(l1) && !l1.death, 'Undo death: Link zurück in links, death gelöscht');
  ok(api.state.team[0] === 'l1', 'Undo death: Team-Slot wiederhergestellt');

  // Revive über den Friedhof-Button + Undo: alte Todesdaten zurück, KEIN neues death-Event
  window.nav.showTab('graveyard'); await sleep(10);
  const restoreBtn = [...d.querySelectorAll('#graveyardBody button')].find(b => /Wiederbeleben|Zurück|Restore|wieder/i.test(b.textContent)) || d.querySelector('#graveyardBody .btn');
  restoreBtn.click(); await sleep(10);
  const d1 = api.state.links.find(l => l.id === 'd1');
  ok(d1 && api.state.events[api.state.events.length-1].type === 'revive', 'Revive geloggt');
  window.nav.showTab('moments'); await sleep(10);
  const deathsBefore = api.state.events.filter(e => e.type === 'death').length;
  undoBtns(d)[0].click(); await sleep(30);
  ok(api.state.deadLinks.some(l => l.id === 'd1') && !api.state.links.some(l => l.id === 'd1'), 'Undo revive: wieder im Friedhof');
  ok(api.state.deadLinks.find(l => l.id === 'd1').death?.cause === 'Krit' && api.state.deadLinks.find(l => l.id === 'd1').death?.epitaph === 'Ruhe in Frieden', 'Undo revive: alte Todesdaten (Ursache/Epitaph)');
  ok(api.state.events.filter(e => e.type === 'death').length === deathsBefore, 'Undo revive: kein neues death-Event');

  // Cap über die Kern-Leiste (Event-Hook rendert die sichtbare Timeline nach) + Undo
  const capBefore = api.state.levelCapIndex;
  d.getElementById('capBarNext').click(); await sleep(20);
  ok(api.state.levelCapIndex === capBefore + 1, 'Cap weiter');
  ok(items(d)[0].classList.contains('mt-t-cap'), 'sichtbare Timeline aktualisiert sich nach lokalem Event (ohne renderAll)');
  const capEvents = api.state.events.filter(e => e.type === 'cap').length;
  undoBtns(d)[0].click(); await sleep(30);
  ok(api.state.levelCapIndex === capBefore, 'Undo cap: Index zurück');
  ok(api.state.events.filter(e => e.type === 'cap').length === capEvents, 'Undo cap: kein zusätzliches cap-Event');

  // Evolve / Encounter / Shiny / Uncatch
  const l3 = api.state.links.find(l => l.id === 'l3');
  l3.p1.dex = 26; api.logEvent('evolve', { linkId:'l3', route:l3.route, side:'p1', from:25, to:26 }); api.renderAll(); await sleep(10);
  undoBtns(d)[0].click(); await sleep(30);
  ok(l3.p1.dex === 25 && l3.p1.form === null, 'Undo evolve: dex zurück auf from, form=null');
  api.state.links.push({ id:'l9', route:'Route 9', p1:{ dex:0, caught:false, level:'' }, p2:{ dex:0, caught:false, level:'' } });
  const l9 = api.state.links.find(l => l.id === 'l9');
  l9.p1.dex = 52; api.logEvent('encounter', { linkId:'l9', route:'Route 9', side:'p1', dex:52 }); api.renderAll(); await sleep(10);
  undoBtns(d)[0].click(); await sleep(30);
  ok(l9.p1.dex === 0, 'Undo encounter: dex=0');
  l3.p1.shiny = true; api.logEvent('shiny', { linkId:'l3', side:'p1', dex:25 }); api.renderAll(); await sleep(10);
  undoBtns(d)[0].click(); await sleep(30);
  ok(l3.p1.shiny === false, 'Undo shiny: Flag zurück');
  l3.p1.caught = false; api.logEvent('uncatch', { linkId:'l3', route:l3.route, side:'p1', dex:25 }); api.renderAll(); await sleep(10);
  undoBtns(d)[0].click(); await sleep(30);
  ok(l3.p1.caught === true, 'Undo uncatch: caught=true');
  // Stand veraltet (Partner hat Art geändert) -> kein Undo-Button
  api.logEvent('encounter', { linkId:'l9', route:'Route 9', side:'p2', dex:60 }); l9.p2.dex = 61; api.renderAll(); await sleep(10);
  ok(undoBtns(d).length === 0, 'kein Undo, wenn der Stand nicht mehr zum Event passt');
  // Unbekannter Typ nicht umkehrbar
  api.logEvent('custom_x', { result:'x' }); api.renderAll(); await sleep(10);
  ok(undoBtns(d).length === 0, 'fremde Feature-Typen nicht umkehrbar');

  // Filter-Chips + localStorage
  d.querySelector('#mtChips .mt-chip[data-cat="death"]').click(); await sleep(5);
  ok(items(d).length > 0 && items(d).every(i => i.classList.contains('mt-c-death')), 'Filter "Tode" zeigt nur Todes-Einträge');
  ok(window.localStorage.getItem('soullinkMtFilter') === 'death', 'Filter in localStorage');
  ok(d.querySelector('#mtChips .mt-chip[data-cat="death"]').getAttribute('aria-pressed') === 'true', 'Chip aria-pressed');
  d.querySelector('#mtChips .mt-chip[data-cat="badge"]').click(); await sleep(5);
  ok(items(d).every(i => i.classList.contains('mt-c-badge')), 'Filter "Orden"');
  d.querySelector('#mtChips .mt-chip[data-cat="other"]').click(); await sleep(5);
  ok(items(d).some(i => i.dataset.evId === 'e5'), 'Filter "Sonstiges" enthält Fremd-Typen');
  d.querySelector('#mtChips .mt-chip[data-cat="catch"]').click(); await sleep(5);
  ok(items(d).every(i => i.classList.contains('mt-c-catch')), 'Filter "Fänge"');
  // Versuch-Wähler
  const sel = d.getElementById('mtTrySel');
  ok([...sel.options].map(o => o.value).join(',') === 'cur,all,1', 'Versuch-Wähler: aktuell, alle, #1');
  sel.value = 'all'; sel.dispatchEvent(new window.Event('change')); await sleep(5);
  ok(items(d).some(i => i.dataset.evId === 'eOld'), 'alle Versuche: alter Versuch sichtbar');
  ok(/VERSUCH #1/.test(d.getElementById('mtTimeline').textContent), 'alle Versuche: Versuch-Segmente');
  ok(window.localStorage.getItem('soullinkMtTry') === 'all', 'Versuch-Auswahl in localStorage');
  sel.value = '1'; sel.dispatchEvent(new window.Event('change')); await sleep(5);
  ok(items(d).length === 1 && items(d)[0].dataset.evId === 'eOld', 'Versuch #1 einzeln');
  ok(/Jemand|Maze/.test(items(d)[0].textContent), 'Link existiert nicht mehr: Artname statt Spitzname');

  // Kopieren
  d.querySelector('#mtChips .mt-chip[data-cat="all"]').click();
  sel.value = 'cur'; sel.dispatchEvent(new window.Event('change')); await sleep(5);
  d.getElementById('mtCopyBtn').click(); await sleep(20);
  ok(clip.text && /^== Momente · FeuerRot/.test(clip.text), 'Kopieren: Kopfzeile ('+(clip.text||'').split('\n')[0]+')');
  const lines = (clip.text || '').split('\n');
  ok(lines.length === items(d).length + 1, 'Kopieren: eine Zeile pro Eintrag');
  ok(/Versuch #2 gestartet/.test(lines[1]), 'Kopieren: chronologisch (älteste zuerst)');
  ok(/\[RÜCKGÄNGIG\]/.test(clip.text), 'Kopieren: rückgängig markiert');

  // Sprachwechsel
  window.applyLanguage('en'); await sleep(10);
  ok(tab.textContent.trim() === 'Moments', 'i18n: Tab "Moments" (ist '+tab.textContent+', t='+api.t('tabMoments')+', html.lang='+d.documentElement.lang+')');
  ok(/catches|encounters|died|undid/.test(d.getElementById('mtTimeline').textContent), 'i18n: Timeline englisch');
  ok(/TODAY/.test(d.getElementById('mtTimeline').textContent), 'i18n: Tagesüberschrift englisch');
  ok(d.querySelector('#mtChips .mt-chip[data-cat="death"] span').textContent === 'Deaths', 'i18n: Chips englisch');
  window.applyLanguage('de'); await sleep(10);

  // Cockpit-Verlinkung
  window.nav.showTab('cockpit'); await sleep(20);
  const all = d.getElementById('ncAllMomentsBtn');
  ok(all && all.hidden === false, 'Cockpit: "Alle Momente" sichtbar');
  all.click(); await sleep(10);
  ok(api.tab === 'moments' && items(d).length > 0, 'Cockpit -> Momente-Tab gerendert (tab='+api.tab+', items='+items(d).length+', active='+d.getElementById('panel-moments').className+')');
  // afterRenderAll aktualisiert den sichtbaren Tab
  const n0 = items(d).length;
  api.logEvent('note', { text: 'Hallo' }); api.renderAll(); await sleep(10);
  ok(items(d).length === n0 + 1 && /note: text=Hallo/.test(items(d)[0].textContent), 'afterRenderAll: neuer Eintrag erscheint');
  // alle Tabs ohne Fehler
  for (const tb of [...d.querySelectorAll('.tab')]) { tb.click(); await sleep(3); }
  ok(errors.length === 0, 'A: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- B: Abbrechen im Dialog ändert nichts; whoAmI()===null darf Undo ----------
{
  console.log('B: Abbrechen / ohne Identität');
  const { window, errors, api } = await run(FULL(), { confirmAnswer: false });
  const d = window.document;
  ok(api.whoAmI() === null, 'keine Identität gewählt');
  window.nav.showTab('moments'); await sleep(10);
  ok(undoBtns(d).length === 1, 'whoAmI()===null: Undo erlaubt');
  undoBtns(d)[0].click(); await sleep(30);
  ok(api.state.links.find(l => l.id === 'l2').p1.caught === true && !api.state.events.some(e => e.type === 'undo'), 'Abbrechen: nichts geändert, kein undo-Event');
  ok(errors.length === 0, 'B: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- C: Partner-Sicht (p2): eigener Button fehlt am fremden Fang ----------
{
  console.log('C: p2-Sicht');
  const { window, errors } = await run(FULL(), { who: 'p2' });
  const d = window.document;
  window.nav.showTab('moments'); await sleep(10);
  ok(items(d).length === 7 && undoBtns(d).length === 0, 'p2 sieht Timeline, aber keinen Undo an p1-Fang');
  ok(errors.length === 0, 'C: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- D: alter Nuzlocke-Raum ohne events / ohne neue Felder ----------
{
  console.log('D: alter Nuzlocke-Raum');
  const old = { mode:'nuzlocke', players:['Solo',''], game:'frlg', links:[{ id:'n1', route:'Route 1', p1:{ dex:16, caught:false, level:'' }, p2:{ dex:0, caught:false, level:'' } }], deadLinks:[], team:[null,null,null,null,null,null], levelCapIndex:0, fights:null, cheats:[] };
  const { window, errors, api } = await run(old, {});
  const d = window.document;
  window.nav.showTab('moments'); await sleep(10);
  ok(/Noch keine Momente/.test(d.getElementById('mtTimeline').textContent), 'leerer Log: Hinweis');
  ok(d.getElementById('mtSummary').textContent.includes('0'), 'Bilanz 0');
  // Fang im Nuzlocke-Modus loggen -> Timeline + Undo (whoAmI = p1)
  const n1 = api.state.links[0]; n1.p1.caught = true;
  api.logEvent('catch', { linkId:'n1', route:'Route 1', side:'p1', dex:16 }); api.renderAll(); await sleep(10);
  ok(items(d).length === 1 && /^Solo fängt/.test(items(d)[0].querySelector('.mt-text').textContent), 'Nuzlocke: Text mit Spielername');
  ok(undoBtns(d).length === 1, 'Nuzlocke: Undo am eigenen Fang');
  const nd = window.eventText({ type:'death', by:'p1', linkId:'n1', route:'Route 1', dex:{p1:16, p2:0} }, 'de');
  ok(!/&/.test(nd) && !/gemeldet von/.test(nd), 'Nuzlocke: Tod nur mit einem Pokémon, ohne "gemeldet von"');
  undoBtns(d)[0].click(); await sleep(30);
  ok(n1.p1.caught === false, 'Nuzlocke: Undo catch');
  ok(errors.length === 0, 'D: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- E: Kopieren ohne Clipboard-API (Fallback) ----------
{
  console.log('E: Clipboard-Fallback');
  const { window, errors } = await run(FULL(), { who: 'p1', clipboard: false });
  const d = window.document;
  let execCalled = false;
  d.execCommand = (cmd) => { execCalled = cmd === 'copy'; return true; };
  window.nav.showTab('moments'); await sleep(10);
  d.getElementById('mtCopyBtn').click(); await sleep(20);
  ok(execCalled, 'Fallback: execCommand("copy") über Textarea');
  ok(!d.querySelector('body > textarea'), 'Fallback: Textarea wieder entfernt');
  ok(errors.length === 0, 'E: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- F: Overlay-Modus ----------
{
  console.log('F: Overlay');
  const { window, errors } = await run(FULL(), { query: '?overlay=1&room=TESTROOM&layout=compact', noBoot: true });
  await sleep(400);
  ok(typeof window.eventText === 'function', 'Overlay: Helfer vorhanden');
  ok(window.document.querySelectorAll('#mtTimeline .mt-item').length === 0, 'Overlay: Timeline nicht gerendert');
  ok(errors.length === 0, 'F: keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

console.log('MOMENTS-TIMELINE CHECKS: ' + passed + ' passed, ' + failed + ' failed');
if (failed) { console.log('MOMENTS-TIMELINE FAILED'); process.exit(1); }
console.log('MOMENTS-TIMELINE OK'); process.exit(0);
