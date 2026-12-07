// Integrations-Test "onboarding": der komplette Weg eines NEUEN Nutzers (leerer localStorage).
// Start-Bildschirm -> Sprachwahl -> Startmenü (Soullink/Nuzlocke/Beitreten) -> Raumcode (Rückweg, Fehler) ->
// Edition + Generationen (Tastatur) -> "Wer bist du?" mit Namensfeld -> Cockpit "Erste Schritte" (3 Schritte,
// abschaltbar) -> Leerzustände mit nächster Aktion -> Hauptmenü/Raum wechseln mit Rückweg -> Nuzlocke ->
// Hinweis ohne Sync-Dienst. Aufruf: node tools/tests/onboarding.mjs soullink-tracker.html
setTimeout(() => { console.log('TIMEOUT: test did not finish in 180s'); process.exit(2); }, 180000);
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
function ok(cond, label, extra){ if(cond){ passed++; } else { failed++; console.log('  FAIL: ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function makeDom({ withSupabase = true, rooms = {}, preset = {} } = {}){
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      window.__copied = [];
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (s) => { window.__copied.push(s); } }, configurable: true });
      if (withSupabase) {
        const table = () => {
          let code = null;
          const q = { eq(col, v){ if(col === 'id') code = v; return q; }, is(){ return q; },
            single: async () => rooms[code] ? ({ data: { state: JSON.parse(JSON.stringify(rooms[code])) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }),
            select(){ return q; } };
          return {
            select(){ return q; },
            update(row){ let id = null; const u = { eq(col, v){ if(col === 'id'){ id = v; rooms[v] = row.state; } return u; }, is(){ return u; }, select: async () => ({ data: [{ id: id || 'x' }], error: null }) }; return u; },
            upsert: async (row) => { rooms[row.id] = row.state; return { error: null }; },
            insert: async () => ({ error: null }),
          };
        };
        window.supabase = { createClient: () => ({ from: () => table(), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      }
      Object.entries(preset).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  return { window, doc: window.document, G: e => window.__G(e), errors };
}
const shown = (doc, id) => { const e = doc.getElementById(id); return !!e && e.style.display === 'flex'; };
const key = (window, el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
async function waitFor(fn, ms = 3000){ for (let i = 0; i < ms / 25; i++){ try{ if (fn()) return true; }catch(e){} await sleep(25); } return false; }

try {
  // ============ 1) Erster Start mit Sync-Dienst ============
  const rooms = {};
  const { window, doc, G, errors } = makeDom({ rooms });
  await sleep(50);
  const boot = doc.getElementById('bootScreen');
  ok(boot && boot.style.display === 'flex', 'Start-Bildschirm sichtbar');
  ok(!doc.querySelector('.device, .device-scene, .boot-flash'), 'keine Konsolen-Animation mehr (Gerät/Blitz entfernt)');
  ok(!!boot.querySelector('svg.px-ic-pokeball') && /SOULLINK/.test(boot.textContent), 'Start-Bildschirm: Pixel-Pokéball + Marke');
  key(window, doc, 'Enter');                                  // Taste überspringt
  ok(await waitFor(() => shown(doc, 'langScreen')), 'Enter überspringt -> Sprachwahl');
  ok(boot.style.display === 'none', 'Start-Bildschirm weg');
  ok(!doc.body.classList.contains('ui-ready'), 'vor dem ersten Raum: App hinter den Gates verborgen (kein ui-ready)');
  const langBtns = [...doc.querySelectorAll('#langScreen .ui-gate-lang')];
  ok(langBtns.length === 2 && langBtns[0].textContent.includes('DE') && langBtns[1].textContent.includes('EN'), 'Sprachwahl: DE/EN als Text', langBtns.map(b => b.textContent));
  ok(!doc.querySelector('#langScreen img, #langScreen .flag') && !!doc.querySelector('#langScreen svg.px-ic-globe'), 'Sprachwahl: Globus statt Flaggen');
  ok(langBtns.includes(doc.activeElement), 'Sprachwahl: eine Sprache hat den Tastaturfokus');
  doc.getElementById('langDeBtn').focus();
  key(window, doc.activeElement, 'ArrowRight');
  ok(doc.activeElement && doc.activeElement.id === 'langEnBtn', 'Pfeiltaste wechselt zur anderen Sprache');
  doc.getElementById('langDeBtn').click();
  await sleep(20);

  // ---- Startmenü ----
  ok(shown(doc, 'startMenuScreen'), 'Startmenü nach der Sprachwahl');
  ok(window.localStorage.getItem('soullink_lang') === 'de', 'Sprache gespeichert');
  const opts = [...doc.querySelectorAll('#startMenuScreen .ui-gate-opt')].map(b => b.id);
  ok(JSON.stringify(opts) === JSON.stringify(['startNewBtn', 'startNewNuzlockeBtn', 'startJoinBtn']), 'Reihenfolge: Neuer Soullink, Neuer Nuzlocke, Raum beitreten', opts);
  ok(doc.getElementById('startNewLabel').textContent === 'Neuer Soullink' && doc.getElementById('startJoinLabel').textContent === 'Raum beitreten', 'Startmenü-Texte (DE)');
  ok(doc.getElementById('startMenuTitle').textContent === 'WILLKOMMEN', 'Titel beim ersten Start: WILLKOMMEN');
  ok(doc.getElementById('startResumeBtn').hidden === true, 'erster Start: kein "Zurück zu Raum"');
  ok(doc.activeElement && doc.activeElement.id === 'startNewBtn', 'Fokus auf "Neuer Soullink"');
  key(window, doc.activeElement, 'ArrowDown');
  ok(doc.activeElement && doc.activeElement.id === 'startNewNuzlockeBtn', 'Pfeil runter -> Neuer Nuzlocke');
  key(window, doc.activeElement, 'ArrowUp'); key(window, doc.activeElement, 'ArrowUp');
  ok(doc.activeElement && doc.activeElement.id === 'startJoinBtn', 'Pfeil hoch läuft rundherum');
  key(window, doc.activeElement, 'Escape');
  ok(shown(doc, 'startMenuScreen'), 'erster Start: Esc schließt das Startmenü nicht');
  doc.getElementById('startLangBtn').click();
  ok(G('currentLang') === 'en' && doc.getElementById('startMenuTitle').textContent === 'WELCOME' && doc.getElementById('startLangLabel').textContent === 'Deutsch', 'Sprachknopf im Startmenü schaltet auf EN');
  ok(doc.getElementById('startJoinLabel').textContent === 'Join a room', 'Startmenü-Texte (EN)');
  doc.getElementById('startLangBtn').click();
  ok(G('currentLang') === 'de' && doc.getElementById('startLangLabel').textContent === 'English', 'und zurück auf DE');

  // ---- Raumcode: Rückweg + Fehler ----
  doc.getElementById('startJoinBtn').click();
  ok(shown(doc, 'roomGate') && !shown(doc, 'startMenuScreen'), 'Raum beitreten -> Raumcode');
  ok(doc.activeElement && doc.activeElement.id === 'roomCodeInput', 'Fokus im Code-Feld');
  ok(doc.getElementById('roomGateBackBtn') && doc.getElementById('roomGateBackLabel').textContent === 'Zurück', 'Zurück-Knopf vorhanden');
  key(window, doc.activeElement, 'Escape');
  ok(!shown(doc, 'roomGate') && shown(doc, 'startMenuScreen'), 'Esc im Raumcode -> zurück ins Startmenü');
  ok(doc.activeElement && doc.activeElement.id === 'startJoinBtn', 'Fokus zurück auf "Raum beitreten"');
  doc.getElementById('startJoinBtn').click();
  doc.getElementById('roomGateBtn').click();
  ok(doc.getElementById('roomGateError').textContent === 'Bitte einen Raum-Code eingeben.' && shown(doc, 'roomGate'), 'leerer Code: Fehlermeldung, Gate bleibt');
  ok(doc.getElementById('roomGateError').getAttribute('role') === 'alert', 'Fehler wird vorgelesen (role=alert)');
  doc.getElementById('roomGateBackBtn').click();
  ok(shown(doc, 'startMenuScreen'), 'Zurück-Knopf -> Startmenü');

  // ---- Neuer Soullink: Edition + Generationen ----
  doc.getElementById('startNewBtn').click();
  ok(await waitFor(() => shown(doc, 'gameGate')), 'Neuer Soullink -> Edition wählen');
  ok(!doc.body.classList.contains('ui-ready'), 'neuer Raum ohne Edition: App bleibt verborgen');
  const eds = [...doc.querySelectorAll('#gameGateList .edition-item')];
  ok(eds.length > 5 && eds.every(e => e.tagName === 'BUTTON' && e.type === 'button'), 'Editionen sind Knöpfe (Tastatur)');
  ok(doc.activeElement === eds[0], 'Fokus auf der ersten Edition');
  key(window, eds[0], 'ArrowDown');
  ok(doc.activeElement === eds[1], 'Pfeil runter -> nächste Edition');
  ok(doc.querySelectorAll('#gameGateLegend .ed-state').length === 2 && !doc.querySelector('#gameGateList .ok-dot, #gameGateList .warn-dot'), 'Daten-Stand als Icon + Legende statt Farbpunkt');
  const cancel = doc.querySelector('#gameGate .fix19-gateCancel');
  ok(!cancel || cancel.style.display === 'none', 'neuer Raum: kein Abbrechen');
  key(window, doc.activeElement, 'Escape');
  ok(shown(doc, 'gameGate'), 'neuer Raum: Esc schließt die Editionswahl nicht');
  doc.querySelector('#gameGateList .edition-item[data-game="frlg"]').click();
  ok(shown(doc, 'genGate') && !shown(doc, 'gameGate'), 'Edition -> Generationen');
  ok(doc.activeElement && doc.activeElement.type === 'checkbox', 'Fokus auf der ersten Generation');
  key(window, doc.activeElement, 'Enter');
  await sleep(30);
  ok(!shown(doc, 'genGate') && G('state.game') === 'frlg', 'Enter bestätigt die Generationen', G('state.game'));
  ok(doc.body.classList.contains('ui-ready'), 'nach der Edition: App sichtbar (ui-ready)');

  // ---- "Wer bist du?" mit Namensfeld ----
  ok(await waitFor(() => shown(doc, 'idp-whoGate'), 2500), '"Wer bist du?" folgt');
  const nameRow = doc.getElementById('idpWhoNameRow');
  ok(nameRow && nameRow.hidden === false, 'Namensfeld sichtbar (Spieler haben noch keinen Namen)');
  ok(doc.activeElement && doc.activeElement.id === 'idpWhoNameInput', 'Fokus im Namensfeld');
  const subs = [...doc.querySelectorAll('#idpWhoGrid .idp-whoSub')].map(e => e.textContent);
  ok(subs.every(s => s === 'noch ohne Namen'), 'ohne Namen kein doppeltes "Spieler 1 / Spieler 1"', subs);
  doc.getElementById('idpWhoNameInput').value = 'Jonix';
  doc.querySelector('#idpWhoGrid .idp-whoBtn[data-slot="p1"]').click();
  await sleep(20);
  ok(G('whoAmI()') === 'p1' && G('state.players[0]') === 'Jonix', 'Name + Spieler übernommen', G('state.players'));
  ok(doc.getElementById('p1name').value === 'Jonix', 'Name steht auch im Kopf der Links-Liste');
  G("idpOpenWhoDialog()");
  ok(doc.getElementById('idpWhoNameRow').hidden === true, 'per Wechseln-Knopf geöffnet: kein Namensfeld');
  G("idpCancelWhoDialog()");

  // ---- Cockpit: Erste Schritte ----
  G("nav.showTab('cockpit')"); await sleep(30);
  let card = doc.getElementById('obCard');
  ok(card && !card.hidden, 'Erste-Schritte-Karte im Cockpit');
  ok(card && doc.getElementById('panel-cockpit').firstElementChild === card, 'Karte steht ganz oben');
  const stepTxt = () => [...doc.querySelectorAll('#obCard .ob-step')].map(li => li.className);
  ok(doc.querySelectorAll('#obCard .ob-step').length === 3, 'drei Schritte');
  ok(/is-next/.test(stepTxt()[0]) && !/is-done/.test(stepTxt()[0]), 'Schritt 1 ist der nächste');
  ok(card.textContent.includes(G('roomCode')), 'Schritt 3 zeigt den Raumcode');
  const pl = card.querySelector('.ob-step:nth-child(3) a.ob-partner');
  ok(pl && pl.getAttribute('href') === doc.getElementById('uiNavDiscord').getAttribute('href') && pl.getAttribute('target') === '_blank' && /noopener/.test(pl.getAttribute('rel') || ''),
    'Schritt 3: "Noch keinen Partner?" verlinkt die Discord-Einladung der Seitenleiste (extern)', pl && pl.outerHTML.slice(0, 160));
  ok(pl && pl.textContent === 'Noch keinen Partner? Im Discord einen finden' && pl.querySelector('svg.px-ic-discord'), 'Schritt 3: Text + Discord-Icon', pl && pl.textContent);
  ok(pl && !pl.hasAttribute('data-ob-act'), 'Partner-Link löst keine Erste-Schritte-Aktion aus');
  const b1 = card.querySelector('[data-ob-act="route"]');
  ok(b1 && b1.classList.contains('btn-primary') && /anlegen/.test(b1.textContent), 'Schritt 1: "… anlegen" als Hauptknopf', b1 && b1.textContent);
  ok(!/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{25A0}-\u{25FF}]/u.test(card.textContent), 'Karte ohne Emojis/Symbole');

  // Leerzustände mit nächster Aktion
  G("nav.showTab('links')"); await sleep(20);
  ok(!!doc.querySelector('#linksBody .uc-empty [data-ob-act="route"]'), 'Links leer: Knopf "Route anlegen"');
  G("nav.showTab('graveyard')"); await sleep(20);
  ok(!!doc.querySelector('#panel-graveyard .uc-empty [data-ob-act="go-links"]'), 'Friedhof leer: Knopf zu den Links');
  G("nav.showTab('briefing')"); await sleep(50);
  ok(!!doc.querySelector('#panel-briefing [data-ob-act="route"]'), 'Briefing ohne Links: Knopf "Route anlegen"');

  // Schritt 1 ausführen (aus dem Leerzustand der Links)
  G("nav.showTab('links')"); await sleep(20);
  doc.querySelector('#linksBody .uc-empty [data-ob-act="route"]').click();
  await sleep(30);
  ok(G('state.links.length') === 1 && !!G('state.links[0].route'), 'Route angelegt (Name aus der Routen-Datenbank)', G('state.links[0] && state.links[0].route'));
  ok(G("currentTabId") === 'links', 'bleibt auf den Links, Editor offen');
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(/is-done/.test(stepTxt()[0]) && /is-next/.test(stepTxt()[1]), 'Schritt 1 erledigt, Schritt 2 als nächster', stepTxt());
  // Schritt 2: Pokémon eintragen
  doc.querySelector('#obCard [data-ob-act="mon"]').click(); await sleep(20);
  ok(G("currentTabId") === 'links' && !!doc.querySelector('.lrow-editor'), 'Schritt 2 öffnet den Editor der Route');
  G("state.links[0].p1.dex = 1; state.links[0].p1.caught = true; renderAll();");
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(/is-done/.test(stepTxt()[1]), 'Schritt 2 erledigt', stepTxt());
  // Schritt 3: Code kopieren -> alles erledigt -> Karte weg
  doc.querySelector('#obCard [data-ob-act="copy"]').click(); await sleep(50);
  ok(window.__copied.includes(G('roomCode')), 'Raumcode kopiert');
  ok(doc.getElementById('obCard').hidden === true, 'alles erledigt: Karte verschwindet');
  ok([...doc.querySelectorAll('.jx-toast')].some(t => t.textContent.includes('Alles eingerichtet')), 'Meldung "Alles eingerichtet"');
  ok(window.localStorage.getItem('soullinkObRoom_' + G('roomCode')) === 'done', 'Raum als erledigt gemerkt');

  // ---- Hauptmenü aus dem Tracker: Rückweg ----
  const firstRoom = G('roomCode');
  doc.getElementById('mainMenuBtn').click();
  ok(shown(doc, 'startMenuScreen'), 'Hauptmenü aus dem Tracker');
  ok(doc.getElementById('startMenuTitle').textContent === 'HAUPTMENÜ', 'Titel: HAUPTMENÜ');
  ok(doc.getElementById('startResumeBtn').hidden === false && doc.getElementById('startResumeLabel').textContent.includes(firstRoom), '"Zurück zu Raum <Code>" sichtbar');
  ok(doc.activeElement && doc.activeElement.id === 'startResumeBtn', 'Fokus auf "Zurück zu Raum"');
  key(window, doc.activeElement, 'Escape');
  ok(!shown(doc, 'startMenuScreen') && G('roomCode') === firstRoom, 'Esc schließt das Hauptmenü, Raum bleibt');
  doc.getElementById('changeRoomBtn').click();
  ok(shown(doc, 'roomGate') && doc.getElementById('roomCodeInput').value === firstRoom, 'Raum wechseln: Code-Feld mit aktuellem Raum');
  doc.getElementById('roomGateBackBtn').click();
  ok(!shown(doc, 'roomGate') && !shown(doc, 'startMenuScreen') && G('roomCode') === firstRoom, 'Raum wechseln -> Zurück führt in den Tracker');

  // ---- Zweiter neuer Raum: Ausblenden + Einstellung ----
  doc.getElementById('mainMenuBtn').click();
  doc.getElementById('startNewBtn').click();
  ok(await waitFor(() => shown(doc, 'gameGate')), 'zweiter Raum: Editionswahl');
  doc.querySelector('#gameGateList .edition-item[data-game="frlg"]').click();
  doc.getElementById('genGateConfirmBtn').click(); await sleep(30);
  await waitFor(() => shown(doc, 'idp-whoGate'), 2500);
  doc.querySelector('#idpWhoGrid .idp-whoBtn[data-slot="p2"]').click();
  G("nav.showTab('cockpit')"); await sleep(30);
  card = doc.getElementById('obCard');
  ok(card && !card.hidden, 'neuer Raum: Karte wieder da');
  card.querySelector('[data-ob-act="hide"]').click(); await sleep(20);
  ok(card.hidden === true && window.localStorage.getItem('soullinkObHint') === '0', 'Ausblenden: Karte weg, pro Gerät gemerkt');
  ok([...doc.querySelectorAll('.jx-toast')].some(t => t.textContent.includes('Einstellungen > Anzeige')), 'Hinweis, wo man es wieder einschaltet');
  const tog = doc.getElementById('obHintToggle');
  ok(tog && tog.checked === false, 'Einstellung "Erste Schritte" aus');
  tog.checked = true; tog.dispatchEvent(new window.Event('change', { bubbles: true }));
  ok(card.hidden === false, 'Einstellung wieder an: Karte zurück');

  // ---- Nuzlocke: kein "Wer bist du?", Schritt 3 = Regeln ----
  doc.getElementById('mainMenuBtn').click();
  doc.getElementById('startNewNuzlockeBtn').click();
  ok(await waitFor(() => shown(doc, 'gameGate')), 'Nuzlocke: Editionswahl');
  doc.querySelector('#gameGateList .edition-item[data-game="frlg"]').click();
  doc.getElementById('genGateConfirmBtn').click(); await sleep(1200);
  ok(!shown(doc, 'idp-whoGate'), 'Nuzlocke: kein "Wer bist du?"');
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(!!doc.querySelector('#obCard [data-ob-act="rules"]') && !doc.querySelector('#obCard [data-ob-act="copy"]'), 'Nuzlocke: Schritt 3 = Regeln festlegen');
  ok(!doc.querySelector('#obCard .ob-partner'), 'Nuzlocke: kein Partner-Link');
  G("nav.showTab('rules')"); G("nav.showTab('cockpit')"); await sleep(30);
  ok(/is-done/.test(stepTxt()[2]), 'Regeln geöffnet: Schritt 3 erledigt', stepTxt());

  // ---- Bestehender Raum: nie eine Karte ----
  rooms.OLDROOM = { mode:'soullink', players:['A','B'], game:'frlg', generations:[1,2,3], tryCount:2, levelCapIndex:0, links:[{id:'x1', route:'Route 1', p1:{dex:16,caught:true,level:'5'}, p2:{dex:19,caught:true,level:'5'}}], deadLinks:[], team:[null,null,null,null,null,null], fights:null, cheats:[] };
  window.localStorage.setItem('soullinkWho_OLDROOM', 'p1'); window.localStorage.setItem('soullinkIdpAsked_OLDROOM', '1');
  G("roomCode = 'OLDROOM'; localStorage.setItem('soullink_room', 'OLDROOM');");
  await window.boot(); await sleep(50);
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(doc.getElementById('obCard').hidden === true && window.localStorage.getItem('soullinkObRoom_OLDROOM') === 'old', 'bestehender Raum: keine Erste-Schritte-Karte');

  // i18n der neuen Schlüssel
  const keys = G("Object.keys(I18N.de).filter(k=>/^(ob|cfg|startResume|startMenuTitleMain|uiGateBack|edCurrent|idpWho)/.test(k))");
  const missing = keys.filter(k => !G("I18N.en[" + JSON.stringify(k) + "]"));
  ok(keys.length > 20 && missing.length === 0, 'neue Texte auf Englisch vollständig', missing);

  const errs = errors.filter(e => !/Not implemented|scrollIntoView/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler (Durchlauf)', errs.slice(0, 3));
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}

try {
  // ============ 2) Ohne Sync-Dienst (Bibliothek nicht geladen) ============
  const { window, doc, errors } = makeDom({ withSupabase: false, preset: { soullink_lang: 'en' } });
  await sleep(50);
  doc.getElementById('bootScreen').click();
  ok(await waitFor(() => shown(doc, 'cfgGate')), 'kein Sync-Dienst: eigener Hinweis');
  const box = doc.getElementById('cfgGate');
  ok(box.textContent.includes('NO CONNECTION') && box.textContent.includes('Reload'), 'Hinweis in der gespeicherten Sprache (EN)', box.textContent.slice(0, 120));
  ok(!!box.querySelector('svg.px-ic-cloud-off') && !!doc.getElementById('cfgReloadBtn'), 'Pixel-Icon + Neu-laden-Knopf');
  ok(doc.activeElement && doc.activeElement.id === 'cfgReloadBtn', 'Fokus auf "Reload"');
  ok(!!doc.getElementById('roomCodeInput') && !shown(doc, 'langScreen') && !shown(doc, 'startMenuScreen'), 'Raum-Gate bleibt unangetastet, kein anderes Gate offen');
  window.__G("applyLanguage('de')");
  ok(doc.getElementById('cfgGate').textContent.includes('KEINE VERBINDUNG'), 'Sprachwechsel übersetzt den Hinweis');
  const errs = errors.filter(e => !/Not implemented|scrollIntoView/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler (ohne Sync)', errs.slice(0, 3));
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}
console.log(`onboarding: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
