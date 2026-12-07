// Feature-Test "stream-tab" (Streaming-Tab 2.0): Reiter, Vorschau-iframes, URLs (mit und ohne
// Overlay-2.0-API), Kopieren, "In OBS ziehen", Baukasten, Alerts, Run-Timer-Bedienung, Nuzlocke, Desktop-Chip.
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/stream-tab.mjs soullink-tracker.html
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
setTimeout(() => { console.log('TIMEOUT: stream-tab test did not finish in 120s'); process.exit(2); }, 120000);
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = process.env.SOULLINK_HARNESS || path.join(here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(here, '..', '/'))('jsdom')); }
const file = process.argv[2] || path.join(here, '..', '..', 'soullink-tracker.html');
const html = fs.readFileSync(file, 'utf8');

const sample = () => ({
  mode: 'soullink', players: ['Jonix', 'Maze<b>'], game: 'frlg', generations: [1,2,3], tryCount: 3, levelCapIndex: 2,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 25, caught: true, level: '9' }, p2: { dex: 4, caught: true, level: '9' } },
  ],
  deadLinks: [], team: ['l1', 'l2', null, null, null, null], fights: null, cheats: [], events: []
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const BAD = /[←-⇿⌀-⏿■-➿⬀-⯿\u{1F000}-\u{1FAFF}«»™️]/u;

// Minimale Overlay-2.0-API (nur für Szenario B)
function installApi(window, log){
  const prefs = {};
  const L = (de, en) => ({ de, en });
  window.ovl2Prefs = () => Object.assign({}, prefs);
  window.ovl2SetPrefs = patch => { log.push(['setPrefs', patch]); Object.keys(patch).forEach(k => { if(patch[k] == null) delete prefs[k]; else prefs[k] = patch[k]; }); return window.ovl2Prefs(); };
  window.ovl2Url = opts => { log.push(['url', opts]); const u = new URL('http://api.test/soullink-tracker.html'); u.searchParams.set('overlay', '1'); u.searchParams.set('room', 'TESTROOM'); Object.keys(opts).forEach(k => u.searchParams.set(k, opts[k])); return u.toString(); };
  window.ovl2DragUrl = opts => window.ovl2Url(opts) + '&layer-name=API&layer-width=1&layer-height=2';
  window.ovl2Layouts = () => [
    { id:'duo', name:L('Duo · 2 Cams','Duo · 2 cams'), nz:false, url:{ layout:'duo' } },
    { id:'solo', name:L('Solo · 1 Cam','Solo · 1 cam'), nz:true, url:{ layout:'solo' } },
    { id:'ds', name:L('Duo · DS','Duo · DS'), nz:false, url:{ layout:'duo', screens:2 } },
    { id:'bar', name:L('Nur Leiste','Bar only'), nz:true, url:{ layout:'bar' } } ];
  window.ovl2Styles = () => [ { id:'clean', name:L('Clean Dark','Clean Dark'), desc:L('ruhig','calm'), default:true }, { id:'pixel', name:L('GBA-Pixel','GBA pixel'), desc:L('retro','retro') }, { id:'minimal', name:L('Minimal','Minimal'), desc:L('ohne','none') } ];
  window.ovl2Themes = () => [ { id:'kanto', name:L('Kanto','Kanto'), p1:'#4d8dff', p2:'#ff4f64', accent:'#ffd23f' }, { id:'neon', name:L('Neon','Neon'), p1:'20d9e6', p2:'ff3dac', accent:'c6ff3d' } ];
  window.ovl2SpriteSets = () => [ { id:'game', name:L('Wie im Spiel','Like the game') }, { id:'anim', name:L('Animiert','Animated') } ];
  window.ovl2Elements = opts => { log.push(['elements', opts]); return [
    { id:'links', name:L('Team-Links','Team links'), desc:L('Team','Team'), w:1272, h:168, p2:true, params: opts && opts.mode === 'nuzlocke' ? [] : [ { key:'persp', label:L('Sicht','View'), values:[ { v:'1', label:L('Spieler 1','Player 1') }, { v:'2', label:L('Spieler 2','Player 2') } ], def:'1' } ] },
    { id:'graveyard', name:L('Friedhof','Graveyard'), desc:L('Tote','Dead'), w:296, h:222, params:[ { key:'n', label:L('Anzahl','Count'), values:[ { v:'3', label:L('3','3') }, { v:'5', label:L('5','5') } ], def:'3' } ] },
    { id:'timer', name:L('Run-Timer','Run timer'), desc:L('Zeit','Time'), w:512, h:112, params:[ { key:'try', label:L('Versuch','Attempt'), values:[ { v:'0', label:L('ohne','without') }, { v:'1', label:L('mit','with') } ], def:'0' }, { key:'total', label:L('Gesamt','Total'), values:[ { v:'1', label:L('ja','yes') }, { v:'0', label:L('nein','no') } ], def:'1' } ] },
    { id:'alerts', name:L('Alerts','Alerts'), desc:L('a','a'), w:1920, h:1080, params:[] } ]; };
  window.ovl2ElementSize = (id, p) => id === 'graveyard' ? { w:296, h:64 + (+p.n || 3) * 52 } : id === 'timer' ? { w: p.try === '1' ? 660 : 512, h:112 } : { w:1272, h:168 };
  window.ovl2AlertTypes = () => ['death','catch','cap','shiny','evolve','attempt','small'].map(id => ({ id, name:L('T-' + id, 'T-' + id), icon:'skull' }));
  window.ovl2TestAlert = type => { log.push(['test', type]); return { sent:true, local:0, throttled:false }; };
  const tm = { running:false, ms:0, accMs:0, autoNew:true, autoStop:true };
  window.timerGet = () => ({ running: tm.running, ms: tm.ms, text: window.timerFormat(tm.ms), approx:false, autoNew: tm.autoNew, autoStop: tm.autoStop });
  window.timerStart = () => { log.push(['timerStart']); tm.running = true; return window.timerGet(); };
  window.timerPause = () => { log.push(['timerPause']); tm.running = false; return window.timerGet(); };
  window.timerToggle = () => { log.push(['timerToggle']); tm.running = !tm.running; tm.ms += 3723000; return window.timerGet(); };
  window.timerReset = () => { log.push(['timerReset']); tm.running = false; tm.ms = 0; return window.timerGet(); };
  window.timerSetAuto = o => { log.push(['timerSetAuto', o]); if('newTry' in o) tm.autoNew = !!o.newTry; if('champ' in o) tm.autoStop = !!o.champ; return window.timerGet(); };
  window.timerFormat = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  return { prefs, tm };
}

function makeDom(opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  let stored = JSON.parse(JSON.stringify(opts.sample || sample()));
  const io = { sent: [], clip: [], desk: [], api: [] };
  let api = null;
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { state:'running', resume(){}, createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.confirm = () => { throw new Error('window.confirm darf nicht benutzt werden'); };
      window.alert = () => { throw new Error('window.alert darf nicht benutzt werden'); };
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (s) => { io.clip.push(s); } }, configurable: true });
      if(opts.desktop) window.jonixDesktop = { version:'2.0.0', overlayBase:'http://127.0.0.1:7788', port:7788, isPackaged:false,
        onHotkey(){ return ()=>{}; }, onNotice(){ return ()=>{}; }, onUpdate(){ return ()=>{}; },
        getSettings: async () => ({ settings:{ port:7788, hotkeys:{} }, hotkeyStatus:{}, info:{} }), setSettings: async () => ({}),
        relayStatus: async () => ({ running:true, port:7777 }), updateStatus: async () => ({ state:'disabled', reason:'dev' }),
        setContext: async () => true, suspendHotkeys: async () => true, copyText: async (s) => { io.desk.push(s); return true; } };
      const tbl = {
        select(){ return { eq(){ return { single: async () => ({ data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); return { data: [{ id: 'x' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      const channel = { on(){ return this; }, subscribe(cb){ if(cb) setTimeout(() => cb('SUBSCRIBED'), 0); return this; }, send: async (m) => { io.sent.push(m); return 'ok'; }, track: async () => {}, presenceState: () => ({}) };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => channel, removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      (opts.storage || []).forEach(([k, v]) => window.localStorage.setItem(k, v));
    }
  });
  const { window } = dom;
  const EXPOSE = '\n;window.__t = { get currentTabId(){ return currentTabId; }, get rt(){ return rt; } };';
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
  // Nachgebaute API nach dem Laden einsetzen: überschreibt eine echte Overlay-2.0-API (nach dem Merge), damit B
  // unabhängig davon genau den Vertrag prüft. Der Tab schlägt die Funktionen erst beim ersten Rendern nach.
  if(opts.api) api = installApi(window, io.api);
  return { window, doc: window.document, errors, io, api: () => api };
}
const $ = (doc, sel) => doc.querySelector(sel);
const q = (u, k) => { try { return new URL(u).searchParams.get(k); } catch(e) { return null; } };
const openTab = async (doc) => { doc.querySelector('.tab[data-tab="streaming"]').click(); await sleep(40); };
const pane = async (doc, id) => { doc.querySelector('#stTabs [data-st-pane="' + id + '"]').click(); await sleep(30); };

try {
  console.log('[A] Ohne Overlay-2.0-API (Fallback auf die bisherigen Parameter)');
  {
    const { window, doc, errors, io } = makeDom();
    // Vor dem Overlay-2.0-Merge: Fallback-Parameter; danach: echte API
    const HAS_API = typeof window.ovl2Url === 'function';
    console.log('  (Modus: ' + (HAS_API ? 'echte Overlay-2.0-API' : 'ohne API, Fallback') + ')');
    await sleep(300); await window.boot(); await sleep(60);
    const frame = doc.getElementById('stPrevFrame');
    check('Vorschau lädt vor dem Öffnen des Tabs nicht', !frame.getAttribute('src'));
    await openTab(doc);
    check('Tab aktiv, Reiter Komplett-Layout sichtbar', window.__t.currentTabId === 'streaming' && !$(doc, '[data-st-pane-body="layout"]').hidden && $(doc, '[data-st-pane-body="kit"]').hidden);
    check('Reiter-Leiste: role=tablist + aria-selected', $(doc, '#stTabs').getAttribute('role') === 'tablist' && $(doc, '#stTabs [data-st-pane="layout"]').getAttribute('aria-selected') === 'true');
    const src = frame.getAttribute('src') || '';
    check('Vorschau lädt bei aktivem Tab (overlay=1, preview=1)', q(src, 'overlay') === '1' && q(src, 'preview') === '1' && q(src, 'room') === 'TESTROOM', src);
    if(HAS_API) check('API: layout=duo, style=clean (Standard)', q(src, 'layout') === 'duo' && q(src, 'style') === 'clean', src);
    else check('Fallback-Parameter: layout=fullscreen, style=modern (Clean Dark)', q(src, 'layout') === 'fullscreen' && q(src, 'style') === 'modern', src);
    check('4 Layout-Karten, Duo aktiv', doc.querySelectorAll('#stLayCards [data-st-layout]').length === 4 && $(doc, '#stLayCards .st-on').dataset.stLayout === 'duo');
    check('3 Stil-Karten, Clean Dark Standard', doc.querySelectorAll('#stStyCards [data-st-style]').length === 3 && $(doc, '#stStyCards .st-on').dataset.stStyle === 'clean');
    check('Farbthemen: 4 + Eigene', doc.querySelectorAll('#stThemes [data-st-theme]').length === 5);
    const urlInput = $(doc, '#stLayoutSource .st-url');
    check('OBS-URL-Feld + Größen-Chip 1920 × 1080', urlInput && q(urlInput.value, 'overlay') === '1' && $(doc, '#stLayoutSource .st-size').textContent === '1920 × 1080');
    check('Tray/buildOverlayUrl liefert dieselbe URL wie der Tab', window.buildOverlayUrl() === urlInput.value);
    $(doc, '#stLayCards [data-st-layout="bar"]').click(); await sleep(20);
    check('Nur Leiste -> layout=bar', q(window.buildOverlayUrl(), 'layout') === 'bar' && q(frame.getAttribute('src'), 'layout') === 'bar');
    check('Bildschirme bei "Nur Leiste" ausgeblendet', $(doc, '#stScreenSeg').parentNode.hidden === true);
    $(doc, '#stLayCards [data-st-layout="ds"]').click(); await sleep(20);
    check('Duo · DS -> screens=2', q(window.buildOverlayUrl(), 'screens') === '2' && $(doc, '#stScreenSeg .st-on').dataset.stScreens === '2');
    $(doc, '#stScreenSeg [data-st-screens="1"]').click(); await sleep(20);
    check('GBA-Bildschirm wählt wieder Duo', $(doc, '#stLayCards .st-on').dataset.stLayout === 'duo' && q(window.buildOverlayUrl(), 'screens') === '1');
    $(doc, '#stStyCards [data-st-style="pixel"]').click(); await sleep(20);
    check('Stil GBA-Pixel -> style=' + (HAS_API ? 'pixel' : 'gba'), q(window.buildOverlayUrl(), 'style') === (HAS_API ? 'pixel' : 'gba'));
    // Kopieren (Browser: navigator.clipboard)
    const copy = $(doc, '#stLayoutSource [data-st-copy]');
    copy.click(); await sleep(20);
    check('URL kopieren -> Zwischenablage', io.clip[io.clip.length - 1] === window.buildOverlayUrl(), io.clip);
    check('Rückmeldung "Kopiert"', $(doc, '#stLayoutSource [data-st-copy] .st-btn-lab').textContent === 'Kopiert');
    // In OBS ziehen
    const drag = $(doc, '#stLayoutSource [data-st-drag]');
    const dh = drag.getAttribute('href');
    check('Drag-Link: draggable + layer-width/height/name', drag.getAttribute('draggable') === 'true' && q(dh, 'layer-width') === '1920' && q(dh, 'layer-height') === '1080' && /Soullink/.test(q(dh, 'layer-name') || ''), dh);
    const store = {};
    const ev = new window.Event('dragstart', { bubbles: true }); ev.dataTransfer = { setData: (k, v) => { store[k] = v; }, effectAllowed: '' };
    drag.dispatchEvent(ev);
    check('dragstart setzt text/uri-list', store['text/uri-list'] === dh);
    const clickEv = new window.MouseEvent('click', { bubbles: true, cancelable: true });
    drag.dispatchEvent(clickEv);
    check('Klick auf Drag-Link navigiert nicht, zeigt Hinweis', clickEv.defaultPrevented && [...doc.querySelectorAll('.jx-toast')].some(t => /OBS/.test(t.textContent)));
    // Test-Alert im Komplett-Layout: Alerts-Ebene wird geladen
    $(doc, '#stTestBtn').click(); await sleep(20);
    const al = doc.getElementById('stPrevAlerts');
    check('Test-Alert legt Alerts-Ebene über die Vorschau', !al.hidden && q(al.getAttribute('src'), 'element') === 'alerts' && !q(al.getAttribute('src'), 'sound'), al.getAttribute('src'));
    // Baukasten
    await pane(doc, 'kit');
    check('Reiterwechsel: Layout-Vorschau entladen', frame.getAttribute('src') === 'about:blank' && al.getAttribute('src') === 'about:blank');
    const cards = [...doc.querySelectorAll('#stEls .st-el')].map(c => c.dataset.stEl);
    if(HAS_API) check('Baukasten = ovl2Elements() ohne Alerts', cards.join(',') === window.ovl2Elements({ mode:'soullink' }).map(e => e.id).filter(id => id !== 'alerts').join(','), cards);
    else check('Baukasten (Fallback): nur Bausteine, die das bisherige Overlay kann', cards.join(',') === 'links,badges,name,runinfo,moments,hud', cards);
    const PK = HAS_API ? 'persp' : 'player';
    const linksCard = $(doc, '#stEls [data-st-el="links"]');
    check('Karte: Titel, Größen-Chip, Beschreibung', linksCard.querySelector('.st-el-t b').textContent === 'Team-Links' && linksCard.querySelector('.st-size').textContent === '1272 × 168' && linksCard.querySelector('.st-el-d').textContent.length > 10);
    const lurl = linksCard.querySelector('[data-st-copy]').dataset.stCopy;
    check('Team-Links -> element=' + (HAS_API ? 'links&persp=1' : 'team&player=1'), q(lurl, 'element') === (HAS_API ? 'links' : 'team') && q(lurl, PK) === '1', lurl);
    check('Code-Hinweis zeigt die echten Parameter', linksCard.querySelector('.st-code').textContent.startsWith(HAS_API ? 'element=links' : 'element=team') && linksCard.querySelector('.st-code').textContent.includes(PK + '=1') && !/lang=|room=|style=/.test(linksCard.querySelector('.st-code').textContent), linksCard.querySelector('.st-code').textContent);
    linksCard.querySelector('[data-st-elopt$="|' + PK + '|2"]').click(); await sleep(20);
    const l2 = $(doc, '#stEls [data-st-el="links"] [data-st-copy]').dataset.stCopy;
    check('Option Spieler 2 -> ' + PK + '=2 (gespeichert)', q(l2, PK) === '2' && new RegExp('"' + PK + '":"2"').test(window.localStorage.getItem('soullinkStElOpts')), l2);
    check('Drag-Link der Karte mit Kartenmaßen', q($(doc, '#stEls [data-st-el="links"] [data-st-drag]').getAttribute('href'), 'layer-width') === '1272');
    await sleep(2600);
    const loaded = [...doc.querySelectorAll('#stEls iframe')].filter(f => (f.getAttribute('src') || '').includes('overlay=1')).length;
    check('Karten-Vorschauen laden gestaffelt (preview=1)', loaded === cards.length && [...doc.querySelectorAll('#stEls iframe')].every(f => q(f.getAttribute('src'), 'preview') === '1'), loaded);
    // Alerts
    await pane(doc, 'alerts');
    check('Baukasten-Vorschauen beim Reiterwechsel entladen', [...doc.querySelectorAll('#stEls iframe')].every(f => !f.getAttribute('src') || f.getAttribute('src') === 'about:blank'));
    const aurl = () => $(doc, '#stAlertSource .st-url').value;
    check('Alerts-URL: element=alerts, sound=1, dur=6, align=player', q(aurl(), 'element') === 'alerts' && q(aurl(), 'sound') === '1' && q(aurl(), 'dur') === '6' && q(aurl(), 'align') === 'player', aurl());
    check('7 Alert-Typen mit Pixel-Icons', doc.querySelectorAll('#stAlTypes [data-st-altype] svg.px-ic').length === 7);
    $(doc, '#stAlTypes [data-st-altype="small"]').click(); await sleep(10);
    check('Typ abgewählt -> types ohne small', q(aurl(), 'types') === 'death,catch,cap,shiny,evolve,attempt' && $(doc, '#stAlTypes [data-st-altype="small"]').getAttribute('aria-pressed') === 'false', aurl());
    $(doc, '#stAlDurSeg [data-st-dur="10"]').click(); await sleep(10);
    check('Dauer 10 s -> dur=10 (Schlüssel wie Feature 08)', q(aurl(), 'dur') === '10' && window.localStorage.getItem('soullinkS8AlertDur') === '10');
    const snd = doc.getElementById('stAlSound'); snd.checked = false; snd.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(10);
    check('Sound aus -> kein sound=1', !q(aurl(), 'sound') && window.localStorage.getItem('soullinkS8AlertSound') === '0');
    $(doc, '#stAlAlignSeg [data-st-align="center"]').click(); await sleep(10);
    check('Position Mitte -> align=center', q(aurl(), 'align') === 'center');
    check('Alerts-Vorschau geladen (stumm)', q(doc.getElementById('stAlPrevFrame').getAttribute('src'), 'element') === 'alerts');
    const before = io.sent.length;
    $(doc, '#stAlTests [data-st-test="death"]').click();
    $(doc, '#stAlTests [data-st-test="catch"]').click();
    const msgs = io.sent.slice(before).filter(m => m.payload && m.payload.type === 'alertTest');
    check('Test-Knopf sendet alertTest {alert:"death"}, gedrosselt', msgs.length === 1 && msgs[0].payload.alert === 'death', msgs.map(m => m.payload));
    check('Toast "gesendet"', [...doc.querySelectorAll('.jx-toast')].some(t => t.textContent.includes('Test-Alert')));
    // Timer ohne API
    await pane(doc, 'timer');
    if(HAS_API) check('Run-Timer mit Overlay 2.0: Knöpfe aktiv', !$(doc, '[data-st-timer="toggle"]').disabled && !$(doc, '#stTimerSub').textContent.includes('Overlay 2.0'));
    else check('Run-Timer ohne Overlay 2.0: Knöpfe aus, Hinweis', $(doc, '[data-st-timer="toggle"]').disabled && $(doc, '#stTimerSub').textContent.includes('Overlay 2.0'));
    // Sprache
    window.applyLanguage('en'); await sleep(30);
    check('EN: Reiter übersetzt', $(doc, '#stTabs [data-st-pane="kit"]').textContent === 'Building blocks');
    await pane(doc, 'layout');
    check('EN: URL mit lang=en', q(window.buildOverlayUrl(), 'lang') === 'en' && q(doc.getElementById('stPrevFrame').getAttribute('src'), 'lang') === 'en');
    check('EN: Maßstab-Label englisch', /^Live preview · scale 1:/.test(doc.getElementById('stPrevScale').textContent) || doc.getElementById('stPrevScale').textContent === '', doc.getElementById('stPrevScale').textContent);
    // Tastatur im Reiter
    const tabLayout = $(doc, '#stTabs [data-st-pane="layout"]');
    tabLayout.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await sleep(10);
    check('Pfeil rechts wechselt zum Baukasten', !$(doc, '[data-st-pane-body="kit"]').hidden);
    // Tab verlassen
    doc.querySelector('.tab[data-tab="links"]').click(); await sleep(20);
    check('Tab verlassen: alle Vorschauen entladen', [...doc.querySelectorAll('#panel-streaming iframe')].every(f => !f.getAttribute('src') || f.getAttribute('src') === 'about:blank'));
    check('Keine Emojis/Symbole im Tab', !BAD.test(doc.getElementById('panel-streaming').textContent));
    for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await sleep(5); }
    check('A: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  console.log('[B] Mit Overlay-2.0-API (Vertrag docs/features/overlay2.md)');
  {
    const { window, doc, errors, io, api } = makeDom({ api: true });
    await sleep(300); await window.boot(); await sleep(60);
    await openTab(doc);
    const lastUrl = () => io.api.filter(x => x[0] === 'url').slice(-1)[0];
    const src = doc.getElementById('stPrevFrame').getAttribute('src') || '';
    check('Layout-URL über ovl2Url (layout=duo, style=clean, theme=kanto)', q(src, 'layout') === 'duo' && q(src, 'style') === 'clean' && q(src, 'theme') === 'kanto' && q(src, 'preview') === '1', src);
    check('Layout-Namen aus ovl2Layouts', $(doc, '#stLayCards [data-st-layout="solo"] span').textContent === 'Solo · 1 Cam');
    $(doc, '#stLayCards [data-st-layout="ds"]').click(); await sleep(20);
    check('Duo · DS -> ovl2SetPrefs({layout:"ds", screens:"2"})', api().prefs.layout === 'ds' && api().prefs.screens === '2' && q(window.buildOverlayUrl(), 'screens') === '2');
    $(doc, '#stThemes [data-st-theme="custom"]').click(); await sleep(20);
    check('Eigene Farben -> Farbwähler + p1/p2/accent ohne #', !doc.getElementById('stCustom').hidden && doc.querySelectorAll('#stCustom input[type=color]').length === 3 && /^[0-9a-f]{6}$/.test(q(window.buildOverlayUrl(), 'p1') || ''), window.buildOverlayUrl());
    const col = $(doc, '#stCustom [data-st-color="p2"]'); col.value = '#112233'; col.dispatchEvent(new window.Event('input', { bubbles: true })); await sleep(400);
    check('Farbwähler -> p2=112233', q(window.buildOverlayUrl(), 'p2') === '112233', window.buildOverlayUrl());
    $(doc, '#stThemes [data-st-theme="neon"]').click(); await sleep(20);
    check('Thema Neon -> eigene Farben entfernt', q(window.buildOverlayUrl(), 'theme') === 'neon' && !q(window.buildOverlayUrl(), 'p1') && doc.getElementById('stCustom').hidden);
    check('Neon-Punkte mit # ergänzt', /background:\s*#20d9e6/i.test($(doc, '#stThemes [data-st-theme="neon"]').innerHTML) || /rgb\(32, 217, 230\)/.test($(doc, '#stThemes [data-st-theme="neon"]').innerHTML));
    check('Drag-Link über ovl2DragUrl', /layer-name=API/.test($(doc, '#stLayoutSource [data-st-drag]').getAttribute('href')));
    // Baukasten
    await pane(doc, 'kit');
    const cards = [...doc.querySelectorAll('#stEls .st-el')].map(c => c.dataset.stEl);
    check('Baukasten aus ovl2Elements, ohne Alerts (eigener Reiter)', cards.join(',') === 'links,graveyard,timer', cards);
    $(doc, '#stEls [data-st-el="graveyard"] [data-st-elopt$="|n|5"]').click(); await sleep(20);
    check('Friedhof n=5 -> Größe aus ovl2ElementSize 296 × 324', $(doc, '#stEls [data-st-el="graveyard"] .st-size').textContent === '296 × 324' && q($(doc, '#stEls [data-st-el="graveyard"] [data-st-copy]').dataset.stCopy, 'n') === '5');
    check('Timer-Karte ohne eigenes "total"-Segment', !$(doc, '#stEls [data-st-el="timer"] [data-st-elopt*="|total|"]'));
    check('Timer-URL: total=1 (Standard "+ gesamt")', q($(doc, '#stEls [data-st-el="timer"] [data-st-copy]').dataset.stCopy, 'total') === '1');
    // Alerts
    await pane(doc, 'alerts');
    check('Alert-Typen aus ovl2AlertTypes', $(doc, '#stAlTypes [data-st-altype="death"]').textContent === 'T-death');
    check('Alerts-URL über ovl2Url mit Layout für align=player', q($(doc, '#stAlertSource .st-url').value, 'element') === 'alerts' && q($(doc, '#stAlertSource .st-url').value, 'layout') === 'duo');
    const nSent = io.sent.length;
    $(doc, '#stAlTests [data-st-test="shiny"]').click(); await sleep(10);
    check('Test über ovl2TestAlert (kein eigener Broadcast)', io.api.some(x => x[0] === 'test' && x[1] === 'shiny') && io.sent.length === nSent);
    // Timer
    await pane(doc, 'timer');
    check('Timer-Knöpfe aktiv, Zeit 0:00:00', !$(doc, '[data-st-timer="toggle"]').disabled && $(doc, '#stTimerBig').textContent === '0:00:00');
    $(doc, '[data-st-timer="toggle"]').click(); await sleep(20);
    check('Start -> timerToggle, Anzeige läuft', io.api.some(x => x[0] === 'timerToggle') && $(doc, '#stTimerBig').textContent === '1:02:03' && $(doc, '#stTimerBig').classList.contains('st-running'));
    check('Knopf zeigt jetzt Pause', $(doc, '[data-st-timer="toggle"] .st-btn-lab').textContent === 'Pause');
    window.jxConfirm = async () => true;
    $(doc, '[data-st-timer="reset"]').click(); await sleep(30);
    check('Zurücksetzen (mit Bestätigung) -> timerReset', io.api.some(x => x[0] === 'timerReset') && $(doc, '#stTimerBig').textContent === '0:00:00');
    const autoSw = $(doc, '[data-st-auto="newTry"]'); autoSw.checked = false; autoSw.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(10);
    check('Schalter Auto-Neustart -> timerSetAuto({newTry:false})', io.api.some(x => x[0] === 'timerSetAuto' && x[1].newTry === false) && !$(doc, '[data-st-auto="newTry"]').checked);
    $(doc, '#stTimerCard [data-st-total="0"]').click(); await sleep(20);
    check('Todeszähler "dieser Versuch" -> total=0 im Timer-Baustein', q($(doc, '#stTimerEl [data-st-copy]').dataset.stCopy, 'total') === '0');
    api().tm.ms = 7200000; window.runHooks('timerChanged', {}); await sleep(10);
    check('Hook timerChanged zeichnet neu', $(doc, '#stTimerBig').textContent === '2:00:00');
    check('B: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }

  console.log('[C] Nuzlocke + Desktop-App');
  {
    const nz = sample(); nz.mode = 'nuzlocke';
    const { window, doc, errors, io } = makeDom({ sample: nz, desktop: true, storage: [['soullinkStPrefs', JSON.stringify({ layout:'duo' })], ['soullinkOv2Prefs', JSON.stringify({ layout:'duo' })]] });
    await sleep(300); await window.boot(); await sleep(60);
    await openTab(doc);
    const lays = [...doc.querySelectorAll('#stLayCards [data-st-layout]')].map(b => b.dataset.stLayout);
    check('Nuzlocke: nur Solo + Leiste, Duo-Einstellung wird Solo', lays.join(',') === 'solo,bar' && $(doc, '#stLayCards .st-on').dataset.stLayout === 'solo', lays);
    check('Nuzlocke: Farbpunkte ohne Spieler 2', $(doc, '#stThemes [data-st-theme="kanto"] .st-th-dots').children.length === 2);
    const chip = doc.getElementById('jdStreamNote');
    check('Desktop: Chip "Overlay-Server läuft · 127.0.0.1:7788"', chip && /Overlay-Server läuft · 127\.0\.0\.1:7788/.test(chip.textContent) && window.getComputedStyle(chip).display !== 'none', chip && chip.textContent);
    $(doc, '#stLayoutSource [data-st-copy]').click(); await sleep(20);
    check('Desktop: Kopieren über jonixDesktop.copyText', io.desk.length === 1 && io.desk[0] === window.buildOverlayUrl() && io.clip.length === 0);
    await pane(doc, 'kit');
    const urls = [...doc.querySelectorAll('#stEls [data-st-copy]')].map(b => b.dataset.stCopy);
    check('Nuzlocke: keine Spieler-2-Optionen/-URLs', urls.length > 0 && !urls.some(u => /player=2/.test(u)) && !doc.querySelector('#stEls [data-st-elopt$="|2"]'), urls);
    check('Hinweis "App muss laufen" im Chip-Titel', /Tracker laufen/.test(chip.getAttribute('title') || ''));
    check('C: keine JS-Fehler', errors.length === 0, errors.slice(0, 3));
    window.close();
  }
} catch (e) { fail++; console.log('  FAIL runtime: ' + (e.stack || e)); }

console.log('\nSTREAM-TAB: ' + pass + ' passed, ' + fail + ' failed');
if (fail) { console.log('STREAM-TAB FAILED'); process.exit(1); }
console.log('STREAM-TAB OK'); process.exit(0);
