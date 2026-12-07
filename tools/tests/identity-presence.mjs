// Feature-Test 02 "identity-presence": jsdom-Boot wie tools/smoke.mjs, danach gezielte Prüfungen:
// "Wer bist du?"-Dialog, Presence-LED/Chip, Nuzlocke, alter Raum; Avatar/Stups/"tippt gerade" sind entfernt (2026-09-28).
// Aufruf: node tools/tests/identity-presence.mjs soullink-tracker.html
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
// Alter Raum: kein "profiles"-Feld (wird seit 2026-09-28 auch nicht mehr angelegt)
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [], team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};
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
      // bedingtes Update aus persistState(): update().eq().eq()/is().select()
      update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: "TESTROOM" }], error: null }; } }; return q; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async(m)=>{ sent.push(m); return 'ok'; }, track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
  }
});
const { window } = dom;
const doc = window.document;
// let/const des Inline-Scripts sind nur innerhalb desselben eval sichtbar – deshalb Zugriffs-Getter anhängen
const EXPOSE = '\n;window.__t = { get state(){ return state; }, get rt(){ return rt; }, get CLIENT_ID(){ return CLIENT_ID; } };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const led = () => [...doc.querySelector('.ui-rt-led').classList].filter(c => c.startsWith('led-')).join(',');
const toasts = () => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);

try {
  await window.boot();
  await wait(50);
  const st = window.__t.state;
  console.log('[1] Dialog & Identität');
  check('whoAmI() ist null vor der Wahl', window.whoAmI() === null);
  const gate = doc.getElementById('idp-whoGate');
  check('Dialog sichtbar', gate && gate.style.display === 'flex');
  const btns = [...doc.querySelectorAll('#idpWhoGrid .idp-whoBtn')];
  check('zwei Spieler-Buttons mit Namen', btns.length === 2 && btns[0].textContent.includes('Jonix') && btns[1].textContent.includes('Maze'), btns.map(b => b.textContent));
  check('DU-Chip zeigt Zuschauer vor der Wahl', doc.querySelector('#idp-meChip .idp-meName')?.textContent === 'Zuschauer');
  check('erste Frage: kein Abbrechen-Button', doc.getElementById('idpWhoCancel').hidden === true);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('erste Frage: Escape schließt nicht', gate.style.display === 'flex');
  btns[1].click(); await wait(20);
  check('nach Klick whoAmI()==="p2"', window.whoAmI() === 'p2');
  check('Dialog geschlossen', gate.style.display === 'none');
  check('DU-Chip zeigt Maze', doc.querySelector('#idp-meChip .idp-meName')?.textContent === 'Maze');
  check('Toast "Du bist jetzt Maze."', toasts().some(t => t.includes('Du bist jetzt Maze')), toasts());
  // erneuter Boot fragt nicht mehr
  gate.style.display = 'none'; window.idpMaybeAsk();
  check('idpMaybeAsk fragt nicht erneut', gate.style.display === 'none');
  // per ⇄ erneut geöffnet: aktueller Slot markiert, Abbrechen über Escape / Hintergrund / Button ohne Änderung
  doc.querySelector('#idp-meChip .idp-meSwitch').click();
  check('⇄ öffnet Dialog erneut', gate.style.display === 'flex');
  check('aktueller Slot (p2) hervorgehoben', doc.querySelector('#idpWhoGrid .idp-whoBtn[data-slot="p2"]').classList.contains('idp-whoBtnActive') && doc.querySelector('#idpWhoGrid .idp-whoBtn[data-slot="p2"] .idp-whoSub').textContent.includes('aktuell'));
  check('Abbrechen-Button sichtbar', doc.getElementById('idpWhoCancel').hidden === false);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('Escape bricht ab, Slot bleibt p2', gate.style.display === 'none' && window.whoAmI() === 'p2');
  window.idpOpenWhoDialog(); gate.click();
  check('Klick auf Hintergrund bricht ab', gate.style.display === 'none' && window.whoAmI() === 'p2');
  window.idpOpenWhoDialog(); doc.querySelector('#idpWhoGrid .idp-whoBtn[data-slot="p1"]').click();
  check('Klick in die Box (Button) bricht nicht ab, sondern wählt', gate.style.display === 'none' && window.whoAmI() === 'p1');
  window.idpOpenWhoDialog(); doc.getElementById('idpWhoCancel').click();
  check('Abbrechen-Button schließt ohne Änderung', gate.style.display === 'none' && window.whoAmI() === 'p1');
  window.idpChooseWho('p2'); await wait(10);
  check('zurück auf p2', window.whoAmI() === 'p2');

  console.log('[2] Kein Trainer-Profil mehr (Avatar entfernt 2026-09-28)');
  check('keine Avatar-Knöpfe unter den Namensfeldern', !doc.querySelector('.idp-avatarWrap, .idp-avatarBtn'));
  check('state.profiles wird nicht mehr angelegt', st.profiles === undefined, st.profiles);
  check('Banner ohne Avatar-Sprite', !doc.querySelector('#pkmnBanner img'));

  console.log('[3] Presence: LED & Partner-Chip');
  const rt = window.__t.rt;
  check('LED gelb solange Kanal noch nicht SUBSCRIBED', led() === 'led-busy', led());
  rt.status = 'SUBSCRIBED'; window.runHooks('rtStatus', 'SUBSCRIBED');
  check('LED aus ohne Peers', led() === 'led-off', led());
  check('Chip: offline', doc.querySelector('#idp-partnerChip .idp-ptab')?.textContent === 'offline');
  rt.peers = { a: [{ clientId: 'zz', slot: 'p1', name: 'Jonix', tab: 'team', ts: 1 }] };
  window.runHooks('rtPresence', rt.peers);
  check('LED an mit Partner p1', led() === 'led-on', led());
  const chip = doc.getElementById('idp-partnerChip');
  check('Chip: Jonix · in Team', chip.querySelector('.idp-pname').textContent === 'Jonix' && chip.querySelector('.idp-ptab').textContent === '· in Team', chip.textContent);
  check('Chip ohne Avatar und ohne Stups-Knopf', !chip.querySelector('img, .idp-buzzBtn'));
  rt.peers = { a: [{ clientId: 'zz', slot: 'p2', tab: 'links', ts: 1 }], me: [{ clientId: window.__t.CLIENT_ID, slot: 'p2', tab: 'links', ts: 2 }] };
  window.runHooks('rtPresence', rt.peers);
  check('eigener Slot auf anderem Gerät zählt nicht als Partner', led() === 'led-off', led());
  rt.peers = { a: [{ clientId: 'q1', slot: null, tab: 'links', ts: 1 }], b: [{ clientId: 'q2', slot: null, tab: 'dex', ts: 1 }] };
  window.runHooks('rtPresence', rt.peers);
  check('nur Zuschauer: "Zuschauer: 2"', chip.querySelector('.idp-ptab').textContent === 'Zuschauer: 2', chip.textContent);
  rt.peers = { a: [{ clientId: 'zz', slot: 'p1', tab: 'graveyard', ts: 1 }] };
  window.runHooks('rtPresence', rt.peers);
  window.runHooks('rtStatus', 'CLOSED'); rt.status = 'CLOSED'; window.runHooks('rtStatus', 'CLOSED');
  check('rtStatus CLOSED => LED aus', led() === 'led-off', led());
  rt.status = 'SUBSCRIBED'; window.runHooks('rtStatus', 'SUBSCRIBED');
  check('wieder SUBSCRIBED => LED an', led() === 'led-on', led());

  console.log('[4] Kein Stups, kein "tippt gerade" mehr');
  sent.length = 0;
  window.runHooks('rtMessage', 'buzz', { type: 'buzz', from: 'zz', slot: 'p1' }); await wait(10);
  check('alte buzz-Nachricht: kein Toast', !toasts().some(t => /stupst/.test(t)), toasts());
  window.ucOpenEditor('l2'); // Zeilenvertrag Paket B: Pokémon-Feld im Inline-Editor
  const monInput = doc.querySelector('#linksBody .lrow-editor[data-link-id="l2"] .ed-side[data-side="p2"] .mon-input');
  monInput.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await wait(1100);
  check('Fokus im Pokémon-Feld sendet kein editing', !sent.some(m => m.payload && m.payload.type === 'editing'), sent);
  window.runHooks('rtMessage', 'editing', { type: 'editing', from: 'zz', slot: 'p1', linkId: 'l3', side: 'p1' });
  check('alte editing-Nachricht: keine Markierung', !doc.querySelector('.idp-editing, .idp-editTag'));

  console.log('[6] Sprache: Englisch');
  window.applyLanguage('en'); await wait(20);
  check('DU-Chip Label "YOU:"', doc.querySelector('#idp-meChip .idp-meLabel').textContent === 'YOU:');
  check('Chip: Jonix · in Graveyard', doc.querySelector('#idp-partnerChip .idp-ptab').textContent === '· in Graveyard', doc.querySelector('#idp-partnerChip').textContent);
  check('Dialog-Titel übersetzt', doc.getElementById('idpWhoTitle').textContent === 'WHO ARE YOU?');
  window.applyLanguage('de'); await wait(20);

  console.log('[7] Nuzlocke');
  window.localStorage.removeItem('soullinkWho_TESTROOM'); window.localStorage.removeItem('soullinkIdpAsked_TESTROOM');
  st.mode = 'nuzlocke'; window.renderAll(); await wait(10);
  window.idpMaybeAsk();
  check('kein Dialog im Nuzlocke', gate.style.display === 'none');
  check('DU-Chip ausgeblendet', doc.getElementById('idp-meChip').hidden === true);
  check('Partner-Chip ausgeblendet', doc.getElementById('idp-partnerChip').hidden === true);
  check('LED ohne Zustandsklasse', led() === '', led());
  check('whoAmI()==="p1" im Nuzlocke', window.whoAmI() === 'p1');
  st.mode = 'soullink'; window.renderAll(); await wait(10);
  check('zurück im Soullink: Partner-Chip sichtbar', doc.getElementById('idp-partnerChip').hidden === false);

  console.log('[8] Speichern & alle Tabs');
  for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await wait(10); }
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
await wait(300);
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); }
console.log('RESULT: ' + pass + ' passed, ' + fail + ' failed' + (errors.length ? ', ' + errors.length + ' errors' : ''));
process.exit(fail || errors.length ? 1 : 0);
