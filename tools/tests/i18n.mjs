// Feature-Test 19 "fix-i18n-ux": dauerhafte i18n-Prüfung + gezielte UX-Fixes.
// Teil A (statisch): jeder de-Schlüssel hat einen en-Schlüssel und umgekehrt (inkl. addI18n-Erweiterungen),
//   keine leeren Werte, alle data-i18n/-placeholder/-title-Schlüssel des HTML sowie alle t('literal')- und
//   nameKey-Schlüssel des Scripts existieren in beiden Sprachen.
// Teil B (jsdom-Boot wie tools/smoke.mjs): Sprachwechsel rendert Streaming-Tab neu, Hook languageChanged,
//   Kämpfe-Button offen/zu, Kampfnamen beider Sprachen (+ Migration), leere Spielernamen, Abbrechen im
//   Spiel-Gate, boot()-Guard (afterBoot einmalig, dann afterRoomChange), Toast statt alert(), Nuzlocke.
// Teil C: Overlay-Modus (?overlay=1&lang=de) zeigt "Spieler 2" statt "Player 2".
// Aufruf: node tools/tests/i18n.mjs soullink-tracker.html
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
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [], team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [{ label: 'Rare Candy', code: '82025840 0044' }]
};

function makeDom(url, stored0, lang, errors){
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const calls = { alert: 0 };
  const dom = new JSDOM(html, {
    url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){} }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => { calls.alert++; };
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = JSON.parse(JSON.stringify(stored0));
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', lang);
      window.localStorage.setItem('soullink_room', 'TESTROOM');
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__t = { get state(){ return state; }, set state(v){ state = v; }, get I18N(){ return I18N; }, get currentLang(){ return currentLang; }, get currentTabId(){ return currentTabId; } };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  return { window, calls };
}

// ---------------- Teil A: statische Vollständigkeit ----------------
console.log('[A] Schlüssel-Vollständigkeit');
{
  const errors = [];
  const { window } = makeDom('http://localhost:8791/soullink-tracker.html', sample, 'de', errors);
  // Boot-Sequenz nicht dazwischenfunken lassen (würde nach 4,6 s boot() starten)
  window.afterBootSequence = () => {};
  const I = window.__t.I18N;
  const de = Object.keys(I.de), en = Object.keys(I.en);
  const deSet = new Set(de), enSet = new Set(en);
  const missEn = de.filter(k => !enSet.has(k)), missDe = en.filter(k => !deSet.has(k));
  check('jeder de-Schlüssel existiert in en (' + de.length + ')', missEn.length === 0, missEn);
  check('jeder en-Schlüssel existiert in de (' + en.length + ')', missDe.length === 0, missDe);
  const emptyVals = [...de.filter(k => !String(I.de[k] ?? '').length).map(k => 'de.' + k), ...en.filter(k => !String(I.en[k] ?? '').length).map(k => 'en.' + k)];
  check('keine leeren Übersetzungen', emptyVals.length === 0, emptyVals);
  check('ovLayoutFullscreen2 hat einen englischen Text', I.en.ovLayoutFullscreen2 && I.en.ovLayoutFullscreen2 !== I.de.ovLayoutFullscreen2, I.en.ovLayoutFullscreen2);
  check('beide englischen Vollbild-Layouts unterscheidbar', I.en.ovLayoutFullscreen !== I.en.ovLayoutFullscreen2);
  // Statisches HTML (ohne Scripte) auf data-i18n-Attribute prüfen
  const staticDoc = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, '')).window.document;
  for (const attr of ['data-i18n', 'data-i18n-placeholder', 'data-i18n-title']) {
    const keys = [...new Set([...staticDoc.querySelectorAll('[' + attr + ']')].map(el => el.getAttribute(attr)))];
    const miss = keys.filter(k => !deSet.has(k) || !enSet.has(k));
    check(attr + ': alle ' + keys.length + ' Schlüssel in de+en', keys.length > 0 && miss.length === 0, miss);
  }
  // Literale Schlüssel im Script: t('key'), nameKey:'key', jxFormat('key', …)
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const lit = new Set();
  for (const re of [/\bt\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)/g, /\bnameKey\s*:\s*['"]([A-Za-z0-9_]+)['"]/g, /\bjxFormat\(\s*['"]([A-Za-z0-9_]+)['"]/g]) {
    for (const m of script.matchAll(re)) lit.add(m[1]);
  }
  const missLit = [...lit].filter(k => !deSet.has(k) || !enSet.has(k));
  check('t()/nameKey/jxFormat-Literale (' + lit.size + ') in de+en', missLit.length === 0, missLit);
  check('keine JS-Fehler beim Laden', errors.length === 0, errors.slice(0, 3));
  window.close();
}

// ---------------- Teil B: Laufzeit ----------------
{
  const errors = [];
  const { window, calls } = makeDom('http://localhost:8791/soullink-tracker.html', sample, 'de', errors);
  const doc = window.document;
  window.afterBootSequence = () => {}; // Boot-Animation würde sonst später applyLanguage('de') + boot() auslösen
  await wait(200);
  const bootCount = { afterBoot: 0, afterRoomChange: 0, roomArg: null };
  window.hook('afterBoot', () => { bootCount.afterBoot++; });
  window.hook('afterRoomChange', code => { bootCount.afterRoomChange++; bootCount.roomArg = code; });
  // Wie der Flaggen-Knopf im Header: "switch"-Modus, sonst startet selectLanguage() den Raum-Schritt (= boot()) neu
  const switchLang = l => { window.showLangScreen('switch'); window.selectLanguage(l); };
  const langEvents = [];
  window.hook('languageChanged', l => langEvents.push(l));
  try {
    await window.boot(); await wait(60);
    const T = window.__t;
    // Auto-Refresh (4 s) schließt bei "Fremdänderung" das Spiel-Gate (Kernverhalten) – im Test zeitabhängig, daher aus
    window.applyRemoteChanges = async () => false;

    console.log('[B1] Sprachwechsel rendert Streaming-Tab neu');
    doc.querySelector('.tab[data-tab="streaming"]').click(); await wait(20);
    // Streaming-Tab 2.0: Layout-Karten, Baustein-Karten und URLs folgen der Sprache
    const layoutLabels = () => [...doc.querySelectorAll('#stLayCards [data-st-layout] span')].map(e => e.textContent);
    const urlBox = () => doc.querySelector('#stLayoutSource .st-url').value;
    const kitPane = async () => { doc.querySelector('#stTabs [data-st-pane="kit"]').click(); await wait(20); };
    const layPane = async () => { doc.querySelector('#stTabs [data-st-pane="layout"]').click(); await wait(20); };
    const elLabel = () => doc.querySelector('#stEls .st-el-t b')?.textContent;
    const copyLabel = () => doc.querySelector('#stEls [data-st-copy] .st-btn-lab')?.textContent;
    check('DE: Layout-Karte "Nur Leiste"', layoutLabels().includes('Nur Leiste'), layoutLabels());
    check('DE: OBS-URL mit lang=de', /[?&]lang=de\b/.test(urlBox()));
    await kitPane();
    check('DE: Baustein "Team-Links"', elLabel() === 'Team-Links', elLabel());
    switchLang('en'); await wait(20);
    check('EN: Streaming-Panel bleibt aktiv', doc.getElementById('panel-streaming').classList.contains('active'));
    check('EN: Baustein-Label wechselt auf "Team links"', elLabel() === 'Team links', elLabel());
    check('EN: Kopier-Button englisch', copyLabel() === 'URL', copyLabel());
    check('EN: Element-URLs mit lang=en', [...doc.querySelectorAll('#stEls [data-st-copy]')].every(b => /[?&]lang=en\b/.test(b.dataset.stCopy)));
    await layPane();
    check('EN: Layout-Karten englisch', layoutLabels().includes('Bar only') && layoutLabels().includes('Duo · 2 cams') && !layoutLabels().some(l => /Leiste|Cams$/.test(l)), layoutLabels());
    check('EN: OBS-URL mit lang=en', /[?&]lang=en\b/.test(urlBox()), urlBox());
    check('EN: Kopier-Knopf "Copy URL"', doc.querySelector('#stLayoutSource [data-st-copy] .st-btn-lab').textContent === 'Copy URL');
    check('Hook languageChanged("en") gefeuert', langEvents[langEvents.length - 1] === 'en', langEvents);
    check('Home-Button-Titel englisch', doc.getElementById('mainMenuBtn').title === 'Back to main menu', doc.getElementById('mainMenuBtn').title);

    console.log('[B2] Kämpfe-bearbeiten-Button nach Sprachwechsel');
    const tog = doc.getElementById('capEditToggle'), wrapEl = doc.getElementById('capEditWrap');
    tog.click(); await wait(10);
    check('EN: Editor offen, Knopftext englisch (reiner Text, Paket A)', wrapEl.style.display === 'block' && tog.textContent === 'Edit battles', tog.textContent);
    switchLang('de'); await wait(10);
    check('DE nach Wechsel: Editor offen, Knopf "Kämpfe bearbeiten"', wrapEl.style.display === 'block' && tog.textContent === 'Kämpfe bearbeiten', tog.textContent);
    tog.click(); await wait(10);
    switchLang('en'); await wait(10);
    check('EN nach Wechsel: Editor zu, Knopf englisch', wrapEl.style.display === 'none' && tog.textContent === 'Edit battles', tog.textContent);

    console.log('[B3] Kampfnamen in beiden Sprachen');
    tog.click(); await wait(10);
    doc.getElementById('capAddBtn').click(); await wait(10);
    const fights = T.state.fights; const nf = fights[fights.length - 1];
    check('neuer Kampf: name + nameEn gesetzt (Platzhalter je Sprache)', nf.name === 'Neuer Kampf' && nf.nameEn === 'New Battle', nf);
    let inputs = [...doc.querySelectorAll('#fightsListWrap .cheat-row')];
    let inp = inputs[inputs.length - 1].querySelector('input');
    check('EN: Eingabefeld zeigt "New Battle"', inp.value === 'New Battle', inp.value);
    inp.value = 'Brock (custom)'; inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    check('EN umbenannt: beide Felder "Brock (custom)"', nf.name === 'Brock (custom)' && nf.nameEn === 'Brock (custom)', nf);
    inp.value = 'Brock (custom 2)'; inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    check('EN weiter getippt: beide Felder folgen', nf.name === 'Brock (custom 2)' && nf.nameEn === 'Brock (custom 2)', nf);
    T.state.levelCapIndex = fights.length - 1; window.renderCapBar();
    switchLang('de'); await wait(10);
    check('DE: Cap-Popover/Chip zeigen den eingegebenen Namen', doc.getElementById('capBarFightName').textContent === 'Brock' && doc.getElementById('uiCapWhere').textContent === 'custom 2' && doc.getElementById('uiCapName').textContent === 'Brock · custom 2', doc.getElementById('uiCapName').textContent);
    // Standard-Kampf mit echtem Namensunterschied: nur das Feld der aktuellen Sprache ändern
    const di = fights.findIndex(f => f.nameEn && f.name !== f.nameEn);
    const before = { name: fights[di].name, nameEn: fights[di].nameEn };
    inputs = [...doc.querySelectorAll('#fightsListWrap .cheat-row')];
    inp = inputs[di].querySelector('input');
    inp.value = before.name + ' X'; inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    check('DE: echter Namensunterschied bleibt getrennt (nameEn unverändert)', fights[di].name === before.name + ' X' && fights[di].nameEn === before.nameEn, fights[di]);
    // Kampf ohne nameEn, auf Deutsch umbenannt: kein nameEn nötig (en fällt auf name zurück)
    doc.getElementById('capAddBtn').click(); await wait(10);
    const nf2 = fights[fights.length - 1]; delete nf2.nameEn; window.renderCaps();
    inputs = [...doc.querySelectorAll('#fightsListWrap .cheat-row')];
    inp = inputs[inputs.length - 1].querySelector('input');
    inp.value = 'Rocket-Boss'; inp.dispatchEvent(new window.Event('input', { bubbles: true }));
    check('DE ohne nameEn: name gesetzt, kein nameEn angelegt', nf2.name === 'Rocket-Boss' && nf2.nameEn === undefined, nf2);
    // Migration alter Räume: {name:"New Battle", nameEn:"Brock (custom)"}
    fights.push({ name: 'New Battle', nameEn: 'Misty (custom)', levels: [20] });
    fights.push({ name: 'Neuer Kampf', nameEn: 'New Battle', levels: [21] });
    window.sanitizeState();
    check('Migration: Platzhalter-name übernimmt den englischen Namen', fights[fights.length - 2].name === 'Misty (custom)', fights[fights.length - 2]);
    check('Migration: reine Platzhalter bleiben unangetastet', fights[fights.length - 1].name === 'Neuer Kampf' && fights[fights.length - 1].nameEn === 'New Battle');
    fights.splice(fights.length - 2, 2);
    // EN: Namen komplett löschen und neu tippen – der deutsche Name ("Rocko") darf nicht mitgezogen werden
    switchLang('en'); await wait(10);
    fights.push({ name: 'Rocko', nameEn: 'Brock', levels: [14] });
    window.renderCaps();
    const rk = fights[fights.length - 1];
    const typeInto = (el, vals) => { el.dispatchEvent(new window.Event('focus')); vals.forEach(v => { el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); }); el.dispatchEvent(new window.Event('blur')); };
    const lastFightInput = () => { const rows = [...doc.querySelectorAll('#fightsListWrap .cheat-row')]; return rows[rows.length - 1].querySelector('input'); };
    check('EN: Eingabefeld zeigt "Brock"', lastFightInput().value === 'Brock', lastFightInput().value);
    typeInto(lastFightInput(), ['Broc', 'Bro', 'Br', 'B', '', 'G', 'Gi', 'Gio']);
    check('EN: Namen geleert und neu getippt – name bleibt "Rocko"', rk.name === 'Rocko' && rk.nameEn === 'Gio', rk);
    // Zweite Bearbeitung nach blur, bei der das Feld zwischendurch leer gespeichert war
    typeInto(lastFightInput(), ['']);
    typeInto(lastFightInput(), ['Giovanni']);
    check('EN: erneutes Fokussieren nach leerem nameEn – name bleibt "Rocko"', rk.name === 'Rocko' && rk.nameEn === 'Giovanni', rk);
    // Gegenprobe DE: gleiches Vorgehen lässt nameEn in Ruhe
    switchLang('de'); await wait(10); window.renderCaps();
    typeInto(lastFightInput(), ['', 'R', 'Ro']);
    check('DE: Namen geleert und neu getippt – nameEn bleibt "Giovanni"', rk.name === 'Ro' && rk.nameEn === 'Giovanni', rk);
    fights.pop(); window.renderCaps();
    tog.click();

    console.log('[B3b] Navigation nach Sprachwechsel (Seitenleiste, Paket A)');
    const navAria = () => doc.getElementById('uiNav')?.getAttribute('aria-label');
    const firstGroup = () => doc.querySelector('#uiNavList .ui-nav-group h6')?.textContent;
    const teamLabel = () => doc.querySelector('#uiNavList [data-tab="graveyard"] .ui-nav-label')?.textContent;
    if (doc.getElementById('uiNavList')) {
      switchLang('en'); await wait(60);
      check('EN: aria-label der Seitenleiste englisch', navAria() === 'Main navigation', navAria());
      check('EN: Eintrag "Graveyard"', teamLabel() === 'Graveyard', teamLabel());
      check('EN: Gruppe PLAN vorhanden', [...doc.querySelectorAll('#uiNavList .ui-nav-group h6')].some(h => h.textContent === 'PLAN'));
      switchLang('de'); await wait(60);
      check('DE: aria-label der Seitenleiste deutsch', navAria() === 'Hauptnavigation', navAria());
      check('DE: Eintrag "Friedhof", erste Gruppe RUN', teamLabel() === 'Friedhof' && firstGroup() === 'RUN', teamLabel());
    } else {
      check('Navigation (Feature 03) vorhanden', false);
    }

    console.log('[B4] Leere Spielernamen');
    T.state.players = ['', ''];
    window.renderTeam(); await wait(10);
    const rating = doc.getElementById('teamRatingTop').textContent;
    // Paket B: Rating-Kopf mit Namen in .uc-rating .nm (ohne Doppelpunkt)
    const nms = [...doc.querySelectorAll('#teamRatingTop .uc-rating .nm')].map(e => e.textContent);
    check('Team-Bewertung zeigt "Spieler 1" und "Spieler 2"', nms.includes('Spieler 1') && nms.includes('Spieler 2'), rating);
    check('Schwächen-Analyse hat Überschriften', doc.getElementById('teamWeaknessWrap').textContent.includes('Spieler 1'), doc.getElementById('teamWeaknessWrap').textContent.slice(0, 80));
    doc.getElementById('dexSearch').value = 'pidgey'; window.renderDex();
    const chk = doc.getElementById('checkResult').textContent;
    check('Pokédex-Prüfung: "von Spieler 1"', chk.includes(' von Spieler 1'), chk.slice(0, 120));
    switchLang('en'); await wait(10);
    check('EN: Team-Bewertung "Player 1"', [...doc.querySelectorAll('#teamRatingTop .uc-rating .nm')].some(e => e.textContent === 'Player 1'));
    switchLang('de'); await wait(10);
    doc.getElementById('dexSearch').value = ''; window.renderDex();
    T.state.players = ['Jonix', 'Maze']; window.renderAll();

    console.log('[B5] Spiel-Gate mit Abbrechen');
    const gg = doc.getElementById('gameGate'), gen = doc.getElementById('genGate');
    doc.getElementById('changeGameBtn').click(); await wait(10);
    const cancel = gg.querySelector('.fix19-gateCancel');
    check('Spiel wechseln: Gate offen, Abbrechen sichtbar', gg.style.display === 'flex' && cancel && cancel.style.display !== 'none', { gate: gg.style.display, cancel: cancel && cancel.style.display, game: T.state.game });
    check('Abbrechen-Text deutsch', cancel && cancel.textContent.includes('Abbrechen'), cancel && cancel.textContent);
    cancel.click(); await wait(10);
    check('Abbrechen schließt das Gate, Edition bleibt frlg', gg.style.display === 'none' && T.state.game === 'frlg');
    doc.getElementById('changeGameBtn').click(); await wait(10);
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check('Escape schließt das Gate', gg.style.display === 'none');
    doc.getElementById('changeGameBtn').click(); await wait(10);
    gg.querySelector('.edition-item').click(); await wait(10);
    const gcancel = gen.querySelector('.fix19-gateCancel');
    check('Generationen-Schritt: Abbrechen sichtbar', gen.style.display === 'flex' && gcancel && gcancel.style.display !== 'none');
    gcancel.click(); await wait(10);
    check('Abbrechen im Generationen-Schritt: zurück in die App, Edition unverändert', gen.style.display === 'none' && gg.style.display === 'none' && T.state.game === 'frlg');
    switchLang('en'); doc.getElementById('changeGameBtn').click(); await wait(10);
    check('EN: Abbrechen-Text englisch', cancel.textContent.includes('Cancel'), cancel.textContent);
    switchLang('de'); await wait(10);
    check('Sprachwechsel bei offenem Gate: Gate bleibt offen', gg.style.display === 'flex');
    cancel.click();
    // Neuer Raum ohne Edition: kein Abbrechen
    const savedGame = T.state.game; T.state.game = null;
    window.showGameGate(); await wait(10);
    check('ohne Edition: kein Abbrechen-Knopf', cancel.style.display === 'none');
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check('ohne Edition: Escape schließt nicht', gg.style.display === 'flex');
    T.state.game = savedGame; window.hideGameGate();

    console.log('[B6] Kopieren: Toast statt alert()');
    doc.querySelector('.tab[data-tab="cheats"]').click(); await wait(10);
    const copyBtn = doc.querySelector('#cheatsWrap .cheat-row .uc-copy');
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    copyBtn.click(); await wait(30);
    const toasts = () => [...doc.querySelectorAll('.jx-toast')].map(e => e.textContent);
    check('fehlgeschlagenes Kopieren: Toast mit Code, kein alert()', calls.alert === 0 && toasts().some(t => t.includes('82025840 0044') && t.includes('fehlgeschlagen')), { alerts: calls.alert, toasts: toasts() });
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: undefined });
    copyBtn.click(); await wait(30);
    check('ohne Clipboard-API: Toast statt alert()', calls.alert === 0 && toasts().filter(t => t.includes('82025840 0044')).length >= 2, toasts());

    console.log('[B7] boot()-Guard');
    check('erster boot(): afterBoot 1×, afterRoomChange 0×', bootCount.afterBoot === 1 && bootCount.afterRoomChange === 0, bootCount);
    await window.boot(); await wait(30);
    check('zweiter boot(): afterBoot bleibt 1×, afterRoomChange 1× mit Raumcode', bootCount.afterBoot === 1 && bootCount.afterRoomChange === 1 && bootCount.roomArg === 'TESTROOM', bootCount);
    check('nach Raumwechsel: Startseite Cockpit (Kompatibilität Welle A)', T.currentTabId === 'cockpit', T.currentTabId);

    console.log('[B8] Nuzlocke + alle Tabs');
    T.state.mode = 'nuzlocke'; T.state.players = ['', '']; window.renderAll();
    switchLang('en'); await wait(10);
    const r2 = doc.getElementById('teamRatingTop').textContent;
    check('Nuzlocke EN: nur "Player 1" in der Bewertung', [...doc.querySelectorAll('#teamRatingTop .uc-rating .nm')].map(e => e.textContent).join('|') === 'Player 1' && !r2.includes('Player 2'), r2);
    for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await wait(5); }
    switchLang('de'); await wait(10);
    check('alle Tabs + Sprachwechsel ohne JS-Fehler', errors.length === 0, errors.slice(0, 3));
  } catch (e) { errors.push('runtime: ' + (e.stack || e)); check('Laufzeit ohne Ausnahme', false, String(e.stack || e).split('\n').slice(0, 3)); }
  check('Teil B ohne JS-Fehler', errors.length === 0, errors.slice(0, 5));
  window.close();
}

// ---------------- Teil C: Overlay-Platzhalter ----------------
console.log('[C] Overlay-Modus');
for (const [lang, want] of [['de', 'Spieler 2'], ['en', 'Player 2']]) {
  const errors = [];
  const noNames = Object.assign({}, sample, { players: ['', ''] });
  const { window } = makeDom('http://localhost:8791/soullink-tracker.html?overlay=1&room=TESTROOM&lang=' + lang + '&element=name&player=2', noNames, lang, errors);
  await wait(400);
  // Overlay 2.0: das Namensschild zeigt zusätzlich Fänge/Tode – geprüft wird der Name selbst
  const txt = (window.document.querySelector('#overlayRoot .ov2-pname') || window.document.getElementById('overlayRoot')).textContent.trim();
  check('Overlay element=name&player=2&lang=' + lang + ' zeigt "' + want + '"', txt === want, txt);
  check('Overlay ' + lang + ' ohne JS-Fehler', errors.length === 0, errors.slice(0, 3));
  window.close();
}

console.log('I18N CHECKS: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
console.log('I18N OK');
process.exit(0);
