// Feature-Test "trainer-sprites": Trainer-Bild beim aktuellen Level-Cap (Cap-Leiste, Cockpit) und im
// Briefing-Kopf. Prüft Zuordnung per Namens-Token für ALLE Kämpfe aller Editionen, dass jede Zuordnung auf eine
// mitgelieferte Datei zeigt (Datei existiert, PNG 80×80), Rivalen/Champion-Varianten, Umsortieren, Platzhalter,
// Blättern im Briefing, Sprach- und Spielwechsel.
// Aufruf: node tools/tests/trainer-sprites.mjs soullink-tracker.html [--coverage]
//         (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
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
const COVERAGE = process.argv.includes('--coverage');
const html = fs.readFileSync(file, 'utf8');
const ASSET_DIR = path.join(path.dirname(path.resolve(file)), 'overlay-assets', 'trainers');
let failed = 0, passed = 0;
function ok(cond, label, extra){ if(cond){ passed++; } else { failed++; console.log('  FAIL: ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const rooms = {
  ROOMTS: { mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 1,
    links: [ { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 19, caught: true, level: '5' } } ],
    deadLinks: [], team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: [], archive: [] },
};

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
    const table = () => {
      let code = null;
      const q = { eq(col, v){ if(col === 'id') code = v; return q; }, is(){ return q; },
        single: async () => rooms[code] ? ({ data: { state: JSON.parse(JSON.stringify(rooms[code])) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }),
        select(){ return q; } };
      return {
        select(){ return q; },
        update(row){ const u = { eq(col, v){ if(col === 'id') rooms[v] = row.state; return u; }, is(){ return u; }, select: async () => ({ data: [{ id: 'x' }], error: null }) }; return u; },
        upsert: async (row) => { rooms[row.id] = row.state; return { error: null }; },
        insert: async () => ({ error: null }),
      };
    };
    window.supabase = { createClient: () => ({ from: () => table(), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'ROOMTS');
    window.localStorage.setItem('soullinkWho_ROOMTS', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_ROOMTS', '1');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
const G = e => window.__G(e);
const capImg = () => { const i = doc.querySelector('#capBar .ts-sprite img'); return i ? i.getAttribute('src') : null; };
const fileOf = sel => { const s = doc.querySelector(sel); return s ? s.getAttribute('data-ts-file') : null; };

try {
  await sleep(100);
  const bs = doc.getElementById('bootScreen'); if (bs) bs.click();
  for (let i = 0; i < 60 && !G('appReady'); i++) await sleep(50);
  await sleep(150);
  ok(G('appReady') && G('roomCode') === 'ROOMTS', 'Raum gebootet');

  // ---------- Daten-Integrität: jede Datei existiert, ist ein 80×80-PNG, nichts Überzähliges im Ordner ----------
  const files = G('[...TS_FILES]');
  ok(files.length > 150, 'TS_FILES gefüllt', files.length);
  const onDisk = fs.existsSync(ASSET_DIR) ? fs.readdirSync(ASSET_DIR).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)) : [];
  for (const f of files) {
    const p = path.join(ASSET_DIR, f + '.png');
    if (!fs.existsSync(p)) { ok(false, 'Datei fehlt: ' + f); continue; }
    const b = fs.readFileSync(p);
    const png = b.slice(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    ok(png && b.readUInt32BE(16) === 80 && b.readUInt32BE(20) === 80, 'PNG 80×80: ' + f);
    ok(b.length < 8000, 'klein (<8 KB): ' + f, b.length);
  }
  const unused = onDisk.filter(f => !files.includes(f));
  ok(unused.length === 0, 'keine unregistrierten Dateien in overlay-assets/trainers', unused);

  // ---------- Jede Kampfliste jeder Edition trifft eine vorhandene Datei ----------
  // Ausnahme mit Absicht: Die Prüfung im Canyon von Poni (S/M, US/UM) ist die einzige Prüfung ohne Captain
  // (Bulbapedia S/M-Walkthrough Section 23 "The Captainless Trial"; Gegner nur Totem Grandiras). Dort gibt es keinen
  // Trainer zum Zeigen -> Silhouette (null), in beiden Sprachen.
  const NO_TRAINER = { sm: ['Vast Poni Canyon Trial'], usum: ['Vast Poni Canyon Trial'] };
  const order = G('GAME_ORDER');
  const cov = [];
  for (const g of order) {
    const fights = G('GAMES[' + JSON.stringify(g) + '].fights');
    let hit = 0; const miss = [];
    fights.forEach((f, i) => {
      const r = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify(f) + ')');
      if ((NO_TRAINER[g] || []).includes(f.nameEn)) {
        const rDe = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ name: f.name }) + ')');
        const rEn = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ nameEn: f.nameEn }) + ')');
        ok(r === null && rDe === null && rEn === null, 'Prüfung ohne Captain -> Silhouette: ' + g + '#' + i + ' (' + f.name + ')', [r, rDe, rEn]);
        hit++; return;
      }
      if (r && files.includes(r.file)) hit++; else miss.push(f.nameEn || f.name);
      ok(!!r && files.includes(r.file), 'Zuordnung ' + g + '#' + i + ' (' + (f.nameEn || f.name) + ')', r);
      // Beide Sprachen allein reichen (eigene Kampflisten haben oft nur einen Namen)
      const rDe = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ name: f.name }) + ')');
      const rEn = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ nameEn: f.nameEn }) + ')');
      ok(rDe && r && rDe.file === r.file, 'nur deutscher Name: ' + g + '#' + i + ' (' + f.name + ')', rDe);
      ok(rEn && r && rEn.file === r.file, 'nur englischer Name: ' + g + '#' + i + ' (' + f.nameEn + ')', rEn);
    });
    cov.push([g, hit, fights.length, miss]);
    // Umsortieren: Zuordnung hängt nicht an der Position
    const rev = fights.slice().reverse();
    const same = rev.every(f => { const a = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify(f) + ')'); return a || (NO_TRAINER[g] || []).includes(f.nameEn); });
    ok(same, 'umsortierte Liste ' + g);
  }
  if (COVERAGE) { console.log('Abdeckung:'); cov.forEach(([g, h, n, m]) => console.log('  ' + g.padEnd(9) + h + '/' + n + (m.length ? '  fehlend: ' + m.join(', ') : ''))); }

  // ---------- Generationspassende Varianten, Rivalen, Champion ----------
  const R = (g, en, de) => { const r = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ nameEn: en, name: de }) + ')'); return r && r.file; };
  ok(R('rb', 'Brock (Pewter City Gym)', 'Rocko (Arena Marmoria City)') === 'brock-gen1rb', 'rb: Rocko Gen-1-RB');
  ok(R('yellow', 'Brock (Pewter City Gym)', 'Rocko (Arena Marmoria City)') === 'brock-gen1', 'Gelb: Rocko Gen-1');
  ok(R('frlg', 'Brock (Pewter City Gym)', 'Rocko (Arena Marmoria City)') === 'brock-gen3', 'FRLG: Rocko Gen-3');
  ok(R('hgss', 'Brock (Pewter City Gym)', 'Rocko (Arena Marmoria City)') === 'brock', 'HGSS: Rocko (Gen-4-Standard)');
  ok(R('gs', 'Brock (Pewter City Gym)', 'Rocko (Arena Marmoria City)') === 'brock-gen2', 'GS: Kanto-Arena per Namens-Suche');
  ok(R('rb', 'Champion (Rival)', 'Champion (Rivale)') === 'blue-gen1rbchampion', 'rb: Champion-Rivale');
  ok(R('frlg', 'Rival 3 (S.S. Anne)', 'Rivale 3 (S.S. Anne)') === 'blue-gen3', 'FRLG: Rivale Blau');
  ok(R('crystal', 'Rival 2 (Azalea Town)', 'Rivale 2 (Azalea City)') === 'silver-gen2', 'Kristall: Rivale Silber');
  ok(R('hgss', 'Rival 2 (Azalea Town)', 'Rivale 2 (Azalea City)') === 'silver', 'HGSS: Rivale Silber');
  ok(R('rs', 'Rival 1 (Route 103)', 'Rivale 1 (Route 103)') === 'may-gen3rs', 'RS: Rivalin Maike');
  ok(R('dp', 'Rival 1 (Route 203)', 'Rivale 1 (Route 203)') === 'barry', 'DP: Rivale Barry');
  ok(R('b2w2', 'Rival 1 (Hugh, Aspertia City)', 'Rivale 1 (Matisse, Eventura City)') === 'hugh', 'S2W2: Matisse');
  ok(R('b2w2', 'Cheren (Aspertia City Gym)', 'Cheren (Arena Eventura City)') === 'cheren-gen5bw2', 'S2W2: Cheren als Arenaleiter');
  ok(R('xy', 'Rivals (Route 4, Vaniville Town)', 'Rivalen (Route 4, Escissia)') === 'shauna', 'XY: Rivalen-Gruppe');
  ok(R('xy', 'Rival (Route 7)', 'Rivale (Route 7)') === 'serena', 'XY: Rivalin Serena');
  ok(R('bw', 'Ghetsis (N\'s Castle)', 'G-Cis (Ns Schloss)') === 'ghetsis-gen5bw', 'SW: G-Cis vor N (frühester Treffer)');
  ok(R('swsh', 'Bea/Allister (Stow-on-Side Gym)', 'Bea/Allister (Arena Stow-on-Side)') === 'bea', 'SwSh: Doppel-Arena -> erster Name');
  ok(R('oras', 'Drake (Elite Four)', 'Dragan (Top Vier)') === 'drake-gen3', 'ORAS: Dragan fällt auf vorhandene Variante');
  ok(R('frlg', 'Falkner (x)', '') === 'falkner', 'Falk in FRLG: keine Gen-3-Variante -> Grundname');
  ok(R('xy', 'Lysandre (Lysandre Labs)', 'Flordelis (Flordelis Labor)') === null, 'bekannter Trainer ohne Datei -> null (Platzhalter)');
  ok(R('frlg', 'Falkenberg', 'Falkenberg') === null, 'Token nur als ganzes Wort');
  // Gen 6–8: neue deutsche Namen, Captains bei Prüfungen, neue Kämpfe
  const RD = (g, de) => { const r = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ name: de }) + ')'); return r && r.file; };
  const RE = (g, en) => { const r = G('tsResolve(' + JSON.stringify(g) + ', ' + JSON.stringify({ nameEn: en }) + ')'); return r && r.file; };
  ok(RD('sm', 'Marlon (Hokulani-Berg)') === 'molayne' && RE('b2w2', 'Marlon (Humilau City Gym)') === 'marlon', 'Marlon: deutsch = Molayne (Alola), englisch = Benson (Einall)');
  ok(RD('usum', 'Tracys Prüfung (Plätscherhügel)') === 'lana' && RD('usum', 'Matsurikas Prüfung (Dorf des Seevolkes)') === 'mina', 'Totem-Prüfung zeigt den Captain');
  ok(RD('xy', 'Tierno & Trovato (Route 7)') === 'tierno', 'X/Y: Tierno & Trovato -> Tierno');
  ok(RE('oras', 'Wally (Victory Road)') === 'wally', 'ORAS: Heiko');
  // Fehlende Pflichtkämpfe
  ok(R('platinum', 'Mars (Valley Windworks)', 'Mars (Windkraftwerk)') === 'mars' && R('platinum', 'Jupiter (Team Galactic Eterna Building)', 'Jupiter (Galaktik-Gebäude von Ewigenau)') === 'jupiter' &&
    R('platinum', 'Saturn (Galactic HQ)', 'Saturn (Team Galaktik Zentrale)') === 'saturn' && R('platinum', 'Cyrus (Distortion World)', 'Zyrus (Zerrwelt)') === 'cyrus', 'Platin: Mars, Jupiter, Saturn, Zyrus');
  ok(R('dp', 'Mars & Jupiter (Spear Pillar, Multi Battle)', 'Mars & Jupiter (Speersäule)') === 'mars', 'Speersäule: Mars & Jupiter -> Mars (frühester Treffer)');
  ok(R('platinum', 'Rival (Route 201)', 'Rivale (Route 201)') === 'barry', 'Platin: Rivale Route 201 = Barry');
  ok(R('hgss', 'Archer (Goldenrod Radio Tower)', 'Atlas (Radio-Turm Dukatia City)') === 'archer' && RD('hgss', 'Atlas (Radio-Turm Dukatia City)') === 'archer', 'HGSS: Atlas = Archer');
  ok(R('bw', 'Bianca (Route 2)', 'Bell (Route 2)') === 'bianca' && R('bw', 'N (Accumula Town)', 'N (Gavina)') === 'n', 'SW: Bell, N');
  ok(R('b2w2', 'Ghetsis (Giant Chasm)', 'G-Cis (Riesengrotte)') === 'ghetsis' && R('bw', 'Ghetsis (N\'s Castle)', 'G-Cis (Schloss von N)') === 'ghetsis-gen5bw', 'G-Cis: S2W2-Bild, SW behält gen5bw');
  ok(RD('xy', 'Trovato (Route 19)') === 'trevor' && RD('xy', 'Sannah (Route 19)') === 'shauna' && RD('xy', 'Tierno (Route 5)') === 'tierno', 'X/Y: Trovato, Sannah, Tierno');
  ok(R('hgss', 'Petrel (Goldenrod Radio Tower)', 'Lambda (Radio-Turm Dukatia City)') === 'petrel' && RD('xy', 'Professor Platan (Mosaia)') === 'sycamore' &&
    R('platinum', 'Saturn (Valor Cavern)', 'Saturn (Kühnheitsgrotte)') === 'saturn' && R('bw', 'Bianca (Castelia Gate)', 'Bell (Stratos-Tor)') === 'bianca', 'Runde 2: Lambda, Platan, Saturn, Bell');
  ok(RD('oras', 'Heiko (Malvenfroh City)') === 'wally' && R('usum', 'Lana/Mallow (Lush Jungle)', 'Tracy/Maho (Schattendschungel)') === 'lana', 'ORAS Heiko Malvenfroh, USUM Tracy/Maho');
  ok(RD('sm', 'Hapu’u (Inselkönigin)') === 'hapu' && RD('sm', "Hapu'u (Inselkönigin)") === 'hapu', 'Hapu’u (auch mit geradem Apostroph)');
  ok(RD('swsh', 'Betys 1 (Galar-Mine 1)') === 'bede' && RD('swsh', 'Mary 3 (Score-Stadion)') === 'marnie', 'S/S: Betys, Mary');
  ok(RD('sm', 'Hau 1 (Iki-Ruinen)') === 'hau' && RD('sm', 'Lana (Wasser-Prüfung)') === 'lana', 'alte deutsche Namen aus älteren Räumen');
  ok(R('frlg', 'Hans Wurst', 'Hans Wurst') === null, 'unbekannter Kampf -> null');

  // ---------- Cap-Leiste ----------
  ok(capImg() === 'overlay-assets/trainers/brock-gen3.png', 'Cap-Leiste: Rocko', capImg());
  const pair = doc.querySelector('#capBar .ts-pair');
  ok(pair && pair.contains(doc.getElementById('capBarFightName')), 'Cap-Leiste: Sprite + Text im gemeinsamen Rahmen');
  ok(pair && pair.parentNode.contains(doc.getElementById('capBarNext')), 'Cap-Leiste: Knöpfe bleiben in derselben Zeile');
  ok(doc.querySelectorAll('#capBar .ts-sprite').length === 1, 'Cap-Leiste: genau ein Sprite');
  ok(/Rocko/.test(doc.querySelector('#capBar .ts-sprite').title), 'Cap-Leiste: Titel = Kampfname');
  const imgEl = doc.querySelector('#capBar .ts-sprite img');
  G('renderCapBar()');
  ok(doc.querySelector('#capBar .ts-sprite img') === imgEl, 'gleicher Kampf -> Bild wird nicht neu erzeugt (kein Flackern)');
  doc.getElementById('capBarNext').click(); await sleep(20);
  ok(capImg() === 'overlay-assets/trainers/blue-gen3.png', 'Cap weiter -> Rivale Blau', capImg());
  ok(doc.querySelectorAll('#capBar .ts-sprite').length === 1, 'nach Cap-Wechsel weiterhin ein Sprite');
  ok(G('state.levelCapIndex') === 2, 'Cap-Index 2');

  // CSS: pixelig
  const css = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n');
  ok(/\.ts-sprite img\{[^}]*image-rendering:pixelated/.test(css), 'image-rendering: pixelated');

  // ---------- Cockpit ----------
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(fileOf('#ncVitalsBody .ts-sprite') === 'blue-gen3', 'Cockpit: Sprite zum Cap', fileOf('#ncVitalsBody .ts-sprite'));
  ok(!!doc.querySelector('#ncVitalsBody .nc-hero-cap b'), 'Cockpit: Level-Block bleibt');
  G('ncRenderCockpit(true)'); await sleep(10);
  ok(doc.querySelectorAll('#ncVitalsBody .ts-sprite').length === 1, 'Cockpit: nach Neu-Render genau ein Sprite');

  // ---------- Briefing: Kopf folgt dem angezeigten Kampf, Blättern ändert den Cap nicht ----------
  G("nav.showTab('briefing')"); await sleep(30);
  ok(fileOf('#gbRoot .gb-navmid .ts-sprite') === 'blue-gen3', 'Briefing: Sprite im Kopf', fileOf('#gbRoot .gb-navmid .ts-sprite'));
  ok(doc.querySelector('#gbRoot .gb-navmid .ts-sprite').classList.contains('ts-brief'), 'Briefing: große Variante');
  ok(!!doc.querySelector('#gbRoot .gb-navmid .ts-navtext .gb-fightname'), 'Briefing: Kampfname bleibt im Kopf');
  doc.querySelector('#gbRoot [data-gb-act="next"]').click(); await sleep(30);
  ok(fileOf('#gbRoot .gb-navmid .ts-sprite') === 'misty-gen3', 'Briefing geblättert -> Misty', fileOf('#gbRoot .gb-navmid .ts-sprite'));
  ok(G('state.levelCapIndex') === 2 && capImg() === 'overlay-assets/trainers/blue-gen3.png', 'Blättern ändert Cap-Sprite nicht');
  ok(doc.querySelectorAll('#gbRoot .ts-sprite').length === 1, 'Briefing: genau ein Sprite');

  // ---------- Platzhalter bei unbekanntem Kampf ----------
  G("state.fights[2].name = 'Hans Wurst'; state.fights[2].nameEn = 'Hans Wurst'; renderCapBar();");
  const ph = doc.querySelector('#capBar .ts-sprite');
  ok(ph && ph.classList.contains('ts-empty') && ph.querySelector('svg.ts-ph') && !ph.querySelector('img'), 'unbekannter Kampf -> Pixel-Silhouette');
  ok(ph && !/[\u{1F300}-\u{1FAFF}]/u.test(ph.textContent), 'Platzhalter ohne Emoji');

  // ---------- Umsortierte Kampfliste im Raum ----------
  G('state.fights = GAMES.frlg.fights.map(f => Object.assign({}, f)).reverse(); state.levelCapIndex = 0; renderCapBar();');
  ok(capImg() === 'overlay-assets/trainers/blue-gen3champion.png', 'umsortiert: Index 0 = Champion', capImg());

  // ---------- Spielwechsel ----------
  G("state.game = 'dp'; state.fights = GAMES.dp.fights.map(f => Object.assign({}, f)); state.levelCapIndex = GAMES.dp.fights.length - 1; renderAll();");
  await sleep(20);
  ok(capImg() === 'overlay-assets/trainers/cynthia-gen4.png', 'Spielwechsel DP -> Cynthia', capImg());

  // ---------- Sprachwechsel: Titel englisch ----------
  G("applyLanguage('en')"); await sleep(30);
  ok(/Champion Cynthia/.test(doc.querySelector('#capBar .ts-sprite').title), 'Titel nach Sprachwechsel');
  ok(doc.querySelectorAll('#capBar .ts-sprite').length === 1, 'nach Sprachwechsel ein Sprite');

  // ---------- Leere Kampfliste ----------
  G('state.fights = []; state.levelCapIndex = 0; renderCapBar();');
  ok(!!doc.querySelector('#capBar .ts-sprite.ts-empty'), 'ohne Kämpfe: Platzhalter, kein Fehler');

  const errs = errors.filter(e => !/Not implemented|scrollIntoView/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler', errs.slice(0, 3));
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}
console.log(`trainer-sprites: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
