// Feature-Test 06 "death-ceremony-graveyard": jsdom-Boot wie tools/smoke.mjs, danach gezielte Prüfungen:
// ☠ öffnet den Todes-Dialog statt sofort zu töten, Beisetzen/Abbrechen/Esc/Enter, death-Objekt, Friedhof als Liste mit
// Todes-Zeile (Ursache/Killer/Level), alte Daten (ohne death, Altformat, Epitaph/Kerzen/Twitch-F), Wiederherstellen,
// Sprachwechsel, Einstellung aus, Nuzlocke, Sanitize. (Vereinfacht 2026-09-28: keine Grabsteine/Kerzen/Gedenktafel.)
// Aufruf: node tools/tests/death-ceremony-graveyard.mjs soullink-tracker.html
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
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

const DAY = 86400000;
const iso = ms => new Date(Date.now() - ms).toISOString();

async function makeDom(sample, opts = {}){
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const sent = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running' }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = JSON.parse(JSON.stringify(sample));
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async(m)=>{ sent.push(m); return 'ok'; }, track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1');
      if(opts.motion === false) window.localStorage.setItem('soullinkMotion', '0');
    }
  });
  const { window } = dom;
  const doc = window.document;
  const EXPOSE = '\n;window.__t = { get state(){ return state; }, get rt(){ return rt; }, get dc(){ return dc; } };';
  for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  await wait(300);
  await window.boot();
  await wait(60);
  return { window, doc, sent };
}
const modalForm = doc => doc.querySelector('#jxModalRoot .dc-form');
const modalBtn = (doc, cls) => doc.querySelector('#jxModalRoot .jx-modal-btns .' + cls);
const toasts = doc => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);
// Zeilenvertrag Paket B: Totenkopf-Knopf in der Aktionszelle der Lesezeile
const killBtnFor = (doc, id) => doc.querySelector('#linksBody .lrow[data-link-id="' + id + '"] .c-act [data-uc-act="kill"]');
// Grab-Karte (Paket B): Ursache/Killer/Meta in .g-cause, Level je Seite in .g-side .g-sub
const causeOf = card => card ? (card.querySelector('.g-cause')?.textContent || '') : '';
function setVal(window, el, v){ el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); }

// ---------------- Soullink-Raum (alter Friedhof-Eintrag ohne death + einer mit Altdaten aus entfernten Teilen) ----------------
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [
    { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } },
    // Altdaten: Epitaph, Kerzen, Twitch-F (Features entfernt) + Freitext-Ursache im Altformat
    { id: 'd2', route: 'Route 3', p1: { dex: 27, caught: true, level: '7' }, p2: { dex: 23, caught: true, level: '7' },
      death: { at: '2026-09-01T10:00:00Z', by: 'p2', cause: 'Selbstzerstörung', level: '7', epitaph: 'War schön', epitaphs: { p1: 'Ruhe sanft' }, candles: { p1: 3, p2: 1 }, twF: 12, legacy: true } },
  ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [],
  events: [ { id: 'c1', ts: iso(DAY), try: 2, type: 'candle', linkId: 'd2', side: 'p1', n: 3, by: 'p1' } ]
};

try {
  const { window, doc } = await makeDom(sample, { who: 'p1' });
  const st = () => window.__t.state;
  const rowFor = id => doc.querySelector('#graveyardBody .uc-grave[data-link-id="' + id + '"]');
  console.log('[1] Friedhof = Grab-Karten mit Ursache');
  check('keine Grabsteine/Kerzen/Gedenktafel mehr, keine Tabelle', !doc.querySelector('#dcGraveRoot, .dc-grave, .dc-candle, #dcStats') && !doc.querySelector('#panel-graveyard table'));
  check('2 Grab-Karten', doc.querySelectorAll('#graveyardBody .uc-grave').length === 2);
  check('Kennzahlen: 2 begraben', doc.querySelector('#ucGraveStats .uc-stat b')?.textContent === '2', doc.getElementById('ucGraveStats').textContent);
  const r1 = rowFor('d1');
  check('alter Eintrag ohne death: "Ursache unbekannt"', causeOf(r1).includes('Ursache unbekannt'), r1?.textContent);
  check('d1 hat weiterhin kein death-Objekt', st().deadLinks[0].death === undefined);
  check('ohne Opfer-Angabe keine Opfer-Markierung', r1 && !r1.querySelector('.g-side.victim'));
  const r2 = rowFor('d2');
  const info2 = causeOf(r2);
  check('Altformat: Freitext-Ursache + Datum, Level je Seite', /Selbstzerstörung/.test(info2) && /01\.09\.2026/.test(info2) && /Lv 7/.test(r2.querySelector('.g-side[data-side="p1"] .g-sub').textContent), info2);
  check('Neueste zuerst: d2 (mit Datum) vor d1', doc.querySelector('#graveyardBody .uc-grave')?.dataset.linkId === 'd2');
  doc.querySelector('#ucGraveSort [data-uc-sort="route"]').click(); await wait(10);
  check('Sortierung "Nach Route": Reihenfolge wie im Friedhof', doc.querySelector('#graveyardBody .uc-grave')?.dataset.linkId === 'd1');
  doc.querySelector('#ucGraveSort [data-uc-sort="new"]').click(); await wait(10);
  check('Altdaten (Epitaph, Kerzen, Twitch-F) werden nicht angezeigt, aber auch nicht gelöscht', !/Ruhe sanft|War schön/.test(r2.textContent) && st().deadLinks[1].death.candles.p1 === 3 && st().deadLinks[1].death.twF === 12);
  check('alte Kerzen-Events in den Momenten ausgeblendet', !doc.querySelector('#mtTimeline [data-ev-id="c1"]'));

  console.log('[2] ☠ öffnet den Todes-Dialog');
  killBtnFor(doc, 'l2').click(); await wait(20);
  check('Dialog mit Formular offen', !!modalForm(doc));
  check('Link l2 noch lebendig', st().links.some(l => l.id === 'l2') && !st().deadLinks.some(l => l.id === 'l2'));
  check('Titel "EIN LINK IST GEFALLEN"', doc.querySelector('#jxModalRoot .jx-modal-title')?.textContent === 'EIN LINK IST GEFALLEN');
  check('zwei Sprites im Dialog', doc.querySelectorAll('#jxModalRoot .dc-dlg-mon img').length === 2);
  check('Opfer-Auswahl mit 3 Optionen, Vorauswahl = ich (p1)', doc.querySelectorAll('#jxModalRoot input[name="dcVictim"]').length === 3 && doc.querySelector('#jxModalRoot input[name="dcVictim"]:checked')?.value === 'p1');
  const causeSel = doc.querySelector('#jxModalRoot [data-dc="cause"]');
  check('7 Ursachen + neutraler erster Eintrag vorausgewählt', causeSel.querySelectorAll('option[value]:not([value=""])').length === 7 && causeSel.options[0].value === '' && causeSel.value === '');
  const trap = [...doc.querySelectorAll('#jxModalRoot button, #jxModalRoot input, #jxModalRoot [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled);
  check('Select in der Tab-Liste, danach kommt das Killer-Feld', trap.indexOf(causeSel) >= 0 && trap[trap.indexOf(causeSel) + 1] === doc.querySelector('#jxModalRoot [data-dc="killer"]'));
  const dl = doc.getElementById('dcKillerList');
  check('Killer-Datalist mit Kampf- und Pokémon-Namen', dl && dl.children.length > 900 && [...dl.children].some(o => o.value.startsWith('Rocko')), dl?.children.length);
  check('Level vorbelegt (8)', doc.querySelector('#jxModalRoot [data-dc="level-p1"]').value === '8');
  check('kein Epitaph-Feld mehr', !doc.querySelector('#jxModalRoot [data-dc^="epitaph"]'));
  check('Kampfabschnitt automatisch (Cap-Index 3)', doc.querySelector('#jxModalRoot .dc-fight-auto').textContent.includes(window.fightName(st().fights[3])));
  modalBtn(doc, 'jx-btn-ghost').click(); await wait(20);
  check('Abbrechen: Dialog zu, l2 lebt', !modalForm(doc) && st().links.some(l => l.id === 'l2'));
  killBtnFor(doc, 'l2').click(); await wait(20);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(20);
  check('Esc: Dialog zu, l2 lebt', !modalForm(doc) && st().links.some(l => l.id === 'l2'));

  console.log('[3] Beisetzen');
  killBtnFor(doc, 'l1').click(); await wait(20);
  const f = modalForm(doc);
  f.querySelector('input[name="dcVictim"][value="p2"]').checked = true;
  setVal(window, f.querySelector('[data-dc="cause"]'), 'trainer');
  const killer = f.querySelector('[data-dc="killer"]');
  setVal(window, killer, '<b>Rocko</b>');
  killer.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(20);
  check('Enter im Killer-Feld setzt nicht bei', !!modalForm(doc) && st().links.some(l => l.id === 'l1'));
  setVal(window, f.querySelector('[data-dc="level-p1"]'), '14');
  modalBtn(doc, 'btn-danger').click();
  await wait(60);
  const dead = st().deadLinks.find(l => l.id === 'l1');
  check('l1 sofort im Friedhof (keine Verblass-Animation mehr)', !!dead && !st().links.some(l => l.id === 'l1'));
  const d = dead?.death || {};
  check('death: victim/cause/killer', d.victim === 'p2' && d.cause === 'trainer' && d.killer === '<b>Rocko</b>', d);
  check('death: levels', d.levels && d.levels.p1 === '14' && d.levels.p2 === '11', d.levels);
  check('death: fightIndex = levelCapIndex, kein Epitaph/Kerzen, at/by vom Kern', d.fightIndex === 3 && d.epitaphs === undefined && d.candles === undefined && !!d.at && d.by === 'p1', d);
  check('Team-Slot stabil null', st().team[0] === null);
  check('death-Event geloggt', st().events.some(e => e.type === 'death' && e.linkId === 'l1'));
  check('Toast "wurde beigesetzt"', toasts(doc).some(x => x.includes('beigesetzt')), toasts(doc));
  const r3 = rowFor('l1');
  const info3 = r3?.querySelector('.g-cause');
  check('Grab-Karte: Ursache, Killer (escaped), Kampfabschnitt', info3 && info3.textContent.includes('Trainer') && info3.textContent.includes('durch <b>Rocko</b>') && !info3.querySelector('.g-ct > div b') && info3.textContent.includes(window.fightName(st().fights[3])), info3?.textContent);
  check('Grab-Karte: Opfer p2 markiert, mit Level 11', r3.querySelector('.g-side[data-side="p2"]').classList.contains('victim') && !r3.querySelector('.g-side[data-side="p1"]').classList.contains('victim') && /Lv 11/.test(r3.querySelector('.g-side[data-side="p2"] .g-sub').textContent));
  // Bearbeiten (Stift): Dialog mit vorbelegten Werten, Speichern ändert death
  r3.querySelector('[data-uc-grave="edit"]').click(); await wait(20);
  const ef = modalForm(doc);
  check('Bearbeiten: Dialog vorbelegt (Opfer, Ursache, Killer)', ef && ef.querySelector('input[name="dcVictim"]:checked')?.value === 'p2' && ef.querySelector('[data-dc="cause"]').value === 'trainer' && ef.querySelector('[data-dc="killer"]').value === '<b>Rocko</b>');
  setVal(window, ef.querySelector('[data-dc="cause"]'), 'crit');
  modalBtn(doc, 'btn-danger').click(); await wait(40);
  check('Bearbeiten: Ursache gespeichert, at/by bleiben', st().deadLinks.find(l => l.id === 'l1').death.cause === 'crit' && !!st().deadLinks.find(l => l.id === 'l1').death.at && causeOf(rowFor('l1')).includes('Volltreffer'));

  console.log('[4] Sprache, Wiederherstellen');
  window.applyLanguage('en'); await wait(20);
  check('Englisch: "Cause unknown" + Settings-Label', rowFor('d1').textContent.includes('Cause unknown') && doc.querySelector('[data-i18n="dcCeremonyLabel"]').textContent.startsWith('Death dialog'));
  window.applyLanguage('de'); await wait(20);
  rowFor('l1').querySelector('[data-uc-grave="restore"]').click(); await wait(20);
  const back = st().links.find(l => l.id === 'l1');
  check('Wiederherstellen (Kern-Knopf): l1 lebt wieder, ohne death, revive geloggt', back && back.death === undefined && !st().deadLinks.some(l => l.id === 'l1') && st().events.some(e => e.type === 'revive' && e.linkId === 'l1'));

  console.log('[5] Einstellung aus: ☠ tötet sofort');
  const tg = doc.getElementById('dcCeremonyToggle');
  tg.checked = false; tg.dispatchEvent(new window.Event('change', { bubbles: true }));
  killBtnFor(doc, 'l3').click(); await wait(20);
  check('kein Dialog, l3 sofort im Friedhof', !modalForm(doc) && st().deadLinks.some(l => l.id === 'l3'));
  check('Kern-Tod ohne Details: "Ursache unbekannt"', causeOf(rowFor('l3')).includes('Ursache unbekannt'));
  tg.checked = true; tg.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('Einstellung gespeichert', window.localStorage.getItem('soullinkDcCeremony') === '1');
  window.close();
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }

// ---------------- Nuzlocke + alter Raum mit kaputtem death-Objekt ----------------
try {
  const nuz = {
    mode: 'nuzlocke', players: ['Solo', ''], game: 'frlg', generations: [1], tryCount: 1, levelCapIndex: 0,
    links: [ { id: 'n1', route: 'Route 3', p1: { dex: 41, caught: true, level: '10' }, p2: { dex: 0, caught: false, level: '' } } ],
    deadLinks: [ { id: 'n0', route: 'Route 2', p1: { dex: 19, caught: true, level: '3' }, p2: { dex: 0, caught: false, level: '' },
                   death: { at: '2026-01-01T10:00:00Z', cause: 'crit', killer: 'X'.repeat(90), epitaphs: { p1: 'Y'.repeat(120) }, levels: 'kaputt', candles: { p1: '4', p2: -3 } } } ],
    team: [null, null, null, null, null, null], fights: null, cheats: []
  };
  const { window, doc } = await makeDom(nuz, { motion: false });
  const st = () => window.__t.state;
  console.log('[6] Nuzlocke & Sanitize');
  const n0 = st().deadLinks[0].death;
  check('Sanitize: Killer gekürzt, kaputte levels entfernt', n0.killer.length === 40 && n0.levels === undefined);
  const row = doc.querySelector('#graveyardBody .uc-grave[data-link-id="n0"]');
  check('Nuzlocke-Karte: Volltreffer, eine Seite', row && causeOf(row).includes('Volltreffer') && row.querySelectorAll('.g-side').length === 1);
  killBtnFor(doc, 'n1').click(); await wait(20);
  check('Nuzlocke-Dialog: Titel, 1 Sprite, keine Opfer-Wahl', doc.querySelector('#jxModalRoot .jx-modal-title')?.textContent === 'EIN POKÉMON IST GEFALLEN' && doc.querySelectorAll('#jxModalRoot .dc-dlg-mon').length === 1 && !doc.querySelector('#jxModalRoot input[name="dcVictim"]'));
  check('Nuzlocke-Dialog: nur ein Level-Feld', !doc.querySelector('#jxModalRoot [data-dc="level-p2"]') && !!doc.querySelector('#jxModalRoot [data-dc="level-p1"]'));
  modalBtn(doc, 'btn-danger').click(); await wait(30);
  const dn = st().deadLinks.find(l => l.id === 'n1');
  check('beigesetzt, victim p1, Ursache ohne Wahl = Sonstiges', dn && dn.death.victim === 'p1' && dn.death.cause === 'other' && dn.death.fightIndex === 0 && dn.death.levels.p1 === '10');
  window.close();
} catch (e) { errors.push('runtime (nuzlocke): ' + (e.stack || e)); }

await wait(200);
const relevant = errors.filter(e => !/Could not load img|Could not load link|Not implemented: HTMLCanvasElement/.test(e));
if (relevant.length) { console.log('ERRORS (' + relevant.length + '):'); relevant.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); }
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail || relevant.length ? 1 : 0);
