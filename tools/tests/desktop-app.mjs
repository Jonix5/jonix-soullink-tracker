// Feature-Test 23 "desktop-app": Tracker-Integration der Windows-App (window.jonixDesktop).
// Aufruf: node tools/tests/desktop-app.mjs soullink-tracker.html   (braucht jsdom aus tools/node_modules bzw. dem Harness)
// Die App selbst (Electron, Server, Relais) testet "npm run smoke" im Ordner desktop/.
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
const html = fs.readFileSync(file, 'utf8');
let failed = 0, passed = 0;
function ok(cond, label){ if(cond){ passed++; } else { failed++; console.log('  FAIL: '+label); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SAMPLE = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
  links: [ { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 19, caught: true, level: '5' } } ],
  deadLinks: [], team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: []
};

// Stub der Preload-Brücke: zeichnet Aufrufe auf und erlaubt, Hotkeys/Hinweise/Updates auszulösen.
function makeDesktopStub(extraInfo, showItemResult){
  const calls = [];
  const cbs = { hotkey: [], notice: [], update: [] };
  let settings = { port: 7788, closeToTray: false, startWithWindows: false, hotkeys: { toggle: 'Ctrl+Alt+S', newRoute: 'Ctrl+Alt+N' } };
  let hk = { toggle: { accel: 'Ctrl+Alt+S', ok: true }, newRoute: { accel: 'Ctrl+Alt+N', ok: false, error: 'conflict' } };
  const result = () => ({ settings: JSON.parse(JSON.stringify(settings)), hotkeyStatus: hk, info: Object.assign({ loginItemSupported: true, hasLua: true }, extraInfo || {}), needsRestart: false });
  const stub = {
    version: '2.0.0', platform: 'win32', overlayBase: 'http://127.0.0.1:7788', port: 7788, isPackaged: true,
    onHotkey: cb => { cbs.hotkey.push(cb); return () => {}; },
    onNotice: cb => { cbs.notice.push(cb); calls.push(['pullNotices']); setTimeout(() => cb({ code: 'relay-busy', kind: 'danger', de: 'Port 7777 belegt (DE)', en: 'Port 7777 in use (EN)', ms: 3000 }), 0); return () => {}; },
    onUpdate: cb => { cbs.update.push(cb); return () => {}; },
    getSettings: async () => { calls.push(['getSettings']); return result(); },
    setSettings: async p => {
      calls.push(['setSettings', p]);
      if (p.hotkeys) { settings.hotkeys = Object.assign({}, settings.hotkeys, p.hotkeys); for (const k of Object.keys(p.hotkeys)) hk[k] = { accel: p.hotkeys[k], ok: true }; }
      for (const k of ['closeToTray', 'startWithWindows', 'port']) if (k in p) settings[k] = p[k];
      return result();
    },
    suspendHotkeys: async on => { calls.push(['suspendHotkeys', on]); return {}; },
    setContext: async c => { calls.push(['setContext', c]); return true; },
    copyText: async t => { calls.push(['copyText', t]); return true; },
    openExternal: async u => { calls.push(['openExternal', u]); return true; },
    showItem: async w => { calls.push(['showItem', w]); return showItemResult === undefined ? true : showItemResult; },
    luaPath: async () => 'C:/x.lua',
    relayStatus: async () => ({ running: false, port: 7777, error: 'busy', message: '' }),
    updateStatus: async () => ({ state: 'disabled', reason: 'placeholder' }),
    installUpdate: async () => { calls.push(['installUpdate']); return true; },
    restart: async () => { calls.push(['restart']); return true; }
  };
  return { stub, calls, cbs };
}

async function run(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://127.0.0.1:7788/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {}; window.HTMLElement.prototype.scrollIntoView = function(){};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = JSON.parse(JSON.stringify(SAMPLE));
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => ({ data: [{id:'TESTROOM'}], error: null }) }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      if (opts.desktop) window.jonixDesktop = opts.desktop;
    }
  });
  const { window } = dom;
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, t, applyLanguage };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (opts.boot !== false && typeof window.boot === 'function') { try{ await window.boot(); }catch(e){ errors.push('boot: '+(e.stack||e)); } }
  await sleep(80);
  return { window, errors, api: window.__t };
}

// ---------- A: Browser (ohne window.jonixDesktop) – nichts ändert sich ----------
{
  console.log('A: Browser ohne Desktop-Brücke');
  const { window, errors } = await run({});
  const d = window.document;
  ok(!d.body.classList.contains('is-desktop'), 'kein body.is-desktop im Browser');
  ok(!!d.getElementById('jdSettings'), 'Desktop-Block existiert im DOM');
  ok(window.getComputedStyle(d.getElementById('jdSettings')).display === 'none', 'Desktop-Block im Browser ausgeblendet');
  ok(window.jd && window.jd.api === null, 'jd.api bleibt null');
  ok(errors.length === 0, 'keine JS-Fehler (A): ' + errors.slice(0, 3).join(' | '));
}

// ---------- B: Desktop-App ----------
{
  console.log('B: Desktop-App mit Brücke');
  const { stub, calls, cbs } = makeDesktopStub();
  const { window, errors, api } = await run({ desktop: stub });
  const d = window.document;
  await sleep(50);
  ok(d.body.classList.contains('is-desktop'), 'body.is-desktop gesetzt');
  ok(window.getComputedStyle(d.getElementById('jdSettings')).display !== 'none', 'Desktop-Block sichtbar');
  ok(d.getElementById('jdVersion').textContent === '2.0.0', 'Version angezeigt');
  ok(d.getElementById('jdOverlayBase').textContent === 'http://127.0.0.1:7788', 'Overlay-Server-Adresse angezeigt');
  ok(d.querySelectorAll('#jdHotkeys .jd-row').length === 3, '3 Tastenkürzel-Zeilen (Fenster, Neue Route, Run-Timer; keine Befehlspalette mehr)');
  ok(d.querySelector('#jdHotkeys [data-jd-action="timerToggle"] .jd-lbl').textContent === 'Run-Timer Pause/Weiter', 'Zeile Run-Timer Pause/Weiter');
  ok(/Strg\+Alt\+S/.test(d.querySelector('#jdHotkeys [data-jd-action="toggle"] .jd-kbd').textContent), 'Kürzel deutsch beschriftet (Strg)');
  ok(/belegt/.test(d.querySelector('#jdHotkeys [data-jd-action="newRoute"] .jd-hk-err').textContent), 'Konflikt beim Neue-Route-Kürzel angezeigt');
  ok(d.getElementById('jdRelayPill').classList.contains('status-bad') && /BELEGT/.test(d.getElementById('jdRelayPill').textContent), 'Relais-Status "Port belegt"');
  ok(/nicht eingerichtet/.test(d.getElementById('jdUpdateText').textContent), 'Update-Status: Platzhalter-Hinweis');
  ok(calls.some(c => c[0] === 'setContext' && c[1].room === 'TESTROOM' && c[1].lang === 'de'), 'Kontext (Raum, Sprache) an die App gemeldet');
  // Hinweis der App -> Toast
  ok([...d.querySelectorAll('.jx-toast-text')].some(el => /Port 7777 belegt \(DE\)/.test(el.textContent)), 'App-Hinweis als Toast (deutsch)');
  ok(window.jd.noticeLog.length >= 1, 'noticeLog gefüllt');
  // Hotkey: neue Route
  const before = api.state.links.length;
  cbs.hotkey.forEach(cb => cb('newRoute'));
  await sleep(120);
  ok(api.state.links.length === before + 1, 'Hotkey newRoute legt eine Route an (' + before + ' -> ' + api.state.links.length + ')');
  // Zeilenvertrag Paket B: das Routenfeld der neuen Zeile steht im geöffneten Inline-Editor
  const lastId = api.state.links[api.state.links.length - 1].id;
  const lastInp = d.querySelector('#linksBody .lrow-editor[data-link-id="' + lastId + '"] .route-input');
  ok(lastInp && d.activeElement === lastInp, 'neues Routenfeld fokussiert');
  ok(d.getElementById('panel-links').classList.contains('active'), 'Links-Tab aktiv nach newRoute');
  // Veraltete Aktion aus einer alten settings.json (Befehlspalette) wird nur protokolliert, ohne Fehler
  cbs.hotkey.forEach(cb => cb('palette'));
  ok(!d.body.classList.contains('jx-modal-active') && ![...d.querySelectorAll('.jx-toast-text')].some(el => /Befehlspalette/.test(el.textContent)), 'alte Aktion "palette": nichts passiert');
  ok(window.jd.hotkeyLog.join(',') === 'newRoute,palette', 'hotkeyLog');
  // Run-Timer Pause/Weiter (Overlay 2.0): globales Kürzel schaltet den geteilten Timer um
  cbs.hotkey.forEach(cb => cb('timerToggle')); await sleep(20);
  ok(window.timerGet().running === true && window.timerGet().approx === false, 'Hotkey timerToggle startet den Run-Timer');
  cbs.hotkey.forEach(cb => cb('timerToggle')); await sleep(20);
  ok(window.timerGet().running === false, 'Hotkey timerToggle pausiert den Run-Timer');
  // Tray-Schalter
  const tray = d.getElementById('jdTrayToggle'); tray.checked = true; tray.dispatchEvent(new window.Event('change'));
  await sleep(20);
  ok(calls.some(c => c[0] === 'setSettings' && c[1].closeToTray === true), 'Tray-Schalter speichert per setSettings');
  // Tastenkombination aufnehmen
  d.querySelector('#jdHotkeys [data-jd-action="toggle"] .btn').click();
  await sleep(20);
  ok(calls.some(c => c[0] === 'suspendHotkeys' && c[1] === true), 'Aufnahme meldet globale Kürzel ab');
  ok(d.querySelector('#jdHotkeys [data-jd-action="toggle"] .jd-kbd').classList.contains('jd-rec'), 'Aufnahme-Anzeige aktiv');
  // Ohne Modifier -> Hinweis, keine Speicherung
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', bubbles: true, cancelable: true }));
  await sleep(20);
  ok(!calls.some(c => c[0] === 'setSettings' && c[1].hotkeys), 'Taste ohne Modifier wird nicht gespeichert');
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
  await sleep(60);
  ok(calls.some(c => c[0] === 'setSettings' && c[1].hotkeys && c[1].hotkeys.toggle === 'Ctrl+Alt+J'), 'Strg+Alt+J gespeichert');
  ok(calls.some(c => c[0] === 'suspendHotkeys' && c[1] === false), 'globale Kürzel danach wieder angemeldet');
  ok(/Strg\+Alt\+J/.test(d.querySelector('#jdHotkeys [data-jd-action="toggle"] .jd-kbd').textContent), 'neues Kürzel angezeigt');
  // Aufnahme darf nie hängen bleiben: Fokusverlust, Tab-Wechsel, Zeitlimit brechen ab.
  const lastSuspend = () => { const s = calls.filter(c => c[0] === 'suspendHotkeys'); return s.length ? s[s.length - 1][1] : null; };
  const recBtn = a => d.querySelector('#jdHotkeys [data-jd-action="' + a + '"] .btn');
  recBtn('newRoute').click(); await sleep(20);
  ok(window.jd.recording === 'newRoute' && lastSuspend() === true, 'Aufnahme läuft (newRoute)');
  window.dispatchEvent(new window.Event('blur')); await sleep(20);
  ok(window.jd.recording === null && lastSuspend() === false, 'Fensterfokus weg -> Aufnahme abgebrochen, Kürzel wieder an');
  const typed = new window.KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true });
  window.dispatchEvent(typed); await sleep(20);
  ok(!typed.defaultPrevented && !calls.some(c => c[0] === 'setSettings' && c[1].hotkeys && 'newRoute' in c[1].hotkeys), 'nach Abbruch wird Strg+Z weder verschluckt noch gespeichert');
  recBtn('newRoute').click(); await sleep(20);
  d.querySelector('.tab[data-tab="links"]').click(); await sleep(20);
  ok(window.jd.recording === null && lastSuspend() === false, 'Tab-Wechsel -> Aufnahme abgebrochen');
  window.jd.recordMaxMs = 60;
  recBtn('newRoute').click(); await sleep(150);
  ok(window.jd.recording === null && lastSuspend() === false, 'Zeitlimit -> Aufnahme abgebrochen');
  window.jd.recordMaxMs = 15000;
  // Konflikt "doppelt vergeben": Toast zeigt die übersetzte Aktion, nicht den internen Namen.
  const origSet = stub.setSettings;
  stub.setSettings = async p => { const r = await origSet(p); r.hotkeyStatus = Object.assign({}, r.hotkeyStatus, { newRoute: { accel: 'Ctrl+Alt+J', ok: false, error: 'duplicate', with: 'toggle' } }); return r; };
  await window.jdSaveHotkey('newRoute', 'Ctrl+Alt+J'); await sleep(20);
  const toastsTxt = [...d.querySelectorAll('.jx-toast-text')].map(el => el.textContent);
  ok(toastsTxt.some(tx => /Schon für „Fenster zeigen \/ verstecken“ vergeben/.test(tx)) && !toastsTxt.some(tx => /„toggle“/.test(tx)), 'Duplikat-Toast mit übersetzter Aktion');
  stub.setSettings = origSet;
  await window.jdSaveHotkey('newRoute', 'Ctrl+Alt+N'); await sleep(20);
  // Update heruntergeladen -> Knopf sichtbar
  cbs.update.forEach(cb => cb({ state: 'downloaded', version: '2.0.1' }));
  ok(d.getElementById('jdUpdateBtn').style.display !== 'none', 'Neustart-Knopf bei fertigem Update');
  d.getElementById('jdUpdateBtn').click(); await sleep(10);
  ok(calls.some(c => c[0] === 'installUpdate'), 'installUpdate aufgerufen');
  // Sprache wechseln -> Texte englisch + Kontext
  api.applyLanguage('en');
  await sleep(20);
  ok(/Ctrl\+Alt\+J/.test(d.querySelector('#jdHotkeys [data-jd-action="toggle"] .jd-kbd').textContent), 'Kürzel englisch beschriftet nach Sprachwechsel');
  ok(calls.some(c => c[0] === 'setContext' && c[1].lang === 'en'), 'Sprachwechsel an die App gemeldet');
  // Stream-Hinweis
  ok(!!d.getElementById('jdStreamNote') && window.getComputedStyle(d.getElementById('jdStreamNote')).display !== 'none', 'Hinweis im STREAM-Tab sichtbar');
  // Raumwechsel nach dem Start kommt bei der App an; renderAll ohne Änderung schickt nichts doppelt.
  const ctxCalls = () => calls.filter(c => c[0] === 'setContext');
  const nCtx = ctxCalls().length;
  window.renderAll(); window.renderAll(); await sleep(20);
  ok(ctxCalls().length === nCtx, 'renderAll ohne Änderung meldet keinen Kontext doppelt');
  d.getElementById('roomCodeInput').value = 'NEWRM2';
  d.getElementById('roomGateBtn').click();
  await sleep(300);
  const lastCtx = ctxCalls().slice(-1)[0];
  ok(lastCtx && lastCtx[1].room === 'NEWRM2', 'Raumwechsel an die App gemeldet (' + (lastCtx && lastCtx[1].room) + ')');
  ok(errors.length === 0, 'keine JS-Fehler (B): ' + errors.slice(0, 3).join(' | '));
}

// ---------- C: Desktop-App, Hotkey ohne offenen Raum ----------
{
  console.log('C: newRoute ohne Raum');
  const { stub, cbs } = makeDesktopStub();
  const { window, errors, api } = await run({ desktop: stub, boot: false });
  // Onboarding: Der Start-Bildschirm ist jetzt kurz (Warmstart 0,5 s) und würde danach selbst den Raum booten.
  // Dieser Fall prüft "noch kein Raum offen" – den automatischen Boot deshalb stilllegen (wie i18n/live-bridge).
  window.afterBootSequence = () => {};
  const d = window.document;
  const before = api.state.links.length;
  // Raum-Gate sichtbar machen (wie vor der Raumwahl)
  d.getElementById('roomGate').style.display = 'flex';
  cbs.hotkey.forEach(cb => cb('newRoute'));
  await sleep(80);
  ok(api.state.links.length === before, 'ohne Raum keine neue Route');
  ok([...d.querySelectorAll('.jx-toast-text')].some(el => /Raum/.test(el.textContent)), 'Hinweis "erst Raum öffnen"');
  ok(errors.length === 0, 'keine JS-Fehler (C): ' + errors.slice(0, 3).join(' | '));
}

// ---------- D: Overlay-Modus in einem App-Fenster ----------
{
  console.log('D: Overlay-Modus mit Brücke');
  const { stub, calls } = makeDesktopStub();
  const { window, errors } = await run({ desktop: stub, query: '?overlay=1&room=TESTROOM', boot: false });
  ok(!calls.some(c => c[0] === 'pullNotices'), 'Overlay greift keine App-Hinweise ab');
  ok(window.jd.api === null, 'Overlay: Desktop-Integration passiv');
  ok(errors.length === 0, 'keine JS-Fehler (D): ' + errors.slice(0, 3).join(' | '));
}

// ---------- E: DS-Skript-Knöpfe (BizHawk + Diagnose) ----------
{
  console.log('E: DS-Skript und DS-Diagnose-Skript zeigen');
  const { stub, calls } = makeDesktopStub({ hasDsLua: true, hasDsDiag: true });
  const { window, errors } = await run({ desktop: stub, boot: false });
  const d = window.document;
  await sleep(50);
  const bDs = d.getElementById('jdShowLuaDs'), bDiag = d.getElementById('jdShowLuaDsDiag');
  ok(bDs && !bDs.hidden && !bDs.disabled, 'Knopf "DS-Skript zeigen" sichtbar');
  ok(bDiag && !bDiag.hidden && !bDiag.disabled, 'Knopf "DS-Diagnose-Skript zeigen" sichtbar');
  ok(bDiag && /Diagnose/.test(bDiag.textContent), 'Diagnose-Knopf beschriftet');
  bDs.click(); bDiag.click(); await sleep(30);
  ok(calls.some(c => c[0] === 'showItem' && c[1] === 'lua-ds'), 'Klick -> showItem("lua-ds")');
  ok(calls.some(c => c[0] === 'showItem' && c[1] === 'lua-ds-diag'), 'Klick -> showItem("lua-ds-diag")');
  ok(errors.length === 0, 'keine JS-Fehler (E): ' + errors.slice(0, 3).join(' | '));
  // ältere App ohne hasDsDiag -> Knopf versteckt; fehlende Datei -> Hinweis
  const old = makeDesktopStub({ hasDsLua: true });
  const r2 = await run({ desktop: old.stub, boot: false });
  await sleep(50);
  ok(r2.window.document.getElementById('jdShowLuaDsDiag').hidden === true, 'ältere App (ohne hasDsDiag): Diagnose-Knopf versteckt');
  const miss = makeDesktopStub({ hasDsLua: true, hasDsDiag: true }, false);
  const r3 = await run({ desktop: miss.stub, boot: false });
  await sleep(50);
  r3.window.document.getElementById('jdShowLuaDsDiag').click(); await sleep(30);
  ok([...r3.window.document.querySelectorAll('.jx-toast-text')].some(el => /Diagnose-Skript ist in dieser Version nicht enthalten/.test(el.textContent)), 'Diagnose-Skript fehlt -> Hinweis-Toast');
}

console.log((failed ? 'FEATURE-TEST FAILED' : 'FEATURE-TEST OK') + ' desktop-app: ' + passed + ' ok, ' + failed + ' fehlgeschlagen');
process.exit(failed ? 1 : 0);
