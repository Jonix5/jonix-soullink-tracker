// Feature-Test 04 "mon-identity" (jsdom, nach Vorlage tools/smoke.mjs).
// Aufruf: node tools/tests/mon-identity.mjs [soullink-tracker.html]
// jsdom wird aus tools/node_modules geladen, alternativ aus dem Ordner in SOULLINK_HARNESS.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: mon-identity test did not finish in 180s'); process.exit(2); }, 180000);
const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const harnessDir = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harnessDir, 'package.json'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = await import('jsdom')); }

const html = fs.readFileSync(file, 'utf8');
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});

// Alter Raum: l3 und d1 haben KEINE Identitäts-Felder; l1 hat alle; l2 nur teilweise (kaputte Typen)
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12', nick: 'Flappy', shiny: true, gender: 'm', note: 'Hallo <b>Welt</b>' }, p2: { dex: 19, caught: true, level: '11', nick: '', shiny: false, gender: 'f', note: '' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8', nick: 42, shiny: 'yes', gender: 'x', note: 'x'.repeat(200) }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
    { id: 'l4', route: 'Route 3', p1: { dex: 7, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } },
    // Gleiche Art beidseitig (Randomizer/Doppelfang): p1 ohne Spitzname + shiny, p2 mit Spitzname + ♀
    { id: 'l9', route: 'Power Plant', p1: { dex: 25, caught: true, level: '20', nick: '', shiny: true, gender: '', note: '' }, p2: { dex: 25, caught: true, level: '21', nick: 'Zwei', shiny: false, gender: 'f', note: '' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5', nick: 'Rip', shiny: true }, p2: { dex: 29, caught: true, level: '4' } } ],
  archive: [ { links: [ { id: 'a1', route: 'R', p1: { dex: 1, caught: true }, p2: { dex: 4, caught: true } } ], deadLinks: [] } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
};
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html',
  runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {};
    window.confirm = () => true; window.alert = () => {};
    window.prompt = () => 'Testnotiz';
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    let stored = JSON.parse(JSON.stringify(sample));
    const tbl = {
      select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
    window.localStorage.removeItem('soullinkNameLang');
  }
});
const { window } = dom;
const doc = window.document;
const scripts = [...doc.querySelectorAll('script:not([src])')];
// Direktes eval innerhalb des Script-Scopes, damit const/let-Globale (state, MI_NAMES_DE, …) erreichbar sind
for (const s of scripts) { try { window.eval(s.textContent + '\n;window.__G = function(expr){ return eval(expr); };'); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));

let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; } else { fail++; console.log('FAIL: ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const tick = (ms=30) => new Promise(r => setTimeout(r, ms));

try {
  // Boot-Screen per Klick überspringen statt boot() direkt: sonst läuft die Boot-Sequenz nach ~5 s trotzdem noch
  // (applyLanguage(gespeichert) + zweites boot()) und setzt mitten im Test die App-Sprache zurück.
  const bs = window.document.getElementById('bootScreen');
  if (bs) bs.click();
  for (let i = 0; i < 60 && !(window.appReady || window.__G('typeof appReady!=="undefined" && appReady')); i++) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => setTimeout(r, 100));
  const W = window;
  // const/let-Globale des Inline-Scripts sind keine window-Properties -> indirektes eval
  const G = expr => W.__G(expr);
  const S = () => G("state");

  // --- 1) Namensauflösung (Deutsch/Englisch/Kombination/Umlaute) ---
  check("idForName('glumanda')===4", W.idForName('glumanda') === 4, W.idForName('glumanda'));
  check("idForName('Charmander')===4", W.idForName('Charmander') === 4);
  check("idForName('Glumanda (Charmander)')===4", W.idForName('Glumanda (Charmander)') === 4);
  check("idForName('Charmander (Glumanda)')===4", W.idForName('Charmander (Glumanda)') === 4);
  check("idForName('GLUMANDA')===4", W.idForName('GLUMANDA') === 4);
  check("idForName('nidoran♀')===29", W.idForName('nidoran♀') === 29, W.idForName('nidoran♀'));
  check("idForName('Nidoran-M')===32", W.idForName('Nidoran-M') === 32);
  check("idForName('flabebe')===669", W.idForName('flabebe') === 669, W.idForName('flabebe'));
  check("idForName('Mr Mime')===122", W.idForName('Mr Mime') === 122);
  check("idForName('')===0", W.idForName('') === 0);
  check("idForName('xyzzy')===-1", W.idForName('xyzzy') === -1);
  check("idForName('Glumanda') === idForName('glumanda')", W.idForName('Glumanda') === W.idForName('glumanda'));
  check('MI_NAMES_DE hat 905 Einträge', Object.keys(G("MI_NAMES_DE")).length === 905, Object.keys(G("MI_NAMES_DE")).length);
  // Umlaut-Toleranz: deutscher Name mit Umlaut als ae/plain eingebbar
  const umlautId = Object.keys(G("MI_NAMES_DE")).find(id => /[äöü]/i.test(G("MI_NAMES_DE")[id]));
  if (umlautId) {
    const n = G("MI_NAMES_DE")[umlautId];
    const ae = n.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue');
    check('Umlaut-Variante ' + ae + ' -> ' + umlautId, W.idForName(ae) === +umlautId, W.idForName(ae));
    check('Umlaut-Original ' + n, W.idForName(n) === +umlautId);
  }

  // --- 2) Namenssprache: Default folgt currentLang ('de') ---
  check("nameForDex(4)==='Glumanda' (de)", W.nameForDex(4) === 'Glumanda', W.nameForDex(4));
  check("nameForDex(0)===''", W.nameForDex(0) === '');
  // Eingabefeld zeigt deutschen Namen (Zeilenvertrag Paket B: Lesezeile .lrow, Eingaben im Inline-Editor)
  const l1row = doc.querySelector('#linksBody .lrow[data-link-id="l1"]');
  check('Links-Zeile l1 vorhanden', !!l1row);
  check("Lesezeile p1 zeigt Spitzname 'Flappy', darunter Art 'Taubsi'", l1row.querySelector('.c-mon[data-side="p1"] .mon-main').textContent === 'Flappy' && l1row.querySelector('.c-mon[data-side="p1"] .mon-sp').textContent === 'Taubsi', l1row.querySelector('.c-mon[data-side="p1"]').textContent);
  W.ucOpenEditor('l1'); await tick();
  const ed1 = () => doc.querySelector('#linksBody .lrow-editor[data-link-id="l1"]');
  const monInputs = ed1().querySelectorAll('.mon-input');
  check("mon-input p1 = 'Taubsi'", monInputs[0].value === 'Taubsi', monInputs[0].value);
  // Datalist enthält beide Schreibweisen
  const dlVals = [...doc.querySelectorAll('#dexdatalist option')].map(o => o.value);
  check("Datalist enthält 'Glumanda (Charmander)'", dlVals.includes('Glumanda (Charmander)'));
  check("Datalist enthält 'Charmander'", dlVals.includes('Charmander'));
  check('Datalist: erste Charmander-Option ist deutsch (de-Modus)', dlVals.indexOf('Glumanda (Charmander)') < dlVals.indexOf('Charmander'));

  // --- 3) Sanitize: alte/kaputte Felder ---
  const l2 = S().links[1], l3 = S().links[2], d1 = S().deadLinks[0];
  check('l3.p1 Defaults', l3.p1.nick === '' && l3.p1.shiny === false && l3.p1.gender === '' && l3.p1.note === '', l3.p1);
  check('l3.p2 Defaults', l3.p2.nick === '' && l3.p2.shiny === false && l3.p2.gender === '' && l3.p2.note === '');
  check('l2.p1 kaputte Typen repariert', l2.p1.nick === '42' && l2.p1.shiny === true && l2.p1.gender === '' && l2.p1.note.length === 120, l2.p1);
  check('d1.p2 Defaults (Friedhof)', d1.p2.nick === '' && d1.p2.shiny === false);
  check('archive Defaults', S().archive[0].links[0].p1.nick === '' && S().archive[0].links[0].p2.shiny === false);

  // --- 4) Sprites ---
  check("shiny -> effectiveSpriteUrl enthält '/shiny/'", W.effectiveSpriteUrl(S().links[0], 'p1').includes('/sprites/pokemon/shiny/16.png'), W.effectiveSpriteUrl(S().links[0], 'p1'));
  check('nicht shiny -> normaler Sprite', !W.effectiveSpriteUrl(S().links[0], 'p2').includes('/shiny/'));
  // Form + shiny: Form-Sprite-ID aus FORMS_BY_DEX
  const formDex = Object.keys(G("FORMS_BY_DEX")).find(d => G("FORMS_BY_DEX")[d].some(f => f.sprite));
  if (formDex) {
    const fe = G("FORMS_BY_DEX")[formDex].find(f => f.sprite);
    const url = W.effectiveSpriteUrl({ p1: { dex: +formDex, form: fe.key, shiny: true } }, 'p1');
    check('Form + shiny -> /shiny/<formSpriteId>', url.endsWith('/shiny/' + fe.sprite + '.png'), url);
  }
  const rowOf = id => doc.querySelector('#linksBody .lrow[data-link-id="' + id + '"]');
  const cellOf = (id, side) => rowOf(id).querySelector('.c-mon[data-side="' + side + '"]');
  const l1img = cellOf('l1', 'p1').querySelector('img.mon-sprite-lg');
  check('l1 p1 Sprite-URL shiny im DOM', l1img && l1img.src.includes('/shiny/'));
  check('l1 p1: Stern-Markierung am Namen (Pixel-Icon, kein Zeichen)', !!cellOf('l1', 'p1').querySelector('.mon-marks .mi-star .px-ic-star') && !cellOf('l1', 'p1').textContent.includes('★'));
  check('l1 p1 Sprite hat Notiz-Tooltip', l1img && l1img.title === 'Hallo <b>Welt</b>', l1img && l1img.title);
  check('l1 p1 Notiz-Markierung', !!cellOf('l1', 'p1').querySelector('.mon-marks .mi-note-mark .px-ic-pencil'));
  check('l1 p1 Geschlecht als Icon', !!cellOf('l1', 'p1').querySelector('.mon-marks .mi-gender-m .px-ic-male'));

  // --- 5) Bedienelemente im Inline-Editor ---
  check('l1-Editor hat 2 Spitzname-Felder (Soullink)', ed1().querySelectorAll('.mi-row').length === 2, ed1().querySelectorAll('.mi-row').length);
  const edSide = (id, side) => doc.querySelector('#linksBody .lrow-editor[data-link-id="' + id + '"] .ed-side[data-side="' + side + '"]');
  const p1nick = edSide('l1', 'p1').querySelector('.mi-nick');
  check("Spitzname-Input 'Flappy'", p1nick && p1nick.value === 'Flappy');
  check("Spitzname-Label", edSide('l1', 'p1').querySelector('.mi-row .ed-lbl').textContent === 'Spitzname', edSide('l1', 'p1').querySelector('.mi-row').textContent);
  const shBtn = edSide('l1', 'p1').querySelector('.mi-shiny');
  check('Shiny-Button an (Stern-Icon, aria-pressed)', shBtn.classList.contains('mi-on') && shBtn.getAttribute('aria-pressed') === 'true' && !!shBtn.querySelector('.px-ic-star'));
  check('Gender-Button männlich', edSide('l1', 'p1').querySelector('.mi-gender').classList.contains('mi-g-m') && !!edSide('l1', 'p1').querySelector('.mi-gender .px-ic-male'));
  check('Gender-Button p2 weiblich', !!edSide('l1', 'p2').querySelector('.mi-gender .px-ic-female'));
  check('Notiz-Button an', edSide('l1', 'p1').querySelector('.mi-note').classList.contains('mi-on'));
  check('keine ★/☆/♂/♀/✎-Zeichen im Editor', !/[★☆♂♀✎]/.test(ed1().textContent));
  // Seite ohne dex hat keine Bedienelemente
  W.ucOpenEditor('l4'); await tick();
  check('l4 p2 ohne dex -> keine .mi-row', edSide('l4', 'p2').querySelectorAll('.mi-row').length === 0 && edSide('l4', 'p1').querySelectorAll('.mi-row').length === 1);
  // Entwickeln-Select zeigt deutschen Namen
  W.ucOpenEditor('l3'); await tick();
  const evoOpt = edSide('l3', 'p2').querySelector('select.evolve-select option[value="5"]');
  check("Evolve-Option 'Glutexo'", evoOpt && evoOpt.textContent === 'Glutexo', evoOpt && evoOpt.textContent);

  // Interaktion: Shiny einschalten bei l3 p1 (Pikachu)
  const evBefore = S().events.length;
  edSide('l3', 'p1').querySelector('.mi-shiny').click();
  await tick();
  check('Shiny-Klick -> state.shiny', S().links[2].p1.shiny === true);
  const shinyEv = S().events.slice(evBefore).find(e => e.type === 'shiny');
  check("Event 'shiny' geloggt", !!shinyEv && shinyEv.linkId === 'l3' && shinyEv.side === 'p1' && shinyEv.dex === 25, shinyEv);
  check('Shiny-Klick -> Sprite neu gerendert mit /shiny/', cellOf('l3', 'p1').querySelector('img.mon-sprite-lg').src.includes('/shiny/25.png'));
  check('Shiny-Klick -> Toast', !!doc.querySelector('.jx-toast'));
  check('Editor bleibt nach Shiny-Klick offen', !!edSide('l3', 'p1'));
  edSide('l3', 'p1').querySelector('.mi-shiny').click(); await tick();
  check('Shiny-Klick aus', S().links[2].p1.shiny === false && S().events.filter(e => e.type === 'shiny').length === 1);
  // Gender zyklisch
  edSide('l3', 'p1').querySelector('.mi-gender').click(); await tick();
  check("Gender '' -> 'm'", S().links[2].p1.gender === 'm');
  edSide('l3', 'p1').querySelector('.mi-gender').click(); await tick();
  check("Gender 'm' -> 'f'", S().links[2].p1.gender === 'f');
  edSide('l3', 'p1').querySelector('.mi-gender').click(); await tick();
  check("Gender 'f' -> ''", S().links[2].p1.gender === '');
  // Notiz über jxPrompt (Feature 01 ersetzt jxPrompt durch die Textbox -> hier direkt stubben)
  W.jxPrompt = async () => 'Testnotiz';
  edSide('l3', 'p1').querySelector('.mi-note').click(); await tick(60);
  check("Notiz gesetzt 'Testnotiz'", S().links[2].p1.note === 'Testnotiz', S().links[2].p1.note);
  check('Notiz -> Sprite title', cellOf('l3', 'p1').querySelector('img.mon-sprite-lg').title === 'Testnotiz');
  // Spitzname tippen
  const nickInp = edSide('l3', 'p1').querySelector('.mi-nick');
  nickInp.value = 'Blitzi'; nickInp.dispatchEvent(new W.Event('input', { bubbles: true }));
  check("Spitzname-Input -> state.nick 'Blitzi'", S().links[2].p1.nick === 'Blitzi');
  nickInp.dispatchEvent(new W.Event('change', { bubbles: true })); await tick(30);
  check('Spitzname-Input bleibt nach change', edSide('l3', 'p1').querySelector('.mi-nick').value === 'Blitzi');
  check("Lesezeile zeigt danach 'Blitzi'", cellOf('l3', 'p1').querySelector('.mon-main').textContent === 'Blitzi');
  W.ucCloseEditor(); await tick();

  // --- 6) Anzeige-Namen: Team-Box, Verfügbare Links, Friedhof ---
  check("displayNameFor(l1,'p1')", W.displayNameFor(S().links[0], 'p1') === 'Flappy (Taubsi)', W.displayNameFor(S().links[0], 'p1'));
  check("displayNameFor(l1,'p2')", W.displayNameFor(S().links[0], 'p2') === 'Rattfratz');
  W.renderTeam();
  const tbBox = (grid, id) => doc.querySelector('#' + grid + ' .team-box[data-link-id="' + id + '"]');
  const tb = tbBox('teamGrid1', 'l1');
  check("Team-Box l1 p1 'Flappy' / 'Taubsi' + Stern + männlich", tb && tb.querySelector('.tb-name .mon-main').textContent === 'Flappy' && tb.querySelector('.tb-species').textContent === 'Taubsi' && !!tb.querySelector('.tb-name .mi-star') && !!tb.querySelector('.tb-name .mi-gender-m'), tb && tb.textContent);
  const tb3 = tbBox('teamGrid1', 'l3');
  check("Team-Box l3 p1 'Blitzi' / 'Pikachu'", tb3 && tb3.querySelector('.tb-name .mon-main').textContent === 'Blitzi' && tb3.querySelector('.tb-species').textContent === 'Pikachu', tb3 && tb3.textContent);
  const tb2 = tbBox('teamGrid2', 'l1');
  check("Team-Box l1 p2 'Rattfratz' weiblich", tb2 && tb2.querySelector('.tb-name .mon-main').textContent === 'Rattfratz' && tb2.querySelector('.tb-species').textContent === '' && !!tb2.querySelector('.mi-gender-f'));
  check('Team-Box Sprite shiny + Stern-Markierung', !!doc.querySelector('#teamGrid1 .team-box[data-link-id="l1"] .mi-sprite-wrap .mi-shiny-mark'));
  // Verfügbare Links: l2 ist nicht komplett gefangen -> keiner verfügbar; Team-Slot freigeben, dann prüfen
  S().team[0] = null; W.renderTeam();
  const avail = doc.querySelector('#teamAvailableWrap .avail-card[data-link-id="l1"]');
  const avSide = (card, side) => card.querySelector('.av-side[data-side="' + side + '"]');
  check("Verfügbare-Karte zeigt 'Flappy' und 'Rattfratz'", avail && avSide(avail, 'p1').querySelector('.mon-main').textContent === 'Flappy' && avSide(avail, 'p2').querySelector('.mon-main').textContent === 'Rattfratz', avail && avail.textContent);
  check('Verfügbare-Karte Stern + männlich bei p1', avail && !!avSide(avail, 'p1').querySelector('.mi-star') && !!avSide(avail, 'p1').querySelector('.mi-gender-m'));
  // Gleiche Art beidseitig (l9): p1 bleibt "Pikachu" + Stern, p2 wird "Zwei" + weiblich – nicht umgekehrt
  const l9card = doc.querySelector('#teamAvailableWrap .avail-card[data-link-id="l9"]');
  check('l9-Karte vorhanden', !!l9card);
  if (l9card) {
    check("l9 p1 'Pikachu' ohne Spitzname, mit Stern", avSide(l9card, 'p1').querySelector('.mon-main').textContent === 'Pikachu' && !!avSide(l9card, 'p1').querySelector('.mi-star'));
    check("l9 p2 'Zwei' weiblich", avSide(l9card, 'p2').querySelector('.mon-main').textContent === 'Zwei' && !!avSide(l9card, 'p2').querySelector('.mi-gender-f'));
    check('l9 nur ein Stern und ein weiblich', l9card.querySelectorAll('.mi-star').length === 1 && l9card.querySelectorAll('.mi-gender-f').length === 1 && l9card.querySelectorAll('.mi-gender-m').length === 0);
    check('l9 Sprite Stern-Hülle nur bei p1', l9card.querySelectorAll('.mi-sprite-wrap').length === 1 && avSide(l9card, 'p1').querySelector('img.mon-sprite-sm').parentNode.classList.contains('mi-sprite-wrap'));
  }
  S().team[0] = 'l1'; W.renderTeam();
  // Friedhof (Grab-Karten)
  W.renderGraveyard();
  const gySide = side => doc.querySelector('#graveyardBody .uc-grave .g-side[data-side="' + side + '"]');
  const gy1 = gySide('p1');
  check("Friedhof 'Rip' / 'Habitak' + Level + Stern", gy1 && gy1.querySelector('.mon-main').textContent === 'Rip' && gy1.querySelector('.mon-sp').textContent === 'Habitak' && /Lv 5/.test(gy1.querySelector('.g-sub').textContent) && !!gy1.querySelector('.mi-star'), gy1 && gy1.textContent);
  const gy2 = gySide('p2');
  check("Friedhof p2 unverändert 'Nidoran' + weiblich-Icon, Lv 4", gy2 && gy2.querySelector('.mon-main').textContent.startsWith('Nidoran') && !!gy2.querySelector('.mon-main .px-ic-female') && /Lv 4/.test(gy2.textContent), gy2 && gy2.textContent);

  // --- 7) Pokédex mit deutschen Namen + Suche in beiden Sprachen ---
  // Über die ECHTE Bedienung (Input-Event), nicht per Direktaufruf: der Kern hatte den Listener mit der Original-Referenz
  // registriert, der Wrapper muss ihn umgehängt haben.
  const dexInp = doc.getElementById('dexSearch');
  const dexType = v => { dexInp.value = v; dexInp.dispatchEvent(new W.Event('input', { bubbles: true })); };
  dexType('glumanda');
  check('Dex-Suche (Input-Event) deutsch findet Glumanda', doc.querySelectorAll('#dexList .family-row').length === 1 && doc.querySelector('#dexList').textContent.includes('Glumanda'), doc.querySelector('#dexList').textContent.slice(0, 80));
  check('Dex-Check-Result deutsch', doc.getElementById('checkResult').textContent.includes('Glumanda'));
  dexType('chu');
  check("Dex-Suche 'chu' im de-Modus: deutsche Chips, kein 'Smoochum'", doc.querySelector('#dexList').textContent.includes('Pikachu') && !doc.querySelector('#dexList').textContent.includes('Smoochum'), doc.querySelector('#dexList').textContent.slice(0, 120));
  dexType('charmander');
  check('Dex-Suche englisch im de-Modus fällt auf Englisch zurück', doc.querySelectorAll('#dexList .family-row').length === 1 && doc.querySelector('#dexList').textContent.includes('Charmander'));
  dexType('');
  check('Dex-Liste deutsch (Bisasam)', doc.querySelector('#dexList').textContent.includes('Bisasam'));
  check('Kern-Daten nach renderDex unverändert', G("byId")[1].name === 'Bulbasaur' && G("POKEMON")[0][1] === 'Bulbasaur');
  check('dexSearch: nur ein Render pro Eingabe (Original-Listener abgemeldet)', (() => {
    let calls = 0; W.__miSpy = () => { calls++; };
    W.eval("window.__miOrigRDL = renderDexList; renderDexList = function(t){ window.__miSpy(t); window.__miOrigRDL(t); };");
    dexType('glumanda');
    W.eval("renderDexList = window.__miOrigRDL;");
    return calls === 1 && G("_miRenderDex") !== W.renderDex;
  })());

  // --- 8) Overlay-Bausteine ---
  const ovl = W.ovlMonHtml({ dex: 16, caught: true, level: '5', nick: 'Fla<ppy', shiny: true });
  check('Overlay: Spitzname (escaped) + ★', ovl.includes('Fla&lt;ppy') && ovl.includes('mi-ovl-star') && !ovl.includes('>Taubsi<'), ovl);
  const ovl2 = W.ovlMonHtml({ dex: 16, caught: true, level: '5' });
  check('Overlay ohne Identität unverändert', ovl2.includes('>Taubsi<') && !ovl2.includes('mi-ovl-star'));
  check('Overlay Ball shiny', W.ovlBallHtml({ dex: 16, caught: true, shiny: true }).includes('/shiny/16.png'));
  check('Overlay Ball nicht gefangen: kein Sprite', !W.ovlBallHtml({ dex: 16, caught: false, shiny: true }).includes('<img'));

  // --- 9) Namenssprache umschalten (Einstellung) + App-Sprache getrennt ---
  const seg = doc.getElementById('miNameLangSeg');
  check('Settings-Segment vorhanden, de aktiv', seg && seg.querySelector('[data-mi-lang="de"]').classList.contains('mi-active'));
  seg.querySelector('[data-mi-lang="en"]').click(); await tick();
  check("Namenssprache en -> nameForDex(4)==='Charmander'", W.nameForDex(4) === 'Charmander');
  check('localStorage soullinkNameLang=en', W.localStorage.getItem('soullinkNameLang') === 'en');
  W.ucOpenEditor('l1'); await tick();
  check("mon-input nach Umschalten 'Pidgey'", doc.querySelector('#linksBody .lrow-editor[data-link-id="l1"] .mon-input').value === 'Pidgey');
  check("Lesezeile nach Umschalten: Art 'Pidgey'", doc.querySelector('#linksBody .lrow[data-link-id="l1"] .c-mon[data-side="p1"] .mon-sp').textContent === 'Pidgey');
  check("Team-Box nach Umschalten 'Flappy' / 'Pidgey'", doc.querySelector('#teamGrid1 .team-box[data-link-id="l1"] .tb-species').textContent === 'Pidgey');
  check('Datalist en-Modus: Charmander zuerst', (() => { const v = [...doc.querySelectorAll('#dexdatalist option')].map(o => o.value); return v.indexOf('Charmander') < v.indexOf('Glumanda (Charmander)'); })());
  check("idForName('glumanda')===4 auch im en-Modus", W.idForName('glumanda') === 4);
  // Symmetrie: deutscher Suchbegriff im en-Modus findet trotzdem (Chips dann deutsch), englischer bleibt englisch
  dexType('glumanda');
  check("en-Modus: Dex-Suche 'glumanda' findet Glumanda", doc.querySelectorAll('#dexList .family-row').length === 1 && doc.querySelector('#dexList').textContent.includes('Glumanda'), doc.querySelector('#dexList').textContent.slice(0, 80));
  dexType('char');
  check("en-Modus: Dex-Suche 'char' englisch (Charmander)", doc.querySelector('#dexList').textContent.includes('Charmander') && !doc.querySelector('#dexList').textContent.includes('Glumanda'));
  dexType('');
  check('en-Modus: Dex-Liste englisch (Bulbasaur)', doc.querySelector('#dexList').textContent.includes('Bulbasaur') && !doc.querySelector('#dexList').textContent.includes('Bisasam'));
  check('Kern-Daten nach en-Suche unverändert', G("byId")[4].name === 'Charmander' && G("POKEMON")[3][1] === 'Charmander');
  // App-Sprache wechseln, explizite Namenssprache bleibt
  W.applyLanguage('en'); await tick();
  check('App en, Namen en', W.nameForDex(4) === 'Charmander');
  seg.querySelector('[data-mi-lang="de"]').click(); await tick();
  check('App en, Namen explizit de', W.nameForDex(4) === 'Glumanda' && G("currentLang") === 'en');
  check("Label englisch 'Nickname'", doc.querySelector('#linksBody .lrow-editor .mi-row .ed-lbl').textContent === 'Nickname');
  W.localStorage.removeItem('soullinkNameLang');
  check('ohne Einstellung folgt App-Sprache (en)', W.nameForDex(4) === 'Charmander');
  W.applyLanguage('de'); await tick();
  check('ohne Einstellung folgt App-Sprache (de)', W.nameForDex(4) === 'Glumanda');

  // --- 10) Nuzlocke: nur p1-Bedienelemente ---
  S().mode = 'nuzlocke'; W.sanitizeState(); W.renderAll(); await tick();
  const rows = [...doc.querySelectorAll('#linksBody .lrow[data-link-id]')];
  check('Nuzlocke: 5 Zeilen, je nur eine Pokémon-Zelle', rows.length === 5 && rows.every(r => r.querySelectorAll('.c-mon').length === 1), rows.map(r => r.querySelectorAll('.c-mon').length));
  W.ucOpenEditor('l1'); await tick();
  check('Nuzlocke: Editor mit genau 1 Spitzname-Feld', doc.querySelectorAll('#linksBody .lrow-editor .mi-row').length === 1);
  W.ucCloseEditor(); await tick();
  check('Nuzlocke: Team-Box l1 Spitzname', doc.querySelector('#teamGrid1 .team-box[data-link-id="l1"] .tb-name .mon-main').textContent === 'Flappy');
  W.renderGraveyard();
  check("Nuzlocke Friedhof 'Rip'", doc.querySelector('#graveyardBody .uc-grave .g-side[data-side="p1"] .mon-main').textContent === 'Rip' && doc.querySelectorAll('#graveyardBody .uc-grave .g-side').length === 1);
  S().mode = 'soullink'; W.sanitizeState(); W.renderAll(); await tick();

  // --- 11) Alle Tabs klicken (wie Smoke) ---
  for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await tick(20); }
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
await new Promise(r => setTimeout(r, 600));
console.log('MON-IDENTITY CHECKS: ' + pass + ' passed, ' + fail + ' failed');
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 3).join(' | '))); }
if (errors.length || fail) process.exit(1);
console.log('MON-IDENTITY OK'); process.exit(0);
