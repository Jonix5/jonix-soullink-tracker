// Feature-Test 09 "rules-engine": Regeln-Tab, Level-Feld, Dupes/Species/Shiny-Clause, Level-Cap weich/hart,
// Typ-Link, Spitznamen-Pflicht, Cockpit-Chips, Partner-Toast, Merge-Schutz, Nuzlocke, alter Raum, Overlay.
// Aufruf: node tools/tests/rules-engine.mjs [pfad/zur/soullink-tracker.html]
// jsdom wird aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner (SOULLINK_HARNESS) geladen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: rules-engine test did not finish in 180s'); process.exit(2); }, 180000);
const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');
function loadJsdom(){
  const candidates = [process.env.SOULLINK_HARNESS && path.join(process.env.SOULLINK_HARNESS, 'package.json'), path.join(here, '..', 'package.json')].filter(Boolean);
  for (const c of candidates) { try { return createRequire(c)('jsdom'); } catch (e) {} }
  throw new Error('jsdom nicht gefunden (cd tools && npm install)');
}
const { JSDOM, VirtualConsole } = loadJsdom();
// Alter Raum: kein rules-Feld, keine events; Cap-Index 1 = Rocko (Gegner 14/12 -> Cap 14)
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0, passes = 0;
function check(name, cond, extra){ if(cond){ passes++; console.log('  ok   ' + name); } else { failures++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

function makeDom(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  let stored = JSON.parse(JSON.stringify(opts.sample || sample));
  const store = { get: () => stored, set: v => { stored = v; } };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { state: 'running', resume(){}, createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => { throw new Error('window.confirm darf nicht benutzt werden'); };
      window.prompt = () => { throw new Error('window.prompt darf nicht benutzt werden'); };
      window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
        upsert: async (row) => { stored = JSON.parse(JSON.stringify(row.state)); return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'x' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
    }
  });
  const { window } = dom;
  // Ohne Overlay booten die Tests selbst (window.boot()); der Boot-Screen würde sonst nach einigen Sekunden
  // afterBootSequence() -> applyLanguage('de') + boot() ein zweites Mal auslösen und laufende Prüfungen stören.
  const src = txt => (opts.query || '').includes('overlay=1') ? txt : txt.replace(/\nstartApp\(\);\s*$/, '\n');
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(src(s.textContent) + '\n;window.__getState = ()=> state;'); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  return { window, errors, store };
}
const toasts = doc => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);
const clearToasts = doc => doc.querySelectorAll('.jx-toast').forEach(e => e.remove());
// Zeilenvertrag Paket B: Lesezeile .lrow mit Zellen .c-mon[data-side]; Eingaben (Pokémon, Level) im Inline-Editor
const row = (doc, id) => doc.querySelector('#linksBody .lrow[data-link-id="' + id + '"]');
const sideTd = (doc, id, key) => { const tr = row(doc, id); return tr ? tr.querySelector('.c-mon[data-side="' + (key === 'p2' ? 'p2' : 'p1') + '"]') : null; };
const editor = (doc, id) => { const w = doc.defaultView; if(!doc.querySelector('#linksBody .lrow-editor[data-link-id="' + id + '"]')) w.ucOpenEditor(id); return doc.querySelector('#linksBody .lrow-editor[data-link-id="' + id + '"]'); };
const edSide = (doc, id, key) => editor(doc, id).querySelector('.ed-side[data-side="' + (key === 'p2' ? 'p2' : 'p1') + '"]');
// Über dem Cap: nur die Level-Zahl der Lesezeile ist rot (.uc-lv.over), die Zeile bleibt neutral
const overCap = (doc, id, key) => !!row(doc, id)?.querySelector('.c-lv[data-side="' + (key || 'p1') + '"] .uc-lv.over');
const pillsOf = (doc, id, key) => { const td = sideTd(doc, id, key); return td ? [...td.querySelectorAll('.rules-pill')].map(p => p.textContent) : []; };
async function enterMon(window, id, key, name){
  const inp = edSide(window.document, id, key).querySelector('.mon-input');
  inp.value = name; inp.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(10);
}
async function addEmptyLink(window, id, route){
  const st = window.__getState();
  st.links.push({ id: id, route: route, p1: { dex: 0, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } });
  window.renderLinks(); await sleep(5);
}

console.log('# rules-engine: Soullink-Raum (alter Stand ohne rules)');
{
  const { window, errors, store } = makeDom({ who: 'p1' });
  const doc = window.document;
  await sleep(300);
  await window.boot(); await sleep(80);
  const st = window.__getState();
  check('state.rules mit Defaults angelegt', st.rules && st.rules.dupes === true && st.rules.species === false && st.rules.shiny === true && st.rules.levelCap === 'soft' && st.rules.firstOnly === true && st.rules.typeLink === false && st.rules.nicknames === false, st.rules);
  const tab = doc.querySelector('.tab[data-tab="rules"]');
  check('Tab "Regeln" mit data-group="run"', tab && tab.dataset.group === 'run' && tab.textContent.trim() === 'Regeln');
  tab.click(); await sleep(10);
  const rows = doc.querySelectorAll('#rulesList .rules-row');
  check('Regeln-Tab rendert 8 Regel-Zeilen (inkl. Primärtyp-Regel)', rows.length === 8, rows.length);
  const toggles = doc.querySelectorAll('#rulesList .rules-toggle[role="switch"]');
  check('jede Regel hat einen Pixel-Schalter', toggles.length === 8);
  check('Dupes an, Species aus (aria-checked)', doc.querySelector('[data-rules-toggle="dupes"]').getAttribute('aria-checked') === 'true' && doc.querySelector('[data-rules-toggle="species"]').getAttribute('aria-checked') === 'false');
  check('Kopfzeile: Titel = Menüname "REGELN", Unterzeile "Regelwerk dieses Raums"', doc.querySelector('#panel-rules .rules-title').textContent.trim() === 'REGELN' && doc.getElementById('rulesHeadSub').textContent.includes('Regelwerk dieses Raums'));
  check('Level-Cap-Variante weich aktiv', doc.querySelector('[data-rules-seg="levelCap"][data-value="soft"]').classList.contains('rules-seg-on'));
  check('Vorlage "Klassisch" als aktiv erkannt', doc.querySelector('[data-rules-preset="classic"]').classList.contains('rules-preset-on'));
  check('Beschreibungstexte vorhanden', [...doc.querySelectorAll('#rulesList .rules-desc')].every(d => d.textContent.length > 30));

  // Toggle + Speichern + Merge-Schutz
  doc.querySelector('[data-rules-toggle="species"]').click(); await sleep(5);
  check('Species per Klick an', st.rules.species === true && doc.querySelector('[data-rules-toggle="species"]').getAttribute('aria-checked') === 'true');
  st.rules.species = false;                   // Konflikt-Merge hätte remote (aus) übernommen …
  window.runHooks('afterMerge');
  check('Merge-Schutz: eigene Regeländerung überlebt afterMerge', st.rules.species === true);
  await sleep(700);
  check('Regeln werden gespeichert (scheduleSave)', store.get().rules && store.get().rules.species === true, store.get().rules);
  doc.querySelector('[data-rules-toggle="species"]').click(); await sleep(5);

  // Level-Feld
  window.document.querySelector('.tab[data-tab="links"]').click(); await sleep(10);
  check('ohne offenen Editor keine Level-Eingabe in der Liste', doc.querySelectorAll('#linksBody .rules-lv input').length === 0);
  check('Lesezeile zeigt das Level als Zahl', row(doc, 'l1').querySelector('.c-lv[data-side="p1"] .uc-lv b')?.textContent === '12');
  editor(doc, 'l1');
  const lvInputs = doc.querySelectorAll('#linksBody .rules-lv input');
  check('Level-Feld je Seite mit Pokémon (2 im offenen Editor)', lvInputs.length === 2, lvInputs.length);
  check('Level-Feld sitzt im Einhängepunkt des Editors (.ed-slot[data-slot=lv])', !!doc.querySelector('#linksBody .lrow-editor .ed-slot[data-slot="lv"] .rules-lv'));
  check('keine doppelte Bedienzeile', edSide(doc, 'l1', 'p1').querySelectorAll('.mi-row').length === 1);
  check('Level-Wert aus link.p1.level', edSide(doc, 'l1', 'p1').querySelector('.rules-lv[data-side="p1"] input').value === '12');
  check('anfangs keine DUPE-Pill', doc.querySelectorAll('#linksBody .rules-pill-dupe').length === 0);

  // Level 99 bei Cap 14 (weich): Klasse, keine Warnung
  const cap = window.capArrayFor(window.currentFight().levels)[0];
  check('Cap = 14 (Rocko)', cap === 14, cap);
  let lv = edSide(doc, 'l1', 'p1').querySelector('.rules-lv[data-side="p1"] input');
  lv.focus(); lv.value = '99'; lv.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('Level 99 wird in link.p1.level gespeichert (String)', st.links[0].p1.level === '99');
  check('Level 99 bei Cap 14: Level-Zahl der Zeile rot (live beim Tippen)', overCap(doc, 'l1') && row(doc, 'l1').querySelector('.c-lv[data-side="p1"] .uc-lv b').textContent === '99');
  check('Zeile selbst bleibt neutral (keine Zeilen-Markierung)', !row(doc, 'l1').classList.contains('rules-overcap') && !row(doc, 'l1').classList.contains('over-cap-warn'));
  check('Level-Zahl mit Tooltip', /99/.test(row(doc, 'l1').querySelector('.c-lv[data-side="p1"] .uc-lv').title));
  check('Level-Feld rot + Tooltip', lv.parentNode.classList.contains('rules-lv-over') && lv.parentNode.title.includes('99'));
  lv.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(20);
  check('weicher Cap: keine Warnung (kein Dialog)', !doc.getElementById('jxModalRoot')?.classList.contains('jx-modal-open'));
  check('Level bleibt markiert nach change', overCap(doc, 'l1'));
  lv.blur();

  // Harter Cap: Warnung beim Überschreiten, "Auf Lv. 14 setzen"
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  doc.querySelector('[data-rules-seg="levelCap"][data-value="hard"]').click(); await sleep(5);
  check('Level-Cap hart gesetzt', st.rules.levelCap === 'hard');
  check('Cap-Leiste zeigt "CAP HART"', doc.querySelector('#capBar .rules-capmode')?.textContent === 'CAP HART');
  doc.querySelector('.tab[data-tab="links"]').click(); await sleep(5);
  lv = edSide(doc, 'l1', 'p1').querySelector('.rules-lv[data-side="p1"] input');
  lv.focus(); lv.value = '10'; lv.dispatchEvent(new window.Event('input', { bubbles: true })); lv.dispatchEvent(new window.Event('change', { bubbles: true })); lv.blur();
  await sleep(10);
  check('unter dem Cap: keine Markierung', !overCap(doc, 'l1'));
  lv.focus(); lv.value = '99'; lv.dispatchEvent(new window.Event('input', { bubbles: true })); lv.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(30);
  const mroot = doc.getElementById('jxModalRoot');
  const mbox = mroot && mroot.querySelector('.jx-modal-body');
  if(mbox) mbox.click();   // Tipp-Effekt überspringen ("A drücken")
  await sleep(10);
  check('harter Cap: Warnung "Über dem Cap!"', mroot && mroot.classList.contains('jx-modal-open') && mroot.textContent.includes('Über dem Cap'), mroot && mroot.textContent);
  check('Eingabe bleibt während der Warnung', st.links[0].p1.level === '99');
  const setBtn = [...mroot.querySelectorAll('button')].find(b => b.textContent.includes('Lv. 14'));
  check('Knopf "Auf Lv. 14 setzen" vorhanden', !!setBtn);
  setBtn.click(); await sleep(30);
  check('"Auf Lv. 14 setzen" übernimmt den Cap', st.links[0].p1.level === '14');
  check('danach keine Markierung', !overCap(doc, 'l1'));

  // Cap aus: weder eigene noch Cap-Wächter-Markierung (Feature 03)
  st.links[0].p1.level = '99'; window.renderLinks(); window.renderCapBar(); await sleep(5);
  check('mit Cap: Level-Zahl rot', overCap(doc, 'l1'));
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  doc.querySelector('[data-rules-toggle="levelCap"]').click(); await sleep(10);
  check('Level-Cap aus', st.rules.levelCap === 'off');
  doc.querySelector('.tab[data-tab="links"]').click(); await sleep(5);
  check('Cap aus: Level-Zahl nicht rot', !overCap(doc, 'l1'));
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  check('Cap aus: Varianten-Knöpfe deaktiviert', doc.querySelector('[data-rules-seg="levelCap"][data-value="soft"]').disabled);
  doc.querySelector('[data-rules-toggle="levelCap"]').click(); await sleep(5);
  check('Cap wieder an: letzte Variante (hart) zurück', st.rules.levelCap === 'hard');
  doc.querySelector('[data-rules-seg="levelCap"][data-value="soft"]').click(); await sleep(5);
  st.links[0].p1.level = '12'; window.renderLinks();

  // Dupes-Clause: Encounter einer bereits gefangenen Familie
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  doc.querySelector('[data-rules-toggle="typeLink"]').click(); await sleep(5);
  check('Typ-Link an', st.rules.typeLink === true);
  doc.querySelector('.tab[data-tab="links"]').click(); await sleep(5);
  clearToasts(doc);
  await addEmptyLink(window, 'l4', 'Route 3');
  await enterMon(window, 'l4', 'p1', 'Pidgeotto');
  check('Encounter-Event geloggt', st.events.some(e => e.type === 'encounter' && e.linkId === 'l4' && e.side === 'p1'));
  check('Toast (danger) "Dupes-Clause … weiter suchen"', toasts(doc).some(t => t.includes('Dupes-Clause') && t.includes('weiter suchen')), toasts(doc));
  check('Toast nennt die Linie (Taubsi)', toasts(doc).some(t => t.includes('Taubsi-Linie')), toasts(doc));
  check('DUPE-Pill an der Seite p1 von Route 3', pillsOf(doc, 'l4', 'p1').includes('DUPE'), pillsOf(doc, 'l4', 'p1'));
  check('DUPE-Seite: Sprite ausgegraut (rules-side-dupe)', sideTd(doc, 'l4', 'p1').classList.contains('rules-side-dupe'));
  check('Original-Fang (Route 1) ist kein Dupe', !pillsOf(doc, 'l1', 'p1').includes('DUPE'));
  // p2: Ibitak (Fearow, Linie Habitak) – Habitak hat nur Spieler 1 (Friedhof) -> pro Spieler kein Dupe
  clearToasts(doc);
  await enterMon(window, 'l4', 'p2', 'Fearow');
  check('pro Spieler: Partner-Familie ist kein Dupe', !pillsOf(doc, 'l4', 'p2').includes('DUPE'));
  check('Typ-Link: Toast bei komplettem Link mit geteiltem Typ', toasts(doc).some(t => t.includes('Typ-Link')), toasts(doc));
  const stTd = row(doc, 'l4').querySelector('.c-status');
  check('Pill "TYP-KONFLIKT" in der Status-Spalte', [...stTd.querySelectorAll('.rules-pill-type')].some(p => p.textContent === 'TYP-KONFLIKT'));
  // stateless: nach komplettem Re-Render immer noch da
  window.renderAll(); await sleep(5);
  check('Markierungen stateless nach renderAll erneut berechnet', pillsOf(doc, 'l4', 'p1').includes('DUPE') && row(doc, 'l4').querySelector('.rules-pill-type'));
  // Gilt für beide
  st.rules.dupesScope = 'both'; window.renderLinks();
  check('für beide: Habitak aus dem Friedhof (Spieler 1) macht Ibitak zum Dupe', pillsOf(doc, 'l4', 'p2').includes('DUPE'));
  const tip = sideTd(doc, 'l4', 'p2').querySelector('.rules-pill-dupe').title;
  check('Tooltip nennt Route und Spieler', tip.includes('Route 22') && tip.includes('Jonix'), tip);
  st.rules.dupesScope = 'own'; window.renderLinks();
  // Modus "alle Begegnungen": Hornliu (Weedle) auf Route 2 nicht gefangen
  await addEmptyLink(window, 'l5', 'Route 24');
  await enterMon(window, 'l5', 'p2', 'Kakuna');
  check('Modus "gefangen": nicht gefangener Hornliu zählt nicht', !pillsOf(doc, 'l5', 'p2').includes('DUPE'));
  st.rules.dupesMode = 'seen'; window.renderLinks();
  check('Modus "alle Begegnungen": Kokuna wird Dupe', pillsOf(doc, 'l5', 'p2').includes('DUPE'));
  st.rules.dupesMode = 'caught'; window.renderLinks();

  // Shiny-Clause
  clearToasts(doc);
  const shinyBtn = edSide(doc, 'l4', 'p1').querySelector('.mi-shiny');
  check('Shiny-Knopf (Feature 04) im Inline-Editor vorhanden', !!shinyBtn);
  shinyBtn.click(); await sleep(10);
  check('Toast (ok) "Shiny-Clause: … darf trotz Dupes gefangen werden"', toasts(doc).some(t => t.includes('Shiny-Clause') && t.includes('trotz Dupes')), toasts(doc));
  check('Shiny: DUPE-Markierung entfällt', !pillsOf(doc, 'l4', 'p1').includes('DUPE'));
  st.rules.shiny = false; window.renderLinks();
  check('Shiny-Clause aus: DUPE wieder da', pillsOf(doc, 'l4', 'p1').includes('DUPE'));
  st.rules.shiny = true; window.renderLinks();

  // Species-Clause (ohne Dupes): nur exakt gleiche Art
  st.rules.dupes = false; st.rules.species = true;
  await addEmptyLink(window, 'l6', 'Route 5');
  clearToasts(doc);
  await enterMon(window, 'l6', 'p1', 'Pikachu');
  check('Species-Clause: gleiche Art -> DUPE + Toast', pillsOf(doc, 'l6', 'p1').includes('DUPE') && toasts(doc).some(t => t.includes('Species-Clause')), toasts(doc));
  st.links.find(l => l.id === 'l4').p1.shiny = false; window.renderLinks();
  check('Species-Clause: Entwicklung (Tauboga neben Taubsi) ist kein Dupe', !pillsOf(doc, 'l4', 'p1').includes('DUPE'));
  st.links.find(l => l.id === 'l4').p1.shiny = true;
  st.rules.dupes = true; st.rules.species = false; window.renderLinks();

  // Spitznamen-Pflicht
  st.rules.nicknames = true; window.renderLinks();
  check('Spitznamen-Pflicht: "SPITZNAME?" an gefangenen ohne Namen', pillsOf(doc, 'l1', 'p1').includes('SPITZNAME?'));
  check('nicht gefangen -> keine Spitznamen-Pill', !pillsOf(doc, 'l2', 'p2').includes('SPITZNAME?'));
  st.links[0].p1.nick = 'Flatter'; window.renderLinks();
  check('mit Spitznamen verschwindet die Pill', !pillsOf(doc, 'l1', 'p1').includes('SPITZNAME?'));
  st.rules.nicknames = false; window.renderLinks();

  // Status-Zeilen im Regeln-Tab
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  const dupStatus = doc.querySelector('.rules-row[data-rule="dupes"] .rules-status');
  check('Status-Zeile zählt Dupes', dupStatus && /DUPE/.test(dupStatus.textContent) && dupStatus.classList.contains('rules-st-warn'), dupStatus && dupStatus.textContent);
  check('Status Level-Cap nennt Cap', doc.querySelector('.rules-row[data-rule="levelCap"] .rules-status').textContent.includes('Lv. 14'));

  // Cockpit-Chips
  const bar = doc.getElementById('rulesCkBar');
  check('Cockpit: Regel-Chips-Leiste eingefügt', bar && bar.parentNode.id === 'panel-cockpit');
  check('Cockpit-Chips "Dupes · Shiny · Cap weich"', bar && bar.textContent.includes('Dupes') && bar.textContent.includes('Shiny') && bar.textContent.includes('Cap weich'), bar && bar.textContent);
  check('Cockpit: Warn-Chip für Dupes', bar && [...bar.querySelectorAll('.rules-chip-warn')].some(c => c.textContent.includes('Dupe')));
  doc.querySelector('.tab[data-tab="cockpit"]').click(); await sleep(10);
  doc.querySelector('#rulesCkBar .rules-ck-edit').click(); await sleep(10);
  check('Cockpit "Bearbeiten" öffnet den Regeln-Tab', doc.getElementById('panel-rules').classList.contains('active'));

  // Vorlage
  doc.querySelector('[data-rules-preset="hardcore"]').click(); await sleep(5);
  check('Vorlage Hardcore übernommen', st.rules.levelCap === 'hard' && st.rules.species && st.rules.typeLink && st.rules.nicknames && st.rules.dupesMode === 'seen');
  check('Vorlage Hardcore schaltet die Primärtyp-Regel ein', st.rules.primaryType === true);
  doc.querySelector('[data-rules-preset="classic"]').click(); await sleep(5);
  check('Vorlage Klassisch = Defaults', JSON.stringify(window.rulesSnapshot()) === JSON.stringify({ dupes:true, species:false, shiny:true, levelCap:'soft', firstOnly:true, typeLink:false, nicknames:false, dupesMode:'caught', dupesScope:'own', primaryType:false }));
  await sleep(700);

  // Partner ändert das Regelwerk -> Toast
  if(doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
  clearToasts(doc);
  const remote = JSON.parse(JSON.stringify(store.get()));
  check('eigene Änderung trägt den Absender-Slot (rules._by = p1)', remote.rules._by === 'p1', remote.rules._by);
  remote.rules.levelCap = 'hard'; remote.rules._by = 'p2'; remote.rev = (remote.rev || 0) + 1;
  store.set(remote);
  const changed = await window.loadState(true); await sleep(10);
  check('Fremdstand geladen', changed === true && window.__getState().rules.levelCap === 'hard');
  check('Toast "Maze hat das Regelwerk geändert: Cap hart"', toasts(doc).some(t => t.includes('Maze hat das Regelwerk geändert') && t.includes('Cap hart')), toasts(doc));
  // Derselbe Spieler auf einem zweiten Gerät (_by = eigener Slot) -> neutraler Text, kein falscher Name
  clearToasts(doc);
  const remote2 = JSON.parse(JSON.stringify(store.get()));
  remote2.rules.typeLink = true; remote2.rules._by = 'p1'; remote2.rev = (remote2.rev || 0) + 1;
  store.set(remote2);
  await window.loadState(true); await sleep(10);
  check('zweites eigenes Gerät: neutraler Toast "Regelwerk geändert"', toasts(doc).some(t => t.includes('Regelwerk geändert') && t.includes('Typ-Link')) && !toasts(doc).some(t => t.includes('Maze')), toasts(doc));
  window.rulesSet('typeLink', false); await sleep(5);

  // Sprachwechsel
  window.applyLanguage('en'); await sleep(10);
  check('EN: Tab heißt "Rules"', doc.querySelector('.tab[data-tab="rules"]').textContent.trim() === 'Rules');
  check('EN: Regel-Zeilen englisch', doc.querySelector('.rules-row[data-rule="dupes"] .rules-name').textContent === 'DUPES CLAUSE', [doc.querySelector('.rules-row[data-rule="dupes"] .rules-name').textContent, doc.querySelector('.panel.active')?.id]);
  check('EN: Cap-Plakette englisch', doc.querySelector('#capBar .rules-capmode').textContent === 'CAP HARD');
  check('EN: Kopfzeile englisch', doc.querySelector('#panel-rules .rules-title').textContent.trim() === 'RULES' && doc.getElementById('rulesHeadSub').textContent.includes('ruleset'));
  window.applyLanguage('de'); await sleep(10);

  for (const tb of [...doc.querySelectorAll('.tab')]) { tb.click(); await sleep(5); }
  await sleep(100);
  check('Soullink: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: kaputte rules-Werte werden repariert');
{
  const s = JSON.parse(JSON.stringify(sample));
  s.rules = { levelCap: 'banana', dupes: 'yes', shiny: false, custom: 1 };
  const { window, errors } = makeDom({ who: 'p2', sample: s });
  await sleep(300); await window.boot(); await sleep(50);
  const r = window.__getState().rules;
  check('ungültiges levelCap -> soft, ungültiges dupes -> true, gültiges shiny bleibt false', r.levelCap === 'soft' && r.dupes === true && r.shiny === false, r);
  check('unbekannte Schlüssel bleiben erhalten', r.custom === 1);
  check('keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: Nuzlocke-Raum ohne rules');
{
  const s = { mode: 'nuzlocke', players: ['Jonix', ''], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
    links: [
      { id: 'n1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 0, caught: false, level: '' } },
      { id: 'n2', route: 'Route 2', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } },
    ], deadLinks: [], team: ['n1', null, null, null, null, null], fights: null, cheats: [] };
  const { window, errors } = makeDom({ sample: s });
  const doc = window.document;
  await sleep(300); await window.boot(); await sleep(50);
  const st = window.__getState();
  check('Nuzlocke: rules mit Defaults', st.rules && st.rules.dupes === true);
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  check('Nuzlocke: Typ-Link-Zeile als p2-only (ausgeblendet)', doc.querySelector('.rules-row[data-rule="typeLink"]').classList.contains('p2-only'));
  check('Nuzlocke: kein "Gilt für beide"', !doc.querySelector('[data-rules-seg="dupesScope"]'));
  check('Nuzlocke: Kopfzeile Solo-Text', doc.getElementById('rulesHeadSub').textContent.includes('Dein Regelwerk'));
  doc.querySelector('.tab[data-tab="links"]').click(); await sleep(5);
  editor(doc, 'n1');
  check('Nuzlocke: Level-Feld nur für Spieler 1', doc.querySelectorAll('#linksBody .rules-lv').length === 1 && !doc.querySelector('#linksBody .rules-lv[data-side="p2"]'));
  await enterMon(window, 'n2', 'p1', 'Pidgeotto');
  check('Nuzlocke: Dupes-Clause greift', pillsOf(doc, 'n2', 'p1').includes('DUPE'));
  check('Nuzlocke: kein Typ-Link-Pill', !doc.querySelector('#linksBody .rules-pill-type'));
  doc.querySelector('.tab[data-tab="cockpit"]').click(); await sleep(10);
  check('Nuzlocke: Cockpit-Chips ohne Typ-Link', doc.getElementById('rulesCkBar') && !doc.getElementById('rulesCkBar').textContent.includes('Typ-Link'));
  for (const tb of [...doc.querySelectorAll('.tab')]) { tb.click(); await sleep(5); }
  check('Nuzlocke: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: Harter Cap – Stand wird ersetzt, während die Warnung offen ist');
{
  const s = JSON.parse(JSON.stringify(sample));
  s.rules = { levelCap: 'hard' };
  const { window, errors, store } = makeDom({ who: 'p1', sample: s });
  const doc = window.document;
  await sleep(300); await window.boot(); await sleep(80);
  doc.querySelector('.tab[data-tab="links"]').click(); await sleep(10);
  const lv = edSide(doc, 'l1', 'p1').querySelector('.rules-lv[data-side="p1"] input');
  lv.focus(); lv.value = '99'; lv.dispatchEvent(new window.Event('input', { bubbles: true })); lv.dispatchEvent(new window.Event('change', { bubbles: true }));
  lv.blur();   // Dialog hat den Fokus -> kein INPUT fokussiert, Fremdstände dürfen übernommen werden
  await sleep(30);
  const mroot = doc.getElementById('jxModalRoot');
  const mbox = mroot && mroot.querySelector('.jx-modal-body');
  if(mbox) mbox.click();
  await sleep(10);
  check('Warnung offen', mroot && mroot.classList.contains('jx-modal-open'));
  // Poll/Realtime ersetzt state durch einen frischen Partner-Stand (neues Objekt, gleicher Link)
  const before = window.__getState();
  const remote = JSON.parse(JSON.stringify(store.get())); remote.rev = (remote.rev || 0) + 1; store.set(remote);
  await window.loadState(true); await sleep(10);
  check('Stand wurde während der Warnung ersetzt', window.__getState() !== before);
  const setBtn = mroot && [...mroot.querySelectorAll('button')].find(b => b.textContent.includes('Lv. 14'));
  if(setBtn) setBtn.click();
  await sleep(30);
  check('"Auf Lv. 14 setzen" wirkt auch nach Stand-Wechsel', window.__getState().links.find(l => l.id === 'l1').p1.level === '14', window.__getState().links.find(l => l.id === 'l1').p1.level);
  check('Zeile danach ohne Cap-Markierung', !overCap(doc, 'l1'));
  await sleep(600);
  check('Korrektur gespeichert', store.get().links.find(l => l.id === 'l1').p1.level === '14');

  // Merge-Schutz: Änderung während eines laufenden Saves bleibt als Absicht erhalten
  // (rulesIntent ist eval-lokal – daher verhaltensbasiert über afterMerge geprüft)
  const rs = () => window.__getState().rules;
  window.rulesSet('species', true);
  window.runHooks('beforeSave');                 // Save 1 startet mit {species}
  window.rulesSet('dupes', false);               // Änderung während Save 1 (saveAgain)
  window.runHooks('afterSave');                  // Save 1 fertig
  rs().dupes = true; rs().species = false;       // Konflikt-Merge hätte remote für das ganze rules-Objekt übernommen …
  window.runHooks('afterMerge');
  check('Änderung während laufendem Save überlebt den Merge (dupes=false wieder eingetragen)', rs().dupes === false, rs());
  check('bereits hochgeladene Absicht wird nicht mehr erzwungen (species bleibt remote)', rs().species === false, rs());
  // Raumwechsel über das Raum-Tor: die offene Absicht (dupes=false) gehört zum alten Raum und verfällt
  doc.getElementById('roomCodeInput').value = 'OTHERR';
  doc.getElementById('roomGateBtn').click();
  await sleep(300);
  rs().dupes = true;
  window.runHooks('afterMerge');
  check('Raumwechsel: alte Regel-Absicht wird im neuen Raum nicht eingetragen', rs().dupes === true, rs());
  await sleep(600);
  check('keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: Primärtyp-Regel (Team beider Spieler zusammen)');
{
  // Team: l1 = Taubsi (Normal) + Pikachu (Electric); l2 = Glumanda (Fire) + Magnetilo (Electric) -> Electric doppelt
  // l3 (verfügbar) = Rattfratz (Normal) + Evoli (Normal); l4 (verfügbar) = Knogga Alola (Fire/Ghost) + Schiggy (Water)
  const s = { mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
    links: [
      { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '10' }, p2: { dex: 25, caught: true, level: '10' } },
      { id: 'l2', route: 'Route 2', p1: { dex: 4, caught: true, level: '10' }, p2: { dex: 81, caught: true, level: '10' } },
      { id: 'l3', route: 'Route 3', p1: { dex: 19, caught: true, level: '10' }, p2: { dex: 133, caught: true, level: '10' } },
      { id: 'l4', route: 'Route 4', p1: { dex: 105, caught: true, level: '10', form: 'alola' }, p2: { dex: 7, caught: true, level: '10' } },
    ], deadLinks: [], team: ['l1', 'l2', null, null, null, null], fights: null, cheats: [] };
  const { window, errors } = makeDom({ who: 'p1', sample: s });
  const doc = window.document;
  await sleep(300); await window.boot(); await sleep(80);
  const st = window.__getState();
  check('alter Raum: primaryType-Default aus', st.rules.primaryType === false, st.rules);
  check('Regel aus: keine Analyse, keine Warnleiste', window.rulesAnalyze().primary === null && (!doc.getElementById('rulesPrimaryWarn') || doc.getElementById('rulesPrimaryWarn').hidden));
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  const rowEl = doc.querySelector('.rules-row[data-rule="primaryType"]');
  check('Regel-Zeile "PRIMÄRTYP-REGEL" vorhanden, nicht p2-only', rowEl && rowEl.textContent.includes('PRIMÄRTYP-REGEL') && !rowEl.classList.contains('p2-only'));
  check('Beschreibung nennt beide Spieler zusammen', rowEl.querySelector('.rules-desc').textContent.includes('beider Spieler zusammen'));
  check('Typ-Link-Beschreibung: prüft nur den einzelnen Link', doc.querySelector('.rules-row[data-rule="typeLink"] .rules-desc').textContent.includes('nur der einzelne Link'));
  doc.querySelector('[data-rules-toggle="primaryType"]').click(); await sleep(5);
  check('Schalter setzt state.rules.primaryType', st.rules.primaryType === true);
  check('Vorlage Klassisch leuchtet nicht mehr', !doc.querySelector('[data-rules-preset="classic"]').classList.contains('rules-preset-on'));
  const a = window.rulesAnalyze();
  check('Analyse: Electric doppelt (Pikachu + Magnetilo über beide Spieler)', a.counts.primary === 1 && a.primary.clashes[0].type === 'Electric' && a.primary.clashes[0].members.length === 2, a.primary && a.primary.clashes.map(c => c.type));
  check('Analyse: Normal/Fire nur einmal -> kein Verstoß', !a.primary.byMember['l1:p1'] && !a.primary.byMember['l2:p1']);
  const st1 = doc.querySelector('.rules-row[data-rule="primaryType"] .rules-status');
  check('Status-Zeile warnt "Doppelt im Team: Elektro 2×" (deutscher Typname)', st1 && st1.classList.contains('rules-st-warn') && st1.textContent.includes('Elektro 2×'), st1 && st1.textContent);

  doc.querySelector('.tab[data-tab="team"]').click(); await sleep(10);
  const warn = doc.getElementById('rulesPrimaryWarn');
  check('Team-Builder: Warnleiste sichtbar', warn && !warn.hidden && warn.textContent.includes('PRIMÄRTYP-REGEL') && warn.textContent.includes('Elektro'), warn && warn.textContent);
  check('Team-Builder: Pikachu-Box (Spieler 2, Slot 1) markiert', !!doc.querySelector('#teamGrid2 .team-box[data-link-id="l1"].rules-primclash .rules-primtag'));
  check('Team-Builder: Magnetilo-Box (Spieler 2, Slot 2) markiert', !!doc.querySelector('#teamGrid2 .team-box[data-link-id="l2"].rules-primclash'));
  check('Team-Builder: Taubsi-Box nicht markiert', !doc.querySelector('#teamGrid1 .team-box[data-link-id="l1"].rules-primclash'));
  const cards = [...doc.querySelectorAll('#teamAvailableWrap .avail-card')];
  check('verfügbare Karten: 2 (Route 3, Route 4)', cards.length === 2, cards.length);
  const pillTxt = c => [...c.querySelectorAll('.rules-primavail .rules-pill')].map(p => p.textContent).join('|');
  check('Hinweis auf Karte Route 3: Normal schon im Team', pillTxt(cards[0]).includes('PRIMÄRTYP NORMAL'), pillTxt(cards[0]));
  check('Hinweis auf Karte Route 4: Alola-Knogga zählt als Feuer (Form beachtet, deutscher Typname)', pillTxt(cards[1]).includes('PRIMÄRTYP FEUER'), pillTxt(cards[1]));

  // Einfügen per Knopf -> Textbox (nur neue Verstöße)
  clearToasts(doc);
  cards[1].querySelector('button').click(); await sleep(10);
  check('nach dem Einfügen: Team enthält l4', st.team.includes('l4'));
  check('Toast "Primärtyp-Regel: … teilt den Primärtyp Feuer"', toasts(doc).some(t => t.includes('Primärtyp-Regel') && t.includes('Feuer')), toasts(doc));
  check('Analyse: jetzt Electric + Fire doppelt', window.rulesAnalyze().counts.primary === 2);
  // Normal-Form: Knogga ist wieder Boden -> Fire-Verstoß weg
  st.links.find(l => l.id === 'l4').p1.form = null; window.renderTeam(); await sleep(5);
  check('Normalform Knogga (Ground): nur noch Electric doppelt', window.rulesAnalyze().counts.primary === 1);
  // Entfernen erzeugt keine Textbox
  clearToasts(doc);
  doc.querySelector('#teamGrid1 .team-box[data-link-id="l4"] .remove-x').click(); await sleep(10);
  check('Entfernen: keine Primärtyp-Textbox', !toasts(doc).some(t => t.includes('Primärtyp-Regel')), toasts(doc));

  // Cockpit-Chip führt in den Team-Builder
  doc.querySelector('.tab[data-tab="cockpit"]').click(); await sleep(10);
  const bar = doc.getElementById('rulesCkBar');
  check('Cockpit: Chip "Primärtyp" aktiv', bar && [...bar.querySelectorAll('.rules-chip')].some(c => c.textContent === 'Primärtyp'));
  const wchip = bar && [...bar.querySelectorAll('.rules-chip-warn')].find(c => c.textContent.includes('Primärtyp doppelt'));
  check('Cockpit: Warn-Chip "! 1× Primärtyp doppelt"', wchip && wchip.textContent.includes('1×'), wchip && wchip.textContent);
  if(wchip) wchip.click(); await sleep(10);
  check('Warn-Chip öffnet den Team-Builder', doc.getElementById('panel-team').classList.contains('active'));

  // Regel aus -> alles verschwindet
  window.rulesSet('primaryType', false); await sleep(5);
  check('Regel aus: Warnleiste weg, keine markierten Boxen', doc.getElementById('rulesPrimaryWarn').hidden && !doc.querySelector('.team-box.rules-primclash'));
  // Englisch
  window.rulesSet('primaryType', true); window.applyLanguage('en'); await sleep(10);
  check('EN: Warnleiste "PRIMARY TYPE RULE"', doc.getElementById('rulesPrimaryWarn').textContent.includes('PRIMARY TYPE RULE'));
  window.applyLanguage('de'); await sleep(5);
  check('keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: Primärtyp-Regel im Nuzlocke');
{
  const s = { mode: 'nuzlocke', players: ['Jonix', ''], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
    links: [
      { id: 'n1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 0, caught: false, level: '' } },
      { id: 'n2', route: 'Route 2', p1: { dex: 19, caught: true, level: '5' }, p2: { dex: 0, caught: false, level: '' } },
    ], deadLinks: [], team: ['n1', 'n2', null, null, null, null], fights: null, cheats: [], rules: { primaryType: true } };
  const { window, errors } = makeDom({ sample: s });
  const doc = window.document;
  await sleep(300); await window.boot(); await sleep(50);
  check('Nuzlocke: Normal doppelt erkannt', window.rulesAnalyze().counts.primary === 1);
  doc.querySelector('.tab[data-tab="rules"]').click(); await sleep(5);
  check('Nuzlocke: Beschreibung ohne "beider Spieler"', !doc.querySelector('.rules-row[data-rule="primaryType"] .rules-desc').textContent.includes('beider Spieler'));
  doc.querySelector('[data-rules-preset="hardcore"]').click(); await sleep(5);
  check('Nuzlocke: Hardcore behält die Primärtyp-Regel', window.__getState().rules.primaryType === true);
  check('Nuzlocke: Hardcore-Vorlage leuchtet', doc.querySelector('[data-rules-preset="hardcore"]').classList.contains('rules-preset-on'));
  doc.querySelector('.tab[data-tab="team"]').click(); await sleep(10);
  check('Nuzlocke: Warnleiste Solo-Text', doc.getElementById('rulesPrimaryWarn').textContent.includes('deinem Regelwerk'));
  check('Nuzlocke: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('# rules-engine: Overlay-Modus');
{
  const { window, errors, store } = makeDom({ who: 'p1', query: '?overlay=1&room=TESTROOM&layout=compact' });
  await sleep(700);
  check('Overlay: kein Fehler', errors.length === 0, errors.slice(0, 3));
  // Regeländerung im Haupt-Tab/beim Partner: die Overlay-Poll-Schleife (3 s) lädt sie – ohne Toast im Stream
  const remote = JSON.parse(JSON.stringify(store.get()));
  remote.rules = { dupes: false, levelCap: 'hard', _by: 'p2' }; remote.rev = (remote.rev || 0) + 1;
  store.set(remote);
  await sleep(3600);
  const st = window.__getState();
  check('Overlay: geänderte Regeln geladen', st && st.rules && st.rules.levelCap === 'hard' && st.rules.dupes === false, st && st.rules);
  check('Overlay: kein Regel-Toast auf dem Stream', window.document.querySelectorAll('.jx-toast').length === 0, toasts(window.document));
  check('Overlay: weiterhin kein Fehler', errors.length === 0, errors.slice(0, 3));
}

console.log('\n' + passes + ' ok, ' + failures + ' fehlgeschlagen');
if (failures) { console.log('RULES-ENGINE FAILED'); process.exit(1); }
console.log('RULES-ENGINE OK'); process.exit(0);
