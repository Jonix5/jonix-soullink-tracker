// Feature-Test 15 "gym-briefing": Kampf-Briefing (Gegner-Team, Matchup-Matrix, Kettenrisiko, Eingabe, Daten-Integrität).
// Aufruf: node tools/tests/gym-briefing.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
// Mit --coverage wird zusätzlich die Abdeckungs-Tabelle (Markdown) ausgegeben.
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
const wantCoverage = process.argv.includes('--coverage');
const html = fs.readFileSync(file, 'utf8');
let failed = 0, passed = 0;
function ok(cond, label){ if(cond){ passed++; } else { failed++; console.log('  FAIL: '+label); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

const BASE = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
    { id: 'l4', route: 'Route 3', p1: { dex: 60, caught: true, level: '14' }, p2: { dex: 43, caught: true, level: '13' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};

const EXPORT = 'startApp(); window.__t = { get state(){ return state; }, set state(v){ state = v; }, get tab(){ return currentTabId; }, GYM_TEAMS, GB_RAW, GAMES, byId, gbWhoMatches, gbTokOk, gbResolve, gbFoes, gbAnalyze, applyLanguage, renderAll, sanitizeState, t };';
async function run(sample, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = []; const toasts = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  let stored = sample ? clone(sample) : null;
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.search || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: stored }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ stored = row.state || stored; const q = { eq(){ return q; }, is(){ return q; }, select: async () => ({ data: [{id:'TESTROOM'}], error: null }) }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', 'p1');
      if(opts.nameLang) window.localStorage.setItem('soullinkNameLang', opts.nameLang);
      Object.entries(opts.ls || {}).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, EXPORT);
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (!opts.noBoot && typeof window.boot === 'function') { try { await window.boot(); } catch (e) { errors.push('boot: ' + (e.stack || e)); } }
  await sleep(250); // Boot-Nachläufer (z. B. Cockpit-Start von Feature 03) abwarten, bevor der Test klickt
  if (window.jxToast) { const orig = window.jxToast; window.jxToast = function(text, o){ toasts.push({text, kind:o&&o.kind}); try{ return orig.apply(this, arguments); }catch(e){} }; }
  return { window, d: window.document, errors, toasts, api: window.__t, stored: () => stored };
}
function input(window, el, value){ el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); }
const q = (d, s) => d.querySelector(s), qa = (d, s) => [...d.querySelectorAll(s)];

// ---------- A: FeuerRot, Kampf 1 (Rocko) mit Beispiel-Team ----------
{
  console.log('A: FRLG Rocko + Beispiel-Team');
  const { window, d, errors, api } = await run(BASE, { nameLang: 'en' });
  const btn = d.getElementById('gbCapBtn');
  ok(btn && d.getElementById('capBar').contains(btn), 'Briefing-Knopf steckt in #capBar');
  const riskBadge = el => el && el.querySelector('.gb-capbtn-risk');
  ok(btn && /Briefing/.test(btn.textContent) && riskBadge(btn)?.dataset.risk === '2' && riskBadge(btn).querySelector('svg.px-ic-warn'), 'Knopf zeigt Risiko-Badge (Warn-Icon + 2) ('+(btn&&btn.textContent)+')');
  ok(q(d, '.tab[data-tab="briefing"]')?.dataset.group === 'run', 'Tab "briefing" mit data-group=run');
  btn.click(); await sleep(30);
  ok(api.tab === 'briefing' && d.getElementById('panel-briefing').classList.contains('active'), 'Knopf öffnet Briefing-Tab');
  const foes = qa(d, '#gbRoot .gb-foe');
  ok(foes.length === 2, 'Rocko: 2 Gegner-Pokémon (ist '+foes.length+')');
  ok(/Geodude/.test(foes[0]?.textContent) && /Lv\.\s*12/.test(foes[0]?.textContent) && foes[0]?.querySelector('img')?.src.endsWith('/74.png'), 'Geodude Lv. 12');
  ok(/Onix/.test(foes[1]?.textContent) && /Lv\.\s*14/.test(foes[1]?.textContent) && foes[1]?.querySelector('img')?.src.endsWith('/95.png'), 'Onix Lv. 14');
  ok(foes[1]?.classList.contains('ace') && !foes[0]?.classList.contains('ace'), 'Onix als Ass markiert');
  ok(foes[0]?.querySelector('.up-types')?.children.length === 2 && /Gestein/.test(foes[0].querySelector('.up-types').textContent), 'Typ-Chips am Gegner (deutsche Namen)');
  // Kampfliste: alle Kämpfe, Cap markiert, erledigte mit Haken
  const fl = qa(d, '#gbRoot .gb-fl li');
  ok(fl.length === api.state.fights.length && fl[api.state.levelCapIndex].classList.contains('cap'), 'Kampfliste: alle Kämpfe, Cap markiert');
  ok(fl.slice(0, api.state.levelCapIndex).every(li => li.classList.contains('done') && li.querySelector('svg.px-ic-check')), 'Kampfliste: erledigte Kämpfe mit Haken-Icon');
  ok(/[ \u2190-\u21FF\u2500-\u27BF\u00AB\u00BB]/.test(q(d, '#gbRoot').textContent.replace(/ /g, '')) === false, 'Briefing ohne Pfeil-/Symbolzeichen im Text');
  ok(/SPIELDATEN/.test(q(d, '#gbRoot .gb-tag.data')?.textContent || ''), 'Quelle: Spieldaten');
  ok(/Rocko/.test(q(d, '#gbRoot .gb-fightname')?.textContent) && q(d, '#gbRoot .gb-tag.cap'), 'Kopf: Rocko + CAP-Marke');
  const rows = qa(d, '#gbRoot .gb-matrix tbody tr.gb-row');
  ok(rows.length === 4, 'Matrix: 4 Zeilen (2 Links × 2 Seiten), ist '+rows.length);
  ok(qa(d, '#gbRoot .gb-matrix thead th.gb-mh').length === 2, 'Matrix: 2 Gegner-Spalten');
  const cls = r => qa(d, '#gbRoot .gb-matrix tbody tr.gb-row')[r].querySelectorAll('td.gb-cell');
  ok(cls(0)[0].classList.contains('gb-m2') && /2×/.test(cls(0)[0].textContent), 'Taubsi/Pidgey vs Geodude: 2× (Gestein)');
  ok(cls(1)[0].classList.contains('gb-m1'), 'Rattata vs Geodude: neutral');
  ok(cls(2)[1].classList.contains('gb-m2'), 'Pikachu vs Onix: 2× (Boden)');
  ok(cls(3)[0].classList.contains('gb-m2') && cls(3)[1].classList.contains('gb-m2'), 'Glumanda/Charmander vs beide: 2×');
  ok(!cls(2)[0].querySelector('.gb-off') && /Elektro: 0×/.test(cls(2)[0].title) && /Initiative/.test(cls(2)[0].title), 'Offensive (Elektro gegen Boden 0×) und Initiative stehen im Tooltip statt als Symbol-Ecke');
  ok(rows.every(r => r.classList.contains('gb-danger')), 'alle Zeilen beider Links als gefährdet markiert');
  const risk = q(d, '#gbRoot .gb-risk')?.textContent || '';
  ok(/2 von 2 Links gefährdet/.test(risk), 'Kettenrisiko: "2 von 2 Links gefährdet" ('+risk.slice(0,80)+')');
  ok(/Stirbt .+, stirbt auch .+\./.test(risk), 'Kettenrisiko: "Stirbt X, stirbt auch Y"');
  ok(qa(d, '#gbRoot .gb-risk-list li').length === 2, 'Kettenrisiko: Liste mit 2 Links');
  ok(q(d, '#gbRoot .gb-safe') && qa(d, '#gbRoot .gb-safe-item').length >= 1, 'Sichere Antworten / beste Optionen vorhanden');
  ok(qa(d, '#gbRoot .gb-spd').length === 6 && qa(d, '#gbRoot .gb-spd.foe').length === 2, 'Speed-Tiers: 6 Balken (4 eigene, 2 Gegner)');
  const spds = qa(d, '#gbRoot .gb-spd b').map(b => +b.textContent);
  ok(spds.every((v, i) => i === 0 || spds[i-1] >= v), 'Speed-Tiers absteigend sortiert');
  // Blättern ohne Cap-Änderung
  q(d, '#gbRoot [data-gb-act="next"]').click(); await sleep(20);
  ok(api.state.levelCapIndex === 1, 'Blättern ändert den Level-Cap nicht');
  ok(/Cerulean|Azuria/.test(q(d, '#gbRoot .gb-fightname')?.textContent) && q(d, '#gbRoot .gb-preview'), 'Kampf 2 (Rivale) in der Vorschau');
  const rb = qa(d, '#gbRoot .gb-rival-btn');
  ok(rb.length === 3, 'Rivalen-Starter-Auswahl mit 3 Optionen');
  q(d, '#gbRoot .gb-rival-btn[data-key="fire"]').click(); await sleep(20);
  ok(window.localStorage.getItem('soullinkGbRival_frlg') === 'fire', 'Rivalen-Starter in localStorage gemerkt');
  ok(qa(d, '#gbRoot .gb-foe img').some(i => i.src.endsWith('/4.png')), 'Rivale mit Glumanda-Variante');
  ok(q(d, '#gbRoot .gb-rival-btn.on')?.dataset.key === 'fire', 'gewählte Variante aktiv');
  q(d, '#gbRoot [data-gb-act="cap"]').click(); await sleep(20);
  ok(/Rocko/.test(q(d, '#gbRoot .gb-fightname')?.textContent) && !q(d, '#gbRoot .gb-preview'), '"Zum Cap" springt zurück');
  // Cap-Wechsel über die Kern-Knöpfe -> Briefing folgt
  d.getElementById('capBarNext').click(); await sleep(20);
  ok(api.state.levelCapIndex === 2 && /Cerulean|Azuria/.test(q(d, '#gbRoot .gb-fightname')?.textContent), 'Briefing folgt dem Cap nach »');
  d.getElementById('capBarPrev').click(); await sleep(20);
  ok(errors.length === 0, 'keine JS-Fehler (A): ' + errors.slice(0, 3).join(' | '));
}

// ---------- B: eigene Eingabe über Spieldaten ----------
{
  console.log('B: eigene Eingabe');
  const { window, d, errors, api, toasts } = await run(BASE);
  d.getElementById('gbCapBtn').click(); await sleep(20);
  q(d, '#gbRoot [data-gb-act="edit"]').click(); await sleep(20);
  let names = qa(d, '#gbRoot .gb-ed-name');
  ok(names.length === 2 && names[1].value === 'Onix', 'Editor mit Rocko-Team vorbefüllt');
  input(window, names[0], 'Blub'); q(d, '#gbRoot [data-gb-act="save"]').click(); await sleep(20);
  ok(!api.state.briefingCustom.frlg, 'unbekannter Name wird nicht gespeichert');
  ok(toasts.some(x => /Unbekanntes Pokémon/.test(x.text)), 'Fehler-Toast für unbekannten Namen');
  names = qa(d, '#gbRoot .gb-ed-name');
  input(window, names[0], 'Glumanda'); input(window, qa(d, '#gbRoot .gb-ed-lvl')[0], '20');
  ok(qa(d, '#gbRoot .gb-ed-row img')[0].src.endsWith('/4.png'), 'Sprite-Vorschau beim Tippen');
  q(d, '#gbRoot [data-gb-act="save"]').click(); await sleep(20);
  ok(JSON.stringify(api.state.briefingCustom.frlg[1]) === JSON.stringify([{dex:4,lvl:20},{dex:95,lvl:14}]), 'state.briefingCustom.frlg[1] gespeichert: '+JSON.stringify(api.state.briefingCustom));
  ok(q(d, '#gbRoot .gb-tag.custom') && qa(d, '#gbRoot .gb-foe')[0].querySelector('img').src.endsWith('/4.png'), 'Briefing nutzt eigene Eingabe');
  await sleep(600);
  q(d, '#gbRoot [data-gb-act="edit"]').click(); await sleep(20);
  q(d, '#gbRoot [data-gb-act="add"]').click(); await sleep(20);
  ok(qa(d, '#gbRoot .gb-ed-name').length === 3, '+ Pokémon fügt Zeile hinzu');
  q(d, '#gbRoot [data-gb-act="clear"]').click(); await sleep(20);
  ok(!api.state.briefingCustom.frlg && q(d, '#gbRoot .gb-tag.data'), 'Eigene Eingabe gelöscht -> Spieldaten');
  ok(errors.length === 0, 'keine JS-Fehler (B): ' + errors.slice(0, 3).join(' | '));
}

// ---------- B2: Eingabe hält ihren Kampf fest (Cap-/Spielwechsel), Warn-Badge folgt Team-Änderungen ----------
{
  console.log('B2: Eingabe + externer Cap-Wechsel, Badge-Aktualisierung');
  const { window, d, errors, api, toasts } = await run(BASE);
  d.getElementById('gbCapBtn').click(); await sleep(20);
  q(d, '#gbRoot [data-gb-act="edit"]').click(); await sleep(20);
  // Cap von außen weiterschalten, während die Eingabe offen ist (Fokus liegt im Namensfeld)
  d.getElementById('capBarNext').click(); await sleep(30);
  ok(api.state.levelCapIndex === 2, 'Cap wurde auf Kampf 2 geschaltet');
  ok(/Rocko/.test(q(d, '#gbRoot .gb-fightname')?.textContent || ''), 'Kopf zeigt weiter Rocko, solange die Eingabe offen ist');
  q(d, '#gbRoot [data-gb-act="save"]').click(); await sleep(30);
  ok(JSON.stringify(api.state.briefingCustom) === JSON.stringify({ frlg: { 1: [{dex:74,lvl:12},{dex:95,lvl:14}] } }),
     'Speichern schreibt auf den geöffneten Kampf (1), nicht auf den neuen Cap (2): ' + JSON.stringify(api.state.briefingCustom));
  ok(/Cerulean|Azuria/.test(q(d, '#gbRoot .gb-fightname')?.textContent || '') && !q(d, '#gbRoot .gb-editor'), 'nach dem Speichern folgt das Briefing wieder dem Cap');
  // Eingabe offen, dann Spielwechsel -> Speichern schreibt nichts und verwirft den Entwurf
  q(d, '#gbRoot [data-gb-act="edit"]').click(); await sleep(20);
  const before = JSON.stringify(api.state.briefingCustom);
  api.state.game = 'rb';
  q(d, '#gbRoot [data-gb-act="save"]').click(); await sleep(30);
  ok(JSON.stringify(api.state.briefingCustom) === before, 'Spielwechsel: nichts gespeichert');
  ok(toasts.some(x => /Spiel wurde gewechselt/.test(x.text)), 'Spielwechsel: Hinweis-Toast');
  ok(!q(d, '#gbRoot .gb-editor'), 'Spielwechsel: Eingabe geschlossen');
  api.state.game = 'frlg';
  ok(errors.length === 0, 'keine JS-Fehler (B2a): ' + errors.slice(0, 3).join(' | '));
}
{
  const { window, d, errors, api } = await run(BASE);
  const badge = () => d.querySelector('#gbCapBtn .gb-capbtn-risk');
  ok(badge()?.dataset.risk === '2', 'Badge startet mit 2');
  // Team-Builder-Pfad des Kerns: nur renderTeam()+renderCapBar(), kein renderAll
  api.state.team = ['l4', null, null, null, null, null];
  window.renderTeam(); window.renderCapBar(); await sleep(0);
  ok(!badge(), 'Badge nach Team-Änderung ohne renderAll aktualisiert: ' + d.getElementById('gbCapBtn').textContent);
  api.state.team = ['l1', null, null, null, null, null];
  window.renderTeam(); await sleep(0);
  ok(badge()?.dataset.risk === '1', 'Badge folgt auch reinem renderTeam(): ' + d.getElementById('gbCapBtn').textContent);
  ok(errors.length === 0, 'keine JS-Fehler (B2b): ' + errors.slice(0, 3).join(' | '));
}

// ---------- C: Spiel ohne Daten (Schwarz/Weiß) ----------
{
  console.log('C: Spiel ohne Daten');
  const s = clone(BASE); s.game = 'bw'; s.generations = [1,2,3,4,5]; s.levelCapIndex = 4; // Benny/Maik/Colin (Index 4 seit den fehlenden Pflichtkämpfen N/Bell)
  const { window, d, errors, api } = await run(s);
  d.getElementById('gbCapBtn').click(); await sleep(20);
  const txt = q(d, '#gbRoot')?.textContent || '';
  ok(/keine verlässlichen Team-Daten/.test(txt), 'freundlicher Hinweis ohne Daten');
  ok(!q(d, '#gbRoot .gb-matrix'), 'ohne Gegner keine Matrix');
  const ed = q(d, '#gbRoot [data-gb-act="edit"]');
  ok(ed && /eintragen/.test(ed.textContent), 'Knopf "Gegner-Team eintragen"');
  ed.click(); await sleep(20);
  const names = qa(d, '#gbRoot .gb-ed-name');
  ok(names.length === 1 && qa(d, '#gbRoot .gb-ed-lvl')[0].value === '14', 'leere Zeile mit Cap-Level vorbefüllt');
  input(window, names[0], 'Serpifeu');
  q(d, '#gbRoot [data-gb-act="add"]').click(); await sleep(20);
  input(window, qa(d, '#gbRoot .gb-ed-name')[1], 'Pansage'); input(window, qa(d, '#gbRoot .gb-ed-lvl')[1], '12');
  q(d, '#gbRoot [data-gb-act="save"]').click(); await sleep(20);
  ok(JSON.stringify(api.state.briefingCustom.bw[4]) === JSON.stringify([{dex:495,lvl:14},{dex:511,lvl:12}]), 'bw-Eingabe gespeichert (deutsch + englisch)');
  ok(qa(d, '#gbRoot .gb-matrix tbody tr.gb-row').length === 4 && qa(d, '#gbRoot .gb-matrix thead th.gb-mh').length === 2, 'Matrix nach Eingabe');
  ok(errors.length === 0, 'keine JS-Fehler (C): ' + errors.slice(0, 3).join(' | '));
}

// ---------- D: alter Nuzlocke-Raum ohne neue Felder ----------
{
  console.log('D: Nuzlocke, alter Raum');
  const s = clone(BASE); s.mode = 'nuzlocke'; s.players = ['Solo', ''];
  s.links.forEach(l => { l.p2 = { dex: 0, caught: false, level: '' }; });
  const { d, errors, api } = await run(s);
  ok(api.state.briefingCustom && JSON.stringify(api.state.briefingCustom) === '{}', 'briefingCustom-Default {}');
  d.getElementById('gbCapBtn').click(); await sleep(20);
  ok(qa(d, '#gbRoot .gb-matrix tbody tr.gb-row').length === 2, 'Nuzlocke: eine Zeile pro Pokémon');
  const risk = q(d, '#gbRoot .gb-risk')?.textContent || '';
  ok(/2 von 2 Pokémon gefährdet/.test(risk) && !/stirbt auch/.test(risk), 'Nuzlocke-Text ohne Kette ('+risk.slice(0,60)+')');
  ok(!/Solo/.test(q(d, '#gbRoot .gb-matrix')?.textContent || ''), 'Nuzlocke: kein Spielername in der Zeile');
  ok(errors.length === 0, 'keine JS-Fehler (D): ' + errors.slice(0, 3).join(' | '));
}

// ---------- E: kein Team -> Auswahl aktiver Links ----------
{
  console.log('E: kein Team');
  const s = clone(BASE); s.team = [null,null,null,null,null,null];
  const { window, d, errors } = await run(s);
  d.getElementById('gbCapBtn').click(); await sleep(20);
  const picks = qa(d, '#gbRoot .gb-pick');
  ok(picks.length === 3, 'Auswahl zeigt die 3 aktiven (gefangenen) Links, ist '+picks.length);
  ok(picks.every(p => p.classList.contains('on')) && qa(d, '#gbRoot .gb-matrix tbody tr.gb-row').length === 6, 'Standard: alle aktiven Links in der Matrix');
  q(d, '#gbRoot [data-gb-act="picknone"]').click(); await sleep(20);
  ok(!q(d, '#gbRoot .gb-matrix') && /mindestens einen Link/.test(q(d, '#gbRoot').textContent), 'keine Auswahl -> Hinweis statt Matrix');
  q(d, '#gbRoot .gb-pick[data-id="l4"]').click(); await sleep(20);
  ok(qa(d, '#gbRoot .gb-matrix tbody tr.gb-row').length === 2, 'einzelnen Link gewählt -> 2 Zeilen');
  ok(JSON.parse(window.localStorage.getItem('soullinkGbPick_TESTROOM')).join() === 'l4', 'Auswahl gerätespezifisch gemerkt');
  ok(errors.length === 0, 'keine JS-Fehler (E): ' + errors.slice(0, 3).join(' | '));
}

// ---------- F: Sprachwechsel ----------
{
  console.log('F: Sprachwechsel');
  const { d, errors, api } = await run(BASE);
  d.getElementById('gbCapBtn').click(); await sleep(20);
  ok(api.tab === 'briefing', 'Briefing ist vor dem Sprachwechsel offen');
  api.applyLanguage('en'); await sleep(30);
  ok(q(d, '.tab[data-tab="briefing"]').textContent === 'Briefing', 'Tab-Beschriftung EN');
  ok(/BRIEFING/.test(q(d, '#gbRoot .up-head h1')?.textContent || '') && /Battle 2 of/.test(q(d, '#gbRoot .up-head')?.textContent || '') && /BATTLE LIST/.test(q(d, '#gbRoot .gb-fights')?.textContent || ''), 'Panel neu gerendert auf Englisch');
  ok(/2 of 2 links at risk/.test(q(d, '#gbRoot .gb-risk')?.textContent || ''), 'Risiko-Text EN');
  ok(/Brock/.test(q(d, '#gbRoot .gb-fightname')?.textContent || ''), 'Kampfname EN');
  ok(errors.length === 0, 'keine JS-Fehler (F): ' + errors.slice(0, 3).join(' | '));
}

// ---------- G: Overlay-Modus ----------
{
  console.log('G: Overlay');
  const { d, errors } = await run(BASE, { search: '?overlay=1&room=TESTROOM', noBoot: true });
  await sleep(300);
  ok(!d.getElementById('gbCapBtn'), 'Overlay: kein Briefing-Knopf');
  ok(errors.length === 0, 'keine JS-Fehler (G): ' + errors.slice(0, 3).join(' | '));
}

// ---------- H: Säubern kaputter Daten ----------
{
  console.log('H: sanitize');
  const s = clone(BASE);
  s.briefingCustom = { frlg: { '2': [{dex:25, lvl:30}, {dex:99999, lvl:5}], 'abc': [{dex:1, lvl:1}], '999': [{dex:1,lvl:1}], '3': [{dex:'7', lvl:500}] }, nope: { '1': [{dex:1,lvl:1}] }, rb: [] };
  const { errors, api } = await run(s);
  ok(JSON.stringify(api.state.briefingCustom) === JSON.stringify({ frlg: { '2': [{dex:25,lvl:30}], '3': [{dex:7,lvl:100}] } }), 'briefingCustom gesäubert: '+JSON.stringify(api.state.briefingCustom));
  ok(errors.length === 0, 'keine JS-Fehler (H): ' + errors.slice(0, 3).join(' | '));
}

// ---------- J: Schadensrechner-Link (Showdown-Calc) ----------
{
  console.log('J: Schadensrechner-Link');
  const { window, d, errors, toasts, api } = await run(BASE, { nameLang: 'de' });
  const opened = [], copied = [];
  window.open = (u) => { opened.push(u); return null; };
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { copied.push(s); } } });
  d.getElementById('gbCapBtn').click(); await sleep(30);
  const btn = q(d, '#gbRoot [data-gb-act="calc"]');
  ok(btn && /Im Schadensrechner öffnen/.test(btn.textContent), 'Knopf "Im Schadensrechner öffnen" pro Kampf');
  ok(btn && btn.querySelector('svg.gb-calc-ico'), 'Rechner-Symbol als SVG (kein Emoji)');
  ok(btn && /Gen 3/.test(btn.title), 'Tooltip nennt Gen 3 (' + (btn && btn.title) + ')');
  ok(qa(d, '#gbRoot .gb-foe [data-gb-act="calcone"]').length === 2, 'Knopf "Rechner" pro Gegner-Pokémon (2)');
  btn.click(); await sleep(30);
  ok(opened.length === 1 && opened[0] === 'https://calc.pokemonshowdown.com/?gen=3', 'öffnet calc.pokemonshowdown.com/?gen=3 (' + opened.join(',') + ')');
  ok(copied[0] === 'Geodude\nLevel: 12\n\nOnix\nLevel: 14\n', 'Zwischenablage: Showdown-Format mit EN-Namen trotz dt. Namenssprache (' + JSON.stringify(copied[0]) + ')');
  ok(toasts.some(t => /Team kopiert/.test(t.text) && /Import/.test(t.text)), 'Toast "Team kopiert – im Rechner unter „Import“ einfügen"');
  q(d, '#gbRoot .gb-foe [data-gb-act="calcone"][data-i="1"]').click(); await sleep(30);
  ok(copied[1] === 'Onix\nLevel: 14\n', 'Einzel-Knopf kopiert nur Onix (' + JSON.stringify(copied[1]) + ')');
  ok(toasts.some(t => /Onix kopiert|Onix/.test(t.text) && /kopiert/.test(t.text)), 'Toast nennt das einzelne Pokémon');
  // Desktop-App: Preload-Brücke statt window.open / navigator.clipboard
  const dOpen = [], dCopy = [];
  window.jonixDesktop = { copyText: async s => { dCopy.push(s); return true; }, openExternal: async u => { dOpen.push(u); } };
  q(d, '#gbRoot [data-gb-act="calc"]').click(); await sleep(30);
  ok(dOpen.length === 1 && dOpen[0] === 'https://calc.pokemonshowdown.com/?gen=3' && dCopy.length === 1, 'Desktop: jonixDesktop.openExternal + copyText');
  ok(opened.length === 2, 'Desktop: kein zusätzliches window.open');
  delete window.jonixDesktop;
  // Kopieren schlägt fehl -> Rechner öffnet trotzdem, Hinweis-Toast
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
  d.execCommand = () => false;
  q(d, '#gbRoot [data-gb-act="calc"]').click(); await sleep(30);
  ok(opened.length === 3 && toasts.some(t => /Kopieren nicht möglich/.test(t.text)), 'Kopierfehler: Rechner öffnet trotzdem + Hinweis');
  // Export-Format: Sondernamen, Level 100, Attacken
  const ex = window.gbShowdownExport([{dex:83, lvl:30}, {dex:772, lvl:40}, {dex:865, lvl:50}, {dex:29, lvl:5}, {dex:122, lvl:100, moves:['Psychic', 'Light Screen']}]);
  ok(ex === 'Farfetch’d\nLevel: 30\n\nType: Null\nLevel: 40\n\nSirfetch’d\nLevel: 50\n\nNidoran-F\nLevel: 5\n\nMr. Mime\n- Psychic\n- Light Screen\n', 'Export: Showdown-Schreibweisen, Level 100 weggelassen, Attacken als "- …" (' + JSON.stringify(ex) + ')');
  // Generation je Edition (mechGen: BDSP = 8)
  const gens = {};
  for (const g of ['rb', 'gs', 'emerald', 'hgss', 'bw', 'xy', 'usum', 'swsh', 'bdsp']) { api.state.game = g; gens[g] = window.gbCalcUrl().split('gen=')[1]; }
  api.state.game = 'frlg';
  ok(JSON.stringify(gens) === JSON.stringify({ rb:'1', gs:'2', emerald:'3', hgss:'4', bw:'5', xy:'6', usum:'7', swsh:'8', bdsp:'8' }), 'gen-Parameter je Edition ' + JSON.stringify(gens));
  api.applyLanguage('en'); await sleep(20);
  ok(/Open in damage calculator/.test(q(d, '#gbRoot [data-gb-act="calc"]')?.textContent || ''), 'EN: "Open in damage calculator"');
  ok(errors.length === 0, 'keine JS-Fehler (J): ' + errors.slice(0, 3).join(' | '));
}

// ---------- I: Daten-Integrität aller Editionen ----------
{
  console.log('I: Daten-Integrität');
  const { errors, api } = await run(BASE);
  const G = api.GYM_TEAMS, GAMES = api.GAMES;
  const cov = [];
  for (const g of Object.keys(G)) {
    ok(!!GAMES[g], 'Spiel existiert: ' + g);
    const fights = GAMES[g].fights;
    let n = 0;
    for (const k of Object.keys(G[g])) {
      const e = G[g][k];
      const teams = e.team ? [e.team] : Object.values(e.variants);
      ok(teams.length >= 1 && teams.every(t => t.length >= 1 && t.length <= 6 && t.every(m => api.byId[m.dex] && m.lvl >= 1 && m.lvl <= 100)), 'Team gültig: ' + g + ' ' + k);
      if (e.variants) ok(Object.keys(e.variants).every(v => ['grass','fire','water','electric'].includes(v)), 'Varianten-Schlüssel: ' + g + ' ' + k);
      if (!/^\d+$/.test(k)) continue;
      const f = fights[+k];
      ok(f && api.gbTokOk(e.who.en, f.nameEn) && api.gbTokOk(e.who.de, f.name), 'Namens-Tokens passen (EN+DE): ' + g + ' #' + k + ' ' + (f && f.nameEn));
      n++;
    }
    // Resolver: jede Position liefert genau ihren Eintrag, kein anderer Kampf bekommt fälschlich Daten
    const st = api.state; st.game = g; st.fights = clone(fights);
    for (let i = 0; i < fights.length; i++) {
      const r = api.gbResolve(i);
      if (G[g][i]) ok(r === G[g][i], 'Resolver ' + g + ' #' + i);
      else ok(r === null, 'kein falscher Treffer ' + g + ' #' + i + ' ' + fights[i].nameEn);
    }
    // Umsortierte Liste: Suche per Name findet den Kampf trotzdem
    const rev = clone(fights).reverse(); st.fights = rev;
    const hit = rev.findIndex(f => f.nameEn === fights[1].nameEn);
    if (G[g][1]) ok(api.gbResolve(hit) === G[g][1], 'Namens-Suche nach Umsortieren: ' + g);
    cov.push({ g, n, total: fights.length, missing: fights.map((f, i) => G[g][i] ? null : (f.nameEn || f.name)).filter(Boolean), extra: Object.keys(G[g]).filter(k => !/^\d+$/.test(k)) });
  }
  for (const g of Object.keys(GAMES)) if (!G[g]) cov.push({ g, n: 0, total: GAMES[g].fights.length, missing: ['(alle)'], extra: [] });
  // Fehlende Pflichtkämpfe: jeder neue Gen-4-Kampf hat ein Team, dessen Level
  // (als Multimenge) genau der Kampfliste entsprechen
  const MF4 = { dp: /^(Mars|Zyrus|Jupiter|Saturn)/, platinum: /^(Rivale \(Route 201|Mars|Jupiter|Zyrus|Saturn)/, hgss: /^(Atlas|Lambda)/ };
  for (const g of Object.keys(MF4)) {
    const idx = GAMES[g].fights.map((f, i) => i).filter(i => MF4[g].test(GAMES[g].fights[i].name));
    ok(idx.length > 0 && idx.every(i => { const e = G[g][i]; const teams = e ? (e.team ? [e.team] : Object.values(e.variants)) : [];
      const want = GAMES[g].fights[i].levels.slice().sort().join();
      return teams.length && teams.every(t => t.map(m => m.lvl).sort().join() === want); }), 'Pflichtkämpfe mit Team = Kampflisten-Level: ' + g + ' (' + idx.length + ')');
  }
  ok(['frlg','rb','yellow','gs','crystal','rs','emerald'].every(g => { const c = cov.find(x => x.g === g); return c && c.n === c.total; }), 'Pflicht-Editionen vollständig (frlg, rb, yellow, gs, crystal, rs, emerald)');
  ok(errors.length === 0, 'keine JS-Fehler (I): ' + errors.slice(0, 3).join(' | '));
  if (wantCoverage) {
    console.log('\n| Edition | Kämpfe mit Daten | fehlend | zusätzlich (nur per Namens-Suche) |\n|---|---|---|---|');
    const order = ['rb','yellow','gs','crystal','rs','emerald','frlg','dp','platinum','bdsp','hgss','bw','b2w2','xy','oras','sm','usum','swsh'];
    cov.sort((a, b) => order.indexOf(a.g) - order.indexOf(b.g)).forEach(c => console.log('| ' + GAMES[c.g].label + ' (`' + c.g + '`) | ' + c.n + ' / ' + c.total + ' | ' + (c.missing.length ? c.missing.join('; ') : '–') + ' | ' + (c.extra.length ? c.extra.join(', ') : '–') + ' |'));
  }
}

console.log(failed ? ('FAILED ' + failed + ' / ' + (passed + failed)) : ('GYM-BRIEFING OK (' + passed + ' checks)'));
process.exit(failed ? 1 : 0);
