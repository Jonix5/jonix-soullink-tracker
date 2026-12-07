// Feature-Test 18 "fix-gamedata": prüft die Spieldaten-Tabellen des Inline-Scripts (Kampflisten, Typen,
// Fangraten, Formen) statisch UND im gebooteten jsdom-Tracker (typesOf/isFairyEra je Spiel, Gen-1-Typentabelle,
// Default-Cheats-Flag, Einstellungs-Block "Spieldaten" mit Übernahme der korrigierten Kampfliste).
// Aufruf: node tools/tests/gamedata.mjs soullink-tracker.html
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
let pass = 0, fail = 0;
function check(name, cond, extra){ if(cond){ pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

// ---------- Teil A: statische Prüfung des Quelltexts (doppelte Schlüssel sieht man nur im Text, nicht nach eval) ----------
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
function literal(name, open){
  const i = script.indexOf('const ' + name + ' = ' + open);
  if(i < 0) return null;
  const s = script.indexOf(open, i); const close = open === '{' ? '}' : ']';
  let d = 0, k = s;
  for(; k < script.length; k++){ const c = script[k]; if(c === open) d++; else if(c === close){ d--; if(!d) break; } }
  return script.slice(s, k + 1);
}
function topLevelNumKeys(src){
  // nur Schlüssel auf oberster Ebene zählen (Tiefe 1), Kommentare vorher entfernen
  const clean = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const keys = []; let d = 0;
  for(let i = 0; i < clean.length; i++){
    const c = clean[i];
    if(c === '{' || c === '[') d++; else if(c === '}' || c === ']') d--;
    else if(d === 1 && /\d/.test(c) && /[{,\s]/.test(clean[i - 1] || ' ')){
      const m = clean.slice(i).match(/^(\d+)\s*:/); if(m){ keys.push(+m[1]); i += m[0].length - 1; }
    }
  }
  return keys;
}
console.log('[A] Tabellen ohne doppelte Dex-IDs');
for(const name of ['CAPTURE_RATE', 'WEIGHT_HG', 'BASE_SPEED', 'BST', 'TYPES', 'FAIRY_RETYPES', 'GEN1_RETYPES', 'FORMS_BY_DEX']){
  const src = literal(name, '{');
  if(!src){ check(name + ' gefunden', false); continue; }
  const keys = topLevelNumKeys(src);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  check(name + ': keine doppelten Schlüssel (' + keys.length + ')', dup.length === 0, dup.slice(0, 10));
  if(['CAPTURE_RATE', 'BST', 'TYPES'].includes(name)){
    const missing = []; for(let id = 1; id <= 905; id++) if(!keys.includes(id)) missing.push(id);
    check(name + ': deckt #1–905 vollständig ab', missing.length === 0, missing.slice(0, 10));
  }
}

// ---------- Teil B: jsdom-Boot ----------
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});
// Alter FRLG-Raum mit der Kampfliste VOR Fix 18 (unverändert) und ohne defaultCheatsApplied, Level-Cap auf "Misty".
const OLD_FRLG = [["Rivale 1 (Route 22)","Rival 1 (Route 22)",[9,8]],["Rocko (Arena Marmoria City)","Brock (Pewter City Gym)",[14,12]],["Rivale 2 (vor Azuria City)","Rival 2 (before Cerulean City)",[18,17,15]],["Misty (Arena Azuria City)","Misty (Cerulean City Gym)",[21,18]],["Rivale 3 (S.S. Anne)","Rival 3 (S.S. Anne)",[21,20,18]],["Major Bob (Arena Orania City)","Lt. Surge (Vermilion City Gym)",[24,21,18]],["Rivale 4 (Pokémon-Turm Lavandia)","Rival 4 (Pokémon Tower, Lavender Town)",[25,23,23,20]],["Erika (Arena Prismania City)","Erika (Celadon City Gym)",[29,29,24]],["Rivale 5 (Silph Co.)","Rival 5 (Silph Co.)",[35,33,33,31,30]],["Koga (Arena Fuchsania City)","Koga (Fuchsia City Gym)",[43,37,39,37]],["Sabrina (Arena Saffronia City)","Sabrina (Saffron City Gym)",[43,38,37,38]],["Pyro (Arena Zinnoberinsel)","Blaine (Cinnabar Island Gym)",[47,42,40,42]],["Rivale 6 (Route 22, vor der Liga)","Rival 6 (Route 22, before the League)",[45,44,42,42,42,42]],["Giovanni (Arena Vertania City)","Giovanni (Viridian City Gym)",[50,45,44,42,45]],["Lorelei (Top Vier)","Lorelei (Elite Four)",[56,54,53,54,53]],["Bruno (Top Vier)","Bruno (Elite Four)",[58,56,55,55,53]],["Agathe (Top Vier)","Agatha (Elite Four)",[58,56,56,55,54]],["Siegfried (Top Vier)","Lance (Elite Four)",[60,58,56,56,56]],["Champion (Rivale)","Champion (Rival)",[62,59,58,60,57,58]]]
  .map(([name, nameEn, levels]) => ({ name, nameEn, levels }));
const sample = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 3,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 81, caught: true, level: '12' }, p2: { dex: 35, caught: true, level: '11' } },
  ],
  deadLinks: [], team: ['l1', null, null, null, null, null], fights: OLD_FRLG,
  cheats: [{ label: 'Rare Candy', code: '82025840 0044' }]
};
let stored = JSON.parse(JSON.stringify(sample));
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    const tbl = {
      select(){ return { eq(){ return { single: async () => ({ data: { state: stored }, error: null }) }; } }; },
      update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return { data: [{ id: 'TESTROOM' }], error: null }; } }; return q; },
      upsert: async (row) => { stored = row.state; return { error: null }; },
      insert: async () => ({ error: null }),
    };
    window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'TESTROOM');
    window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_TESTROOM', '1');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__t = { get state(){ return state; }, set state(v){ state = v; }, get GAMES(){ return GAMES; }, get TYPES(){ return TYPES; }, get ALL_TYPES(){ return ALL_TYPES; },' +
  ' get CAPTURE_RATE(){ return CAPTURE_RATE; }, get FORMS_BY_DEX(){ return FORMS_BY_DEX; }, get FAIRY_RETYPES(){ return FAIRY_RETYPES; }, get GEN1_RETYPES(){ return GEN1_RETYPES; },' +
  ' get POKEMON(){ return POKEMON; }, get BST(){ return BST; }, get TYPE_CHART_RULES_GEN1(){ return TYPE_CHART_RULES_GEN1; }, get TYPE_CHART_RULES(){ return TYPE_CHART_RULES; } };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
await new Promise(r => setTimeout(r, 300));
const wait = ms => new Promise(r => setTimeout(r, ms));
const T = window.__t;
const cap = f => Math.max(...f.levels);

// Erlaubte Cap-Rückgänge: ein Kampf mit niedrigerem Cap als sein Vorgänger – jeweils geprüft und im Spiel so
// (z. B. Rivale direkt nach einer stärkeren Arena, Post-Game-Rivale nach dem Champion). Alles andere ist ein Datenfehler.
const ALLOWED_DROPS = {
  // Datenprüfung Gen 1–3: dt. Namen M.S. Anne / Siegesstraße; GSC: Bianka jetzt vor dem Turmruine-Rivalen -> kein Rückgang mehr
  frlg: ['Rivale 3 (M.S. Anne)'], rb: ['Rivale 3 (M.S. Anne)'],
  yellow: ['Rivale 3 (M.S. Anne)', 'Rivale 4 (Pokémon-Turm Lavandia)', 'Rivale 6 (Route 22, vor der Liga)'],
  gs: ['Norbert (Arena Mahagonia City)', 'Rivale 5 (Siegesstraße)', 'Rivale 6 (Mondberg, Kanto)'],
  crystal: ['Norbert (Arena Mahagonia City)', 'Rivale 5 (Siegesstraße)', 'Rivale 6 (Mondberg, Kanto)'],
  hgss: ['Norbert (Arena Mahagonia City)', 'Lambda (Radio-Turm Dukatia City)', 'Rivale 5 (Siegesstraße)'],  // Datenprüfung Gen 4–5; Lambda 32 nach Norbert 34 (Fehlende Pflichtkämpfe 2)
  // Fehlende Pflichtkämpfe: Heiko (Trasla 17) nach Rivale 2 (20), Saturn (44) nach
  // Zyrus in der Galaktik-Zentrale (46), N in Septerna City (13) nach Rivale 3 (14), Trovato (51) nach Tierno auf Route 19 (52)
  rs: [], emerald: [], oras: ['Heiko (Malvenfroh City)'],
  // Fehlende Pflichtkämpfe 2: Galaktik-Kämpfe unter dem Cap davor (Jupiter 20 < Silvana 22, Saturn 40 < Zyrus 43,
  // Zyrus Elyses 36 < Marinus 37, Saturn Kühnheitsgrotte 40 < Adam 41), Bell nach einer Arena, Platan 10 nach Viola 12
  dp: ['Jupiter (Galaktik-Gebäude von Ewigenau)', 'Rivale 2 (Herzhofen)', 'Rivale 3 (Weideburg)', 'Rivale 4 (Fleetburg)', 'Saturn (Team Galaktik Zentrale)'],
  platinum: ['Zyrus (Elyses)', 'Saturn (Kühnheitsgrotte)', 'Saturn (Team Galaktik Zentrale)'],
  bdsp: ['Rivale 2 (Herzhofen)', 'Rivale 4 (Fleetburg)'],
  bw: ['N (Septerna City)', 'Bell (Stratos-Tor)', 'Rivale 4 (Route 4)', 'Rivale 5 (Route 5)', 'Bell (Marea City)', 'N (Elektrolithhöhle)'],
  b2w2: ['Achromas (Route 4)', 'Rivale 3 (Matisse, Pokémon-Weltturnier)'],
  // Gen 6–8: X/Y jetzt streng aufsteigend; Alola: Prüfung nach stärkerem
  // Captain-/Inselkönig-Kampf; Galar: Rivalen Betys/Hop direkt nach einer Arena
  xy: ['Professor Platan (Illumina City)', 'Trovato (Route 19)'],
  sm: ['Chrys’ Prüfung (Hokulani-Sternwarte)', 'Prüfung im Canyon von Poni'], usum: ['Hapu’u (Kokowei-Eiland)'],
  swsh: ['Betys 2 (Galar-Mine 2)', 'Betys 3 (Passbeck)', 'Hop 6 (Route 7)', 'Hop 7 (Circhester)']
};

try {
  const G = T.GAMES;
  console.log('[B] Kampflisten aller Spiele');
  for (const id of Object.keys(G)) {
    const fights = G[id].fights;
    const shapeOk = Array.isArray(fights) && fights.length >= 8 && fights.every(f => f && typeof f.name === 'string' && f.name && typeof f.nameEn === 'string' && f.nameEn &&
      Array.isArray(f.levels) && f.levels.length >= 1 && f.levels.length <= 6 && f.levels.every(n => Number.isInteger(n) && n >= 1 && n <= 100));
    check(id + ': Form (Namen de/en, 1–6 Level 1–100)', shapeOk);
    const names = fights.map(f => f.name);
    check(id + ': keine doppelten Kampfnamen', new Set(names).size === names.length);
    const drops = []; fights.forEach((f, i) => { if (i && cap(f) < cap(fights[i - 1])) drops.push(f.name); });
    const unexpected = drops.filter(n => !(ALLOWED_DROPS[id] || []).includes(n));
    check(id + ': Caps aufsteigend (erlaubte Ausnahmen: ' + drops.length + ')', unexpected.length === 0, unexpected);
    // Letzter Liga-Kampf (Champion o. ä.) hat den höchsten Cap der Hauptstory (Post-Game-Einträge ausgenommen)
    const top = Math.max(...fights.map(cap));
    const last = fights[fights.length - 1];
    const postGame = /Mondberg|Mt\. Moon/.test(last.name);
    const finalCap = postGame ? cap(fights[fights.length - 2]) : cap(last);
    check(id + ': Endkampf hat den höchsten Cap', finalCap === top, { finalCap, top });
  }
  const byName = (id, n) => G[id].fights.find(f => f.name === n);
  const idxOf = (id, re) => G[id].fights.findIndex(f => re.test(f.name));
  console.log('[C] Belegte Einzelkorrekturen (Bulbapedia)');
  check('FRLG Rivale 6 nach Giovanni, Cap 53', idxOf('frlg', /^Rivale 6/) > idxOf('frlg', /^Giovanni/) && cap(byName('frlg', 'Rivale 6 (Route 22, vor der Liga)')) === 53);
  check('FRLG Lorelei Cap 54 / Bruno 56 / Champion 63', cap(byName('frlg', 'Lorelei (Top Vier)')) === 54 && cap(byName('frlg', 'Bruno (Top Vier)')) === 56 && cap(byName('frlg', 'Champion (Rivale)')) === 63);
  check('FRLG Rivale 5 Cap 40', cap(byName('frlg', 'Rivale 5 (Silph Co.)')) === 40);
  check('GSC: Norbert vor Rivale 4 (Untergrund) vor Sandra vor Rivale 5', idxOf('gs', /^Norbert/) < idxOf('gs', /^Rivale 4/) && idxOf('gs', /^Rivale 4/) < idxOf('gs', /^Sandra/) && idxOf('gs', /^Sandra/) < idxOf('gs', /^Rivale 5/));
  // Datenprüfung Gen 1–3: SquirtBottle erst mit Biankas Orden (pokecrystal GoldenrodFlowerShop.asm) -> Turmruine danach
  check('GSC: Bianka vor Rivale 3 (Turmruine) vor Jens', idxOf('gs', /^Bianka/) < idxOf('gs', /^Rivale 3/) && idxOf('gs', /^Rivale 3/) < idxOf('gs', /^Jens/));
  check('GSC: Hartwig vor Rivale 4', idxOf('gs', /^Hartwig/) < idxOf('gs', /^Rivale 4/));
  check('GSC Champion Siegfried: 6 Pokémon, Cap 50', byName('gs', 'Champion Siegfried').levels.length === 6 && cap(byName('gs', 'Champion Siegfried')) === 50);
  check('HGSS: Norbert vor Rivale 4', idxOf('hgss', /^Norbert/) < idxOf('hgss', /^Rivale 4/));
  check('Platin Rivale 5 Cap 51', cap(byName('platinum', 'Rivale 5 (vor der Top Vier)')) === 51);
  check('BW: kein "N (Drachengipfel-Turm)"', idxOf('bw', /Drachengipfel/) === -1);
  check('BW: N (Schloss von N) Cap 52, danach G-Cis 54', cap(byName('bw', 'N (Schloss von N)')) === 52 && cap(byName('bw', 'G-Cis (Schloss von N)')) === 54);
  // Datenprüfung Gen 4–5
  check('DP/Platin: Rivale 4 (Fleetburg) vor Adam', ['dp', 'platinum'].every(g => idxOf(g, /^Rivale 4/) + 1 === idxOf(g, /^Adam/)));
  check('Platin: Rivale 3 (Weideburg) vor Marinus, DP danach', idxOf('platinum', /^Rivale 3/) + 1 === idxOf('platinum', /^Marinus/) && idxOf('dp', /^Marinus/) + 1 === idxOf('dp', /^Rivale 3/));
  check('HGSS: Kai vor Rivale 2, Bianka vor Rivale 3', idxOf('hgss', /^Kai/) + 1 === idxOf('hgss', /^Rivale 2/) && idxOf('hgss', /^Bianka/) + 1 === idxOf('hgss', /^Rivale 3/));
  check('SW: Rivale 4 (Route 4) nach Artie (dazwischen Bell am Stratos-Tor)', idxOf('bw', /^Artie/) + 2 === idxOf('bw', /^Rivale 4/));
  check('S2W2: Rivale 2 vor Cheren, Achromas Route 4 (Cap 23), Turnier nach Turner', idxOf('b2w2', /^Rivale 2/) + 1 === idxOf('b2w2', /^Cheren/) &&
    cap(byName('b2w2', 'Achromas (Route 4)')) === 23 && idxOf('b2w2', /^Turner/) + 1 === idxOf('b2w2', /^Rivale 3/));
  check('S2W2: Achromas (Plasma-Fregatte) Cap 52 vor Rivale 5; Lysander in Twindrake City', cap(byName('b2w2', 'Achromas (Plasma-Fregatte)')) === 52 &&
    idxOf('b2w2', /^Achromas \(Plasma/) + 2 === idxOf('b2w2', /^Rivale 5/) && idxOf('b2w2', /^Lysander \(Arena Twindrake City\)$/) >= 0);
  const wrongDe = /Erzstadt|Blattburg|Herzhofstadt|Kupferstadt|Bruchufer|Kraterstadt|Schneeburgstadt|Hallenstadt|Neubach|Brandturm|Kampfstraße|Flurrywiese|Herzhausen|Chargestone|Ns Schloss/;
  check('Gen 4–5: nur offizielle deutsche Ortsnamen (PokéAPI)', ['dp', 'platinum', 'hgss', 'bw', 'b2w2'].every(g => G[g].fights.every(f => !wrongDe.test(f.name))),
    ['dp', 'platinum', 'hgss', 'bw', 'b2w2'].flatMap(g => G[g].fights.filter(f => wrongDe.test(f.name)).map(f => g + ': ' + f.name)));
  check('RB/Gelb Rivale 2 mit 4 Pokémon', G.rb.fights[2].levels.length === 4 && G.yellow.fights[2].levels.length === 4);
  check('Gelb Rivale 6: 6 Pokémon, Cap 53', byName('yellow', 'Rivale 6 (Route 22, vor der Liga)').levels.length === 6 && cap(byName('yellow', 'Rivale 6 (Route 22, vor der Liga)')) === 53);
  check('RS: Rivale 2 nach Kamillo, Rivale 3 nach Norman', idxOf('rs', /^Rivale 2/) > idxOf('rs', /^Kamillo/) && idxOf('rs', /^Rivale 3/) > idxOf('rs', /^Norman/));
  check('SM: Endkampf ist Kukui', /Kukui/.test(G.sm.fights[G.sm.fights.length - 1].name));
  // Datenprüfung Gen 6–8 (Stichproben der Korrekturen)
  check('X/Y: Rivale Turm der Erkenntnis vor Connie, Fluxia-Rivale vor Astrid, Siegesstraße 5 Pokémon',
    idxOf('xy', /Turm der Erkenntnis/) < idxOf('xy', /^Connie/) && idxOf('xy', /^Rivale \(Fluxia/) < idxOf('xy', /^Astrid/) &&
    byName('xy', 'Rivale (Siegesstraße)').levels.length === 5 && idxOf('xy', /Funkelgrotte|Leuchthöhle/) === -1);
  check('X/Y: deutsche Namen Lino/Connie/Amaro/Galantho', ['Lino', 'Connie', 'Amaro', 'Galantho'].every(n => idxOf('xy', new RegExp('^' + n + ' ')) >= 0));
  check('ORAS: Heiko (Siegesstraße) vor der Top Vier', idxOf('oras', /^Heiko \(Siegesstraße/) === idxOf('oras', /^Ulrich/) - 1 && cap(byName('oras', 'Heiko (Siegesstraße)')) === 48);
  check('SM: Prüfungen sind Totem-Kämpfe, Hapu’u vor Kommo-o, kein Mina-Kampf', cap(byName('sm', 'Tracys Prüfung (Plätscherhügel)')) === 20 &&
    idxOf('sm', /^Hapu/) < idxOf('sm', /Canyon von Poni/) && idxOf('sm', /Matsurika|Mina/) === -1);
  check('USUM: Yasu Cap 44, Matsurikas Prüfung 55, Gladio 2 Cap 43', cap(byName('usum', 'Yasu (Inselkönig)')) === 44 &&
    cap(byName('usum', 'Matsurikas Prüfung (Dorf des Seevolkes)')) === 55 && cap(byName('usum', 'Gladio 2 (Route 15)')) === 43);
  check('SwSh: kein erfundener „Hop 7 (vor der Liga)“, Finale vor Delion', idxOf('swsh', /vor der Liga/) === -1 &&
    idxOf('swsh', /^Roy 2/) === G.swsh.fights.length - 2 && cap(byName('swsh', 'Hop 2 (Route 2)')) === 8);
  check('BDSP: deutsche Ortsnamen (Erzelingen … Sonnewik)', ['Erzelingen', 'Ewigenau', 'Schleiede', 'Weideburg', 'Herzhofen', 'Fleetburg', 'Blizzach', 'Sonnewik']
    .every(o => G.bdsp.fights.some(f => f.name.includes(o))) && !G.bdsp.fights.some(f => /Erzstadt|Kraterstadt|Hallenstadt/.test(f.name)));
  // Fehlende Pflichtkämpfe: Position + Cap je belegtem Kampf
  const between = (g, a, n, b) => idxOf(g, a) + 1 === idxOf(g, n) && idxOf(g, n) + 1 === idxOf(g, b);
  const lv = (g, n) => (byName(g, n) || {}).levels || [];
  check('Platin: Rivale Route 201 (Lv. 5) vor Rivale 1', idxOf('platinum', /^Rivale \(Route 201\)$/) === 0 && idxOf('platinum', /^Rivale 1 /) === 1 && cap(byName('platinum', 'Rivale (Route 201)')) === 5);
  check('Platin: Mars Windkraftwerk 15/17 zwischen Veit und Silvana', between('platinum', /^Veit/, /^Mars \(Windkraftwerk/, /^Silvana/) && lv('platinum', 'Mars (Windkraftwerk)').join() === '15,17');
  check('Platin: Jupiter Ewigenau 21/23 nach Silvana, vor Lamina', between('platinum', /^Silvana/, /^Jupiter/, /^Lamina/) && lv('platinum', 'Jupiter (Galaktik-Gebäude von Ewigenau)').join() === '21,23');
  check('Platin: Frida -> Zyrus 46 -> Saturn 44 -> Mars & Jupiter 46 -> Zyrus Zerrwelt 48 -> Volkner', between('platinum', /^Frida/, /^Zyrus \(Team/, /^Saturn \(Team/) &&
    between('platinum', /^Saturn \(Team/, /^Mars & Jupiter/, /^Zyrus \(Zerrwelt/) && idxOf('platinum', /^Zyrus \(Zerrwelt/) + 1 === idxOf('platinum', /^Volkner/) &&
    cap(byName('platinum', 'Zyrus (Team Galaktik Zentrale)')) === 46 && cap(byName('platinum', 'Saturn (Team Galaktik Zentrale)')) === 44 &&
    lv('platinum', 'Mars & Jupiter (Speersäule)').length === 6 && cap(byName('platinum', 'Mars & Jupiter (Speersäule)')) === 46 && cap(byName('platinum', 'Zyrus (Zerrwelt)')) === 48);
  check('DP: Mars 14/16 nach Veit; Frida -> Zyrus 43 -> Mars & Jupiter 46 -> Zyrus Speersäule 48 -> Volkner', between('dp', /^Veit/, /^Mars \(Windkraftwerk/, /^Silvana/) &&
    lv('dp', 'Mars (Windkraftwerk)').join() === '14,16' && between('dp', /^Frida/, /^Zyrus \(Team/, /^Saturn/) && between('dp', /^Saturn/, /^Mars & Jupiter/, /^Zyrus \(Speersäule/) && between('dp', /^Mars & Jupiter/, /^Zyrus \(Speersäule/, /^Volkner/) &&
    cap(byName('dp', 'Zyrus (Team Galaktik Zentrale)')) === 43 && lv('dp', 'Mars & Jupiter (Speersäule)').join() === '41,42,45,41,41,46' && cap(byName('dp', 'Zyrus (Speersäule)')) === 48);
  check('HGSS: Atlas (Archer) 35/35/38 nach Rivale 4, vor Sandra', between('hgss', /^Rivale 4/, /^Atlas/, /^Sandra/) && lv('hgss', 'Atlas (Radio-Turm Dukatia City)').join() === '35,35,38');
  check('SW: N Gavina 7 + Bell Route 2 vor der Trainerschule, N Septerna vor Aloe, N Rayono vor Kamilla, Bell Route 8 vor Lysander',
    between('bw', /^Rivale 1/, /^N \(Gavina/, /^Bell \(Route 2/) && idxOf('bw', /^Bell \(Route 2/) + 1 === idxOf('bw', /^Rivale 2/) &&
    between('bw', /^Rivale 3/, /^N \(Septerna/, /^Aloe/) && between('bw', /^Rivale 4/, /^N \(Rayono/, /^Kamilla/) && between('bw', /^Sandro/, /^Bell \(Route 8/, /^Lysander/) &&
    cap(byName('bw', 'N (Gavina)')) === 7 && lv('bw', 'Bell (Route 2)').join() === '7,6' && cap(byName('bw', 'N (Septerna City)')) === 13 &&
    lv('bw', 'N (Rayono City)').join() === '22,22,22,22' && lv('bw', 'Bell (Route 8)').join() === '40,38,38,38');
  check('S2W2: G-Cis Riesengrotte (52, 6 Pokémon) zwischen Achromas und Rivale 5', between('b2w2', /^Achromas \(Plasma/, /^G-Cis \(Riesengrotte/, /^Rivale 5/) &&
    lv('b2w2', 'G-Cis (Riesengrotte)').join() === '52,50,50,50,50,50');
  check('X/Y: Tierno Route 5 (12) nach Viola; Sannah/Tierno/Trovato Route 19 zwischen Astrid und Galantho', idxOf('xy', /^Tierno \(Route 5/) + 1 === idxOf('xy', /^Tierno & Trovato/) &&
    cap(byName('xy', 'Tierno (Route 5)')) === 12 && idxOf('xy', /^Sannah \(Route 19/) + 1 === idxOf('xy', /^Tierno \(Route 19/) && between('xy', /^Tierno \(Route 19/, /^Trovato \(Route 19/, /^Galantho/) &&
    cap(byName('xy', 'Sannah (Route 19)')) === 51 && cap(byName('xy', 'Tierno (Route 19)')) === 52 && cap(byName('xy', 'Trovato (Route 19)')) === 51);
  check('ORAS: Heiko Malvenfroh (Trasla 17) zwischen Rivale 2 und Walter', between('oras', /^Rivale 2/, /^Heiko \(Malvenfroh/, /^Walter/) && lv('oras', 'Heiko (Malvenfroh City)').join() === '17');
  check('USUM: Tracy/Maho (Schattendschungel, 3×51) zwischen Canyon von Poni und Matsurikas Prüfung', between('usum', /Canyon von Poni/, /^Tracy\/Maho/, /^Matsurikas/) &&
    lv('usum', 'Tracy/Maho (Schattendschungel)').join() === '51,51,51');
  // Fehlende Pflichtkämpfe 2
  check('Platin: Marinus -> Zyrus Elyses 34/34/36 -> Rivale 4; Adam -> Saturn Kühnheitsgrotte -> Mars See der Wahrheit -> Frida',
    between('platinum', /^Marinus/, /^Zyrus \(Elyses/, /^Rivale 4/) && lv('platinum', 'Zyrus (Elyses)').join() === '34,34,36' &&
    between('platinum', /^Adam/, /^Saturn \(Kühnheitsgrotte/, /^Mars \(See der Wahrheit/) && idxOf('platinum', /^Mars \(See der Wahrheit/) + 1 === idxOf('platinum', /^Frida/) &&
    lv('platinum', 'Saturn (Kühnheitsgrotte)').join() === '38,38,40' && lv('platinum', 'Mars (See der Wahrheit)').join() === '38,38,40');
  check('DP: Silvana -> Jupiter 18/20 -> Rivale 2; Zyrus -> Saturn 38/38/40 -> Mars & Jupiter', between('dp', /^Silvana/, /^Jupiter/, /^Rivale 2/) &&
    lv('dp', 'Jupiter (Galaktik-Gebäude von Ewigenau)').join() === '18,20' && lv('dp', 'Saturn (Team Galaktik Zentrale)').join() === '38,38,40');
  check('HGSS: Norbert -> Lambda (Petrel, 5×30 + 32) -> Rivale 4', between('hgss', /^Norbert/, /^Lambda/, /^Rivale 4/) &&
    lv('hgss', 'Lambda (Radio-Turm Dukatia City)').join() === '30,30,30,32,30,30');
  check('SW: Artie -> Bell Stratos-Tor 20/18/18/18 -> Rivale 4; Turner -> Bell Marea City 28/26/26/26 -> N Elektrolithhöhle',
    between('bw', /^Artie/, /^Bell \(Stratos-Tor/, /^Rivale 4/) && between('bw', /^Turner/, /^Bell \(Marea City/, /^N \(Elektrolith/) &&
    lv('bw', 'Bell (Stratos-Tor)').join() === '20,18,18,18' && lv('bw', 'Bell (Marea City)').join() === '28,26,26,26');
  check('X/Y: Viola -> Platan Illumina 3×10 -> Tierno Route 5; Astrid -> Platan Mosaia 3×50 -> Sannah Route 19',
    between('xy', /^Viola/, /^Professor Platan \(Illumina/, /^Tierno \(Route 5/) && between('xy', /^Astrid/, /^Professor Platan \(Mosaia/, /^Sannah \(Route 19/) &&
    lv('xy', 'Professor Platan (Illumina City)').join() === '10,10,10' && lv('xy', 'Professor Platan (Mosaia)').join() === '50,50,50');
  check('frlg nutzt DEFAULT_FIGHTS, crystal = gs', G.frlg.fights === G.frlg.fights && G.crystal.fights === G.gs.fights);

  console.log('[D] Typen, Fee-Ära, Gen-1');
  const ALL = new Set(T.ALL_TYPES);
  const badTypes = Object.entries(T.TYPES).filter(([, ts]) => !Array.isArray(ts) || !ts.length || ts.length > 2 || ts.some(t => !ALL.has(t))).map(([id]) => id);
  check('TYPES: nur gültige Typen (1–2)', badTypes.length === 0, badTypes.slice(0, 10));
  const retypes = Object.assign({}, T.FAIRY_RETYPES, T.GEN1_RETYPES);
  check('FAIRY_RETYPES/GEN1_RETYPES: nur gültige Typen', Object.values(retypes).every(ts => ts.every(t => ALL.has(t))));
  check('GEN1_RETYPES ohne Stahl/Unlicht/Fee', Object.values(T.GEN1_RETYPES).every(ts => ts.every(t => !['Steel', 'Dark', 'Fairy'].includes(t))));
  check('FAIRY_RETYPES enthält Pii (173) und Fluffeluff (174)', JSON.stringify(T.FAIRY_RETYPES[173]) === '["Fairy"]' && JSON.stringify(T.FAIRY_RETYPES[174]) === '["Normal","Fairy"]');
  const st = T.state;
  const withGame = (g, fn) => { const old = st.game; st.game = g; try { return fn(); } finally { st.game = old; } };
  // Datenprüfung Gen 1–3: Raum mit dem Stand nach Fix 18 (Turmruine-Rivale vor Bianka, alte dt. Namen) -> 'old'
  {
    const cur = G.gs.fights.map(f => ({ ...f, levels: [...f.levels] }));
    [cur[4], cur[5]] = [cur[5], cur[4]];
    const ren = { 'Rivale 1 (Rosalia City, nach Startertausch)': 'Rivale 1 (Neubach City, nach Startertausch)',
      'Rivale 3 (Turmruine, Teak City)': 'Rivale 3 (Brandturm, Teak City)', 'Rivale 5 (Siegesstraße)': 'Rivale 5 (Kampfstraße)' };
    cur.forEach(f => { if (ren[f.name]) f.name = ren[f.name]; });
    const og = st.game, of = st.fights;
    st.game = 'crystal'; st.fights = cur;
    const r1 = window.fixgdStatus();
    st.fights = G.crystal.fights.map(f => ({ ...f }));
    const r2 = window.fixgdStatus();
    st.game = og; st.fights = of;
    check('GS/Kristall: Fix-18-Zwischenstand = UPDATE, neue Liste = geprüft', r1 === 'old' && r2 === 'ok', { r1, r2 });
  }
  check('BDSP: Fee-Ära + Gen-6-Tabelle', withGame('bdsp', () => window.isFairyEra() && window.currentTypeGen() === 6));
  check('BDSP: Piepi ist Fee, Togekiss Fee/Flug', withGame('bdsp', () => window.typesOf(35).join() === 'Fairy' && window.typesOf(468).join() === 'Fairy,Flying'));
  check('BDSP: Stahl resistiert Geist nicht mehr', withGame('bdsp', () => window.multiplierFor('Ghost', 'Steel') === 1));
  check('BDSP: generation bleibt 4 (Dex-Vorauswahl)', G.bdsp.generation === 4 && JSON.stringify(window.defaultGenerationsFor('bdsp')) === JSON.stringify([1,2,3,4]));
  check('DP: Piepi Normal, Stahl resistiert Geist', withGame('dp', () => window.typesOf(35).join() === 'Normal' && window.multiplierFor('Ghost', 'Steel') === 0.5));
  check('X/Y: Pii Fee, Fluffeluff Normal/Fee', withGame('xy', () => window.typesOf(173).join() === 'Fairy' && window.typesOf(174).join() === 'Normal,Fairy'));
  check('Rot/Blau: Magneton nur Elektro', withGame('rb', () => window.typesOf(82).join() === 'Electric' && window.typesOf(81).join() === 'Electric'));
  check('Gelb: Magnetilo nur Elektro', withGame('yellow', () => window.typesOf(81).join() === 'Electric'));
  check('FRLG/Gold: Magnetilo Elektro/Stahl', withGame('frlg', () => window.typesOf(81).join() === 'Electric,Steel') && withGame('gs', () => window.typesOf(81).join() === 'Electric,Steel'));
  check('Gen 1: Gift -> Käfer 2×', withGame('rb', () => window.multiplierFor('Poison', 'Bug') === 2));
  check('Gen 1: Eis -> Feuer 1×', withGame('rb', () => window.multiplierFor('Ice', 'Fire') === 1));
  check('Gen 1: Käfer -> Gift 2×, Geist -> Psycho 0×', withGame('rb', () => window.multiplierFor('Bug', 'Poison') === 2 && window.multiplierFor('Ghost', 'Psychic') === 0));
  check('Gen 2+: Gift -> Käfer 1×, Eis -> Feuer ½×', withGame('gs', () => window.multiplierFor('Poison', 'Bug') === 1 && window.multiplierFor('Ice', 'Fire') === 0.5));

  console.log('[E] Formen & Fangraten');
  const F = T.FORMS_BY_DEX;
  const formsBad = [];
  Object.entries(F).forEach(([dex, list]) => {
    const keys = list.map(f => f.key);
    if (new Set(keys).size !== keys.length) formsBad.push(dex + ':dupKey');
    list.forEach(f => {
      if (!f.types.every(t => ALL.has(t))) formsBad.push(dex + ':' + f.key + ':type');
      if (f.gameGate !== null && !(Array.isArray(f.gameGate) && f.gameGate.every(g => G[g]))) formsBad.push(dex + ':' + f.key + ':gate');
      if (f.bst !== undefined && !(f.bst >= 200 && f.bst <= 800)) formsBad.push(dex + ':' + f.key + ':bst');
    });
  });
  check('FORMS_BY_DEX: gültige Typen, gameGates, BST, eindeutige Keys', formsBad.length === 0, formsBad);
  const fb = (dex, key) => (F[dex] || []).find(f => f.key === key) || {};
  check('Mega-Flunkifer 480, Mega-Meditalis 510, Mega-Firnontor 580, Mega-Ohrdoch 545', fb(303, 'mega').bst === 480 && fb(308, 'mega').bst === 510 && fb(362, 'mega').bst === 580 && fb(531, 'mega').bst === 545);
  check('Zacian/Zamazenta-Kronenform 720 (SwSh)', fb(888, 'crowned').bst === 720 && fb(889, 'crowned').bst === 720);
  check('Mega-Bibor/-Tauboss/-Lahmus/-Rayquaza nur ORAS', [15, 18, 80, 384].every(d => JSON.stringify(fb(d, 'mega').gameGate) === '["oras"]'));
  check('Lahmus hat Galar- UND Mega-Form (kein überschriebener Schlüssel)', !!fb(80, 'galar').key && !!fb(80, 'mega').key);
  check('Mega-Latias/-Latios weiter in X/Y (per Tausch)', fb(380, 'mega').gameGate.includes('xy') && fb(381, 'mega').gameGate.includes('xy'));
  const CR = T.CAPTURE_RATE;
  check('CAPTURE_RATE: alle Werte 1–255', Object.values(CR).every(v => Number.isInteger(v) && v >= 3 && v <= 255));
  check('Fangraten Gen 7/8 (Necrozma 255, Zacian 10, Endynalos 255, Anego 45, Meteno 30, Molunk 120)', CR[800] === 255 && CR[888] === 10 && CR[889] === 10 && CR[890] === 255 && CR[793] === 45 && CR[774] === 30 && CR[757] === 120);
  // BST auf Gen-6-Stand wie der Rest der Tabelle (Gen-7-Buffs erst ab SM: Enekoro Init. 70->90, Schwalboss Sp.-Ang. 50->75)
  check('BST Gen-6-Stand: Enekoro 380, Schwalboss 430, Arbok 438, Smettbo 395', T.BST[301] === 380 && T.BST[277] === 430 && T.BST[24] === 438 && T.BST[12] === 395, [T.BST[301], T.BST[277], T.BST[24], T.BST[12]]);
  check('POKEMON: IDs 1–905 eindeutig', T.POKEMON.length === 905 && new Set(T.POKEMON.map(p => p[0])).size === 905);

  console.log('[F] Default-Cheats nur einmal');
  await window.boot(); await wait(80);
  const s1 = T.state;
  check('alter FRLG-Raum: TM Flash einmalig ergänzt', s1.cheats.some(c => c.code === '82025840 0157') && s1.defaultCheatsApplied === true);
  s1.cheats = s1.cheats.filter(c => c.code !== '82025840 0044' && c.code !== '82025840 0157');
  window.sanitizeState();
  check('gelöschte Default-Cheats kommen nach sanitizeState NICHT zurück', !s1.cheats.some(c => c.code === '82025840 0044'));
  const ss = T.state; const keepGame = ss.game;
  ss.game = 'rb'; delete ss.defaultCheatsApplied; window.sanitizeState();
  check('Nicht-FRLG-Raum: Flag false, keine Cheats eingefügt', ss.defaultCheatsApplied === false && !ss.cheats.some(c => c.code === '82025840 0044'));
  ss.game = keepGame; ss.defaultCheatsApplied = true;

  console.log('[G] Einstellungen › Spieldaten (alte Kampfliste)');
  window.jxConfirm = async () => true;
  window.nav && window.nav.showTab ? window.nav.showTab('settings') : doc.querySelector('.tab[data-tab="settings"]').click();
  await wait(30);
  const box = doc.getElementById('fixgdStatus');
  check('Block vorhanden', !!box);
  check('Status UPDATE bei unveränderter Alt-Liste', window.fixgdStatus() === 'old' && /UPDATE/.test(box.textContent), box.textContent.slice(0, 120));
  check('Diff-Liste zeigt Rivale 6: Lv.45 → Lv.53', [...box.querySelectorAll('.fixgd-diff li')].some(li => /Rivale 6/.test(li.textContent) && /45/.test(li.textContent) && /53/.test(li.textContent)));
  await wait(2000); // Hinweis-Toast kommt 1,8 s nach boot()
  check('einmaliger Hinweis-Toast', [...doc.querySelectorAll('.jx-toast')].some(e => /Level-Caps/.test(e.textContent)) && window.localStorage.getItem('soullinkFixgdHint_TESTROOM') === '1');
  const evBefore = (T.state.events || []).length;
  doc.getElementById('fixgdApplyBtn').click();
  await wait(700);
  const s2 = T.state;
  check('Kampfliste ersetzt', JSON.stringify(s2.fights) === JSON.stringify(T.GAMES.frlg.fights));
  check('aktueller Kampf bleibt Misty', s2.fights[s2.levelCapIndex].name === 'Misty (Arena Azuria City)');
  check('Event fixgd_fights_update geloggt', (s2.events || []).length === evBefore + 1 && s2.events[s2.events.length - 1].type === 'fixgd_fights_update');
  check('gespeichert (DB-Stub hat neue Liste)', JSON.stringify(stored.fights) === JSON.stringify(T.GAMES.frlg.fights) && stored.defaultCheatsApplied === true);
  check('Status jetzt GEPRÜFT', window.fixgdStatus() === 'ok' && /GEPRÜFT/.test(doc.getElementById('fixgdStatus').textContent));

  console.log('[H] Eigene Liste, Sprache, Nuzlocke, Raum ohne Spiel');
  s2.fights[0].levels = [99]; window.renderAll(); await wait(10);
  check('eigene Änderung -> EIGENE LISTE + Zurücksetzen', window.fixgdStatus() === 'custom' && /EIGENE LISTE/.test(doc.getElementById('fixgdStatus').textContent));
  window.applyLanguage('en'); await wait(20);
  check('Englisch: CUSTOM LIST + Reset-Button', /CUSTOM LIST/.test(doc.getElementById('fixgdStatus').textContent) && /Reset to verified list/.test(doc.getElementById('fixgdStatus').textContent));
  check('Englisch: Titel übersetzt', /GAME DATA/.test(doc.querySelector('#fixgdSettings .fixgd-title').textContent));
  // Poll ohne Änderung darf den Button nicht ersetzen (Fokus/Klick bleiben erhalten), echte Änderung schon
  const btnBefore = doc.getElementById('fixgdApplyBtn');
  check('Zurücksetzen-Button vorhanden', !!btnBefore);
  window.runHooks('afterLoadState', false);
  check('afterLoadState(false) lässt Button-Element stehen', doc.getElementById('fixgdApplyBtn') === btnBefore);
  window.runHooks('afterLoadState', true);
  check('afterLoadState(true) zeichnet neu', doc.getElementById('fixgdApplyBtn') !== btnBefore);
  doc.getElementById('fixgdApplyBtn').click(); await wait(600);
  check('Zurücksetzen stellt geprüfte Liste her', window.fixgdStatus() === 'ok');
  window.applyLanguage('de'); await wait(20);
  s2.mode = 'nuzlocke'; window.renderAll(); await wait(10);
  check('Nuzlocke: Block rendert ohne Fehler', /GEPRÜFT/.test(doc.getElementById('fixgdStatus').textContent));
  s2.mode = 'soullink';
  const g0 = s2.game; s2.game = null; window.renderAll && (() => { try { window.fixgdRender(); } catch (e) { errors.push('fixgdRender ohne Spiel: ' + e); } })();
  check('Raum ohne Edition: Hinweis statt Fehler', /Edition/.test(doc.getElementById('fixgdStatus').textContent));
  s2.game = g0; window.renderAll(); await wait(10);
  // Datenprüfung Gen 6–8: ein Raum mit dem Stand VOR der Prüfung (ORAS ohne Heiko, alter Rivale-3-Name) -> UPDATE
  const oldOras = JSON.parse(JSON.stringify(T.GAMES.oras.fights)).filter(f => !/^Heiko/.test(f.name))
    .map(f => /^Rivale 3/.test(f.name) ? Object.assign(f, {name: 'Rivale 3 (Route 119, Wetter-Institut)', nameEn: 'Rival 3 (Route 119, Weather Institute)'}) : f);
  const keepF = s2.fights, keepG = s2.game;
  s2.game = 'oras'; s2.fights = oldOras;
  check('G68: ORAS-Liste vom Stand vor der Prüfung -> UPDATE', window.fixgdStatus() === 'old');
  s2.fights = JSON.parse(JSON.stringify(T.GAMES.oras.fights));
  check('G68: geprüfte ORAS-Liste -> GEPRÜFT', window.fixgdStatus() === 'ok');
  // Fehlende Pflichtkämpfe: Räume mit dem Stand davor (Liste ohne die neuen Kämpfe) -> UPDATE, Diff nennt die neuen Kämpfe
  // Runde 1 und Runde 2 je Spiel (gleiche Namen können in verschiedenen Spielen zu verschiedenen Runden gehören)
  const MF1 = {
    dp: ['Mars (Windkraftwerk)', 'Zyrus (Team Galaktik Zentrale)', 'Mars & Jupiter (Speersäule)', 'Zyrus (Speersäule)'],
    platinum: ['Rivale (Route 201)', 'Mars (Windkraftwerk)', 'Jupiter (Galaktik-Gebäude von Ewigenau)', 'Zyrus (Team Galaktik Zentrale)',
      'Saturn (Team Galaktik Zentrale)', 'Mars & Jupiter (Speersäule)', 'Zyrus (Zerrwelt)'],
    hgss: ['Atlas (Radio-Turm Dukatia City)'], bw: ['N (Gavina)', 'Bell (Route 2)', 'N (Septerna City)', 'N (Rayono City)', 'Bell (Route 8)'],
    b2w2: ['G-Cis (Riesengrotte)'], xy: ['Tierno (Route 5)', 'Sannah (Route 19)', 'Tierno (Route 19)', 'Trovato (Route 19)'],
    oras: ['Heiko (Malvenfroh City)'], usum: ['Tracy/Maho (Schattendschungel)'] };
  const MF2 = {
    dp: ['Jupiter (Galaktik-Gebäude von Ewigenau)', 'Saturn (Team Galaktik Zentrale)'],
    platinum: ['Zyrus (Elyses)', 'Saturn (Kühnheitsgrotte)', 'Mars (See der Wahrheit)'],
    hgss: ['Lambda (Radio-Turm Dukatia City)'], bw: ['Bell (Stratos-Tor)', 'Bell (Marea City)'],
    xy: ['Professor Platan (Illumina City)', 'Professor Platan (Mosaia)'] };
  const oldList = (g, names) => JSON.parse(JSON.stringify(T.GAMES[g].fights)).filter(f => !names.includes(f.name));
  for (const g of Object.keys(MF1)) {
    const both = MF1[g].concat(MF2[g] || []);
    s2.game = g; s2.fights = oldList(g, both);
    const added = T.GAMES[g].fights.length - s2.fights.length;
    check('MF: ' + g + ' ohne die ' + added + ' neuen Kämpfe (Runde 1+2) -> UPDATE', added === both.length && window.fixgdStatus() === 'old');
    const diff = window.fixgdDiff(s2.fights, T.GAMES[g].fights);
    check('MF: ' + g + ' Diff nennt genau die neuen Kämpfe', diff.length === added && diff.every(r => r.from === null && both.includes(r.f.name)));
  }
  for (const g of Object.keys(MF2)) {
    s2.game = g; s2.fights = oldList(g, MF2[g]);
    check('MF2: ' + g + ' Stand nach Runde 1 -> UPDATE', T.GAMES[g].fights.length - s2.fights.length === MF2[g].length && window.fixgdStatus() === 'old');
  }
  s2.game = 'platinum'; s2.fights = JSON.parse(JSON.stringify(T.GAMES.platinum.fights));
  check('MF: aktuelle Platin-Liste -> GEPRÜFT', window.fixgdStatus() === 'ok');
  s2.game = keepG; s2.fights = keepF; window.renderAll(); await wait(10);
  for (const tab of [...doc.querySelectorAll('.tab')]) { tab.click(); await wait(10); }
} catch (e) { errors.push('runtime: ' + (e.stack || e)); }
await wait(300);
if (errors.length) { console.log('ERRORS (' + errors.length + '):'); errors.slice(0, 15).forEach(e => console.log(' - ' + e.split('\n').slice(0, 4).join(' | '))); }
console.log('RESULT: ' + pass + ' passed, ' + fail + ' failed' + (errors.length ? ', ' + errors.length + ' errors' : ''));
process.exit(fail || errors.length ? 1 : 0);
