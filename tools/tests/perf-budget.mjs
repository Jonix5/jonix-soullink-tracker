// Test Feature 21 "perf": Render-Budget und Zähl-Wächter.
// Aufruf: node tools/tests/perf-budget.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
//
// Bewusst KEINE harten Millisekunden-Grenzen, die auf langsamen Rechnern flackern: Zeiten werden relativ zueinander
// verglichen (gleicher Prozess, gleiche Daten, Median) oder als Aufrufzahlen geprüft. Die einzige absolute Grenze ist
// sehr großzügig (Faktor ~10 über dem gemessenen Wert) und fängt nur echte Ausreißer (z. B. O(n³) oder Render-Schleifen).
setTimeout(() => { console.log('TIMEOUT: test did not finish in 300s'); process.exit(2); }, 300000);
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
function ok(cond, label) { if (cond) { passed++; } else { failed++; console.log('  FAIL: ' + label); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// Großer, realistischer Raum: N Links (gemischt offen/gefangen/verloren, Dupes, Level über Cap), Friedhof, Events
function bigState(n) {
  const ago = m => new Date(Date.now() - m * 60000).toISOString();
  const mon = (i, side) => ({ dex: 1 + ((i * 37 + (side === 'p2' ? 11 : 0)) % 386), caught: i % 9 !== 4, level: String(5 + (i % 50)), nick: i % 3 ? 'N' + i : '' });
  const links = [];
  for (let i = 0; i < n; i++) links.push({ id: 'l' + i, route: i % 7 === 3 ? 'Route ' + (i % 25 + 1) : 'Route ' + (i + 1), p1: mon(i, 'p1'), p2: i % 13 === 7 ? { dex: 0, caught: false, level: '' } : mon(i, 'p2') });
  const deadLinks = [];
  for (let i = 0; i < Math.round(n / 6); i++) deadLinks.push({ id: 'd' + i, route: 'Höhle ' + i, p1: mon(i + 500, 'p1'), p2: mon(i + 500, 'p2'), death: { at: ago(300 - i), by: 'p1', victim: 'both', cause: 'crit', killer: 'Trainer ' + i, levels: { p1: '12', p2: '12' } } });
  const events = [];
  for (let i = 0; i < Math.min(400, n * 3); i++) events.push({ id: 'e' + i, ts: ago(600 - i), try: 1, type: i % 4 === 0 ? 'encounter' : 'catch', by: i % 2 ? 'p2' : 'p1', linkId: 'l' + (i % n), route: 'Route ' + i, side: i % 2 ? 'p2' : 'p1', dex: 1 + (i % 150) });
  return { mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1, 2, 3], tryCount: 2, levelCapIndex: 3, rev: 3,
    links, deadLinks, team: links.filter(l => l.p1.caught && l.p2.caught && l.p2.dex).slice(0, 6).map(l => l.id), fights: null, cheats: [], events };
}

async function run(sample, query) {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function () { return { createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0 }, type: '' }; }, createGain() { return { connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }, destination: {}, currentTime: 0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
      window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      let stored = JSON.parse(JSON.stringify(sample));
      let stamp = 1; window.__sb = { selects: 0, full: 0, light: 0, setStored(s) { stored = s; stamp++; } };
      const tbl = {
        select(cols) { return { eq() { return { single: async () => { window.__sb.selects++;
          if (cols === 'updated_at') { window.__sb.light++; return { data: { updated_at: 'T' + stamp }, error: null }; }
          window.__sb.full++; return { data: { state: JSON.parse(JSON.stringify(stored)) }, error: null }; } }; } }; },
        upsert: async (row) => { stored = row.state; stamp++; return { error: null }; },
        update(row) { const q = { eq() { return q; }, is() { return q; }, select: async () => { stored = JSON.parse(JSON.stringify(row.state)); stamp++; return { data: [{ id: 'PERF01' }], error: null }; } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on() { return this; }, subscribe() { return this; }, send: async () => 'ok', track: async () => {}, presenceState: () => ({}) }), removeChannel() {} }) };
      window.localStorage.setItem('soullink_lang', 'de');
      window.localStorage.setItem('soullink_room', 'PERF01');
      window.localStorage.setItem('soullinkWho_PERF01', 'p1');
    }
  });
  const { window } = dom;
  for (const s of [...window.document.querySelectorAll('script:not([src])')]) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, set state(v){ state = v; }, get perf(){ return perf; }, get rt(){ return rt; }, get tab(){ return currentTabId; } };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (!query && typeof window.boot === 'function') { try { await window.boot(); } catch (e) { errors.push('boot: ' + (e.stack || e)); } }
  await sleep(100);
  return { window, errors, api: window.__t };
}

// Aufrufzähler: umhüllt globale Funktionen (Neuzuweisung, wie es die Features selbst tun)
function countCalls(window, names) {
  const c = {};
  names.forEach(n => { const f = window[n]; c[n] = 0; window[n] = function () { c[n]++; return f.apply(this, arguments); }; });
  return c;
}
const time = (fn, reps) => { const a = []; for (let i = 0; i < reps; i++) { const t0 = performance.now(); fn(); a.push(performance.now() - t0); } return median(a); };

const N = 40;   // jsdom ist pro DOM-Änderung langsam (siehe performance.md) – 40 Links reichen für Zähl- und Verhältnis-Prüfungen
const { window, errors, api } = await run(bigState(N));
const d = window.document;
ok(errors.length === 0, 'keine Fehler beim Boot: ' + errors.slice(0, 3).join(' | '));
ok(api && api.perf && typeof window.ucEditorFor === 'function' && typeof window.overlayRowStamp === 'function', 'Slot 21 geladen (perf, ucEditorFor, overlayRowStamp)');

// ---------- 1) Aufrufzahlen: renderAll rendert jede Ansicht genau einmal, keine Render-Schleifen ----------
console.log('1: Aufrufe je Aktion');
window.nav.showTab('links'); await sleep(20);
{
  const c = countCalls(window, ['renderLinks', 'renderDex', 'renderTeam', 'renderGraveyard', 'renderCapBar', 'renderAll']);
  window.renderAll(); await sleep(50);
  ok(c.renderAll === 1 && c.renderLinks === 1 && c.renderDex === 1 && c.renderTeam === 1 && c.renderGraveyard === 1 && c.renderCapBar === 1,
    'renderAll: je Ansicht genau 1 Aufruf ' + JSON.stringify(c));
  const r0 = api.perf.stats.rulesComputed;
  window.renderAll(); await sleep(50);
  ok(api.perf.stats.rulesComputed - r0 === 0, 'rulesAnalyze: unveränderter Stand wird nicht neu berechnet (Cache), ' + (api.perf.stats.rulesComputed - r0) + 'x');
  // Realtime-Update vom Partner: genau ein renderAll, Regel-Analyse genau einmal neu
  for (const k in c) c[k] = 0;
  const s = JSON.parse(JSON.stringify(api.state)); s.rev = (s.rev || 0) + 1; s.links[3].p2.level = '77';
  window.__sb.setStored(s);
  if (d.activeElement && d.activeElement.blur) d.activeElement.blur();
  await window.applyRemoteChanges(); await sleep(50);
  ok(c.renderAll === 1 && c.renderLinks === 1, 'Partner-Update: 1x renderAll, 1x renderLinks ' + JSON.stringify(c));
  ok(api.perf.stats.rulesComputed - r0 === 1, 'rulesAnalyze nach Partner-Update genau einmal neu berechnet (' + (api.perf.stats.rulesComputed - r0) + 'x)');
  ok(/77/.test(d.querySelector('#linksBody .lrow[data-link-id="l3"] .c-lv[data-side="p2"]')?.textContent || ''), 'Partner-Level steht in der Zeile');
}

// ---------- 2) Pokédex: nur neu bauen, wenn sich etwas Sichtbares ändert ----------
console.log('2: Pokédex-Cache');
{
  const st = api.perf.stats;
  const fam0 = d.querySelector('#dexList > .family-row');
  const b0 = st.dexBuilt, s0 = st.dexSkipped;
  api.state.links[4].p1.level = '42'; window.renderAll();               // Level ist im Pokédex nicht zu sehen
  ok(st.dexBuilt === b0 && st.dexSkipped > s0 && d.querySelector('#dexList > .family-row') === fam0, 'Level-Änderung: Pokédex nicht neu gebaut');
  window.nav.showTab('dex'); await sleep(10);
  ok(st.dexBuilt === b0 && d.querySelector('#dexList > .family-row') === fam0, 'Tab öffnen ohne Änderung: kein Neuaufbau');
  api.state.links[6].p1.caught = !api.state.links[6].p1.caught; window.renderAll();
  ok(st.dexBuilt === b0 + 1, 'Fang-Status geändert: Pokédex neu gebaut');
  const cached = d.getElementById('dexList').innerHTML + d.getElementById('summaryBar').innerHTML + d.getElementById('checkResult').innerHTML;
  window.perfNoCache = true; window.renderDex(); window.perfNoCache = false;
  const fresh = d.getElementById('dexList').innerHTML + d.getElementById('summaryBar').innerHTML + d.getElementById('checkResult').innerHTML;
  ok(cached === fresh, 'Pokédex: gecachter Stand == frisch gebauter Stand');
  const inp = d.getElementById('dexSearch'); inp.value = 'pika'; inp.dispatchEvent(new window.Event('input', { bubbles: true })); await sleep(10);
  const nFam = d.querySelectorAll('#dexList > .family-row').length;
  ok(nFam >= 1 && nFam < 10, 'Suche filtert weiterhin (' + nFam + ' Familien)');
  inp.value = ''; inp.dispatchEvent(new window.Event('input', { bubbles: true })); await sleep(10);
  ok(d.querySelectorAll('#dexList > .family-row').length > 100, 'Suche leeren: volle Liste zurück');
  window.nav.showTab('links'); await sleep(20);
}

// ---------- 3) Zeilen-Vorlagen: Dekorationen doppeln sich nicht, DOM stabil über mehrere Renders ----------
console.log('3: Zeilen-Vorlagen');
{
  window.renderLinks();
  const a = d.getElementById('linksBody').innerHTML;
  window.renderLinks(); window.renderLinks();
  const b = d.getElementById('linksBody').innerHTML;
  ok(a === b, 'renderLinks 3x hintereinander: identisches HTML (keine doppelten Pills/Marken)');
  ok(d.querySelectorAll('#linksBody > .lrow').length === N, 'alle ' + N + ' Zeilen da');
  // Änderung an einem Link wird übernommen (Vorlage wird nicht fälschlich wiederverwendet)
  api.state.links[10].p1.level = '99';
  window.renderLinks();
  ok(/99/.test(d.querySelector('#linksBody .lrow[data-link-id="l10"] .c-lv[data-side="p1"]')?.textContent || ''), 'geänderter Link wird neu gezeichnet');
  // Editor öffnen/schließen funktioniert mit Vorlagen
  window.ucOpenEditor('l12');
  ok(!!d.querySelector('#linksBody .lrow-editor[data-link-id="l12"]') && d.querySelector('#linksBody .lrow[data-link-id="l12"]').getAttribute('aria-expanded') === 'true', 'Editor öffnet unter der Zeile');
  ok(window.ucEditorFor('l12') === d.querySelector('#linksBody .lrow-editor[data-link-id="l12"]') && window.ucEditorFor('l11') === null, 'ucEditorFor findet nur den offenen Editor');
  window.ucCloseEditor();
  ok(!d.querySelector('#linksBody .lrow-editor'), 'Editor schließt');
  // Team-Karten: Vorlagen-Klon == frisch geparst
  window.renderTeam(); window.renderTeam();
  const cachedTeam = d.getElementById('teamAvailableWrap').innerHTML;
  window.perfNoCache = true; window.renderTeam(); window.perfNoCache = false;
  ok(cachedTeam === d.getElementById('teamAvailableWrap').innerHTML && d.querySelectorAll('#teamAvailableWrap .avail-card').length > 0, 'Team-Karten: Vorlagen-Klon == frisch geparst');
  // Links: Vorlagen-Klon == frisch geparst
  const cachedLinks = d.getElementById('linksBody').innerHTML;
  window.perfNoCache = true; window.renderLinks(); window.perfNoCache = false;
  ok(cachedLinks === d.getElementById('linksBody').innerHTML, 'Links: Vorlagen-Klon == frisch geparst');
}

// ---------- 4) routeKeyFor-Cache liefert dasselbe wie ohne Cache ----------
console.log('4: Caches');
{
  const texts = ['Route 1', 'route 1', 'R1', 'Vertania-Wald', 'Vertania Wald', 'Mondberg', 'Mt. Moon', 'Map 3-19', 'Unbekannt 123', '', 'Azuria City (Nord)'];
  const first = texts.map(t => window.routeKeyFor(t, 'frlg'));
  const second = texts.map(t => window.routeKeyFor(t, 'frlg'));
  ok(JSON.stringify(first) === JSON.stringify(second) && first[0] === first[1] && first[0] === first[2] && first[0] !== null, 'routeKeyFor stabil + Normalisierung wie vorher: ' + JSON.stringify(first.slice(0, 4)));
  // rulesAnalyze-Cache reagiert auf Änderungen (Dupe entsteht)
  const before = window.rulesAnalyze().counts.dupe;
  const src = api.state.links[0];
  api.state.links.push({ id: 'dupeX', route: 'Route 999', p1: { dex: src.p1.dex, caught: true, level: '5' }, p2: { dex: 150, caught: true, level: '5' } });
  const after = window.rulesAnalyze().counts.dupe;
  ok(after > before, 'rulesAnalyze erkennt neuen Dupe trotz Cache (' + before + ' -> ' + after + ')');
  api.state.links.pop();
  ok(window.rulesAnalyze().counts.dupe === before, 'nach Entfernen wieder der alte Stand');
}

// ---------- 5) Relatives Zeit-Budget ----------
console.log('5: Zeit (relativ)');
{
  window.nav.showTab('links'); await sleep(20);
  // Referenz im selben Prozess: alle perf-Caches aus (so rechnete die App vorher)
  window.perfNoCache = true;
  const full = time(() => window.renderAll(), 3);
  window.perfNoCache = false;
  window.renderAll();
  const cached = time(() => window.renderAll(), 3);
  console.log('   renderAll ' + N + ' Links (jsdom): ohne Caches ' + full.toFixed(0) + ' ms, mit Caches ' + cached.toFixed(0) + ' ms');
  // In jsdom dominiert dessen eigener Overhead (siehe performance.md) – daher hier nur "nicht teurer" als Grenze ...
  ok(cached < full * 1.1, 'renderAll mit Caches nicht teurer als ohne (' + (cached / full * 100).toFixed(0) + ' % < 110 %)');
  // ... und die klar messbare Einzelersparnis: Pokédex bei unverändertem Stand
  window.perfNoCache = true; const dexFull = time(() => window.renderDex(), 3); window.perfNoCache = false;
  window.renderDex(); const dexCached = time(() => window.renderDex(), 3);
  console.log('   renderDex: neu gebaut ' + dexFull.toFixed(0) + ' ms, unverändert ' + dexCached.toFixed(1) + ' ms');
  ok(dexCached < dexFull * 0.3, 'Pokédex unverändert: < 30 % der Neuaufbau-Zeit (' + (dexCached / dexFull * 100).toFixed(0) + ' %)');
  // jsdom ist hier ~30x langsamer als Chromium (Named-Property-Cache, siehe performance.md) -> nur grobe Notbremse
  ok(cached < 60000, 'absolute Notbremse: renderAll mit ' + N + ' Links unter 60 s in jsdom (' + cached.toFixed(0) + ' ms)');
  // Skalierung: 2x Links darf nicht (deutlich) mehr als ~3x kosten (fängt O(n²)-Rückfälle in Hooks)
  const extra = bigState(2 * N).links.slice(N).map((l, i) => Object.assign(l, { id: 'x' + i }));
  api.state.links = api.state.links.concat(extra);
  window.renderAll();
  const cached2 = time(() => window.renderAll(), 3);
  console.log('   renderAll ' + (2 * N) + ' Links: ' + cached2.toFixed(0) + ' ms (Faktor ' + (cached2 / cached).toFixed(2) + ')');
  ok(cached2 < cached * 3.2, 'Skalierung ' + N + ' -> ' + (2 * N) + ' Links höchstens ~linear (Faktor ' + (cached2 / cached).toFixed(2) + ' < 3.2)');
}

// ---------- 6) Overlay: 3-s-Poll lädt den ganzen Raum nur bei geändertem updated_at ----------
console.log('6: Overlay-Poll');
{
  const ov = await run(bigState(20), '?overlay=1&room=PERF01&element=runinfo&lang=de');
  const sb = ov.window.__sb;
  await sleep(7000);   // Polls bei 0 s (voll), 3 s (Stempel neu -> voll), 6 s (Stempel gleich -> nur Stempel)
  ok(sb.full === 2 && sb.light >= 2, 'Overlay: unveränderter Raum -> nur Zeitstempel-Abfrage (voll ' + sb.full + ', leicht ' + sb.light + ')');
  const s = JSON.parse(JSON.stringify(ov.api.state)); s.tryCount = 9; sb.setStored(s);
  await sleep(3200);
  ok(sb.full === 3 && /9/.test(ov.window.document.querySelector('.ov2-runinfo')?.textContent || ''), 'Overlay: geänderter Stempel -> Raum geladen, Versuch 9 sichtbar (voll ' + sb.full + ')');
  ok(ov.errors.length === 0, 'Overlay ohne Fehler: ' + ov.errors.slice(0, 2).join(' | '));
  ov.window.close();
}

ok(errors.length === 0, 'keine Laufzeitfehler: ' + errors.slice(0, 3).join(' | '));
console.log((failed ? 'FAILED' : 'OK') + ' perf-budget: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
