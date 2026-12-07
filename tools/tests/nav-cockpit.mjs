// Feature-Test 03 "nav-cockpit" (Paket A): Seitenleiste mit 6 Gruppen, Zähler, Tastatur, Cockpit, Cap-Wächter, Touch-Team-Builder, A11y.
// Aufruf: node tools/tests/nav-cockpit.mjs soullink-tracker.html   (braucht jsdom aus tools/node_modules bzw. dem Harness)
setTimeout(() => { console.log("TIMEOUT: test did not finish in 180s"); process.exit(2); }, 180000);
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// jsdom aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner (SOULLINK_HARNESS)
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
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
    { id: 'l4', route: 'Route 3', p1: { dex: 21, caught: true, level: 'Lv. 10' }, p2: { dex: 32, caught: true, level: '10/11' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [],
  events: [
    { id:'e1', ts: new Date().toISOString(), try:2, type:'encounter', by:'p1', linkId:'l1', route:'Route 1', side:'p1', dex:16 },
    { id:'e2', ts: new Date().toISOString(), try:2, type:'catch', by:'p1', linkId:'l1', route:'Route 1', side:'p1', dex:16 },
    { id:'e3', ts: new Date(Date.now()-86400000*2).toISOString(), try:2, type:'death', by:'p2', linkId:'d1', route:'Route 22', dex:{p1:21,p2:29}, death:{} },
    { id:'e4', ts: new Date().toISOString(), try:2, type:'cap', by:'p1', index:3, fight:'Misty', dir:1 },
    { id:'e5', ts: new Date().toISOString(), try:2, type:'evolve', by:'p1', linkId:'l3', route:'Viridian Forest', side:'p1', from:172, to:25 },
    { id:'e6', ts: new Date().toISOString(), try:2, type:'custom_thing', by:'p1', route:'X' },
    { id:'e7', ts: new Date().toISOString(), try:2, type:'attempt_start', by:'p1', try:2 },
  ],
  profiles: { p1:{avatar:25}, p2:{avatar:0} }
};

async function run(sample, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.hash || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = (q) => ({ matches: !!(opts.reducedMotion && /reduced-motion/.test(q)), addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = sample ? JSON.parse(JSON.stringify(sample)) : null;
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: stored }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => ({ data: [{id:'TESTROOM'}], error: null }) }; return q; },
        insert: async () => ({ error: null }),
      };
      const peers = opts.peers || {};
      // Kanal-Stub: nach SUBSCRIBED einmal Presence "sync" feuern, damit rt.peers gefüllt wird
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ _presence:null, on(type, cfg, cb){ if(type==='presence') this._presence = cb; return this; }, subscribe(cb){ if(opts.subscribed && cb) setTimeout(()=>{ cb('SUBSCRIBED'); if(this._presence) this._presence(); }, 0); return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>peers }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
      if(opts.motionSetting !== undefined) window.localStorage.setItem('soullinkMotion', opts.motionSetting);
    }
  });
  const { window } = dom;
  const scripts = [...window.document.querySelectorAll('script:not([src])')];
  for (const s of scripts) {
    // Test-Zugriff auf let-Variablen des Scripts (indirektes eval hält let/const im eigenen Scope)
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, set state(v){ state = v; }, get tab(){ return currentTabId; }, logEvent, renderLinks, renderTeam, renderAll, whoAmI, t };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (typeof window.boot === 'function') { try{ await window.boot(); }catch(e){ errors.push('boot: '+(e.stack||e)); } }
  await sleep(50);
  return { window, errors, api: window.__t };
}
function key(window, k, target){
  const ev = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  (target || window.document.body).dispatchEvent(ev);
}

// ---------- Szenario A: voller Beispiel-Stand ----------
{
  console.log('A: Beispiel-Stand');
  const { window, errors, api } = await run(FULL, { who: 'p1', subscribed: true, peers: { 'abc': [{ clientId:'abc', slot:'p2', name:'Maze', tab:'team' }], 'zzz': [{ clientId:'zzz', slot:null, tab:'links' }] } });
  const d = window.document;
  const nav = window.nav;
  const items = () => [...d.querySelectorAll('#uiNavList .ui-nav-item')];
  const cur = () => d.querySelector('#uiNavList .ui-nav-item[aria-current="page"]')?.dataset.tab;
  ok(nav && typeof nav.showTab === 'function' && typeof nav.groupOf === 'function' && typeof nav.rebuild === 'function' && typeof nav.cycle === 'function', 'nav API vorhanden');
  ok(api.tab === 'cockpit', 'Cockpit ist nach dem Boot der aktive Tab (ist: '+api.tab+')');
  ok(d.getElementById('panel-cockpit').classList.contains('active'), 'Cockpit-Panel aktiv');
  ok(d.querySelector('.tabs').firstElementChild?.dataset.tab === 'cockpit', 'Cockpit-Tab steht an erster Stelle im Register');
  // Seitenleiste: eine Ebene, 6 Gruppen in fester Reihenfolge, echte Buttons mit aria-current
  const groups = [...d.querySelectorAll('#uiNavList .ui-nav-group h6')].map(h => h.textContent);
  ok(groups.join(',') === 'RUN,PLANEN,WERKZEUGE,VERLAUF,VERBINDEN,SYSTEM', '6 Gruppen in Reihenfolge: ' + groups.join(','));
  const ids = items().map(b => b.dataset.tab);
  ok(ids.slice(0, 7).join(',') === 'cockpit,links,team,graveyard,briefing,routes,rules', 'RUN/PLANEN-Reihenfolge: ' + ids.slice(0, 7).join(','));
  ok(ids.length === d.querySelectorAll('.tabs .tab').length, 'jeder Register-Tab hat genau einen Eintrag ('+ids.length+')');
  ok(items().every(b => b.tagName === 'BUTTON' && b.tabIndex >= 0), 'alle Einträge sind Buttons und per Tab-Taste erreichbar ('+items().length+'/'+items().length+')');
  ok(items().every(b => b.querySelector('svg.px-ic')), 'jeder Eintrag hat ein Pixel-Icon');
  ok(cur() === 'cockpit' && items().filter(b => b.hasAttribute('aria-current')).length === 1, 'genau ein Eintrag mit aria-current (cockpit)');
  ok(window.getComputedStyle(d.querySelector('.tabs')).display === 'none', 'altes Tab-Register ist unsichtbar');
  ok(d.querySelector('#uiNavList [data-tab="team"] .ui-nav-label')?.textContent === 'Team' && d.querySelector('#uiNavList [data-tab="types"] .ui-nav-label')?.textContent === 'Typen' && d.querySelector('#uiNavList [data-tab="streaming"] .ui-nav-label')?.textContent === 'Stream', 'neue Namen: Team, Typen, Stream');
  // Zähler-Badges (Kern) + Hook navCounts
  ok(d.querySelector('#uiNavList [data-tab="links"] .ui-nav-cnt')?.textContent === '4', 'Zähler Links = 4');
  ok(d.querySelector('#uiNavList [data-tab="graveyard"] .ui-nav-cnt.danger')?.textContent === '1', 'Zähler Friedhof = 1 (rot)');
  ok(d.querySelector('#uiNavList [data-tab="cockpit"] kbd')?.textContent === '1', 'ohne Zähler: Taste als Hinweis');
  window.hook('navCounts', c => { c.rules = { n: 2, cls: 'warn', title: '2 Verstöße' }; });
  nav.renderCounts();
  ok(d.querySelector('#uiNavList [data-tab="rules"] .ui-nav-cnt.warn')?.textContent === '2', 'navCounts-Hook: Feature trägt Zähler ein');
  // Seitenkopf
  ok(/COCKPIT/.test(d.getElementById('uiPageTitle').textContent) && /FeuerRot/.test(d.getElementById('uiPageSub').textContent) && /Gen 1–3/.test(d.getElementById('uiPageSub').textContent) && /Versuch 2/.test(d.getElementById('uiPageSub').textContent), 'Seitenkopf: Titel + Spiel/Gen/Versuch – ' + d.getElementById('uiPageSub').textContent);
  ok(!!d.querySelector('#uiPageAct #ncActSummary'), 'Seitenkopf: "Bilanz kopieren" im Cockpit');
  // Cockpit: Nächster Kampf
  const vit = d.getElementById('ncVitalsBody').textContent;
  ok(/Misty/.test(vit) && d.querySelector('#ncVitalsBody .nc-hero-cap b')?.textContent === '21', 'Kampf-Block: Misty, Cap 21 – '+vit.slice(0,120));
  ok(/Kampf 4 von \d+/.test(vit), 'Kampf-Block: Kampf x von y');
  ok(d.querySelectorAll('#ncVitalsBody .nc-lvs span').length === api.state.fights[3].levels.length, 'Kampf-Block: nur echte Gegner-Level');
  ok(d.querySelectorAll('.nc-stat').length === 4, 'Kennzahlen: 4 Kacheln');
  ok(/Pokédex-Familien/.test(vit) && d.querySelector('.nc-dexbar .c'), 'Pokédex-Fortschritt');
  const tiles = d.querySelectorAll('.nc-badge');
  ok(tiles.length === 8, 'Orden: 8 Orden der Region (ist '+tiles.length+')');
  ok(d.querySelectorAll('.nc-badge.done').length === 1 && d.querySelector('.nc-badge.cur')?.dataset.idx === '3', 'Orden: Rocko erreicht, Misty (Index 3) als nächster');
  ok(d.querySelectorAll('#ncBadgesBody .nc-fight').length === 3, 'DANACH: die nächsten 3 Kämpfe');
  const trainers = d.querySelectorAll('#ncPartnerBody .nc-trainer');
  ok(trainers.length === 2, 'Sync-Karte: 2 Trainer');
  ok(trainers[0].classList.contains('online') && /\(du\)/.test(trainers[0].textContent), 'Sync: ich bin online + (du)');
  ok(trainers[1].classList.contains('online') && /Team/.test(trainers[1].textContent), 'Sync: Maze online im Team');
  ok(/1 weitere im Raum/.test(d.getElementById('ncPartnerBody').textContent), 'Sync: Zuschauer ohne Rolle gezählt');
  ok(!trainers[0].querySelector('img') && !!trainers[0].querySelector('.ui-avatar.p1'), 'Trainer: Avatar-Kästchen statt Bild (alte state.profiles werden ignoriert)');
  ok(/TESTROOM/.test(d.getElementById('ncPartnerBody').textContent) && d.getElementById('ncCopyRoom'), 'Sync: Raumcode + Kopieren');
  ok(d.querySelectorAll('#ncTeamBody .nc-tslot:not(.empty)').length === 2 && d.querySelectorAll('#ncTeamBody .nc-tslot.empty').length === 4, 'Team-Karte: 2 Paare + 4 freie Plätze');
  const moments = d.querySelectorAll('#ncMomentsBody .nc-moment');
  ok(moments.length === 5, 'Momente: letzte 5 Einträge (ist '+moments.length+')');
  ok(/Versuch #2 gestartet/.test(moments[0].textContent), 'Momente: neuester zuerst (attempt_start)');
  ok(/custom_thing/.test(moments[1].textContent), 'Momente: unbekannter Typ fällt zurück');
  ok(/entwickelt sich zu/.test(moments[2].textContent) && moments[2].querySelector('.ic.ok svg.px-ic-evolve'), 'Momente: evolve mit Pixel-Icon');
  ok(/Cap: Misty/.test(moments[3].textContent) && moments[3].querySelector('.ic.gold'), 'Momente: cap (gold)');
  ok(/Route 22: .+ gestorben/.test(moments[4].textContent) && /^\d+\.\d+\.$/.test(moments[4].querySelector('.tm').textContent) && moments[4].querySelector('.ic.danger svg.px-ic-skull'), 'Momente: death mit Datum (nicht heute) + Totenkopf');
  ok(d.getElementById('ncAllMomentsBtn').hidden === !d.querySelector('.tab[data-tab="moments"]'), '"Alle" genau dann sichtbar, wenn ein Momente-Tab existiert');
  // Navigation-API
  ok(nav.groupOf('settings') === 'system' && nav.groupOf('catch') === 'tools' && nav.groupOf('streaming') === 'connect' && nav.groupOf('briefing') === 'plan' && nav.groupOf('moments') === 'history', 'nav.groupOf (neue Gruppen)');
  ok(nav.showTab('links') === true && d.getElementById('panel-links').classList.contains('active') && api.tab === 'links' && cur() === 'links', 'nav.showTab(links) aktiviert Links-Panel + aria-current');
  ok(nav.showTab('settings') === true && d.getElementById('panel-settings').classList.contains('active') && nav.activeGroup === 'system', 'nav.showTab(settings) -> Gruppe system');
  ok(nav.showTab('nope') === false, 'nav.showTab(unbekannt) -> false');
  // Klick auf einen Eintrag der Seitenleiste
  d.querySelector('#uiNavList .ui-nav-item[data-tab="graveyard"]').click();
  ok(api.tab === 'graveyard' && cur() === 'graveyard', 'Klick auf Friedhof in der Seitenleiste');
  // Tastatur [ ] = vorheriger/nächster Eintrag
  key(window, ']'); ok(api.tab === 'briefing' || api.tab === ids[ids.indexOf('graveyard') + 1], '] -> nächster Eintrag ('+api.tab+')');
  key(window, '['); ok(api.tab === 'graveyard', '[ -> vorheriger Eintrag');
  nav.showTab('cockpit'); key(window, '['); ok(api.tab === ids[ids.length - 1], '[ am Anfang -> letzter Eintrag ('+api.tab+')');
  const inp = d.getElementById('p1name'); inp.focus();
  key(window, ']', inp); ok(api.tab === ids[ids.length - 1], '] im Input wird ignoriert');
  inp.blur();
  // deutsche Tastatur: AltGr+9 meldet ctrlKey+altKey mit key ']'
  d.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: ']', ctrlKey:true, altKey:true, bubbles:true, cancelable:true }));
  ok(api.tab === 'cockpit', '] per AltGr (ctrl+alt) wechselt trotzdem');
  // Pfeiltasten bewegen den Fokus in der Seitenleiste
  const first = items()[0]; first.focus();
  first.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  ok(d.activeElement === items()[1], 'ArrowDown fokussiert den nächsten Eintrag');
  items()[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  ok(d.activeElement === items()[items().length - 1], 'End fokussiert den letzten Eintrag');
  // Deep-Link per hashchange
  window.location.hash = '#tab=team'; window.dispatchEvent(new window.Event('hashchange'));
  ok(api.tab === 'team', 'hashchange #tab=team aktiviert Team');
  // untere Leiste (<700 px) existiert mit "Mehr"
  ok(d.querySelectorAll('#uiBottomBar button[data-tab]').length >= 3 && d.querySelector('#uiBottomBar button[data-more]'), 'untere Leiste: Hauptseiten + Mehr');
  d.querySelector('#uiBottomBar button[data-more]').click();
  ok(d.body.classList.contains('ui-nav-open'), '"Mehr" öffnet die Seitenleiste');
  nav.showTab('links');
  ok(!d.body.classList.contains('ui-nav-open'), 'Seitenwechsel schließt die ausgeklappte Seitenleiste');
  // Cap-Wächter: Level 99 markiert Level-Zahl (Zeilenvertrag Paket B: Zeile neutral, nur .uc-lv.over) + Team-Box + Cockpit-Zeile
  ok(!d.querySelector('#linksBody .uc-lv.over'), 'Wächter: vorher keine Warnung');
  api.state.links[0].p1.level = '99';
  api.renderLinks(); api.renderTeam();
  const lvEl = d.querySelector('#linksBody .lrow[data-link-id="l1"] .c-lv[data-side="p1"] .uc-lv');
  ok(lvEl && lvEl.classList.contains('over') && !d.querySelector('#linksBody .lrow[data-link-id="l1"] .c-lv[data-side="p2"] .uc-lv.over'), 'Wächter: Level-Zahl p1 (Lv. 99) rot, p2 nicht');
  ok(lvEl && /99/.test(lvEl.title) && /21/.test(lvEl.title), 'Wächter: Tooltip-Text', lvEl && lvEl.title);
  ok(!d.querySelector('#linksBody .lrow[data-link-id="l1"]').classList.contains('over-cap-warn'), 'Zeile selbst bleibt neutral');
  ok(d.querySelector('#teamGrid1 .team-box[data-link-id="l1"]').classList.contains('over-cap-warn') && !d.querySelector('#teamGrid2 .team-box[data-link-id="l1"]').classList.contains('over-cap-warn'), 'Wächter: Team-Box nur bei Spieler 1 markiert');
  nav.showTab('cockpit');
  ok(/1 Pokémon über dem Cap \(Lv\. 21\)/.test(d.getElementById('ncVitalsBody').textContent), 'Cockpit: Cap-Warnzeile');
  ok(/1 über dem Cap/.test(d.getElementById('ncOverChip').textContent), 'Cockpit: Chip im Kartenkopf');
  ok(/1 drüber/.test(d.getElementById('uiCapSub').textContent), 'Kopfzeile: Cap-Chip zeigt "1 drüber"');
  api.state.links[3].p2.level = '10/30'; api.renderLinks(); nav.showTab('links'); nav.showTab('cockpit');
  ok(/2 Pokémon über dem Cap/.test(d.getElementById('ncVitalsBody').textContent), 'Cockpit: "10/30" tolerant geparst -> 2 über dem Cap');
  d.getElementById('ncOverCapLine').click(); ok(api.tab === 'links', 'Cap-Zeile führt zu Links');
  // Zeilenvertrag: feste Zell-Slots (role=cell) statt tr/td
  const r1 = d.querySelector('#linksBody .lrow[data-link-id="l1"]');
  ok(r1.getAttribute('role') === 'row' && r1.tabIndex === 0 && ['.c-no','.c-route','.c-mon[data-side="p1"]','.c-lv[data-side="p1"]','.c-link','.c-mon[data-side="p2"]','.c-lv[data-side="p2"]','.c-status','.c-act'].every(s => r1.querySelector(':scope > ' + s)?.getAttribute('role') === 'cell'), 'Zeile: role=row, fokussierbar, alle Zell-Slots vorhanden');
  // Orden-Klick setzt Cap über Kern-Buttons (Events + Save)
  const evBefore = api.state.events.length;
  nav.showTab('cockpit');
  d.querySelector('.nc-badge[data-idx="1"]').click();
  ok(api.state.levelCapIndex === 1, 'Orden-Klick: levelCapIndex = 1');
  ok(api.state.events.length === evBefore + 2 && api.state.events.slice(-1)[0].type === 'cap', 'Orden-Klick: cap-Events über den Kern geloggt');
  ok(d.querySelectorAll('.nc-badge.done').length === 0 && d.querySelector('.nc-badge.cur')?.dataset.idx === '1', 'Orden neu gerendert');
  d.querySelector('#ncBadgesBody .nc-fight').click();
  ok(api.state.levelCapIndex === 2, 'Klick auf "Danach"-Kampf setzt den Cap');
  // Aktionen im Kampf-Block
  d.getElementById('ncActCap').click();
  ok(api.state.levelCapIndex === 3, 'Cap weiter');
  d.getElementById('ncActPrev').click();
  ok(api.state.levelCapIndex === 2, 'Vorheriger Kampf');
  d.getElementById('ncActTeam').click(); ok(api.tab === 'team', 'Team-Karte -> Team-Builder');
  // Touch-Team-Builder: Karte antippen, freies Feld antippen
  const card = d.querySelector('#teamAvailableWrap .avail-card[data-nc-link="l4"]');
  ok(!!card, 'Team: verfügbare Karte l4 hat data-nc-link');
  card.click();
  ok(card.classList.contains('nc-picked') && d.getElementById('panel-team').classList.contains('nc-pick-mode'), 'Team: Karte markiert');
  d.querySelector('#teamGrid1 .team-box[data-slot="2"]').click();
  ok(api.state.team[2] === 'l4', 'Team: Tippen auf freies Feld setzt Link ein (state.team[2]=l4)');
  ok(!d.getElementById('panel-team').classList.contains('nc-pick-mode'), 'Team: Pick-Modus beendet');
  // Neuer Moment erscheint im Cockpit
  api.logEvent('catch', {linkId:'l2', route:'Route 2', side:'p2', dex:13}); api.renderAll(); await sleep(10);
  nav.showTab('cockpit');
  ok(/Maze fängt .+ · Route 2/.test(d.querySelector('#ncMomentsBody .nc-moment')?.textContent || ''), 'Momente: neuer catch-Eintrag oben');
  // Sprachwechsel übersetzt Seitenleiste + Cockpit
  window.applyLanguage('en'); await sleep(40); // Cockpit-Render nach renderAll ist auf einen Tick gebündelt
  ok([...d.querySelectorAll('#uiNavList .ui-nav-group h6')].map(h => h.textContent).join(',') === 'RUN,PLAN,TOOLS,HISTORY,CONNECT,SYSTEM', 'i18n: Gruppen englisch');
  ok(/NEXT BATTLE/.test(d.getElementById('ncVitalsCard').textContent) && /FireRed/.test(d.getElementById('uiPageSub').textContent), 'i18n: Cockpit auf Englisch');
  ok(/Maze catches .+ · Route 2/.test(d.querySelector('#ncMomentsBody .nc-moment')?.textContent || ''), 'i18n: Momente auf Englisch');
  // Tab nachträglich einfügen -> MutationObserver baut die Seitenleiste neu (unbekannte Gruppe -> tools)
  const extra = d.createElement('div'); extra.className='tab'; extra.dataset.tab='xtra'; extra.dataset.group='stream'; extra.textContent='Extra';
  const p = d.createElement('div'); p.id='panel-xtra'; p.className='panel'; d.getElementById('panel-cockpit').parentNode.appendChild(p);
  d.querySelector('.tabs').appendChild(extra); await sleep(80);
  ok(!!d.querySelector('#uiNavList .ui-nav-item[data-tab="xtra"]') && nav.groupOf('xtra') === 'connect', 'Nachträglicher Tab wird einsortiert (Observer, stream -> connect)');
  ok(extra.getAttribute('role') === 'tab', 'Register-Tab bekommt role=tab');
  ok(errors.length === 0, 'keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- Szenario B: leerer Raum ohne Spiel ----------
{
  console.log('B: leerer Raum');
  const { window, errors, api } = await run({ mode:'soullink', players:['',''], links:[], deadLinks:[], team:[null,null,null,null,null,null], levelCapIndex:0, fights:null, cheats:[] }, {});
  const d = window.document;
  ok(api.tab === 'cockpit', 'Cockpit aktiv');
  ok(/Versuch 1/.test(d.getElementById('uiPageSub').textContent), 'Seitenkopf mit Versuch 1');
  ok(/Noch keine Momente/.test(d.getElementById('ncMomentsBody').textContent), 'Momente leer-Hinweis');
  ok(/Noch kein Team/.test(d.getElementById('ncTeamBody').textContent), 'Team leer-Hinweis');
  ok(d.querySelectorAll('#ncPartnerBody .nc-trainer').length === 2 && d.querySelectorAll('#ncPartnerBody .nc-trainer.offline').length === 2, 'Partner beide offline (keine Identität, kein Kanal)');
  ok(d.getElementById('ncActCap').disabled === false, 'Cap weiter aktiv (Kämpfe vorhanden)');
  ok(!d.querySelector('#uiNavList [data-tab="links"] .ui-nav-cnt'), 'ohne Links kein Zähler');
  window.nav.showTab('links');
  ok(d.querySelector('#linksBody .uc-empty') && !d.querySelector('#linksBody .lrow[data-link-id]'), 'leere Links-Liste: Leerzustand statt Zeilen');
  ok(errors.length === 0, 'keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- Szenario C: alter Nuzlocke-Raum ohne neue Felder, Deep-Link #tab=team, reduced motion ----------
{
  console.log('C: Nuzlocke, alter Raum, #tab=team, reduced-motion');
  const old = { mode:'nuzlocke', players:['Solo',''], game:'rb', links:[ { id:'n1', route:'Route 1', p1:{dex:19, caught:true, level:'40'}, p2:{dex:0, caught:false, level:''} } ], deadLinks:[], team:['n1'], levelCapIndex:0 };
  const { window, errors, api } = await run(old, { hash:'#tab=team', reducedMotion:true });
  const d = window.document;
  ok(api.tab === 'team', '#tab=team überschreibt Cockpit-Start');
  ok(!d.body.classList.contains('motion-on') && d.getElementById('motionToggle').checked === false, 'prefers-reduced-motion schaltet Animationen aus');
  window.nav.showTab('cockpit');
  ok(d.querySelectorAll('#ncPartnerBody .nc-trainer').length === 1 && /Solo/.test(d.getElementById('ncPartnerBody').textContent), 'Nuzlocke: nur ein Trainer');
  ok(/Solo-Run/.test(d.getElementById('ncPartnerBody').textContent), 'Nuzlocke: Solo-Run-Hinweis');
  ok(/1 Pokémon über dem Cap/.test(d.getElementById('ncVitalsBody').textContent), 'Nuzlocke: Wächter zählt nur p1');
  ok(d.querySelectorAll('#uiAvatars .ui-avatar').length === 1, 'Nuzlocke: ein Avatar in der Kopfzeile');
  window.nav.showTab('links');
  const rn = d.querySelector('#linksBody .lrow[data-link-id="n1"]');
  ok(rn.querySelectorAll('.c-mon').length === 1 && !rn.querySelector('.c-link') && !!rn.querySelector('.c-status'), 'Nuzlocke: Zeile ohne p2-Zellen');
  ok(!!rn.querySelector('.c-lv[data-side="p1"] .uc-lv.over'), 'Nuzlocke: Level über Cap markiert');
  ok(errors.length === 0, 'keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}
// reduced-motion darf eine ausdrückliche Einstellung nicht überschreiben
{
  const { window, errors } = await run(FULL, { reducedMotion:true, motionSetting:'1' });
  ok(window.document.body.classList.contains('motion-on'), 'reduced-motion: ausdrückliche Einstellung "an" bleibt');
  ok(errors.length === 0, 'keine JS-Fehler: ' + errors.slice(0,3).join(' | '));
}

// ---------- D: CSS-Anforderungen ----------
{
  console.log('D: CSS');
  ok(/@media \(max-width: 1199px\)/.test(html) && /@media \(max-width: 999px\)/.test(html) && /@media \(max-width: 699px\)/.test(html), 'Breakpoints 1200/1000/700 vorhanden');
  ok(/env\(safe-area-inset-bottom/.test(html), 'iOS safe-area (untere Leiste)');
  ok(/:focus-visible/.test(html) && /inset 0 0 0 2px var\(--focus\)/.test(html), 'Fokusring als Innenring');
  ok(!/\.nc-group\b/.test(html) && !/#ncGroups/.test(html), 'alte Gruppen-Leiste entfernt');
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
