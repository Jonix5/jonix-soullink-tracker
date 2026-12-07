// Feature-Test 08 "stream-alerts-overlay": Streaming-Tab freigeschaltet, Overlay-Fixes, Alerts/Momente/Cockpit-Bausteine.
// Aufruf: node tools/tests/stream-alerts-overlay.mjs [pfad/zur/soullink-tracker.html]
// jsdom wird aus tools/node_modules oder (Entwicklungs-Session) aus dem Harness-Ordner (SOULLINK_HARNESS) geladen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: stream-alerts-overlay test did not finish in 180s'); process.exit(2); }, 180000);
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); }
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');

const iso = (msAgo) => new Date(Date.now() - (msAgo || 0)).toISOString();
// Alter Raum ohne Feature-08-Felder (Feature 08 legt auch keine an), aber mit Events aus der Vergangenheit
const baseSample = () => ({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12', shiny: true, nick: 'Flatter' }, p2: { dex: 19, caught: true, level: '11', form: 'alola' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' }, death: { epitaph: 'Ruhe sanft' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: [],
  events: [
    { id: 'e1', ts: iso(60000), try: 2, type: 'encounter', by: 'p1', linkId: 'l3', route: 'Viridian Forest', side: 'p1', dex: 25 },
    { id: 'e2', ts: iso(50000), try: 2, type: 'catch', by: 'p1', linkId: 'l3', route: 'Viridian Forest', side: 'p1', dex: 25 },
    { id: 'e3', ts: iso(40000), try: 2, type: 'death', by: 'p2', linkId: 'd1', route: 'Route 22', dex: { p1: 21, p2: 29 }, death: { epitaph: 'Ruhe sanft' } },
    { id: 'e4', ts: iso(30000), try: 2, type: 'evolve', by: 'p1', linkId: 'l1', route: 'Route 1', side: 'p1', from: 16, to: 17 },
  ]
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Wartet, bis cond() etwas Wahres liefert (jsdom-Timer schwanken unter Last) – liefert den Wert oder null
async function waitFor(cond, timeout){ const end = Date.now() + (timeout || 3000); while(Date.now() < end){ const v = cond(); if(v) return v; await sleep(20); } return cond() || null; }
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

function makeDom(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  let stored = opts.noRoom ? null : JSON.parse(JSON.stringify(opts.sample || baseSample()));
  const io = { sent: [], writes: 0, tracks: 0, handlers: [] };
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      const audio = { oscStarted: 0 };
      window.AudioContext = function(){ return { state: 'running', resume(){}, createOscillator(){ return { connect(){}, start(){ audio.oscStarted++; }, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.__audio = audio;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => { throw new Error('window.confirm darf nicht benutzt werden'); };
      window.prompt = () => { throw new Error('window.prompt darf nicht benutzt werden'); };
      window.alert = () => { throw new Error('window.alert darf nicht benutzt werden'); };
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }) : ({ data: null, error: { code: 'PGRST116' } }) }; } }; },
        upsert: async (row) => { io.writes++; stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { io.writes++; stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'x' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      const channel = {
        on(type, filter, fn){ io.handlers.push({ type, filter, fn }); return this; },
        subscribe(cb){ if(cb && opts.subscribed !== false) setTimeout(() => cb('SUBSCRIBED'), 0); return this; },
        send: async (m) => { io.sent.push(m); return 'ok'; },
        track: async () => { io.tracks++; }, presenceState: () => ({})
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => channel, removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
      (opts.storage || []).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__t = { get state(){ return state; }, get rt(){ return rt; }, get s8A(){ return s8A; }, get currentTabId(){ return currentTabId; } };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  const broadcast = (payload) => { const h = io.handlers.find(x => x.type === 'broadcast'); if(h) h.fn({ payload: Object.assign({ from: 'otherclient' }, payload) }); };
  return { window, doc: window.document, errors, io, broadcast, store: { get: () => stored, set: v => { stored = v; } } };
}
// Streaming-Tab 2.0 (tools/tests/stream-tab.mjs): Bausteine im Reiter "Baukasten", Alerts im Reiter "Alerts".
const urlOf = (doc, el) => [...doc.querySelectorAll('#panel-streaming [data-st-copy]')].map(b => b.dataset.stCopy).find(v => v.includes('element=' + el)) || '';
const stPane = async (doc, id) => { doc.querySelector('#stTabs [data-st-pane="' + id + '"]').click(); await sleep(20); };

try {
  // ===================================================================================
  console.log('[A] Streaming-Tab (App)');
  {
    const { window, doc, errors, io } = makeDom({ who: 'p1' });
    await sleep(300);
    await window.boot(); await sleep(60);
    const frame = doc.getElementById('stPrevFrame');
    check('Vorschau-iframe lädt vor dem Öffnen des Tabs nicht', !frame.getAttribute('src'));
    check('Platzhalter "BALD VERFÜGBAR" entfernt', !doc.querySelector('#panel-streaming [data-i18n="streamingComingSoonBadge"]'));
    check('Alter Alerts-Block bleibt ausgehängt (Tab 2.0 hat einen eigenen Alerts-Reiter)', doc.getElementById('s8Extras').hidden && !doc.getElementById('panel-streaming').contains(doc.getElementById('s8Extras')) && !!doc.querySelector('#stTabs [data-st-pane="alerts"]'));
    doc.querySelector('.tab[data-tab="streaming"]').click(); await sleep(30);
    check('Tab aktiv', window.__t.currentTabId === 'streaming');
    check('Vorschau-iframe lädt bei aktivem Tab', (frame.getAttribute('src') || '').includes('overlay=1'), frame.getAttribute('src'));
    await stPane(doc, 'kit');
    check('Baukasten: moments/cockpit (Overlay 2.0: hud) mit URL', urlOf(doc, 'moments') && (urlOf(doc, 'cockpit') || urlOf(doc, 'hud')));
    await stPane(doc, 'alerts');
    const aUrl = urlOf(doc, 'alerts');
    check('Alerts-URL: sound=1, dur=6, lang=de', /sound=1/.test(aUrl) && /dur=6/.test(aUrl) && /lang=de/.test(aUrl), aUrl);
    check('Alerts-URL-Feld im Alerts-Reiter', doc.querySelector('#stAlertSource .st-url').value.includes('element=alerts'));
    doc.querySelector('#stAlDurSeg [data-st-dur="10"]').click(); await sleep(5);
    check('Dauer 10 s -> dur=10', urlOf(doc, 'alerts').includes('dur=10') && doc.querySelector('#stAlDurSeg [data-st-dur="10"]').classList.contains('st-on'));
    const snd = doc.getElementById('stAlSound'); snd.checked = false; snd.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(5);
    check('Sound aus -> kein sound=1', !doc.querySelector('#stAlertSource .st-url').value.includes('sound=1') && !urlOf(doc, 'alerts').includes('sound=1'));
    doc.querySelector('#stAlTypes [data-st-altype="small"]').click(); await sleep(5);
    check('Typ abgewählt -> types=... ohne small', /types=death%2Ccatch%2Ccap%2Cshiny%2Cevolve%2Cattempt/.test(urlOf(doc, 'alerts')), urlOf(doc, 'alerts'));
    check('Einstellungen lokal gespeichert', window.localStorage.getItem('soullinkS8AlertDur') === '10' && window.localStorage.getItem('soullinkS8AlertSound') === '0');
    // Test-Buttons -> rt.send('alertTest', {alert})
    check('Live-Kanal verbunden (Stub)', window.__t.rt.status === 'SUBSCRIBED');
    const before = io.sent.length;
    doc.querySelector('#stAlTests [data-st-test="death"]').click();
    doc.querySelector('#stAlTests [data-st-test="catch"]').click();   // < 1 s später: gedrosselt
    const msgs = io.sent.slice(before).filter(m => m.payload && m.payload.type === 'alertTest');
    check('Test-Button sendet alertTest {alert:"death"}', msgs.length === 1 && msgs[0].payload.alert === 'death', msgs.map(m => m.payload));
    check('Toast "gesendet"', [...doc.querySelectorAll('.jx-toast')].some(t => t.textContent.includes('Test-Alert')));
    await sleep(1050);
    doc.querySelector('#stAlTests [data-st-test="cap"]').click();
    check('nach 1 s wieder erlaubt', io.sent.filter(m => m.payload && m.payload.type === 'alertTest').length === 2);
    const pf = doc.getElementById('stAlPrevFrame');
    check('Alerts-Vorschau lädt (ohne Sound)', (pf.getAttribute('src') || '').includes('element=alerts') && !(pf.getAttribute('src') || '').includes('sound=1'));
    // Sprachwechsel
    window.applyLanguage('en'); await sleep(20);
    check('Sprachwechsel: Alerts-Titel englisch', doc.querySelector('#panel-streaming [data-i18n="stAlTitle"]').textContent === 'ALERTS' && doc.querySelector('#stTabs [data-st-pane="kit"]').textContent === 'Building blocks');
    check('Sprachwechsel: URLs mit lang=en', urlOf(doc, 'alerts').includes('lang=en') && doc.querySelector('#stAlertSource .st-url').value.includes('lang=en'));
    check('Sprachwechsel: Test-Button englisch', doc.querySelector('#stAlTests [data-st-test="death"]').textContent === 'Test: Death');
    // Tab verlassen -> Vorschauen entladen
    await stPane(doc, 'layout');
    check('Alerts-Reiter verlassen: Alerts-Vorschau entladen', pf.getAttribute('src') === 'about:blank');
    doc.querySelector('.tab[data-tab="links"]').click(); await sleep(20);
    check('Tab verlassen: Layout-Vorschau entladen', frame.getAttribute('src') === 'about:blank', frame.getAttribute('src'));
    doc.querySelector('.tab[data-tab="streaming"]').click(); await sleep(20);
    check('Zurück im Tab: Vorschau lädt wieder', (frame.getAttribute('src') || '').includes('overlay=1'));
    for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await sleep(5); }
    check('App: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[B] Alerts-Baustein: erster Load still, neue Events -> Alerts (über rt "saved")');
  {
    const ctx = makeDom({ query: '?overlay=1&room=TESTROOM&element=alerts&dur=5&sound=1&lang=de' });
    const { window, doc, errors, io, broadcast, store } = ctx;
    await sleep(600);
    const root = doc.getElementById('overlayRoot');
    check('Stage vorhanden, Root transparent-Klasse', !!root.querySelector('.s8-stage') && root.classList.contains('s8-alerts-root'));
    check('erster Load spielt nichts (trotz alter Events)', doc.querySelectorAll('.s8-alert').length === 0);
    check('kein Hinweis bei vorhandenem Raum', !root.querySelector('.s8-ovl-hint'));
    // Tod einfügen (Partner speichert) -> Broadcast "saved" -> loadState -> Alert
    const st = store.get();
    const l3 = st.links.splice(2, 1)[0]; l3.death = { at: iso(), by: 'p2', cause: 'crit', epitaph: 'Für immer im Vertania-Wald' };
    st.deadLinks.push(l3); st.team = ['l1', null, null, null, null, null];
    st.events.push({ id: 'n1', ts: iso(), try: 2, type: 'death', by: 'p2', linkId: 'l3', route: 'Viridian Forest', dex: { p1: 25, p2: 4 }, death: l3.death });
    st.events.push({ id: 'n0', ts: iso(2 * 3600 * 1000), try: 2, type: 'catch', by: 'p2', linkId: 'l1', side: 'p2', dex: 19 });   // zu alt
    store.set(st);
    broadcast({ type: 'saved', rev: 5 }); await sleep(120);
    const a = doc.querySelector('.s8-alert');
    check('death-Event erzeugt Alert-Element', a && a.classList.contains('s8-alert-death'), a && a.className);
    check('nur ein Alert gleichzeitig', doc.querySelectorAll('.s8-alert').length === 1);
    check('Kino-Moment: Balken oben/unten, abgedunkelt, Karte mittig', a && a.querySelectorAll('.ov2-lb').length === 2 && !!a.querySelector('.ov2-al-dim') && !!a.querySelector('.ov2-death-card'));
    const dimg = a ? a.querySelectorAll('.ov2-alspr img') : [];
    check('beide Sprites (25 & 4, werden grau)', dimg.length === 2 && /\/25\.png$/.test(dimg[0].getAttribute('src')) && /\/4\.png$/.test(dimg[1].getAttribute('src')) && a.querySelectorAll('.ov2-fade-gray').length === 2);
    check('Titel: beide Pokémon', a && a.querySelector('.ov2-al-title').textContent === 'Pikachu & Glumanda', a && a.querySelector('.ov2-al-title').textContent);
    check('Ursache angezeigt, altes Epitaph nicht mehr', a && a.textContent.includes('Volltreffer') && !a.textContent.includes('Vertania-Wald'));
    check('Route angezeigt', a && a.textContent.includes('Viridian Forest'));
    check('Sound mit sound=1 gespielt (Oszillatoren)', window.__audio.oscStarted > 0, window.__audio.oscStarted);
    // Queue: zwei neue Events während der Tod läuft
    const st2 = store.get();
    st2.events.push({ id: 'n2', ts: iso(), try: 2, type: 'catch', by: 'p1', linkId: 'l2', route: 'Route 2', side: 'p2', dex: 13 });
    st2.events.push({ id: 'n3', ts: iso(), try: 2, type: 'cap', by: 'p1', index: 4, fight: 'x', dir: 1 });
    st2.events.push({ id: 'n4', ts: iso(), try: 2, type: 'cap', by: 'p1', index: 3, fight: 'x', dir: -1 });   // rückwärts: kein Alert
    store.set(st2);
    broadcast({ type: 'saved', rev: 6 }); await sleep(100);
    check('Queue: 2 Alerts warten (Cap rückwärts ignoriert)', window.__t.s8A.queue.length === 2, window.__t.s8A.queue.map(e => e.type));
    const b = await waitFor(() => doc.querySelector('.s8-alert-catch'), 6000);
    check('danach Fang-Alert', !!b && doc.querySelectorAll('.s8-alert').length === 1);
    const bc = b && b.querySelector('.ov2-catch-card');
    check('Fang: Karte über dem Spiel von Maze (rechts)', bc && parseInt(bc.style.left, 10) >= 1176, bc && bc.style.left);
    check('Fang: "Neuer Fang", Hornliu, Maze', b && b.querySelector('.ov2-kicker').textContent.includes('Neuer Fang') && b.querySelector('.ov2-al-title').textContent === 'Hornliu' && b.textContent.includes('Maze'), b && b.textContent);
    const c = await waitFor(() => doc.querySelector('.s8-alert-cap'), 6000);
    check('danach Orden-Alert', c && c.classList.contains('s8-alert-cap'), c && c.className);
    check('Orden: besiegter Kampf = fights[index-1] (Misty -> Quellorden)', c && c.querySelector('.ov2-al-title').textContent === 'Quellorden' && c.querySelector('.ov2-kicker').textContent.includes('Orden erhalten') && c.textContent.includes('Misty'), c && c.textContent);
    check('Orden: neuer Level-Cap angezeigt', c && /neuer Cap Lv \d+/.test(c.textContent), c && c.textContent);
    check('zu altes Event (2 h) nicht abgespielt', !window.__t.s8A.queue.some(e => e.id === 'n0'));
    check('Overlay rein lesend: kein Save', io.writes === 0, io.writes);
    check('Overlay: kein Presence-Track', io.tracks === 0, io.tracks);
    check('Alerts: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[B2] Review-Fixes: Anstupsen stumm, Fang-Entprellung, Cap ohne fights[index-1]');
  {
    const ctx = makeDom({ query: '?overlay=1&room=TESTROOM&element=alerts&dur=5&sound=1&lang=de' });
    const { window, doc, errors, broadcast, store } = ctx;
    await sleep(600);
    const css = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n');
    check('CSS: App-Toasts im Overlay ausgeblendet', /html\.ovl-active #jxToastWrap\{ display:none !important; \}/.test(css));
    // Anstupsen vom Partner: im Overlay weder Ton noch Toast
    window.__audio.oscStarted = 0;
    broadcast({ type: 'buzz', slot: 'p2' }); await sleep(150);
    check('buzz: kein Ton im Overlay', window.__audio.oscStarted === 0, window.__audio.oscStarted);
    check('buzz: kein Toast im Overlay', doc.querySelectorAll('.jx-toast').length === 0, doc.querySelectorAll('.jx-toast').length);
    broadcast({ type: 'editing', linkId: 'l1', side: 'p1', slot: 'p2' }); await sleep(20);
    check('editing: keine Markierung im Overlay', !doc.querySelector('.idp-editTag'));
    window.eval('playBeep(440, .1); if(typeof sfx!=="undefined") sfx.play("notify");'); await sleep(20);
    check('fremde Töne (playBeep/sfx.play) im Overlay gesperrt', window.__audio.oscStarted === 0, window.__audio.oscStarted);
    window.eval('s8Sound("notify")'); await sleep(260);
    check('eigener Alert-Ton (s8Sound) kommt durch', window.__audio.oscStarted > 0, window.__audio.oscStarted);
    // Fang-Entprellung: death läuft, catch (Queue) -> uncatch (Storno) -> catch (wieder in Queue) -> uncatch+catch im selben Schub
    const push = async (evs, rev) => { const st = store.get(); evs.forEach(e => st.events.push(Object.assign({ ts: iso(), try: 2 }, e))); store.set(st); broadcast({ type: 'saved', rev }); await sleep(100); };
    const catches = () => window.__t.s8A.queue.filter(e => e.type === 'catch').length + (window.__t.s8A.cur && window.__t.s8A.cur.ev.type === 'catch' ? 1 : 0);
    await push([{ id: 'm1', type: 'death', by: 'p2', linkId: 'd1', route: 'Route 22', dex: { p1: 21, p2: 29 } }], 10);
    check('death läuft', !!doc.querySelector('.s8-alert-death'));
    await push([{ id: 'm2', type: 'catch', by: 'p2', linkId: 'l2', route: 'Route 2', side: 'p2', dex: 13 }], 11);
    check('catch wartet in der Queue', catches() === 1);
    await push([{ id: 'm3', type: 'uncatch', by: 'p2', linkId: 'l2', route: 'Route 2', side: 'p2', dex: 13 }], 12);
    check('uncatch storniert wartenden Fang', catches() === 0, window.__t.s8A.queue.map(e => e.type));
    await push([{ id: 'm4', type: 'catch', by: 'p2', linkId: 'l2', route: 'Route 2', side: 'p2', dex: 13 }], 13);
    check('echter Fang nach Storno wieder eingereiht', catches() === 1);
    await push([{ id: 'm5', type: 'uncatch', by: 'p2', linkId: 'l2', side: 'p2', dex: 13 }, { id: 'm6', type: 'catch', by: 'p2', linkId: 'l2', side: 'p2', dex: 13 }], 14);
    check('ab-/wieder-anhaken: nur EIN Fang-Alert', catches() === 1, window.__t.s8A.queue.map(e => e.id));
    await push([{ id: 'm7', type: 'catch', by: 'p1', linkId: 'l1', side: 'p1', dex: 16 }, { id: 'm8', type: 'uncatch', by: 'p1', linkId: 'l1', side: 'p1', dex: 16 }], 15);
    check('catch+uncatch im selben Schub: kein Alert', !window.__t.s8A.queue.some(e => e.id === 'm7'));
    await push([{ id: 'm9', type: 'catch', by: 'p1', linkId: 'l2', side: 'p1', dex: 10 }], 16);
    check('andere Seite desselben Links wird nicht entprellt', window.__t.s8A.queue.some(e => e.id === 'm9'));
    // Wartender Fang doppelt (Poll + Merge liefern zweites catch mit neuer ID) -> übersprungen
    check('Duplikat direkt verworfen', window.s8AlertsEnqueue({ id: 'm10', ts: iso(), type: 'catch', linkId: 'l2', side: 'p2', dex: 13 }) === false);
    // Cap-Alert ohne fights[index-1]: nicht den NÄCHSTEN Kampf (ev.fight) als "besiegt" zeigen
    const capNode = window.s8BuildAlert({ id: 'c1', type: 'cap', index: 999, fight: 'Nächster Gegner', dir: 1 }, { timers: [], intervals: [] });
    check('Cap ohne fights[index-1]: kein Gegnername', capNode && !capNode.textContent.includes('Nächster Gegner') && capNode.textContent.includes('Level-Cap erhöht'), capNode && capNode.textContent);
    const line = window.s8EventLine({ id: 'c2', type: 'cap', index: 999, fight: 'Nächster Gegner', dir: 1 });
    // Seit Feature 05 liefert eventText() die Ticker-Zeile ("Neuer Level-Cap: <nächster Kampf>"). Das ist korrekt,
    // solange der nächste Gegner nicht als BESIEGT dargestellt wird – genau das prüft der Test.
    const lineText = typeof line === 'string' ? line : JSON.stringify(line);
    check('Ticker: Cap ohne fights[index-1] -> nächster Gegner nicht als besiegt', !(lineText.includes('Nächster Gegner') && /besiegt|geschafft|defeated|beaten|ORDEN/i.test(lineText)), line);
    check('Review-Fixes: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[C] Test-Nachrichten (rtMessage alertTest) mit Beispiel-Sprites aus dem Raum');
  {
    const { window, doc, errors, broadcast } = makeDom({ query: '?overlay=1&room=TESTROOM&element=alerts&dur=3&types=death&lang=en' });
    await sleep(600);
    broadcast({ type: 'alertTest', alert: 'shiny' }); await sleep(30);
    const a = doc.querySelector('.s8-alert');
    check('Test trotz types=death abgespielt (Test umgeht Filter)', a && a.classList.contains('s8-alert-shiny') && a.classList.contains('s8-is-test'), a && a.className);
    check('Shiny-Test: Beispiel-Sprite aus dem Team (shiny/16), Gold-Karte', a && a.querySelector('.ov2-shiny-card') && /shiny\/16\.png$/.test(a.querySelector('.ov2-shiny-card img').getAttribute('src')), a && a.querySelector('img') && a.querySelector('img').getAttribute('src'));
    check('TEST-Marke sichtbar', a && a.querySelector('.s8-test-tag'));
    broadcast({ type: 'alertTest', alert: 'evolve' }); await sleep(20);
    check('Test-Flut gedrosselt (< 800 ms)', window.__t.s8A.queue.length === 0);
    await sleep(850);
    broadcast({ type: 'alertTest', alert: 'evolve' }); await sleep(20);
    check('zweiter Test landet in der Queue', window.__t.s8A.queue.length === 1 && window.__t.s8A.queue[0].type === 'evolve');
    broadcast({ type: 'alertTest', alert: 'bogus' }); await sleep(900);
    broadcast({ type: 'alertTest', alert: 'bogus' }); await sleep(20);
    check('unbekannter Test-Typ ignoriert', window.__t.s8A.queue.length === 1);
    const e = await waitFor(() => doc.querySelector('.s8-alert-evolve'), 6000);
    check('Entwicklung: 16 -> 17 (Silhouetten)', e && /\/16\.png$/.test(e.querySelector('.ov2-evo-from img').getAttribute('src')) && /\/17\.png$/.test(e.querySelector('.ov2-evo-to img').getAttribute('src')) && e.querySelector('.ov2-evo-stage').classList.contains('ov2-evo-run'));
    const first = e && e.querySelector('.ov2-evo-text').textContent;
    check('Entwicklung: englischer Text mit Spitzname', first && first.startsWith('What? Flatter'), first);
    const done = await waitFor(() => e && e.querySelector('.ov2-evo-stage').classList.contains('ov2-evo-done') && e.querySelector('.ov2-evo-text').textContent.includes('Pidgeotto'), 4000);
    check('Entwicklung: Reveal', !!done, e && e.querySelector('.ov2-evo-text').textContent);
    // echtes Event mit types=death-Filter: Fang wird nicht gezeigt
    window.__t.s8A.queue.length = 0;
    const ok = window.s8AlertsEnqueue({ id: 'z', ts: new Date().toISOString(), type: 'catch', side: 'p1', dex: 16, linkId: 'l1' });
    check('types=death filtert echte Fang-Events', ok === false);
    check('Test-Alerts: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  // ===================================================================================
  console.log('[D] Nuzlocke-Overlay ohne P2-Teile, übersetzte Platzhalter');
  {
    const nz = { mode: 'nuzlocke', players: ['', ''], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
      links: [ { id: 'n1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: null, caught: false, level: '' } },
               { id: 'n2', route: 'Route 2', p1: { dex: 19, caught: true, level: '4' }, p2: { dex: null, caught: false, level: '' } } ],
      deadLinks: [], team: ['n1', 'n2', null, null, null, null], fights: null, cheats: [] };
    // Overlay 2.0: alte Layouts werden gemappt (fullscreen* -> duo -> im Nuzlocke solo, compact/bar/sidebar -> bar)
    for (const lay of ['fullscreen', 'fullscreen2', 'bar', 'sidebar', 'compact']) {
      const { doc, errors } = makeDom({ sample: nz, query: '?overlay=1&room=TESTROOM&layout=' + lay + '&lang=de' });
      await sleep(500);
      const root = doc.getElementById('overlayRoot');
      check(lay + ': keine Kette, kein Partner', root.querySelectorAll('.ov2-chain').length === 0 && root.querySelectorAll('.ov2-partner').length === 0);
      check(lay + ': Root markiert s8-nz', root.classList.contains('s8-nz'));
      check(lay + ': keine Spieler-2-Teile', !root.querySelector('.ov2-pc2') && !root.querySelector('.ov2-f2'));
      if (/fullscreen/.test(lay)) {
        check(lay + ': Nuzlocke -> Solo-Layout', root.getAttribute('data-ov2-layout') === 'solo');
        check(lay + ': Name P1 = "Spieler 1" (t(player1Default))', root.querySelector('.ov2-pname').textContent === 'Spieler 1', root.querySelector('.ov2-pname').textContent);
      } else {
        check(lay + ': Leiste mit Team (6 Zellen) und NUZLOCKE', root.getAttribute('data-ov2-layout') === 'bar' && root.querySelectorAll('.ov2-lcell').length === 6 && root.querySelector('.ov2-mode').textContent === 'NUZLOCKE');
      }
      check(lay + ': keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
      doc.defaultView.close();
    }
    const en = makeDom({ sample: nz, query: '?overlay=1&room=TESTROOM&layout=fullscreen&lang=en' });
    await sleep(500);
    check('lang=en: Platzhalter "Player 1"', en.doc.querySelector('.ov2-pname').textContent === 'Player 1');
    const p2 = makeDom({ sample: nz, query: '?overlay=1&room=TESTROOM&element=team&player=2' });
    await sleep(500);
    check('Nuzlocke element=team&player=2 -> Hinweis', (p2.doc.querySelector('.s8-ovl-hint')?.textContent || '').includes('keinen Spieler 2'));
    const bar = makeDom({ sample: nz, query: '?overlay=1&room=TESTROOM&element=cockpit' });
    await sleep(500);
    check('Nuzlocke element=cockpit -> HUD, keine Fehler', !!bar.doc.querySelector('.ov2-hud') && bar.errors.length === 0);
  }

  // ===================================================================================
  console.log('[E] Soullink-Overlay: Formen/Shiny, Spitznamen, Escaping, Layout-CSS');
  {
    const s = baseSample(); s.profiles = { p1: { avatar: 25 }, p2: { avatar: 0 } }; s.players = ['<b>Jonix</b>', 'Maze'];
    const { window, doc, errors } = makeDom({ sample: s, query: '?overlay=1&room=TESTROOM&layout=fullscreen' });
    await sleep(500);
    const root = doc.getElementById('overlayRoot');
    check('Marke SOULLINK', root.querySelector('.ov2-mode').textContent === 'SOULLINK');
    const p1 = root.querySelector('.ov2-panel[data-k="name1"] .ov2-pname');
    check('Spielername escaped (kein <b>)', p1.textContent.includes('<b>Jonix</b>') && !p1.querySelector('b'));
    check('keine Avatare mehr am Namen (alte state.profiles ignoriert)', !root.querySelector('.ov2-np img'));
    const rows = root.querySelectorAll('.ov2-lrow');
    const b1 = rows[0].querySelectorAll('.ov2-spr img');
    check('Shiny-Sprite (shiny/16) in der Links-Säule', b1[0] && /shiny\/16\.png$/.test(b1[0].getAttribute('src')), b1[0] && b1[0].getAttribute('src'));
    check('Form-Sprite Alola-Rattfratz (10091)', b1[1] && /\/10091\.png$/.test(b1[1].getAttribute('src')), b1[1] && b1[1].getAttribute('src'));
    check('Kette zwischen den Links (Soullink)', rows[0].querySelectorAll('.ov2-chain').length === 1);
    const sb = makeDom({ sample: s, query: '?overlay=1&room=TESTROOM&layout=sidebar' });
    await sleep(500);
    const nameEl = sb.doc.querySelector('.ov2-lcell .ov2-nick');
    check('Spitzname im Overlay (Flatter)', nameEl && nameEl.textContent.includes('Flatter'), nameEl && nameEl.textContent);
    check('sidebar -> Leiste unten, darüber transparent', [...sb.doc.querySelectorAll('.ov2-panel')].every(p => parseInt(p.style.top, 10) >= 876) && !sb.doc.querySelector('.ov2-backdrop'));
    const un = makeDom({ sample: s, query: '?overlay=1&room=TESTROOM&layout=quatsch' });
    await sleep(500);
    check('unbekanntes layout= -> Duo', un.doc.getElementById('overlayRoot').getAttribute('data-ov2-layout') === 'duo' && !!un.doc.querySelector('.ov2-backdrop'));
    check('Formen/Avatare: keine JS-Fehler', errors.length === 0 && sb.errors.length === 0 && un.errors.length === 0, errors.concat(sb.errors, un.errors).slice(0, 3));
  }

  // ===================================================================================
  console.log('[F] Hinweise statt leerer Anzeige');
  {
    const a = makeDom({ query: '?overlay=1&room=TESTROOM&element=quatsch' });
    await sleep(500);
    const h = a.doc.querySelector('.s8-ovl-hint');
    check('unbekanntes element= -> sichtbarer Hinweis', h && h.textContent.includes('Unbekannter Baustein') && h.textContent.includes('alerts'), h && h.textContent);
    check('Root blendet Rest aus', a.doc.getElementById('overlayRoot').classList.contains('s8-has-hint'));
    const b = makeDom({ noRoom: true, query: '?overlay=1&room=NOPE42&layout=fullscreen' });
    await sleep(500);
    check('nicht existierender Raum -> Hinweis mit Code', (b.doc.querySelector('.s8-ovl-hint')?.textContent || '').includes('NOPE42'));
    check('nicht existierender Raum: keine erfundene Anzeige', !b.doc.querySelector('.ov2-panel'));
    const b2 = makeDom({ noRoom: true, query: '?overlay=1&room=NOPE42&element=alerts&lang=en' });
    await sleep(500);
    check('Alerts + fehlender Raum -> englischer Hinweis, Stage bleibt', (b2.doc.querySelector('.s8-ovl-hint')?.textContent || '').includes('not found') && !!b2.doc.querySelector('.s8-stage'));
    const c = makeDom({ query: '?overlay=1&element=alerts' });
    await sleep(400);
    check('ohne room= -> übersetzter Hinweis', (c.doc.querySelector('.s8-ovl-hint')?.textContent || '').includes('Kein Raum'));
    check('Hinweise: keine JS-Fehler', [a, b, b2, c].every(x => x.errors.length === 0), [a, b, b2, c].map(x => x.errors.slice(0, 1)));
  }

  // ===================================================================================
  console.log('[G] Momente-Ticker & Run-Cockpit');
  {
    const m = makeDom({ query: '?overlay=1&room=TESTROOM&element=moments' });
    await sleep(500);
    const items = [...m.doc.querySelectorAll('.ov2-ticker .ov2-ev')];
    check('Momente: letzte 3, Encounter ausgelassen, neueste zuerst', items.length === 3 && !!items[0].querySelector('svg.px-ic-evolve') && !!items[1].querySelector('.ov2-evdeath') && !!items[2].querySelector('.px-ic-pokeball'), items.map(i => i.textContent));
    check('Tod-Zeile mit Route', items[1] && items[1].textContent.includes('Route 22'));
    check('Momente laufen nicht dauernd durch (statisch, weicher Rand)', !m.doc.querySelector('.s8-tk-track'));
    const first = m.doc.querySelector('.ov2-ticker');
    m.window.renderOverlay(); await sleep(5);
    check('unveränderter Stand: Knoten bleiben', m.doc.querySelector('.ov2-ticker') === first);
    const e = makeDom({ sample: Object.assign(baseSample(), { events: [] }), query: '?overlay=1&room=TESTROOM&element=moments&lang=en' });
    await sleep(500);
    check('leerer Run: Hinweiszeile (en)', (e.doc.querySelector('.ov2-empty-ev')?.textContent || '').includes('No moments'));
    const k = makeDom({ query: '?overlay=1&room=TESTROOM&element=cockpit' });
    await sleep(500);
    const hud = k.doc.querySelector('.ov2-hud');
    check('alter Baustein cockpit -> HUD', !!hud);
    check('HUD: Versuch #2, 1 Tod', hud && hud.textContent.includes('#2') && hud.querySelector('[data-ov2-deaths]').textContent === '1');
    check('Momente/HUD: keine JS-Fehler', m.errors.length === 0 && e.errors.length === 0 && k.errors.length === 0, m.errors.concat(e.errors, k.errors).slice(0, 3));
  }

  // ===================================================================================
  console.log('[H] Nuzlocke-App: Bausteine ohne Spieler 2');
  {
    const nz = baseSample(); nz.mode = 'nuzlocke';
    const { window, doc, errors } = makeDom({ sample: nz });
    await sleep(300);
    await window.boot(); await sleep(50);
    doc.querySelector('.tab[data-tab="streaming"]').click(); await sleep(20);
    await stPane(doc, 'kit');
    const urls = [...doc.querySelectorAll('#panel-streaming [data-st-copy]')].map(b => b.dataset.stCopy);
    check('keine player=2-Bausteine', urls.length > 0 && !urls.some(u => /player=2/.test(u)) && !doc.querySelector('#stEls [data-st-elopt$="|2"]'), urls);
    check('neue Bausteine vorhanden', urls.some(u => u.includes('element=moments')) && urls.some(u => u.includes('element=cockpit') || u.includes('element=hud')));
    await stPane(doc, 'alerts');
    check('Alerts-Quelle vorhanden', urlOf(doc, 'alerts').includes('element=alerts'));
    check('Nuzlocke-App: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
  }
} catch (e) { fail++; console.log('  FAIL runtime: ' + (e.stack || e)); }

console.log('\nSTREAM-ALERTS-OVERLAY: ' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('STREAM-ALERTS-OVERLAY FAILED'); process.exit(1); }
console.log('STREAM-ALERTS-OVERLAY OK'); process.exit(0);
