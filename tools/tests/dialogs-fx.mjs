// Feature-Test 01 "dialogs-fx": GBA-Textbox-Dialoge, FX-Layer, Chiptune, Ereignis-Anbindung.
// Aufruf: node tools/tests/dialogs-fx.mjs [pfad/zur/soullink-tracker.html]
// Vorlage: tools/smoke.mjs (jsdom, gestubbter Supabase-Client). jsdom wird aus tools/node_modules
// oder – in der Entwicklungs-Session – aus dem Harness-Ordner (SOULLINK_HARNESS) geladen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: dialogs-fx test did not finish in 180s'); process.exit(2); }, 180000);
const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');
function loadJsdom(){
  const candidates = [path.join(here, '..', 'package.json'), process.env.SOULLINK_HARNESS && path.join(process.env.SOULLINK_HARNESS, 'package.json')].filter(Boolean);
  for (const c of candidates) { try { return createRequire(c)('jsdom'); } catch (e) {} }
  throw new Error('jsdom nicht gefunden (cd tools && npm install)');
}
const { JSDOM, VirtualConsole } = loadJsdom();
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 2, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
    { id: 'l3', route: 'Viridian Forest', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [ { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' } } ],
  team: ['l1', 'l3', null, null, null, null], fights: null, cheats: []
  // bewusst KEIN events-Feld: alter Raum
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0, passes = 0;
function check(name, cond, extra){ if(cond){ passes++; console.log('  ok  ' + name); } else { failures++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } }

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
      const audio = { oscStarted: 0 };
      window.AudioContext = function(){ return { state: 'running', resume(){}, createOscillator(){ return { connect(){}, start(){ audio.oscStarted++; }, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.__audio = audio;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => { throw new Error('window.confirm darf nicht mehr benutzt werden'); };
      window.prompt = () => { throw new Error('window.prompt darf nicht mehr benutzt werden'); };
      window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      // jsdom hat kein Layout: Elemente im DOM gelten als sichtbar (80x80), damit fx Ziele findet.
      if(opts.fakeLayout !== false) window.Element.prototype.getBoundingClientRect = function(){ return { left: 100, top: 100, width: 80, height: 80, right: 180, bottom: 180, x: 100, y: 100 }; };
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        // Bedingtes Update des Kerns: .update().eq('id').eq|is('state->>rev').select('id') – immer "Treffer", speichert den Stand.
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'x' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      if(opts.who) window.localStorage.setItem('soullinkWho_TESTROOM', opts.who);
      if(opts.motion === false) window.localStorage.setItem('soullinkMotion', '0');
      // Sound ist seit 2026-09-28 standardmäßig aus – die FX/Sound-Tests schalten ihn ausdrücklich ein
      if(opts.sound === false) window.localStorage.setItem('soullinkSound', '0');
      else if(opts.sound === true) window.localStorage.setItem('soullinkSound', '1');
    }
  });
  const { window } = dom;
  // Das let-`state` des Skripts ist nur im selben eval-Scope sichtbar – deshalb ein Test-Zugriff direkt angehängt.
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + '\n;window.__getState = ()=> state;'); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  return { window, errors, store };
}

async function bootApp(ctx){
  await sleep(200);
  await ctx.window.boot();
  await sleep(50);
}

console.log('# dialogs-fx: Dialog-API');
{
  const ctx = makeDom({ who: 'p1' });
  const { window, errors } = ctx;
  await bootApp(ctx);
  const doc = window.document;
  check('window.jxModal existiert', typeof window.jxModal === 'function');
  check('window.fx existiert (ohne Konsolen-Wackeln)', window.fx && typeof window.fx.burst === 'function' && typeof window.fx.link === 'function' && typeof window.fx.shake === 'undefined');
  check('Sound standardmäßig aus', !doc.body.classList.contains('sound-on') && doc.getElementById('soundToggle').checked === false);
  check('window.sfx existiert', window.sfx && typeof window.sfx.play === 'function');
  check('#jxModalRoot und #jxFxLayer im DOM', !!doc.getElementById('jxModalRoot') && !!doc.getElementById('jxFxLayer'));
  // jxConfirm -> Textbox, Klick auf primären Knopf -> true
  const p = window.jxConfirm('Wirklich einen neuen Versuch starten?');
  await sleep(30);
  const root = doc.getElementById('jxModalRoot');
  check('jxConfirm öffnet die Textbox', root.classList.contains('jx-modal-open') && !!root.querySelector('.jx-modal'));
  check('Textbox hat Titel in Pixel-Font-Klasse und Body', !!root.querySelector('.jx-modal-title') && !!root.querySelector('.jx-modal-body'));
  check('Textbox hat Ghost- und Primär-Knopf', !!root.querySelector('.btn.jx-btn-ghost') && !!root.querySelector('.btn.btn-primary'));
  check('kein Tipp-Effekt: Text sofort komplett', root.querySelector('.jx-modal-body').textContent === 'Wirklich einen neuen Versuch starten?' && !root.querySelector('.jx-modal-cursor'));
  root.querySelector('.btn.btn-primary').click();
  const v = await p;
  check('jxConfirm löst mit true nach Klick auf primären Knopf', v === true);
  check('Textbox danach geschlossen', !root.classList.contains('jx-modal-open') && root.children.length === 0);
  // Esc -> false
  const p2 = window.jxConfirm('Abbrechen?');
  await sleep(10);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('Esc -> jxConfirm false', (await p2) === false);
  // Enter -> primärer Knopf
  const p3 = window.jxConfirm('Enter-Test');
  await sleep(10);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check('Enter -> primärer Knopf -> true', (await p3) === true);
  // jxPrompt
  const p4 = window.jxPrompt('Name?', 'Rattfratz');
  await sleep(10);
  const inp = root.querySelector('.jx-modal-input');
  check('jxPrompt zeigt Eingabefeld mit Vorgabe', !!inp && inp.value === 'Rattfratz');
  inp.value = 'Pikachu';
  root.querySelector('.btn.btn-primary').click();
  check('jxPrompt liefert den String', (await p4) === 'Pikachu');
  const p5 = window.jxPrompt('Name?', 'x');
  await sleep(10);
  root.querySelector('.btn.jx-btn-ghost').click();
  check('jxPrompt Abbrechen -> null', (await p5) === null);
  // Queue: zwei Dialoge nacheinander
  const q1 = window.jxModal({ title: 'A', text: 'Erster', buttons: [{ label: 'OK', value: 'a', kind: 'primary' }] });
  const q2 = window.jxModal({ title: 'B', html: '<b>Zweiter</b>', buttons: [{ label: 'OK', value: 'b', kind: 'primary' }] });
  await sleep(10);
  check('Queue: nur ein Dialog sichtbar', root.querySelectorAll('.jx-modal').length === 1 && root.querySelector('.jx-modal-title').textContent === 'A');
  root.querySelector('.btn.btn-primary').click();
  check('Queue: erster Dialog löst mit seinem Wert', (await q1) === 'a');
  await sleep(200);
  check('Queue: zweiter Dialog erscheint danach', root.querySelector('.jx-modal-title') && root.querySelector('.jx-modal-title').textContent === 'B');
  root.querySelector('.jx-modal').click(); // Tipp-Effekt überspringen
  check('html-Option wird gerendert', !!root.querySelector('.jx-modal-body b') && root.querySelector('.jx-modal-body b').textContent === 'Zweiter');
  root.querySelector('.btn.btn-primary').click();
  check('Queue: zweiter Dialog löst', (await q2) === 'b');
  // Nicht-dismissible: Esc tut nichts
  const q3 = window.jxModal({ text: 'fest', dismissible: false, buttons: [{ label: 'OK', value: 1, kind: 'primary' }] });
  await sleep(10);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(10);
  check('dismissible:false ignoriert Esc', root.classList.contains('jx-modal-open'));
  root.querySelector('.btn.btn-primary').click(); await q3;
  // Tab-Fokus bleibt im Dialog
  const q4 = window.jxModal({ text: 'tab', buttons: [{ label: 'A', value: 1, kind: 'ghost' }, { label: 'B', value: 2, kind: 'primary' }] });
  await sleep(10);
  const btns = root.querySelectorAll('.jx-modal-btns .btn');
  btns[1].focus();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  check('Tab vom letzten Knopf springt zum ersten', doc.activeElement === btns[0]);
  btns[1].click(); await q4;
  // Kern-Aufrufstelle: "Neuer Versuch" nutzt jxConfirm -> Textbox statt window.confirm
  const before = window.__getState().tryCount;
  doc.getElementById('newTryBtn').click();
  await sleep(30);
  if(root.classList.contains('jx-modal-open')){
    check('Neuer Versuch öffnet die Textbox', true);
    root.querySelector('.btn.btn-primary').click();
    await sleep(50);
    check('Neuer Versuch nach Bestätigung ausgeführt', window.__getState().tryCount === before + 1, 'tryCount=' + window.__getState().tryCount);
  } else check('Neuer Versuch öffnet die Textbox', false, 'kein Dialog nach Klick auf #newTryBtn');
  check('keine JS-Fehler (Dialoge)', errors.length === 0, errors.slice(0, 3).join(' | '));
}

console.log('# dialogs-fx: FX-Layer & Sound');
{
  const ctx = makeDom({ who: 'p1', sound: true });
  const { window, errors } = ctx;
  await bootApp(ctx);
  const doc = window.document, layer = doc.getElementById('jxFxLayer');
  check('motion-on ist Standard', doc.body.classList.contains('motion-on'));
  check('fx.level Standard = full', window.fx.level() === 'full');
  window.fx.burst({ x: 200, y: 200 }, 'catch');
  await sleep(20);
  check('fx.burst catch erzeugt Pokéball im Layer', !!layer.querySelector('.jx-fx-ball'));
  await sleep(950);
  check('Stern-Burst nach dem Wackeln', layer.querySelectorAll('.jx-fx-star').length >= 8);
  check('Bildschirm-Blitz bei Stufe voll', !!layer.querySelector('.jx-fx-screenflash'));
  window.fx.burst({ x: 100, y: 100 }, 'badge');
  await sleep(10);
  check('badge: Orden, kein Konfetti', layer.querySelectorAll('.jx-fx-confetti').length === 0 && !!layer.querySelector('.jx-fx-badge'));
  const a = doc.querySelector('#linksBody .lrow[data-link-id="l1"] .mon-sprite-lg');
  const sprites = doc.querySelectorAll('#linksBody .lrow[data-link-id="l1"] .mon-sprite-lg');
  window.fx.link(sprites[0], sprites[1]);
  await sleep(10);
  check('fx.link erzeugt Kettenglieder', layer.querySelectorAll('.jx-fx-chain').length >= 3);
  await sleep(2400);
  check('Partikel werden automatisch aufgeräumt', layer.children.length === 0, 'übrig: ' + layer.children.length);
  // Effekt-Stufe "dezent": kein Bildschirm-Blitz, keine Konsole
  window.fx.setLevel('subtle');
  check('Effekt-Stufe wird in localStorage gespeichert', window.localStorage.getItem('soullinkFxLevel') === 'subtle');
  window.fx.burst({ x: 200, y: 200 }, 'badge');
  await sleep(10);
  check('dezent: kein Bildschirm-Blitz', !layer.querySelector('.jx-fx-screenflash'));
  window.fx.setLevel('off');
  await sleep(2300);
  window.fx.burst({ x: 200, y: 200 }, 'catch');
  await sleep(10);
  check('Stufe aus: fx.burst ist no-op', layer.children.length === 0);
  window.fx.setLevel('full');
  // Einstellungen-UI
  const seg = doc.getElementById('jxFxLevelSeg');
  seg.querySelector('[data-jx-level="subtle"]').click();
  check('Einstellungen: Segment-Knopf setzt Stufe', window.fx.level() === 'subtle' && seg.querySelector('[data-jx-level="subtle"]').classList.contains('jx-seg-on'));
  const vol = doc.getElementById('jxSfxVolume');
  vol.value = '35'; vol.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('Lautstärke -> localStorage soullinkSfxVolume', window.localStorage.getItem('soullinkSfxVolume') === '35' && doc.getElementById('jxSfxVolumeVal').textContent === '35%');
  // Sound: erst nach Nutzer-Interaktion
  check('sfx.play vor Interaktion = false (kein AudioContext)', window.sfx.play('badge') === false && window.sfx.ctx === null);
  doc.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  await sleep(100);
  check('sfx.play nach Interaktion spielt (Oszillatoren gestartet)', window.sfx.play('badge') === true && window.__audio.oscStarted >= 6);
  check('gleicher Sound binnen 90 ms wird gedrosselt', window.sfx.play('badge') === false);
  check('Unbekannter Sound-Name -> false', window.sfx.play('nope') === false);
  window.sfx.setVolume(0);
  check('Lautstärke 0 -> kein Sound', window.sfx.play('confirm') === false);
  window.sfx.setVolume(60);
  // i18n
  window.applyLanguage('en');
  check('i18n: Einstellungs-Titel auf Englisch', doc.querySelector('[data-i18n="jxFxTitle"]').textContent === 'EFFECTS & SOUND');
  const pe = window.jxConfirm('x'); await sleep(10);
  check('i18n: Dialog-Knöpfe auf Englisch', doc.querySelector('#jxModalRoot .btn-primary').textContent === 'OK' && doc.querySelector('#jxModalRoot .jx-btn-ghost').textContent === 'Cancel');
  doc.querySelector('#jxModalRoot .jx-btn-ghost').click(); await pe;
  window.applyLanguage('de');
  check('keine JS-Fehler (FX/Sound)', errors.length === 0, errors.slice(0, 3).join(' | '));
}

console.log('# dialogs-fx: Animationen aus -> alles no-op');
{
  const ctx = makeDom({ who: 'p1', motion: false, sound: false });
  const { window, errors } = ctx;
  await bootApp(ctx);
  const doc = window.document, layer = doc.getElementById('jxFxLayer');
  check('motion-on fehlt', !doc.body.classList.contains('motion-on'));
  const r1 = await window.fx.burst({ x: 100, y: 100 }, 'catch');
  window.fx.link(doc.body, doc.body);
  check('fx.burst ohne motion-on: keine DOM-Änderung, Promise false', r1 === false && layer.children.length === 0 && !doc.querySelector('.jx-shake'));
  check('Hinweis im Einstellungs-Block sichtbar', doc.getElementById('jxFxMotionNote').classList.contains('jx-on'));
  const p = window.jxConfirm('Ohne Tipp-Effekt'); await sleep(5);
  check('Dialog ohne motion: Text sofort komplett', doc.querySelector('#jxModalRoot .jx-modal-body').textContent.startsWith('Ohne Tipp-Effekt'));
  doc.querySelector('#jxModalRoot .btn-primary').click();
  check('Dialog ohne motion löst auf', (await p) === true);
  check('sound-on fehlt -> sfx.play false', window.sfx.play('confirm') === false);
  check('keine JS-Fehler (motion aus)', errors.length === 0, errors.slice(0, 3).join(' | '));
}

console.log('# dialogs-fx: Ereignis-Anbindung (eigene Events + Fremd-Toasts)');
{
  const ctx = makeDom({ who: 'p1', sound: true });
  const { window, errors, store } = ctx;
  await bootApp(ctx);
  const doc = window.document, layer = doc.getElementById('jxFxLayer');
  doc.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  const startedBefore = window.__audio.oscStarted;
  // p2 von l2 fangen -> catch-Event -> Ball-Effekt am Sprite + danach Link (beide gefangen)
  // Zeilenvertrag Paket B: "Gefangen" steht im Inline-Editor der Zeile
  window.ucOpenEditor('l2');
  const cb = doc.querySelector('#linksBody .lrow-editor[data-link-id="l2"] [data-uc-field="caught-p2"]');
  cb.checked = true; cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(30);
  check('catch: Sound gespielt', window.__audio.oscStarted > startedBefore);
  check('catch: Pokéball auf der neu gerenderten Zeile', !!layer.querySelector('.jx-fx-ball'));
  // unter Last (viele parallele Läufe) dauert Ball-Effekt + Kette länger: bis 4 s auf die Kettenglieder warten
  for (let t = 0; t < 40 && layer.querySelectorAll('.jx-fx-chain').length < 3; t++) await sleep(100);
  check('catch: Link komplett -> Kettenglieder', layer.querySelectorAll('.jx-fx-chain').length >= 3);
  // Level-Cap hoch -> badge
  await sleep(1800);
  doc.getElementById('capBarNext').click();
  await sleep(20);
  check('cap dir>0 -> Orden-Effekt', !!layer.querySelector('.jx-fx-badge'));
  // Tod -> Vignette + Grau-Puls
  await sleep(1200);
  const killBtn = doc.querySelector('#linksBody .lrow[data-link-id="l3"] [data-uc-act="kill"]');
  killBtn.click();
  await sleep(20);
  // Seit Feature 06 öffnet ☠ zuerst die Todes-Zeremonie: dort "Beisetzen" klicken und den Grau-Fade (~600 ms) abwarten.
  const buryBtn = doc.querySelector('#jxModalRoot .dc-form') && doc.querySelector('#jxModalRoot .jx-modal-btns .btn-danger');
  if (buryBtn) { buryBtn.click(); await sleep(680); }
  check('death: Vignette + fallende Pixel', !!layer.querySelector('.jx-fx-vignette') && layer.querySelectorAll('.jx-fx-pixel').length >= 5);
  check('death: Link im Friedhof', window.__getState().deadLinks.some(l => l.id === 'l3'));
  // Fremd-Event: Partner (p2) fängt -> nach loadState nur Toast, kein Effekt
  await sleep(2500);
  const remote = JSON.parse(JSON.stringify(store.get()));
  remote.rev = (remote.rev || 0) + 5; remote.updatedBy = 'other';
  remote.events = (remote.events || []).concat([
    { id: 'evx1', ts: new Date().toISOString(), try: 2, type: 'catch', by: 'p2', linkId: 'l1', route: 'Route 1', side: 'p2', dex: 19 },
    { id: 'evx2', ts: new Date().toISOString(), try: 2, type: 'cap', by: 'p2', index: 5, fight: 'Major Bob', dir: 1 },
    { id: 'evx3', ts: new Date(Date.now() - 3600e3).toISOString(), try: 2, type: 'death', by: 'p2', linkId: 'zz', route: 'Alt', dex: { p1: 1, p2: 4 } }
  ]);
  store.set(remote);
  const layerBefore = layer.children.length;
  await window.loadState(true);
  await sleep(700);
  const toasts = [...doc.querySelectorAll('#jxToastWrap .jx-toast .jx-toast-text')].map(e => e.textContent);
  check('Fremd-Event catch -> Toast "Maze hat Rattata gefangen!"', toasts.some(x => x === 'Maze hat Rattata gefangen!' || x === 'Maze hat Rattfratz gefangen!') /* Feature 04 zeigt deutsche Namen */, toasts.join(' / '));
  check('Fremd-Event cap -> Toast', toasts.some(x => x.includes('Maze hat den Level-Cap gesetzt: Major Bob')), toasts.join(' / '));
  check('altes Fremd-Event (1 h) -> kein Toast', !toasts.some(x => x.includes('gestorben')));
  check('Fremd-Events lösen keinen Effekt aus', layer.children.length <= layerBefore);
  // Zweites Laden ohne neue Events -> keine neuen Toasts
  const n1 = doc.querySelectorAll('#jxToastWrap .jx-toast').length;
  const remote2 = JSON.parse(JSON.stringify(store.get())); remote2.rev += 1; store.set(remote2);
  await window.loadState(true); await sleep(300);
  check('bekannte Events werden nicht erneut getoastet', doc.querySelectorAll('#jxToastWrap .jx-toast').length === n1);
  check('keine JS-Fehler (Ereignisse)', errors.length === 0, errors.slice(0, 3).join(' | '));
}

console.log('# dialogs-fx: Nuzlocke-Modus & alter Raum');
{
  const nz = JSON.parse(JSON.stringify(sample)); nz.mode = 'nuzlocke'; nz.players = ['Solo', '']; nz.team = [null,null,null,null,null,null];
  nz.links = [{ id: 'n1', route: 'Route 1', p1: { dex: 16, caught: false, level: '' }, p2: { dex: null, caught: false, level: '' } }];
  const ctx = makeDom({ sample: nz });
  const { window, errors } = ctx;
  await bootApp(ctx);
  const doc = window.document, layer = doc.getElementById('jxFxLayer');
  check('Nuzlocke: whoAmI = p1', window.whoAmI() === 'p1');
  window.ucOpenEditor('n1');
  const cb = doc.querySelector('#linksBody .lrow-editor[data-link-id="n1"] [data-uc-field="caught-p1"]');
  cb.checked = true; cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(30);
  const hadBall = !!layer.querySelector('.jx-fx-ball');
  await sleep(1500);
  check('Nuzlocke: Fang-Effekt ohne Link-Ketten', hadBall && layer.querySelectorAll('.jx-fx-chain').length === 0);
  for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await sleep(5); }
  check('Nuzlocke: alle Tabs ohne Fehler', errors.length === 0, errors.slice(0, 3).join(' | '));
}

console.log('# dialogs-fx: Overlay-Modus');
{
  const ctx = makeDom({ query: '?overlay=1&room=TESTROOM&layout=compact', fakeLayout: false });
  const { window, errors } = ctx;
  await sleep(600);
  const doc = window.document;
  check('Overlay: kein Fehler beim Start', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('Overlay: fx deaktiviert', window.fx && window.fx.enabled() === false);
  check('Overlay: Modal-Root nicht offen', !doc.getElementById('jxModalRoot').classList.contains('jx-modal-open'));
}

console.log('\n' + passes + ' ok, ' + failures + ' fehlgeschlagen');
if (failures) { console.log('DIALOGS-FX FAILED'); process.exit(1); }
console.log('DIALOGS-FX OK'); process.exit(0);
