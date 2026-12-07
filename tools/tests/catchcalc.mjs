// Feature-Test 17 "fix-catchcalc": Fangrechner je Generation gegen Bulbapedia-Referenzwerte.
// Teil A: Rechen-Abschnitt "Fangchancen-Rechner" wird aus dem Inline-Script herausgeschnitten und isoliert
//         in einer node:vm ausgeführt (nur Datentabellen + GAMES-Generationen als Stub, kein DOM).
// Teil B: jsdom-Boot wie tools/smoke.mjs – UI-Verhalten (Ballliste, Tauchball-Label Gen 3, Gen-8-Eingaben,
//         Top 3 ohne Meisterball, Sprachwechsel, Nuzlocke-Raum, alter Raum).
// Aufruf: SOULLINK_HARNESS=<repo>/tools node tools/tests/catchcalc.mjs soullink-tracker.html
// Referenzwerte sind in den Kommentaren von Hand nach den Bulbapedia-Formeln ("Catch rate", Ball-Artikel)
// nachgerechnet – die Tests prüfen also nicht den Code gegen sich selbst.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const near = (x, y, tol) => Math.abs(x - y) <= tol;

// ---------------------------------------------------------------- Teil A: isolierte Rechenfunktionen
console.log('[A] Rechenfunktionen isoliert (vm)');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
const grab = re => { const m = script.match(re); if(!m) throw new Error('nicht gefunden: ' + re); return m[0]; };
const secStart = script.indexOf('// ================= Fangchancen-Rechner =================');
const secEnd = script.indexOf("document.getElementById('catchFalseSwipeBtn')", secStart);
if(secStart < 0 || secEnd < 0) throw new Error('Fangrechner-Abschnitt nicht gefunden');
const gamesSrc = grab(/const GAMES = \{[\s\S]*?\n\};/);
const gamesStub = 'const GAMES = {' + [...gamesSrc.matchAll(/^\s*(\w+):\s*\{id:'\w+'.*?generation:(\d)/gm)].map(m => m[1] + ':{generation:' + m[2] + '}').join(',') + '};';
const code = [
  grab(/const CAPTURE_RATE = \{[\s\S]*?\};/), grab(/const WEIGHT_HG = \{[\s\S]*?\};/), grab(/const BASE_SPEED = \{[\s\S]*?\};/),
  gamesStub, 'const state = {game:null}; const t = k => k;',
  script.slice(secStart, secEnd),
  ';globalThis.__cc = { catchProbability, catchGenFor, catchChanceGen1, catchChanceGen2, catchChanceGen34, catchChanceGen5plus, nestBallMult, timerBallMult, heavyBallAdj, levelBallMult, ballListFor, BALL_AVAILABILITY, BALL_DEFS, GAMES, CAPTURE_RATE };'
].join('\n');
const sandbox = {}; vm.createContext(sandbox); vm.runInContext(code, sandbox);
const cc = sandbox.__cc;
// Standard-Situation, einzelne Felder je Test überschreiben
const ctx = o => Object.assign({ gameId:'frlg', speciesId:19, rate:255, hpPct:100, status:'none', wildLevel:5, ownLevel:5, turn:1,
  firstTurn:false, fishing:false, diving:false, caveNight:false, noBadge8:false, isWaterBug:false, isUltraBeast:false }, o, { gen: cc.catchGenFor(o.gameId || 'frlg') });
const P = (ball, o) => cc.catchProbability(ball, ctx(o));

// 1) FRLG, Pokéball vs Rattata (Fangrate 255), 100 % KP, kein Status – Gen III/IV-Formel:
//    a = 255·1·(3M−2M)/(3M) = 85; b = 1048560 / ⌊√⌊√⌊16711680/85⌋⌋⌋ = 1048560/⌊√⌊√196608⌋⌋ = 1048560/⌊√443⌋ = 1048560/21 = 49931
//    p = (49931/65536)^4 = 0,33694 (Näherung a/255 = 33,3 %)
check('1 FRLG Pokéball vs Rattata 100% = 33.69%', near(P('poke', { gameId:'frlg', rate:255 }), Math.pow(49931/65536, 4), 1e-9), P('poke', { rate:255 }));
// 2) FRLG, Hyperball vs Mewtu (3), 1 % KP, Schlaf: a = ⌊⌊3·2⌋·298/300⌋ = ⌊5,96⌋ = 5, Schlaf ×2 = 10;
//    16711680/10 = 1671168, √ = 1292, √1292 = 35 → b = ⌊1048560/35⌋ = 29958 → p = (29958/65536)^4 = 4,37 %
check('2 FRLG Hyperball vs Mewtu 1% Schlaf = 4.37%', near(P('ultra', { gameId:'frlg', speciesId:150, rate:3, hpPct:1, status:'sleep' }), Math.pow(29958/65536, 4), 1e-9));
// 3) Gen 1 (Rot/Blau), Pokéball, Fangrate 45, 100 % KP, Schlaf (Bulbapedia "Approximate probability", exakt für Fangrate ≤ 230):
//    p = 25/256 + (45+1)/256 · (f+1)/256 mit f = ⌊255·4/12⌋ = 85  →  25/256 + 46/256·86/256 = 15,80 %  (alter Code: 12,5 %)
check('3 Gen1 Pokéball Rate 45 Schlaf = 15.80%', near(P('poke', { gameId:'rb', speciesId:1, rate:45, status:'sleep' }), 25/256 + (46/256)*(86/256), 1e-12));
// 4) Gen 1, Hyperball vs schlafendes Mewtu mit vollen KP: 25/151 + 4/151·86/256 = 17,45 % → ⌀ ≈ 5,7 Bälle
//    (Bulbapedia: "a sleeping Mewtwo with full HP may, on average, be caught in about six Ultra Balls in Generation I")
const p4 = P('ultra', { gameId:'rb', speciesId:150, rate:3, status:'sleep' });
check('4 Gen1 Hyperball Mewtu Schlaf ≈ 6 Bälle im Schnitt', near(p4, 25/151 + (4/151)*(86/256), 1e-12) && Math.round(1/p4) === 6, 1/p4);
// 5) Gen 2 (Gold), Pokéball vs Rattata 100 %: a = max(⌊255·100/300⌋,1) = 85, gefangen wenn Zufall 0..255 ≤ a → p = 86/256 = 33,59 %
check('5 Gen2 Pokéball vs Rattata = 86/256', near(P('poke', { gameId:'gs', rate:255 }), 86/256, 1e-12));
// 6) Gen 2 Levelball-Bug (KP/Status werden übersprungen): Fangrate 45, Level 5 vs 5 → 1×, a = 45 → p = 46/256 = 17,97 %
check('6 Gen2 Levelball ignoriert KP: 46/256', near(P('level', { gameId:'crystal', speciesId:16, rate:45 }), 46/256, 1e-12));
// 7) Gen 5 (Schwarz/Weiß), Hyperball vs Mewtu 100 % KP: a = 100·4096·3·2/300 = 8192 → p ≈ (8192/1044480)^0,75 = (2/255)^0,75 = 2,63 %
//    (vorher wurde die Gen-3-Formel benutzt: 0,78 %)
const p7 = P('ultra', { gameId:'bw', speciesId:150, rate:3 });
check('7 Gen5 Hyperball Mewtu 100% ≈ 2.63%', near(p7, Math.pow(2/255, 0.75), 0.0006), p7);
// 8) Gen 5, Hyperball vs Mewtu 1 % KP, Schlaf: a = ⌊298·4096·6/300⌋ = 24412, ×2,5 = 61030 → p ≈ (61030/1044480)^0,75 = 11,9 %
const p8 = P('ultra', { gameId:'bw', speciesId:150, rate:3, hpPct:1, status:'sleep' });
check('8 Gen5 Hyperball Mewtu 1% Schlaf ≈ 11.9%', near(p8, Math.pow(61030/1044480, 0.75), 0.001), p8);
// 9) Gen 6 (X/Y) gleicht Gen 5 bis auf Rundung (Bulbapedia: "the odds of success ... are the same in Generation VI as in Generation V")
check('9 Gen6 ≈ Gen5 (Rundung)', near(P('ultra', { gameId:'xy', speciesId:150, rate:3 }), p7, 0.0006));
// 10) HGSS Mondball vs Piepi (150): Aprikoko-Ball wirkt auf die Fangrate, max. 255 → 255 → wie Fall 1: a = 85 → 33,69 % (alter Code ≈ 78 %)
check('10 HGSS Mondball Piepi: Fangrate auf 255 gedeckelt', near(P('moon', { gameId:'hgss', speciesId:35, rate:150 }), Math.pow(49931/65536, 4), 1e-9));
// 11) Gen 8 (Schwert/Schild), Pokéball, Fangrate 255, Level 5, 100 %: a = 100·4096·255/300 = 348160, Level-Bonus (30−5)/10 = 2,5 → 870400
//     → p ≈ (870400/1044480)^0,75 = 87,2 %
const p11 = P('poke', { gameId:'swsh', speciesId:831, rate:255 });
check('11 Gen8 Level-Bonus eingerechnet ≈ 87.2%', near(p11, Math.pow(870400/1044480, 0.75), 0.001), p11);
// 12) Gen 8 Orden-Malus: Wild 10 > eigenes 5, ohne 8. Orden → a = ⌊348160·2⌋ = 696320 · 410/4096 = 69700 → p ≈ (69700/1044480)^0,75 = 13,1 %
const p12 = P('poke', { gameId:'swsh', speciesId:831, rate:255, wildLevel:10, ownLevel:5, noBadge8:true });
check('12 Gen8 Orden-Malus ×410/4096 ≈ 13.1%', near(p12, Math.pow(69700/1044480, 0.75), 0.001), p12);
check('12b Gen8 ohne Malus, wenn eigenes Level höher', P('poke', { gameId:'swsh', rate:255, wildLevel:10, ownLevel:12, noBadge8:true }) > 0.7);
// 13) BDSP rechnet mit der Gen-8-Formel, obwohl GAMES.bdsp.generation = 4
check('13 BDSP: Fang-Generation 8', cc.catchGenFor('bdsp') === 8 && cc.GAMES.bdsp.generation === 4);
// 14) Ultrabestien (Gen 7): Ultraball 5×, alle anderen 410/4096×
const ubUltra = P('ultra', { gameId:'usum', speciesId:793, rate:45 }), ubBeast = P('beast', { gameId:'usum', speciesId:793, rate:45, isUltraBeast:true });
const ubUltraReal = P('ultra', { gameId:'usum', speciesId:793, rate:45, isUltraBeast:true });
check('14 Ultrabestie: Ultraball (Beast Ball) >> Hyperball', ubBeast > ubUltraReal * 10 && ubUltraReal < ubUltra, { ubBeast, ubUltraReal });
check('14b Ultraball (Beast Ball) gegen normale Pokémon nur 410/4096×', P('beast', { gameId:'usum', speciesId:19, rate:255 }) < P('poke', { gameId:'usum', speciesId:19, rate:255 }) / 5);
// 15) Schwerball: Sonne/Mond setzt negative Fangrate auf 0 (unmöglich), USUM auf 1 (Tanhel: Rate 3, 95,2 kg → 3−20 < 0)
check('15 SM Schwerball Tanhel unmöglich, USUM möglich', P('heavy', { gameId:'sm', speciesId:374, rate:3 }) === 0 && P('heavy', { gameId:'usum', speciesId:374, rate:3 }) > 0);

console.log('[A2] Ball-Multiplikatoren je Generation');
// Timerball (Bulbapedia "Timer Ball"): Runde 11 = 10 Runden vergangen → Gen 3/4: 2×, Gen 5+: 4×
check('Timerball Runde 11: Gen4 2× / Gen5 4×', cc.timerBallMult(11, 4) === 2 && cc.timerBallMult(11, 5) === 4 && cc.timerBallMult(1, 3) === 1);
check('Timerball Runde 5: Gen3 1.4× / Gen5 1+4·1229/4096', near(cc.timerBallMult(5, 3), 1.4, 1e-12) && near(cc.timerBallMult(5, 5), 1 + 4*1229/4096, 1e-12));
// Bulbapedia "Catch rate": "maximum 4× (at 30 turns) Gen III-IV" → Runde 31 = 30 vergangene Runden = 4×; Runde 30 = 3,9×
check('Timerball Gen3 Runde 31 = 4× (Runde 30 = 3.9×), Runde 40 bleibt 4×', cc.timerBallMult(31, 3) === 4 && near(cc.timerBallMult(30, 3), 3.9, 1e-12) && cc.timerBallMult(40, 4) === 4);
// Nestball (Bulbapedia "Nest Ball"): Gen 3/4 (40−L)/10; Gen 5 ⌊(41−L)·4096/10⌋/4096 auch bei L30 (4505/4096); Gen 6+ ab L30 1×
check('Nestball L5: Gen3 3.5× / Gen5 14745/4096', near(cc.nestBallMult(5, 3), 3.5, 1e-12) && cc.nestBallMult(5, 5) === 14745/4096);
check('Nestball L30: Gen5 4505/4096 / Gen6 1×', cc.nestBallMult(30, 5) === 4505/4096 && cc.nestBallMult(30, 6) === 1 && cc.nestBallMult(1, 4) === 3.9);
// Levelball: gleiches Level = 1× (Bulbapedia "Level Ball"); GSC: 4× erst wenn ⌊eigenes/2⌋ > wild (pokecrystal)
check('Levelball gleiches Level 1×', cc.levelBallMult(5, 5, 4) === 1 && cc.levelBallMult(5, 5, 2) === 1);
check('Levelball doppelt: HGSS 4× / GSC 2×', cc.levelBallMult(10, 5, 4) === 4 && cc.levelBallMult(10, 5, 2) === 2 && cc.levelBallMult(20, 5, 7) === 8);
// Schwerball-Stufen (Bulbapedia "Heavy Ball"): Relaxo 460 kg, Stahlos 400 kg, Rizeros 120 kg, Geowaz 300 kg, Tauros 88,4 kg
check('Schwerball GSC: Relaxo +40, Stahlos +30', cc.heavyBallAdj(143, 'gs') === 40 && cc.heavyBallAdj(208, 'gs') === 30);
check('Schwerball HGSS: Rizeros −20, Geowaz +20', cc.heavyBallAdj(112, 'hgss') === -20 && cc.heavyBallAdj(76, 'hgss') === 20);
check('Schwerball Gen7: Relaxo +30 (keine +40-Stufe)', cc.heavyBallAdj(143, 'sm') === 30 && cc.heavyBallAdj(112, 'sm') === 0);
check('Schwerball Kristall-Bug: Tauros +40, in Gold −20', cc.heavyBallAdj(128, 'crystal') === 40 && cc.heavyBallAdj(128, 'gs') === -20);
const M = (ball, o) => cc.BALL_DEFS[ball].mult(ctx(o));
check('Flottball: DP 4× / BW 5×', M('quick', { gameId:'dp', firstTurn:true }) === 4 && M('quick', { gameId:'bw', firstTurn:true }) === 5);
check('Finsterball: Gen4-6 3.5× / Gen7 3×', M('dusk', { gameId:'xy', caveNight:true }) === 3.5 && M('dusk', { gameId:'sm', caveNight:true }) === 3);
check('Netzball: Gen6 3× / Gen7 3.5×', M('net', { gameId:'oras', isWaterBug:true }) === 3 && M('net', { gameId:'usum', isWaterBug:true }) === 3.5);
check('Köderball: GSC 3× / Gen7 5× / Gen8 4×', M('lure', { gameId:'gs', fishing:true }) === 3 && M('lure', { gameId:'sm', fishing:true }) === 5 && M('lure', { gameId:'swsh', fishing:true }) === 4);
check('Mondball: GSC immer 1×, HGSS Pii 4×, Gen7 Piepi 4× / Pixi 1×', M('moon', { gameId:'gs', speciesId:30 }) === 1 && M('moon', { gameId:'hgss', speciesId:173 }) === 4 && M('moon', { gameId:'sm', speciesId:35 }) === 4 && M('moon', { gameId:'sm', speciesId:36 }) === 1);
check('Turboball: GSC Magnetilo 4× / Gallopa 1×, HGSS Gallopa 4×', M('fast', { gameId:'gs', speciesId:81 }) === 4 && M('fast', { gameId:'gs', speciesId:78 }) === 1 && M('fast', { gameId:'hgss', speciesId:78 }) === 4);
check('Safariball: SwSh 1× / BDSP 1.5×', M('safari', { gameId:'swsh' }) === 1 && M('safari', { gameId:'bdsp' }) === 1.5);
// Safariball ignoriert KP/Status (Safari-Spiel) – mit 1 % KP gleich wie mit 100 %
check('Safariball rechnet immer mit vollen KP', P('safari', { gameId:'dp', rate:45, hpPct:1, status:'sleep' }) === P('safari', { gameId:'dp', rate:45 }));

console.log('[A3] Ball-Verfügbarkeit je Edition');
const ids = g => cc.ballListFor(g).map(b => b.id);
const allGames = Object.keys(cc.GAMES);
check('jede Edition hat einen BALL_AVAILABILITY-Eintrag (außer Gen 1)', allGames.every(g => cc.GAMES[g].generation === 1 || Array.isArray(cc.BALL_AVAILABILITY[g])), allGames.filter(g => !cc.BALL_AVAILABILITY[g]));
check('ORAS/SM/USUM/SwSh/BDSP: mehr als Pokéball + Meisterball', ['oras','sm','usum','swsh','bdsp'].every(g => ids(g).length > 8));
check('GSC ohne Safariball, DP mit Safariball', !ids('gs').includes('safari') && !ids('crystal').includes('safari') && ids('dp').includes('safari'));
check('S2W2 ohne Traumball, SwSh mit Traumball', !ids('b2w2').includes('dream') && ids('swsh').includes('dream'));
check('BDSP ohne Aprikoko-Bälle, mit Safariball', !ids('bdsp').some(b => ['level','lure','moon','fast','heavy'].includes(b)) && ids('bdsp').includes('safari'));
check('SM/USUM/SwSh mit Ultraball (Beast Ball)', ['sm','usum','swsh'].every(g => ids(g).includes('beast')));
check('alle Bälle haben eine Definition', allGames.every(g => cc.ballListFor(g).every(b => typeof b.mult === 'function')));

// ---------------------------------------------------------------- Teil B: UI im jsdom
console.log('[B] UI (jsdom-Boot)');
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});
// Alter Raum ohne neue Felder (Feature 17 legt keine state-Felder an)
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'rs', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
  links: [ { id: 'l1', route: 'Route 101', p1: { dex: 263, caught: true, level: '3' }, p2: { dex: 265, caught: true, level: '3' } } ],
  deadLinks: [], team: ['l1', null, null, null, null, null], fights: null, cheats: []
};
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
      update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__t = { get state(){ return state; } };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));
const wait = ms => new Promise(r => setTimeout(r, ms));
const vis = el => !!el && el.style.display !== 'none';
const opts = () => [...doc.querySelectorAll('#catchBallSelect option')].map(o => o.value);
const setGame = g => { window.__t.state.game = g; window.renderCatchCalc(); };
const setVal = (id, v) => { const el = doc.getElementById(id); if(el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new window.Event('change', { bubbles: true })); };

try {
  await window.boot();
  await wait(50);
  const catchTab = doc.querySelector('.tab[data-tab="catch"]');
  if(catchTab) catchTab.click();
  setVal('catchSpecies', 'Pikachu');
  const diveLabel = () => doc.querySelector('#catchContextWrap [data-ball="dive"] span').textContent;
  check('RS: Tauchball-Label "unter Wasser"', /Unter Wasser/i.test(diveLabel()) && !/Surfen/.test(diveLabel()), diveLabel());
  check('RS: Gen-8-Checkbox ausgeblendet', !vis(doc.querySelector('[data-catch-gen="8"]')));
  // Ergebnis als Ball-Karten (Design-Umbau Paket C): Liste 1 = gewählter Ball, Liste 2 = Top 3, je mit Balken
  check('RS: Ergebnis-Listen gerendert', doc.querySelectorAll('#catchResultWrap .cc-list').length === 2 && doc.querySelectorAll('#catchResultWrap .cc-ball .cc-bar').length === 4);
  check('RS: Ball-Icons statt Emojis', doc.querySelectorAll('#catchResultWrap .cc-ball-n svg.px-ic-pokeball').length === 4);
  const top3 = () => [...doc.querySelectorAll('#catchResultWrap .cc-list')[1].querySelectorAll('.cc-ball-n')].map(el => el.textContent.trim());
  check('Top 3 ohne Meisterball/Safariball', top3().length === 3 && !top3().includes('Meisterball') && !top3().includes('Safariball'), top3());
  // Timerball über die UI: Eingabe erlaubt Runde 31, dort erreicht Gen 3 die 4× (vorher bei 30 gedeckelt → 3,9×)
  setGame('emerald');
  check('Emerald: Rundenfeld erlaubt mehr als 30', Number(doc.getElementById('catchTurn').max) >= 31);
  const timerP = turn => { setVal('catchTurn', turn); return window.computeCatchRows().rows.find(r => r.id === 'timer').p; };
  setVal('catchSpecies', 'Mewtwo'); // Fangrate 3, damit die Chance nicht schon bei 100 % klebt
  const tp30 = timerP(30), tp31 = timerP(31), tp40 = timerP(40);
  check('Emerald UI: Runde 31 > Runde 30, Runde 40 = Runde 31 (4× erreicht)', tp31 > tp30 && tp40 === tp31, { tp30, tp31, tp40 });
  setVal('catchTurn', 1); setVal('catchSpecies', 'Pikachu');
  const levelLabel = () => doc.querySelector('#catchContextWrap [data-ball="level"] span').textContent;
  setGame('oras');
  check('ORAS: Tauchball-Label nennt den Bulbapedia-Widerspruch', /widersprüchlich/.test(diveLabel()), diveLabel());
  check('ORAS: Level-Label nur Levelball', /Levelball/.test(levelLabel()) && !/Gen-8/.test(levelLabel()), levelLabel());
  setGame('dp');
  check('DP: Tauchball-Label "Surfen / Angeln / unter Wasser"', /Surfen/.test(diveLabel()), diveLabel());
  check('DP: Safariball in der Auswahl', opts().includes('safari'));
  setVal('catchBallSelect', 'safari');
  check('Safariball gewählt → Hinweis sichtbar', !!doc.querySelector('#catchResultWrap .cc17-hint'));
  setGame('gs');
  check('Gold/Silber: kein Safariball', !opts().includes('safari') && opts().includes('moon'));
  check('Gold/Silber: Gen-2-Hinweis nennt Mondball-Bug', /Mondball/.test(doc.getElementById('catchNote').textContent));
  setGame('swsh');
  check('SwSh: Gen-8-Checkbox + eigenes Level sichtbar', vis(doc.querySelector('label[data-catch-gen="8"]')) && vis(doc.getElementById('catchOwnLevel').parentElement));
  check('SwSh: Ultraball/Traumball gelistet, deutsche Namen', opts().includes('beast') && [...doc.querySelectorAll('#catchBallSelect option')].some(o => o.textContent === 'Flottball'));
  check('SwSh: Hinweis Gen 8 + kritische Fänge', /Gen 8/.test(doc.getElementById('catchNote').textContent) && /kritische/.test(doc.getElementById('catchNote').textContent));
  setGame('bdsp');
  check('BDSP: Gen-8-Checkbox sichtbar, eigenes Level sichtbar trotz fehlendem Levelball', vis(doc.querySelector('label[data-catch-gen="8"]')) && vis(doc.getElementById('catchOwnLevel').parentElement) && !opts().includes('level'));
  check('BDSP: Level-Label ohne Levelball', /Gen-8-Malus/.test(levelLabel()) && !/Levelball/.test(levelLabel()), levelLabel());
  setVal('catchSpecies', 'Bidoof'); setVal('catchWildLevel', 30); setVal('catchOwnLevel', 10); setVal('catchBallSelect', 'poke');
  const chanceOf = () => doc.querySelector('#catchResultWrap .cc-ball-p').textContent.replace(',', '.');
  const before = parseFloat(chanceOf());
  setVal('catchNoBadge8', true);
  const after = parseFloat(chanceOf());
  check('BDSP: Orden-Malus senkt die Chance deutlich', after < before / 3, { before, after });
  setVal('catchNoBadge8', false);
  // Sprachwechsel
  window.applyLanguage('en');
  check('EN: Checkbox-Label übersetzt', doc.querySelector('[data-i18n="cc17NoBadge8"]').textContent === 'Fewer than 8 badges (Gen 8 penalty)');
  check('EN: Ballnamen englisch', [...doc.querySelectorAll('#catchBallSelect option')].some(o => o.textContent === 'Quick Ball'));
  setGame('emerald');
  check('EN: Tauchball-Label Gen 3 englisch', diveLabel() === 'Underwater while diving (Dive Ball)', diveLabel());
  window.applyLanguage('de');
  check('DE zurück: Tauchball-Label Gen 3 deutsch', /Unter Wasser/.test(diveLabel()), diveLabel());
  // Nuzlocke-Raum: Rechner hängt nicht vom Modus ab
  window.__t.state.mode = 'nuzlocke';
  setGame('platinum');
  check('Nuzlocke: Rechner rendert', doc.querySelectorAll('#catchResultWrap .cc-list').length === 2);
  check('keine neuen state-Felder (alter Raum bleibt unverändert)', !Object.keys(window.__t.state).some(k => /^cc17|catchcalc/i.test(k)));
} catch (e) {
  errors.push('test: ' + (e.stack || e));
}
if(errors.length){ console.log('ERRORS:\n' + errors.join('\n')); fail += errors.length; }
console.log(`\ncatchcalc: ${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
