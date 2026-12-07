// Feature-Test 07 "attempt-archive-hof": jsdom-Boot wie tools/smoke.mjs, danach gezielte Prüfungen:
// "Neuer Versuch"-Dialog (Kern-Bestätigung läuft nicht), Archivieren + Neustart, Tab "Versuche", Details,
// Wiederherstellen, Hall of Fame bei "Champion besiegt", Deckel 20, anderer Weg (Hook), Nuzlocke, Sprachwechsel, alter Raum.
// Aufruf: node tools/tests/attempt-archive-hof.mjs soullink-tracker.html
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
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});
// Alter Raum: kein "archive"/"archiveSummary"-Feld
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12', nick: 'Pidgi' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9', shiny: true, gender: 'f', note: 'Solarstrahl-Tank' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' }, death: { at: '2026-09-10T10:00:00.000Z', cause: 'Krit von Rivale' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [],
  events: [ { id: 'e0', ts: '2026-09-10T09:00:00.000Z', try: 2, type: 'attempt_start', by: 'p1' } ]
};
let confirmCalls = 0;
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running' }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {}; window.confirm = () => { confirmCalls++; return true; }; window.alert = () => {};
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    let stored = JSON.parse(JSON.stringify(sample));
    const tbl = {
      select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
      update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
    window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__t = { get state(){ return state; }, set state(v){ state = v; } };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const modalOpen = () => doc.getElementById('jxModalRoot')?.classList.contains('jx-modal-open');
const modalBtn = (cls) => doc.querySelector('#jxModalRoot .jx-modal-btns .btn' + cls);
// "Geschafft!"-Ansicht (vereinfacht 2026-09-28) = jxModal-Textbox mit .aah-done statt Vollbild-Hall-of-Fame
const hofOpen = () => !!doc.querySelector('#jxModalRoot.jx-modal-open .aah-done');
const toasts = () => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);

try {
  await window.boot();
  await wait(60);
  const S = () => window.__t.state;
  console.log('[1] Alter Raum ohne archive');
  check('state.archive = []', Array.isArray(S().archive) && S().archive.length === 0);
  check('archiveSummary Defaults', JSON.stringify(S().archiveSummary) === JSON.stringify({ count: 0, deaths: 0, won: 0 }), S().archiveSummary);
  const tab = doc.querySelector('.tab[data-tab="attempts"]');
  check('Tab "Versuche" mit data-group="run"', tab && tab.dataset.group === 'run' && tab.textContent.trim() === 'Versuche', tab && tab.outerHTML);
  tab.click(); await wait(20);
  check('Panel aktiv & Statistik gerendert', doc.getElementById('panel-attempts').classList.contains('active') && doc.querySelectorAll('#aahHead .aah-stat').length === 3 && !doc.querySelector('#aahHead .aah-stat-nem, #aahHead .aah-stat-deaths'));
  check('Live-Slot "VERSUCH 2 · LÄUFT"', doc.querySelector('#aahSlots .aah-live .aah-slot-n')?.textContent === '2' && doc.querySelector('#aahSlots .aah-badge-live')?.textContent === 'LÄUFT');
  check('Leer-Hinweis ohne Archiv', !!doc.querySelector('#aahSlots .empty-hint'));
  check('Versuche gesamt = 2 (alter Raum: tryCount zählt, laufender Versuch inklusive)', doc.querySelector('#aahHead .aah-stat-tries .aah-stat-v')?.textContent === '2');

  console.log('[2] Neuer Versuch: Dialog statt Kern-Bestätigung');
  doc.getElementById('newTryBtn').click(); await wait(30);
  check('Dialog offen mit Formular', modalOpen() && !!doc.getElementById('aahNaForm'));
  check('4 Gründe', doc.querySelectorAll('#aahNaForm input[name="aahReason"]').length === 4);
  check('Kern-Text (newAttemptConfirm) nicht im Dialog', !doc.querySelector('#jxModalRoot').textContent.includes('Das leert Links, Friedhof und Team komplett'));
  check('window.confirm nicht aufgerufen', confirmCalls === 0);
  // Abbrechen: nichts passiert
  modalBtn('.jx-btn-ghost').click(); await wait(30);
  check('Abbrechen: kein weiterer Dialog (Kern-confirm lief nicht)', !modalOpen());
  check('Abbrechen: nichts archiviert, Links unverändert', S().archive.length === 0 && S().links.length === 3 && S().tryCount === 2);
  // Erneut öffnen, Grund "Aufgegeben" + Notiz
  doc.getElementById('newTryBtn').click(); await wait(30);
  const giveup = doc.querySelector('#aahNaForm input[value="giveup"]');
  giveup.click(); giveup.dispatchEvent(new window.Event('change', { bubbles: true }));
  const note = doc.getElementById('aahNaNote'); note.value = 'Brock war zu stark'; note.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('Auswahl markiert', doc.querySelector('.aah-na-reason[data-r="giveup"]').classList.contains('aah-sel'));
  modalBtn('.btn-primary').click(); await wait(60);
  check('Dialog geschlossen, kein Kern-Dialog hinterher', !modalOpen());
  const a0 = S().archive[0];
  check('Archiv-Eintrag angelegt', S().archive.length === 1 && a0.try === 2 && a0.reason === 'giveup' && a0.note === 'Brock war zu stark' && a0.won === false, a0 && { try: a0.try, reason: a0.reason, note: a0.note });
  check('Eintrag kompakt: 3 Links, 1 Toter mit death, Team 2', a0.links.length === 3 && a0.deadLinks.length === 1 && a0.deadLinks[0].death?.cause === 'Krit von Rivale' && a0.team.filter(Boolean).length === 2);
  check('Kompakt: keine Events, keine leeren Felder', !('events' in a0) && !('gender' in a0.links[0].p1) && !('note' in a0.links[0].p1) && a0.links[0].p1.nick === 'Pidgi' && a0.links[2].p1.shiny === true, a0.links[0].p1);
  check('Kompakt: gender/note (mon-identity) bleiben erhalten', a0.links[2].p1.gender === 'f' && a0.links[2].p1.note === 'Solarstrahl-Tank', a0.links[2].p1);
  check('startedAt = erstes Event des Versuchs', a0.startedAt === '2026-09-10T09:00:00.000Z', a0.startedAt);
  check('fightIndex/fightName/stats', a0.fightIndex === 3 && a0.fightName.length > 0 && a0.stats.deaths === 1 && a0.stats.catches === 7, { fi: a0.fightIndex, fn: a0.fightName, st: a0.stats });
  check('Neu gestartet: Links/Friedhof/Team leer, Versuch 3', S().links.length === 0 && S().deadLinks.length === 0 && S().team.every(x => x === null) && S().tryCount === 3);
  const endEv = S().events.filter(e => e.type === 'attempt_end').pop();
  check('attempt_end mit reason/note geloggt', endEv && endEv.reason === 'giveup' && endEv.note === 'Brock war zu stark' && endEv.links === 3 && endEv.dead === 1);
  check('attempt_start {try:3} geloggt', S().events.some(e => e.type === 'attempt_start' && e.try === 3));
  check('Toast "archiviert"', toasts().some(t => t.includes('Versuch #2 archiviert')), toasts());
  console.log('[3] Tab rendert Archiv');
  check('Karte "VERSUCH 2" mit Badge AUFGEGEBEN', doc.querySelector('#aahSlots .aah-slot[data-aah-idx="0"] .aah-slot-n')?.textContent === '2' && doc.querySelector('#aahSlots .aah-badge-giveup')?.textContent.includes('AUFGEGEBEN'));
  check('Notiz sichtbar', doc.querySelector('#aahSlots .aah-slot-note')?.textContent.includes('Brock war zu stark'));
  check('Team-Sprites klein (2 Paare)', doc.querySelectorAll('#aahSlots .aah-slot[data-aah-idx="0"] .aah-pair').length === 2);
  check('Statistik: 3 Versuche (2 + laufender), keine Nemesis mehr', doc.querySelector('#aahHead .aah-stat-tries .aah-stat-v')?.textContent === '3' && !doc.querySelector('#aahHead .aah-stat-nem'));
  doc.querySelector('#aahSlots [data-aah-idx="0"] [data-aah-act="toggle"]').click(); await wait(10);
  const card = doc.querySelector('#aahSlots [data-aah-idx="0"]');
  check('Aufgeklappt: Links-Liste (3) + Friedhof (1)', card.classList.contains('aah-open') && card.querySelectorAll('.aah-det-row').length === 4 && card.querySelectorAll('.aah-det-dead').length === 1);
  check('Friedhof zeigt Ursache', card.querySelector('.aah-det-cause')?.textContent.includes('Krit von Rivale'));
  check('p2-Teile tragen p2-only', card.querySelectorAll('.aah-det-mon.p2-only').length === 4);
  check('kein HoF-Button bei verlorenem Versuch', !card.querySelector('[data-aah-act="hof"]'));

  console.log('[4] Wiederherstellen');
  const origConfirm4 = window.jxConfirm; let restoreTxt4 = '';
  window.jxConfirm = (txt, o) => { restoreTxt4 = String(txt); return origConfirm4(txt, o); };
  card.querySelector('[data-aah-act="restore"]').click(); await wait(30);
  window.jxConfirm = origConfirm4;
  check('jxConfirm-Dialog offen', modalOpen() && doc.querySelector('#jxModalRoot .jx-modal-title')?.textContent === 'VERSUCH WIEDERHERSTELLEN');
  check('leerer laufender Versuch: Text ohne Archiv-Hinweis', restoreTxt4.includes('wiederherstellen') && !restoreTxt4.includes('vorher als eigener Spielstand'), restoreTxt4);
  modalBtn('.btn-primary').click(); await wait(60);
  check('leerer laufender Versuch wird nicht gesichert', S().archive.length === 1, S().archive.length);
  check('Links/Friedhof/Team zurück', S().links.length === 3 && S().deadLinks.length === 1 && S().team[0] === 'l1' && S().team[1] === 'l3', S().team);
  check('tryCount bleibt 3, levelCapIndex 3', S().tryCount === 3 && S().levelCapIndex === 3);
  check('Spitzname/Shiny zurück + Defaults der anderen Features', S().links[0].p1.nick === 'Pidgi' && S().links[2].p1.shiny === true && S().links[0].p1.gender === '');
  check('Roundtrip gender/note: Geschlecht f + Notiz zurück', S().links[2].p1.gender === 'f' && S().links[2].p1.note === 'Solarstrahl-Tank', S().links[2].p1);
  check('Tod-Daten zurück', S().deadLinks[0].death?.cause === 'Krit von Rivale');
  check('attempt_restore geloggt', S().events.some(e => e.type === 'attempt_restore' && e.fromTry === 2));
  check('Badge WIEDERHERGESTELLT', !!doc.querySelector('#aahSlots .aah-badge-restored'));

  console.log('[5] Champion besiegt -> "Geschafft!"');
  doc.getElementById('newTryBtn').click(); await wait(30);
  const champ = doc.querySelector('#aahNaForm input[value="champion"]');
  champ.click(); champ.dispatchEvent(new window.Event('change', { bubbles: true }));
  modalBtn('.btn-primary').click(); await wait(60);
  check('"Geschafft!"-Textbox offen', hofOpen());
  const hof = doc.getElementById('jxModalRoot');
  check('Titel GESCHAFFT! + Versuch #3', hof.querySelector('.jx-modal-title')?.textContent === 'GESCHAFFT!' && hof.querySelector('.aah-done-sub')?.textContent.includes('Versuch #3'));
  check('beide Trainer', hof.querySelector('.aah-done-names')?.textContent === 'Jonix & Maze', hof.querySelector('.aah-done-names')?.textContent);
  check('Team: 2 Paare mit Sprites & Spitzname & Level', hof.querySelectorAll('.aah-done-mon').length === 4 && hof.querySelectorAll('.aah-done-mon img').length === 4 && hof.textContent.includes('Pidgi') && hof.textContent.includes('Lv.12'));
  const facts = hof.querySelector('.aah-done-facts')?.textContent || '';
  check('Zahlen: Tode gesamt 2 (1 + 1), Versuche 3', facts.includes('Tode gesamt: 2') && facts.includes('Versuche bis zum Sieg: 3'), facts);
  check('kein Vollbild, kein Canvas, keine Share-Karte', !doc.getElementById('aahHof') && !hof.querySelector('canvas') && !doc.body.classList.contains('aah-hof-active'));
  check('noch nicht archiviert, solange HoF offen', S().archive.length === 1 && S().tryCount === 3);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(60);
  check('Esc schließt HoF', !hofOpen());
  const aw = S().archive[1];
  check('gewonnener Run archiviert (won:true, champion)', S().archive.length === 2 && aw.won === true && aw.reason === 'champion' && aw.try === 3);
  check('won: fightIndex = letzter Kampf', aw.fightIndex === S().fights.length - 1, [aw.fightIndex, S().fights.length]);
  check('neu gestartet (Versuch 4)', S().tryCount === 4 && S().links.length === 0);
  check('Karte mit GEWONNEN + HoF-Button', !!doc.querySelector('#aahSlots .aah-slot.aah-won .aah-badge-won') && !!doc.querySelector('#aahSlots .aah-slot.aah-won [data-aah-act="hof"]'));
  check('Statistik Siege 1, Bester Versuch 3', doc.querySelector('#aahHead .aah-stat-won .aah-stat-v')?.textContent.includes('1') && doc.querySelector('#aahHead .aah-stat-best .aah-stat-v')?.textContent.includes('Versuch 3'));
  doc.querySelector('#aahSlots .aah-slot.aah-won [data-aah-act="hof"]').click(); await wait(20);
  check('HoF später aus dem Tab aufrufbar', hofOpen());
  doc.querySelector('#jxModalRoot .jx-modal-btns .btn-primary').click(); await wait(20);
  check('Weiter-Button schließt', !hofOpen() && !doc.body.classList.contains('jx-modal-active'));

  console.log('[6] Anderer Weg (Hook) + Deckel');
  S().links.push({ id: 'x1', route: 'Route 3', p1: { dex: 1, caught: true, level: '5' }, p2: { dex: 7, caught: true, level: '5' } });
  window.logEvent('attempt_end', { try: S().tryCount, links: 1, dead: 0 });
  window.runHooks('beforeNewAttempt');
  const ao = S().archive[S().archive.length - 1];
  check('Hook archiviert mit Grund "other"', S().archive.length === 3 && ao.reason === 'other' && ao.try === 4 && ao.links.length === 1);
  window.runHooks('beforeNewAttempt');
  check('doppelter Hook archiviert nicht doppelt', S().archive.length === 3);
  for (let i = 0; i < 20; i++) { S().tryCount++; window.aahPushArchive(window.aahBuildEntry('wipe', 'x' + i)); }
  check('Deckel 20 Einträge', S().archive.length === 20, S().archive.length);
  check('archiveSummary zählt Ausgeschiedene', S().archiveSummary.count === 3 && S().archiveSummary.deaths === 1, S().archiveSummary);
  check('gewonnener Run bleibt bevorzugt erhalten', S().archive.some(e => e.won));
  window.sanitizeState();
  check('Sanitize: mon-identity-Defaults im Archiv (Speicher)', S().archive.every(e => e.links.every(l => typeof l.p1.gender === 'string' && typeof l.p1.note === 'string' && l.p1.nick !== undefined)));
  window.runHooks('beforeSave');
  check('beforeSave dampft Archiv ein (keine leeren gender/note/nick-Felder)', S().archive.every(e => e.links.every(l => l.p1.gender !== '' && l.p1.note !== '' && l.p1.nick !== '')));
  window.sanitizeState();
  window.aahRenderPanel();
  check('Hinweis auf ältere Versuche', doc.querySelector('#aahSlots .aah-more')?.textContent.includes('3 ältere'));
  console.log('[6b] afterMerge: verdichten + Partner-Sieg');
  window.sanitizeState();
  check('nach Merge-Sanitize wieder aufgebläht', S().archive.some(e => e.links.some(l => l.p1.gender === '')));
  const partnerWin = JSON.parse(JSON.stringify(S().archive.find(e => e.won)));
  partnerWin.try = 99; partnerWin.endedAt = new Date().toISOString();
  S().archive.push(partnerWin);
  window.runHooks('afterMerge'); await wait(40);
  check('afterMerge verdichtet das Archiv', S().archive.every(e => e.links.every(l => l.p1.gender !== '' && l.p1.note !== '' && l.p1.nick !== '')));
  check('afterMerge: Partner-Sieg öffnet "Geschafft!"', hofOpen() && doc.getElementById('jxModalRoot').textContent.includes('#99'));
  window.aahCloseHof(); await wait(40);
  window.runHooks('afterMerge'); await wait(20);
  check('derselbe Sieg öffnet die HoF nicht erneut', !hofOpen());
  S().archive.pop(); window.aahRenderPanel();
  check('Versuche gesamt = 24 (3 + 20 beendet + laufender = tryCount)', doc.querySelector('#aahHead .aah-stat-tries .aah-stat-v')?.textContent === '24', doc.querySelector('#aahHead .aah-stat-tries .aah-stat-v')?.textContent);

  console.log('[7] Sprachwechsel');
  window.applyLanguage('en'); await wait(20);
  check('Tab heißt "Attempts"', tab.textContent.trim() === 'Attempts');
  check('Panel englisch (ATTEMPTS / ATTEMPT)', doc.querySelector('#aahHead .aah-title')?.textContent === 'ATTEMPTS' && doc.querySelector('#aahSlots .aah-slot-lbl')?.textContent === 'ATTEMPT');
  window.applyLanguage('de'); await wait(20);

  console.log('[8] Nuzlocke');
  S().mode = 'nuzlocke'; S().links = [{ id: 'n1', route: 'Route 1', p1: { dex: 16, caught: true, level: '7' }, p2: { dex: 0, caught: false, level: '' } }]; S().team = ['n1', null, null, null, null, null];
  window.renderAll(); await wait(10);
  const ne = window.aahBuildEntry('champion', '');
  check('Nuzlocke-Eintrag ohne p2, mode markiert', ne.mode === 'nuzlocke' && !('p2' in ne.links[0]) && ne.won === true);
  window.aahShowHof(ne); await wait(20);
  check('Nuzlocke-"Geschafft!": 1 Trainer, 1 Pokémon', doc.querySelector('#jxModalRoot .aah-done-names')?.textContent === 'Jonix' && doc.querySelectorAll('#jxModalRoot .aah-done-mon').length === 1);
  window.aahCloseHof(); await wait(20);
  window.aahPushArchive(ne); window.aahRenderPanel();
  const last = doc.querySelector('#aahSlots .aah-slot[data-aah-idx="' + (S().archive.length - 1) + '"]');
  check('Nuzlocke-Karte: Team nur p1', last && last.querySelectorAll('.aah-pair img').length === 1);
  check('body.mode-nuzlocke gesetzt', doc.body.classList.contains('mode-nuzlocke'));

  console.log('[9] Fallback ohne jxModal & Overlay-sicher');
  // Simuliert einen Stand ohne Feature 01: jxModal fehlt, jxConfirm ist wieder der Kern-Standard
  const savedModal = window.jxModal, savedConfirm = window.jxConfirm;
  window.jxModal = undefined; window.jxConfirm = async () => true;
  S().mode = "soullink";
  const tc = S().tryCount;
  const res = await window.aahOpenEndDialog();
  check("ohne jxModal: jxConfirm-Fallback archiviert trotzdem", res === true && S().tryCount === tc + 1 && S().archive[S().archive.length - 1].try === tc, { res, tc: S().tryCount });
  window.jxModal = savedModal; window.jxConfirm = savedConfirm;
  check("kein Dialog/HoF bleibt offen", !modalOpen() && !hofOpen());
  // Fallback-Text: eigener Schlüssel statt Kern-"newAttemptConfirm" (der fälschlich "leert komplett" sagt)
  let fbText = '';
  window.jxModal = undefined; window.jxConfirm = async (txt) => { fbText = String(txt); return false; };
  await window.aahOpenEndDialog();
  window.jxModal = savedModal; window.jxConfirm = savedConfirm;
  check('Fallback-Text: archivieren statt "leert komplett"', fbText.includes('archiviert') && !fbText.includes('komplett'), fbText);

  console.log('[9b] Wiederherstellen sichert den laufenden Run zuerst');
  S().links = [{ id: 'r1', route: 'Route 9', p1: { dex: 6, caught: true, level: '40', gender: 'f', note: 'Solarstrahl-Tank' }, p2: { dex: 9, caught: true, level: '40' } }];
  S().deadLinks = []; S().team = ['r1', null, null, null, null, null];
  window.sanitizeState(); window.aahRenderPanel();
  const before = S().archive.length, curTry = S().tryCount;
  const restoreIdx = S().archive.findIndex(e => !e.won);
  const origConfirm = window.jxConfirm; let restoreTxt = '';
  window.jxConfirm = (txt, o) => { restoreTxt = String(txt); return origConfirm(txt, o); };
  const rp = window.aahRestore(restoreIdx); await wait(30);
  window.jxConfirm = origConfirm;
  check('Bestätigungstext: wird zuerst archiviert', restoreTxt.includes('vorher als eigener Spielstand archiviert'), restoreTxt);
  modalBtn('.btn-primary').click(); await rp; await wait(30);
  const bk = S().archive.find(e => e.preRestore && e.links.some(l => l.id === 'r1'));
  check('laufender Run als Spielstand gesichert (other, Notiz)', !!bk && bk.reason === 'other' && bk.try === curTry && bk.note.includes('Gesichert vor Wiederherstellung'), bk && { r: bk.reason, n: bk.note, t: bk.try });
  check('Sicherung behält gender/note', !!bk && bk.links[0].p1.gender === 'f' && bk.links[0].p1.note === 'Solarstrahl-Tank');
  check('Archiv gewachsen oder gedeckelt, tryCount bleibt', S().archive.length === Math.min(20, before + 1) && S().tryCount === curTry, [before, S().archive.length]);
  check('kein attempt_end für die Sicherung', !S().events.some(e => e.type === 'attempt_end' && e.try === curTry));
  check('attempt_restore mit backedUp', S().events.some(e => e.type === 'attempt_restore' && e.backedUp === true));
  window.runHooks('beforeNewAttempt');
  const lastE = S().archive[S().archive.length - 1];
  check('direkt danach beenden archiviert trotz 3-s-Schutz', lastE !== bk && !lastE.preRestore && lastE.try === curTry);

  console.log("[10] Overlay-Modus (?overlay=1) mit Archiv im Raum");
  const withArchive = JSON.parse(JSON.stringify(window.__t.state));
  const ovl = new JSDOM(html, {
    url: "http://localhost:8791/soullink-tracker.html?overlay=1&room=TESTROOM", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      w.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      w.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:"" }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      const tbl = { select(){ return { eq(){ return { single: async () => ({ data: { state: withArchive }, error: null }) }; } }; }, upsert: async () => ({ error: null }), insert: async () => ({ error: null }) };
      w.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>"ok", track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    }
  });
  for (const s2 of [...ovl.window.document.querySelectorAll("script:not([src])")]) { try { ovl.window.eval(s2.textContent); } catch (e) { errors.push("overlay eval: " + (e.stack || e)); } }
  await wait(500);
  check("Overlay: keine Textbox offen, keine Fehler", !ovl.window.document.querySelector("#jxModalRoot.jx-modal-open"));
  ovl.window.close();
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
await wait(400);
console.log(`\n${pass} ok, ${fail} failed`);
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); process.exit(1); }
process.exit(fail ? 1 : 0);
