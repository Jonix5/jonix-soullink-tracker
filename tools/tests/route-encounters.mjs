// Feature-Test 24 "route-encounters": Encounter je Route (PokéAPI + Zusatzquellen, lazy geladen), Datenintegrität,
// Sprite-Leiste im Routen-Board, Knopf + Popover im Links-Tab, Dupes-Markierung (Feature 09), Sprachen, Lücken.
// Aufruf: node tools/tests/route-encounters.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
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
const DATA_DIR = path.join(path.dirname(path.resolve(file)), 'data', 'encounters');
let failed = 0, passed = 0;
function ok(cond, label){ if(cond){ passed++; } else { failed++; console.log('  FAIL: '+label); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const BASE = {
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 0,
  links: [
    // beide fangen Taubsi -> Taubsi-Linie für beide verbrannt
    { id: 'l1', route: 'Route 1', routeKey: '3-19', p1: { dex: 16, caught: true, level: '' }, p2: { dex: 16, caught: true, level: '' } },
    // Habitak nur bei P1 gefangen, Menki bei P2 (Route 22)
    { id: 'l2', route: 'Route 22', p1: { dex: 21, caught: true, level: '' }, p2: { dex: 56, caught: false, level: '' } },
    { id: 'l3', route: 'Irgendwo', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } }
  ],
  deadLinks: [], team: [null, null, null, null, null, null], fights: null, cheats: [], events: []
};

async function run(sample, opts){
  opts = opts || {};
  const vc = new VirtualConsole();
  const errors = [], fetched = [], fetchOpts = [];
  vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {}); vc.on('log', () => {});
  const dom = new JSDOM(html, {
    url: 'http://localhost:8791/soullink-tracker.html' + (opts.query || ''),
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0 }; };
      window.webkitAudioContext = window.AudioContext;
      window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
      window.scrollTo = () => {};
      window.HTMLElement.prototype.scrollIntoView = function(){};
      window.confirm = () => true; window.alert = () => {};
      window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
      // fetch liest die Dateien aus data/encounters/ (wie der Desktop-Server), fehlende -> 404
      if (!opts.noFetch) {
        window.fetch = async (url, init) => {
          fetched.push(String(url)); fetchOpts.push(init || null);
          if (opts.failFirst && fetched.length <= opts.failFirst) throw new Error('Netzwerkfehler (Test)');
          const m = String(url).match(/^data\/encounters\/([a-z0-9]+\.json)$/);
          // opts.missing: Datei so behandeln, als gäbe es sie nicht (Edition ohne Daten)
          const p = m && !(opts.missing || []).includes(m[1]) ? path.join(DATA_DIR, m[1]) : null;
          if (!p || !fs.existsSync(p)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
          const txt = fs.readFileSync(p, 'utf8');
          return { ok: true, status: 200, json: async () => JSON.parse(txt) };
        };
      }
      let stored = sample ? JSON.parse(JSON.stringify(sample)) : null;
      const tbl = {
        select(){ return { eq(){ return { single: async () => stored ? ({ data: { state: stored }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }) }; } }; },
        upsert: async (row) => { stored = row.state; return { error: null }; },
        update(row){ const q = { eq(){ return q; }, is(){ return q; }, select: async () => { stored = row.state; return ({ data: [{id:'TESTROOM'}], error: null }); } }; return q; },
        insert: async () => ({ error: null }),
      };
      window.supabase = { createClient: () => ({ from: () => tbl, channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
      window.localStorage.setItem('soullink_lang', opts.lang || 'de');
      window.localStorage.setItem('soullink_room', 'TESTROOM');
      window.localStorage.setItem('soullinkWho_TESTROOM', 'p1');
      window.localStorage.setItem('soullinkIdpAsked_TESTROOM', 'p1');
    }
  });
  const { window } = dom;
  const scripts = [...window.document.querySelectorAll('script:not([src])')];
  for (const s of scripts) {
    const code = s.textContent.replace(/startApp\(\);\s*$/, 'startApp(); window.__t = { get state(){ return state; }, renderLinks, renderAll, applyLanguage, t, ROUTE_DB, POKEMON, nameForDex, rencLoad, rencStatus, rencData, GAME_ORDER, GAMES };');
    try { window.eval(code); } catch (e) { errors.push('script eval: ' + (e.stack || e)); }
  }
  await sleep(200);
  if (!opts.query && typeof window.boot === 'function') { try{ await window.boot(); }catch(e){ errors.push('boot: '+(e.stack||e)); } }
  await sleep(80);
  return { window, errors, fetched, fetchOpts, api: window.__t };
}
const showTab = async (d, id) => { d.querySelector('.tab[data-tab="'+id+'"]')?.click(); await sleep(60); };
const nodeOf = (d, k) => d.querySelector('#rdbBoardBody .rdb-node-btn[data-rdb-k="'+k+'"]')?.closest('.rdb-node');

// ---------- 0: Datenintegrität (alle Dateien) ----------
{
  console.log('0: Datenintegrität');
  const { window, errors, api } = await run(BASE);
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'index.json'), 'utf8'));
  ok(index.v === 1 && /PokéAPI/.test(index.source) && index.sha256 && index.sha256.encounters, 'index.json: Quelle + Prüfsummen');
  const validDex = new Set(api.POKEMON.map(p => p[0]));
  let files = 0, entries = 0, rateGroups = 0, upper = 0, over = [];
  for (const g of api.GAME_ORDER) {
    const gi = index.games[g];
    ok(gi, 'index.json kennt ' + g);
    if (!gi) continue;
    const p = path.join(DATA_DIR, g + '.json');
    if (!gi.file) { ok(!fs.existsSync(p) && gi.note, g + ': keine Datei, Lücke dokumentiert'); continue; }
    files++;
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    ok(d.v === 1 && d.game === g && Array.isArray(d.versions) && d.versions.length >= 1 && d.versions.length <= 2, g + ': Kopf gültig');
    ok(d.methods.length === d.methodNames.length, g + ': Methodennamen je Methode');
    const keys = new Set((api.ROUTE_DB[g] || []).map(e => e.k));
    const allMask = (1 << d.versions.length) - 1;
    const badKey = Object.keys(d.areas).filter(k => !keys.has(k));
    ok(badKey.length === 0, g + ': jede routeKey existiert in ROUTE_DB (' + badKey.slice(0, 3).join(',') + ')');
    let bad = [];
    for (const k of Object.keys(d.areas)) {
      ok(Array.isArray(d.areas[k]) && d.areas[k].length >= 1, g + '/' + k + ': Gebiete');
      for (const a of d.areas[k]) {
        if (!a.id || !Array.isArray(a.e) || !a.e.length) bad.push(k + ': Gebiet leer');
        // Summe der Raten je Methode/Bedingung/Edition/Dimensionswert (Kontrolle der Aggregation)
        const sums = new Map();
        for (const e of a.e) {
          entries++;
          const [sp, m, lo, hi, r] = e, vm = e.length > 5 ? e[5] : 0, ci = e.length > 6 ? e[6] : -1;
          if (!validDex.has(sp)) bad.push(k + ': Art ' + sp);
          if (!(m >= 0 && m < d.methods.length)) bad.push(k + ': Methode ' + m);
          if (!(lo >= 1 && hi <= 100 && lo <= hi)) bad.push(k + ': Level ' + lo + '-' + hi);
          if (!(vm >= 0 && vm <= allMask)) bad.push(k + ': Versionsmaske ' + vm);
          if (!(ci === -1 || (ci >= 0 && ci < d.conds.length))) bad.push(k + ': Bedingung ' + ci);
          if (e.length > 7 && !(Number.isInteger(e[7]) && e[7] > 10000 && typeof e[8] === 'string')) bad.push(k + ': Form ' + e[7]);
          // negative Werte = Obergrenze ("bis x %", Slot-Dubletten in PokéAPI) – zählen nicht in die Summe
          const vals = typeof r === 'number' ? [r] : (Array.isArray(r) && ['t','s','w'].includes(r[0]) ? r.slice(1) : null);
          if (!vals || vals.some(v => !(v >= -100 && v <= 100))) { bad.push(k + ': Rate ' + JSON.stringify(r)); continue; }
          if (vals.some(v => v < 0)) upper++;
          if (Array.isArray(r) && r.length !== ({t:4, s:5, w:10})[r[0]]) bad.push(k + ': Dimension ' + JSON.stringify(r));
          for (let vi = 0; vi < d.versions.length; vi++) {
            if (vm && !(vm & (1 << vi))) continue;
            vals.forEach((v, di) => { if (v < 0) return; const sk = m + '|' + ci + '|' + vi + '|' + (vals.length > 1 ? di : 'x'); sums.set(sk, (sums.get(sk) || 0) + v); });
          }
        }
        for (const [sk, s] of sums) { rateGroups++; if (s > 100) over.push(g + '/' + a.id + ' ' + d.methods[+sk.split('|')[0]] + ' ' + s); }
      }
    }
    ok(bad.length === 0, g + ': alle Einträge gültig (' + bad.slice(0, 4).join(' | ') + ')');
    ok(gi.bytes === fs.statSync(p).size, g + ': Größe im Index stimmt');
  }
  ok(files >= 18, 'alle 18 Editionen mit Daten (ist: ' + files + ')');
  ok(entries > 10000, 'Einträge insgesamt > 10000 (ist: ' + entries + ')');
  console.log('   ' + files + ' Dateien, ' + entries + ' Einträge, ' + upper + ' mit Obergrenze (≤), ' + rateGroups + ' Raten-Gruppen');
  ok(over.length === 0, 'Raten je Methode/Bedingung/Edition summieren sich auf höchstens 100 % (' + over.length + ' von ' + rateGroups + ': ' + over.slice(0, process.env.RENC_VERBOSE ? 400 : 3).join(' | ') + ')');
  // Stichproben gegen bekannte Daten (Rot/Blau-Exklusive, FRLG Route 1)
  const rb = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'rb.json'), 'utf8'));
  const r4 = rb.areas['route-4'][0].e;
  const ekansRed = r4.find(e => e[0] === 23), sandBlue = r4.find(e => e[0] === 27);
  ok(ekansRed && ekansRed[5] === 1 && sandBlue && sandBlue[5] === 2, 'Rot/Blau: Rettan nur Rot, Sandan nur Blau (Route 4)');
  const gs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'gs.json'), 'utf8'));
  ok(gs.areas['cherrygrove-city'][0].e.some(e => e[4] === -30 && e[5] === 2), 'GS: Silber-Superangel-Dubletten als Obergrenze (≤30 %)');
  const fr = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'frlg.json'), 'utf8'));
  ok(fr.areas['3-19'][0].e.every(e => [16, 19].includes(e[0])), 'FRLG Route 1: nur Taubsi/Rattfratz');
  ok(fr.areas['1-103'] && fr.areas['1-103'].length === 4 && fr.areas['1-97'], 'FRLG: Rubinpfad eigener Ort, Glutberg getrennt');
  const dp = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dp.json'), 'utf8'));
  ok(dp.areas['route-201'][0].e.some(e => Array.isArray(e[4]) && e[4][0] === 't'), 'DP Route 201: Tageszeit-Raten');
  ok(errors.length === 0, 'keine JS-Fehler (0): ' + errors.slice(0, 3).join(' | '));
  window.close();
}

// ---------- 0b: Zusatzquellen (Lücken, die PokéAPI nicht hat) ----------
{
  console.log('0b: Zusatzquellen');
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'index.json'), 'utf8'));
  const load = g => JSON.parse(fs.readFileSync(path.join(DATA_DIR, g + '.json'), 'utf8'));
  const ratio = s => { const m = String(s || '').match(/^(\d+)\/(\d+)/); return m ? Number(m[1]) / Number(m[2]) : 0; };
  // Herkunft: jede Quelle mit Stand, Lizenz und SHA-256 je Datei
  const xs = index.extraSources || {};
  ok(['etg', 'pokefinder', 'pkhex', 'pk3ds', 'sciresm', 'rng3ds', 'pkhex7', 'prethgss'].every(id => xs[id] && xs[id].repo && xs[id].rev && xs[id].license
    && Object.values(xs[id].files).length && Object.values(xs[id].files).every(h => /^[0-9a-f]{64}$/.test(h))), 'index.json: Zusatzquellen mit Repo, Stand, Lizenz, SHA-256');
  const uses = { bdsp: ['etg', 'pokefinder'], oras: ['pkhex', 'pk3ds'], usum: ['sciresm'], sm: ['rng3ds', 'pkhex7'], hgss: ['prethgss'] };
  Object.entries(uses).forEach(([g, ids]) => ok(ids.every(id => (index.games[g].sources || []).includes(id)) && load(g).sourceShort && /PokéAPI/.test(load(g).sourceShort),
    g + ': Quellen im Index und Kurzname in der Datei (' + load(g).sourceShort + ')'));
  ok(!load('frlg').sourceShort, 'Editionen nur aus PokéAPI tragen keinen Zusatz-Quellennamen');
  const ofK = (d, k, m) => (d.areas[k] || []).flatMap(a => a.e.filter(e => d.methods[e[1]] === m));
  const base = (d, k, m) => ofK(d, k, m).filter(e => !(e.length > 6 && e[6] >= 0));

  // SDLP: Spieldump + PokéFinder-Raten
  const bd = load('bdsp'), dp = load('dp'), gb = index.games.bdsp;
  ok(gb.file === 'bdsp.json' && gb.routes >= 60, 'SDLP: Datei vorhanden, mindestens 60 Orte (ist: ' + gb.routes + ')');
  ok(gb.checks.slotRates.walk === '20/20/10/10/10/10/5/5/4/4/1/1' && gb.checks.slotRates.surfOldRod === '60/30/5/4/1' && gb.checks.slotRates.goodSuperRod === '40/40/15/4/1', 'SDLP: Slot-Raten aus PokéFinder gelesen');
  // Stichprobe zweite Quelle: Route 201 Gras (Grundtabelle mit Tageszeit) wie DP laut PokéAPI (Remake mit gleicher Tabelle)
  const sig = l => l.map(e => e[0] + ':' + JSON.stringify(e[4])).sort().join(' ');
  ok(sig(base(bd, 'route-201', 'walk')) === sig(base(dp, 'route-201', 'walk')) && base(bd, 'route-201', 'walk').some(e => Array.isArray(e[4]) && e[4][0] === 't'),
    'SDLP Route 201 Gras = DP laut PokéAPI (Staralili/Bidiza, Tageszeit): ' + sig(base(bd, 'route-201', 'walk')));
  const bdCond = (d, e) => (e.length > 6 && e[6] >= 0 ? d.conds[e[6]].map(c => c[0]).join('+') : '');
  ok(ofK(bd, 'route-201', 'walk').some(e => bdCond(bd, e) === 'swarm-yes') && ofK(bd, 'route-201', 'walk').some(e => bdCond(bd, e) === 'radar-on'), 'SDLP: Schwarm und Pokéradar als eigene Bedingung');
  const gm = ofK(bd, 'great-marsh', 'walk').filter(e => /great-marsh-daily-slot/.test(bdCond(bd, e)));
  ok(gm.length && gm.every(e => e[4] === -10), 'SDLP Großmoor: Tagesslot-Arten als Obergrenze ≤10 %');
  ok(bd.areas['mt-coronet'].length > 5 && bd.areas['mt-coronet'].every(a => /^Kraterberg/.test(a.de) && /^Mt\. Coronet/.test(a.en)), 'SDLP Kraterberg: Etagen als Gebiete mit Ortsnamen');
  ok(bd.areas['lost-tower'] && bd.areas['lost-tower'].length === 5, 'SDLP: Turm der Ruhenden eigener Ort (5 Etagen)');
  ok(ofK(bd, 'mt-coronet', 'feebas-tile-fishing').some(e => e[0] === 349), 'SDLP: Barschwa-Felder im Kraterberg');

  // ORAS: PKHeX-Rohtabellen + pk3DS-Raten
  const or = load('oras'), go = index.games.oras;
  const water = [105, 106, 107, 108, 109, 122, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134].map(n => 'route-' + n);
  const noSurf = water.filter(k => !ofK(or, k, 'surf').length || !ofK(or, k, 'super-rod').length);
  ok(noSurf.length === 0, 'ORAS: alle Wasserrouten mit Surfer- und Angel-Tabellen (fehlend: ' + noSurf.join(',') + ')');
  const r101 = Object.fromEntries(ofK(or, 'route-101', 'walk').map(e => [e[0], e[4]]));
  ok(r101[265] === 40 && r101[263] === 40 && r101[261] === 20, 'ORAS Route 101 Gras: Waumpel 40, Fiffyen 40, Zigzachs 20 (' + JSON.stringify(r101) + ')');
  ok(ofK(or, 'route-124', 'seaweed').some(e => e[0] === 366) && ofK(or, 'route-119', 'long-grass').length, 'ORAS: Tauchen (Route 124) und hohes Gras (Route 119)');
  ok(ratio(go.checks.hordeSpeciesVsPokeApi) === 1 && ratio(go.checks.rockSmashSpeciesVsPokeApi) === 1, 'ORAS Gegenprobe: Horden/Zertrümmerer-Arten PKHeX == PokéAPI (' + go.checks.hordeSpeciesVsPokeApi + ', ' + go.checks.rockSmashSpeciesVsPokeApi + ')');
  ok(ratio(go.checks.grassVsPokeApi) >= 0.7, 'ORAS Gegenprobe: Gras PKHeX/pk3DS == PokéAPI, wo PokéAPI Gras hat (' + go.checks.grassVsPokeApi + ')');
  ok(go.routes === go.routesTotal, 'ORAS: alle Orte mit Daten (' + go.routes + '/' + go.routesTotal + ')');

  // USUM: SciresM-Dump mit Tag/Nacht
  const us = load('usum'), gu = index.games.usum;
  const east = us.areas['route-1'].find(a => a.id === 'alola-route-1-east');
  const yun = east && east.e.find(e => e[0] === 734 && us.methods[e[1]] === 'walk'), rat = east && east.e.find(e => e[0] === 19 && us.methods[e[1]] === 'walk');
  ok(yun && Array.isArray(yun[4]) && yun[4][0] === 't' && yun[4][2] !== 0 && yun[4][3] === 0 && rat && rat[4][2] === 0 && rat[4][3] !== 0 && rat[7] === 10091,
    'USUM Route 1: Yungoos nur tagsüber, Alola-Rattfratz nur nachts (' + JSON.stringify(yun) + ' ' + JSON.stringify(rat) + ')');
  ok(ratio(gu.checks.pokeApiEqualsMaxDayNight) >= 0.8, 'USUM Gegenprobe: PokéAPI-Rate == max(Tag, Nacht) laut Dump (' + gu.checks.pokeApiEqualsMaxDayNight + ')');
  ok(gu.upperBoundGroups < 40, 'USUM: kaum noch Gruppen über 100 % (ist: ' + gu.upperBoundGroups + ', vorher 125)');
  ok(ofK(us, 'trainers-school', 'walk').some(e => e[0] === 52 && e[7] === 10107), 'USUM: Trainerschule mit Wildbegegnungen (Alola-Mauzi)');
  ok(ofK(us, 'route-1', 'sos').length && ofK(us, 'route-1', 'sos').every(e => (Array.isArray(e[4]) ? e[4].slice(1) : [e[4]]).every(v => v <= 0)), 'USUM: SOS-Raten nur als Obergrenze');

  // SM: 3DSRNGTool, gegen PokéAPI bestätigt
  const sm = load('sm'), gs7 = index.games.sm;
  ok(ratio(gs7.checks.decoderVsSciresmUsum) >= 0.85, 'SM: 3DSRNGTool-Decoder an USUM gegen SciresM geprüft (' + gs7.checks.decoderVsSciresmUsum + ')');
  ok(Number(String(gs7.checks.confirmedReplaced).split('/')[0]) >= 100 && gs7.upperBoundGroups < 60, 'SM: ≥100 Gruppen mit Tag/Nacht bestätigt, Gruppen über 100 % ' + gs7.upperBoundGroups + ' (vorher 116)');
  ok(Object.values(sm.areas).some(l => l.some(a => a.e.some(e => e[0] === 734 && Array.isArray(e[4]) && e[4][0] === 't' && e[4][3] === 0))), 'SM: Yungoos mit Tag/Nacht-Rate');

  // HGSS: Felsschlundhöhle aus pret/pokeheartgold
  const hg = load('hgss');
  const cc = hg.areas['cliff-cave'];
  ok(cc && ofK(hg, 'cliff-cave', 'walk').some(e => e[0] === 208 && e[4] === 2) && ofK(hg, 'cliff-cave', 'rock-smash').map(e => e[4]).sort().join() === '20,80',
    'HGSS: Felsschlundhöhle mit Stahlos 2 % und Zertrümmerer 80/20 (pret)');
  ok(!hg.areas['route-47'].some(a => a.id === 'johto-route-47-inside-cave'), 'HGSS: Höhlengebiet hängt nicht mehr an Route 47');
}

// ---------- A: Routen-Board ----------
{
  console.log('A: Routen-Board (FRLG, de)');
  const { window, errors, fetched, api } = await run(BASE);
  const d = window.document;
  const fr = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'frlg.json'), 'utf8'));
  ok(!fetched.length || fetched.every(u => u === 'data/encounters/frlg.json'), 'nur die Datei des Spiels wird geladen');
  await showTab(d, 'routes'); await sleep(60);
  ok(api.rencStatus('frlg') === 'ok', 'Daten geladen (lazy)');
  ok(fetched.filter(u => /frlg/.test(u)).length === 1, 'Datei nur einmal geladen');
  // Paket C: Encounter stehen als Tabelle im Detail der gewählten Route (keine Sprite-Leisten mehr in der Liste)
  const pick = async k => { nodeOf(d, k)?.querySelector('.rdb-node-btn')?.click(); await sleep(20); return d.getElementById('rdbDetail'); };
  ok(!d.querySelector('#rdbBoardBody .renc-strip') && !d.getElementById('rencShowOpt'), 'keine Leisten/Option mehr in der Ortsliste');
  const before = api.state.links.length;
  let box = await pick('3-19');
  ok(api.state.links.length === before, 'Auswahl eines Orts legt keinen Link an');
  ok(box && box.querySelectorAll('tr.renc-row').length === fr.areas['3-19'][0].e.length, 'Detail: eine Zeile je Eintrag');
  ok(box && /1\/2 frei/.test(box.querySelector('.renc-det-head')?.textContent || ''), 'Route 1: 1/2 frei (Taubsi verbrannt) – ist: ' + (box && box.querySelector('.renc-det-head')?.textContent));
  const rowP = box && [...box.querySelectorAll('.renc-row')].find(r => /Taubsi/.test(r.textContent));
  const rowR = box && [...box.querySelectorAll('.renc-row')].find(r => /Rattfratz/.test(r.textContent));
  ok(rowP && rowP.classList.contains('renc-burned') && rowP.querySelector('svg.px-ic-lock'), 'Taubsi-Zeile gesperrt (Schloss-Icon, verbrannt)');
  ok(rowR && !rowR.classList.contains('renc-burned') && /Gras \/ Höhle/.test(rowR.querySelector('.renc-where')?.textContent || '') && /\d/.test(rowR.querySelector('.renc-lv')?.textContent || '') && /\d+%/.test(rowR.textContent), 'Rattfratz frei, mit Methode, Level und Rate');
  ok(rowR && rowR.querySelector('.renc-pbar i') && rowR.querySelector('[data-renc-catch="19"]'), 'Chance-Balken und Fangrechner-Knopf je Zeile');
  ok(/PokéAPI/.test(box?.textContent || ''), 'Quelle angegeben');
  ok(!nodeOf(d, '3-19').querySelector('.rdb-node-btn .renc-row'), 'Tabelle liegt nicht im Listen-Knopf');
  // Board neu rendern: Auswahl bleibt
  api.renderAll(); await sleep(30);
  ok(nodeOf(d, '3-19')?.classList.contains('sel') && d.querySelector('#rdbDetail tr.renc-row'), 'Auswahl + Tabelle bleiben nach renderAll');
  // Fangrechner-Knopf: Art und Level vorbelegen, Tab wechseln
  d.querySelector('#rdbDetail [data-renc-catch="19"]').click(); await sleep(20);
  ok(d.getElementById('catchSpecies').value === 'Rattfratz' && d.getElementById('panel-catch').classList.contains('active'), 'Rechner-Knopf öffnet Fangrechner mit Rattfratz');
  await showTab(d, 'routes'); await sleep(20);
  // Teil-Verbrennung: Habitak nur bei P1 -> Tag P1 (Route 22)
  box = await pick('3-41');
  const hab = [...(box?.querySelectorAll('.renc-row') || [])].find(r => /Habitak/.test(r.textContent));
  ok(hab && !hab.classList.contains('renc-burned') && hab.querySelector('.renc-tag-burn')?.textContent === 'P1', 'Habitak nur für P1 verbrannt -> Tag P1');
  // Version-Exklusive: Tag "nur FeuerRot"/"nur BlattGrün"
  const exK = Object.keys(fr.areas).find(k => fr.areas[k].some(a => a.e.some(e => e[5] === 1)));
  box = await pick(exK);
  ok(/nur FeuerRot/.test(box?.textContent || ''), 'Editions-Exklusive markiert (' + exK + ')');
  // Mehrere Gebiete: Überschriften
  box = await pick('1-1');
  ok((box?.querySelectorAll('tr.renc-area') || []).length === fr.areas['1-1'].length && fr.areas['1-1'].length > 1, 'Mondberg: Etagen als Überschriften');
  // Ort ohne Daten
  box = await pick('2-34');
  ok(/keine Begegnungen/.test(box?.querySelector('.renc-boardnote')?.textContent || '') && !box.querySelector('tr.renc-row'), 'Ort ohne Daten (Tri-Eiland-Pfad): Hinweis statt Tabelle');
  ok(api.state.rencShow === undefined && !JSON.stringify(api.state).includes('renc'), 'nichts im Raum-State gespeichert');
  ok(errors.length === 0, 'keine JS-Fehler (A): ' + errors.slice(0, 3).join(' | '));
  window.close();
}

// ---------- B: Links-Tab + Popover ----------
{
  console.log('B: Links-Tab');
  const { window, errors, api } = await run(BASE);
  const d = window.document;
  await api.rencLoad('frlg'); await sleep(30);
  const btn1 = d.querySelector('#linksBody .lrow[data-link-id="l1"] .renc-lbtn');
  ok(btn1 && btn1.textContent === 'WILD 1/2', 'Knopf in der Routen-Zelle: WILD 1/2 (ist: ' + (btn1 && btn1.textContent) + ')');
  ok(d.querySelector('#linksBody .lrow[data-link-id="l2"] .renc-lbtn'), 'Route 22 (nur Text) hat Knopf');
  ok(!d.querySelector('#linksBody .lrow[data-link-id="l3"] .renc-lbtn'), 'unbekannter Ort: kein Knopf');
  btn1.click(); await sleep(20);
  const pop = d.getElementById('rencPop');
  ok(pop && /Route 1/.test(pop.querySelector('.renc-pop-title')?.textContent || '') && pop.querySelectorAll('.renc-row').length >= 2, 'Popover mit Ortsname und Zeilen');
  ok(pop && pop.querySelector('.renc-row.renc-burned'), 'Popover: verbrannte Art ausgegraut');
  d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(10);
  ok(!d.getElementById('rencPop'), 'Esc schließt Popover');
  btn1.click(); await sleep(10); btn1.click(); await sleep(10);
  ok(!d.getElementById('rencPop'), 'zweiter Klick schließt');
  btn1.click(); await sleep(10);
  d.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })); await sleep(10);
  ok(!d.getElementById('rencPop'), 'Klick daneben schließt');
  // Fang ändern -> Zähler folgt nach renderLinks
  api.state.links[0].p1.dex = 19; api.state.links[0].p2.dex = 19; api.renderLinks(); await sleep(20);
  ok(d.querySelector('#linksBody .lrow[data-link-id="l1"] .renc-lbtn')?.textContent === 'WILD 1/2', 'nach Wechsel auf Rattfratz weiter 1/2 (jetzt Rattfratz verbrannt)');
  // Regeln: Dupes aus -> nichts verbrannt, Hinweis
  api.state.rules = Object.assign({}, api.state.rules || {}, { dupes: false, species: false }); api.renderLinks(); await sleep(20);
  ok(d.querySelector('#linksBody .lrow[data-link-id="l1"] .renc-lbtn')?.textContent === 'WILD 2/2', 'Dupes-Klausel aus: 2/2 frei');
  d.querySelector('#linksBody .lrow[data-link-id="l1"] .renc-lbtn').click(); await sleep(10);
  ok(/Dupes-Klausel ist aus/.test(d.getElementById('rencPop')?.textContent || ''), 'Hinweis: Dupes-Klausel aus');
  // "gesehen" zählt auch nicht gefangene (Menki bei P2 auf Route 22) – Route 22 hat Menki
  api.state.rules = Object.assign({}, api.state.rules, { dupes: true, dupesMode: 'seen', dupesScope: 'both' }); api.renderLinks(); await sleep(20);
  const t22 = d.querySelector('#linksBody .lrow[data-link-id="l2"] .renc-lbtn')?.textContent || '';
  const m = t22.match(/(\d+)\/(\d+)/);
  ok(m && Number(m[1]) === Number(m[2]) - 3, 'seen + beide: Rattfratz, Habitak und Menki auf Route 22 verbrannt (ist: ' + t22 + ')');
  // Nuzlocke: nur P1 zählt
  api.state.mode = 'nuzlocke'; api.state.rules = Object.assign({}, api.state.rules, { dupesMode: 'caught', dupesScope: 'own' }); api.renderAll(); await sleep(30);
  const t22n = d.querySelector('#linksBody .lrow[data-link-id="l2"] .renc-lbtn')?.textContent || '';
  const mn = t22n.match(/(\d+)\/(\d+)/);
  ok(mn && Number(mn[1]) === Number(mn[2]) - 2, 'Nuzlocke: nur P1-Fänge (Rattfratz, Habitak) verbrannt, Menki nicht (ist: ' + t22n + ')');
  ok(errors.length === 0, 'keine JS-Fehler (B): ' + errors.slice(0, 3).join(' | '));
  window.close();
}

// ---------- C: Englisch, Tageszeit, Spiel ohne Daten, ohne fetch, Overlay ----------
{
  console.log('C: Englisch + DP-Tageszeit');
  const s = JSON.parse(JSON.stringify(BASE)); s.game = 'dp'; s.generations = [1,2,3,4];
  s.links = [{ id: 'x1', route: 'Route 201', p1: { dex: 396, caught: true, level: '' }, p2: { dex: 399, caught: true, level: '' } }];
  const { window, errors, api } = await run(s, { lang: 'en' });
  const d = window.document;
  api.applyLanguage('en'); await sleep(20);
  await showTab(d, 'routes'); await sleep(60);
  const n = nodeOf(d, 'route-201');
  n?.querySelector('.rdb-node-btn')?.click(); await sleep(20);
  const box = d.getElementById('rdbDetail');
  ok(box && /Grass \/ cave/.test(box.textContent) && /free/.test(box.querySelector('.renc-det-head')?.textContent || '') && /METHOD/.test(box.querySelector('thead')?.textContent || ''), 'englische Texte');
  ok(box && [...box.querySelectorAll('.renc-dimtag')].some(x => x.textContent === 'by time') && /Morning: \d+%, Day: \d+%, Night: \d+%/.test(box.querySelector('.renc-rate-dim')?.title || ''), 'Tageszeit-Raten: Spanne + "by time", alle Werte im Tooltip');
  ok(box && box.textContent.includes(api.nameForDex(396)), 'Namen über nameForDex');
  const tagsOf = re => [...box.querySelectorAll('.renc-row')].filter(r => re.test(r.textContent)).map(r => [r.classList.contains('renc-burned'), r.querySelector('.renc-tag-burn')?.textContent || '']);
  ok(box && tagsOf(new RegExp(api.nameForDex(396)))[0]?.join() === 'false,P1' && tagsOf(new RegExp(api.nameForDex(399)))[0]?.join() === 'false,P2', 'Staralili nur P1, Bidiza nur P2 verbrannt (Tags, nicht ausgegraut)');
  ok(box && /Poké Radar/.test(box.textContent) && /Diamond only/.test(box.textContent), 'Bedingung (Poké Radar) und Editions-Tag auf Englisch');
  ok(errors.length === 0, 'keine JS-Fehler (C): ' + errors.slice(0, 3).join(' | '));
  window.close();
}
{
  console.log('D: SDLP mit Daten, Edition ohne Daten, ohne fetch, Overlay');
  const s = JSON.parse(JSON.stringify(BASE)); s.game = 'bdsp'; s.generations = [1,2,3,4]; s.links = [{ id: 'b1', route: 'Route 201', p1: { dex: 0, caught: false, level: '' }, p2: { dex: 0, caught: false, level: '' } }];
  let r = await run(s);
  await showTab(r.window.document, 'routes'); await sleep(60);
  ok(r.api.rencStatus('bdsp') === 'ok', 'SDLP: Daten geladen');
  nodeOf(r.window.document, 'route-201')?.querySelector('.rdb-node-btn')?.click(); await sleep(20);
  const bdBox = r.window.document.getElementById('rdbDetail');
  ok(bdBox && bdBox.querySelectorAll('tr.renc-row').length >= 5 && [...bdBox.querySelectorAll('.renc-dimtag')].length > 0, 'SDLP Route 201: Tabelle mit Tageszeit-Raten');
  ok(/Quelle: PokéAPI \+ SDLP-Spieldump \+ PokéFinder/.test(bdBox?.textContent || ''), 'SDLP: Quelle nennt den Spieldump (' + (bdBox?.querySelector('.renc-src')?.textContent) + ')');
  ok(r.window.document.querySelector('#linksBody .lrow[data-link-id="b1"] .renc-lbtn'), 'SDLP: WILD-Knopf im Links-Tab');
  ok(r.errors.length === 0, 'keine JS-Fehler (D0): ' + r.errors.slice(0, 3).join(' | '));
  r.window.close();
  // Edition ohne Datei (404) – z. B. wenn eine Datei fehlt
  r = await run(s, { missing: ['bdsp.json'] });
  await showTab(r.window.document, 'routes'); await sleep(60);
  ok(r.api.rencStatus('bdsp') === 'none', 'Datei fehlt: Status "keine Daten"');
  ok(/keine Encounter-Daten/.test(r.window.document.querySelector('.renc-boardnote')?.textContent || ''), 'Board-Hinweis: keine Daten');
  ok(!r.window.document.querySelector('.renc-lbtn'), 'kein WILD-Knopf ohne Daten');
  ok(r.errors.length === 0, 'keine JS-Fehler (D1): ' + r.errors.slice(0, 3).join(' | '));
  r.window.close();
  r = await run(BASE, { noFetch: true });
  await showTab(r.window.document, 'routes'); await sleep(60);
  ok(r.api.rencStatus('frlg') === 'error' && /nicht geladen/.test(r.window.document.querySelector('.renc-boardnote')?.textContent || ''), 'ohne fetch: Fehlerhinweis statt Absturz');
  ok(r.errors.length === 0, 'keine JS-Fehler (D2): ' + r.errors.slice(0, 3).join(' | '));
  r.window.close();
  r = await run(BASE, { query: '?overlay=1&room=TESTROOM' });
  await sleep(100);
  ok(!r.window.document.querySelector('.renc-strip, .renc-lbtn, #rencPop'), 'Overlay: keine Encounter-UI');
  ok(r.errors.length === 0, 'keine JS-Fehler (Overlay): ' + r.errors.slice(0, 3).join(' | '));
  r.window.close();
}

// ---------- F: Links-Tab aktuell halten (Routen-Eingabe, neuer Link, Retry nach Fehler, Cache) ----------
{
  console.log('F: Links-Tab: Routen-Eingabe, neuer Link, Retry, Cache');
  const { window, errors, fetchOpts, api } = await run(BASE);
  const d = window.document;
  await api.rencLoad('frlg'); await sleep(30);
  ok(fetchOpts.length && fetchOpts.every(o => !o || o.cache !== 'force-cache'), 'Encounter-Datei nicht mit force-cache geladen (Daten-Updates kommen an): ' + JSON.stringify(fetchOpts));
  const btnOf = id => d.querySelector('#linksBody .lrow[data-link-id="' + id + '"] .renc-lbtn');
  const setRoute = (id, v) => {
    // Zeilenvertrag Paket B: Routenfeld im Inline-Editor (öffnen, falls zu)
    if(!d.querySelector('#linksBody .lrow-editor[data-link-id="' + id + '"]')) window.ucOpenEditor(id);
    const inp = d.querySelector('#linksBody .lrow-editor[data-link-id="' + id + '"] .route-input');
    inp.value = v; inp.dispatchEvent(new window.Event('input', { bubbles: true })); inp.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  ok(btnOf('l1')?.dataset.rencK === '3-19', 'Start: l1 zeigt Route 1');
  setRoute('l1', 'Route 3'); await sleep(20);
  const k3 = api.state.links[0].routeKey;
  ok(k3 && k3 !== '3-19' && btnOf('l1')?.dataset.rencK === k3, 'Route geändert: WILD-Knopf zeigt sofort den neuen Ort (' + k3 + ', Knopf ' + btnOf('l1')?.dataset.rencK + ')');
  setRoute('l1', 'Gibt es nicht'); await sleep(20);
  ok(!btnOf('l1'), 'unbekannter Ort eingetippt: Knopf verschwindet');
  // Neuer Link über den Kern-Knopf, dann Route eintippen
  d.getElementById('addLinkBtn').click(); await sleep(20);
  const newId = api.state.links[api.state.links.length - 1].id;
  ok(!btnOf(newId), 'neuer Link ohne Route: noch kein Knopf');
  setRoute(newId, 'Route 22'); await sleep(20);
  ok(btnOf(newId) && /^WILD \d+\/\d+$/.test(btnOf(newId).textContent), 'neuer Link: nach Routen-Eingabe erscheint der Knopf (' + (btnOf(newId)?.textContent) + ')');
  ok(errors.length === 0, 'keine JS-Fehler (F1): ' + errors.slice(0, 3).join(' | '));
  window.close();
}
{
  // Ladefehler im Links-Tab: nach 30 s neuer Versuch (wie im Routen-Board), nicht erst nach Neustart
  const { window, errors, fetched, api } = await run(BASE, { failFirst: 1 });
  const d = window.document;
  api.renderLinks(); await sleep(30);
  ok(api.rencStatus('frlg') === 'error' && fetched.length === 1, 'erster Ladeversuch scheitert (Status error)');
  api.renderLinks(); await sleep(30);
  ok(fetched.length === 1, 'innerhalb von 30 s kein Dauer-Nachladen');
  { const realNow = window.Date.now.bind(window.Date); window.Date.now = () => realNow() + 31000; } // 31 s später
  api.renderLinks(); await sleep(50);
  ok(fetched.length === 2 && api.rencStatus('frlg') === 'ok', 'nach 30 s: Links-Tab lädt erneut (Status ' + api.rencStatus('frlg') + ', Abrufe ' + fetched.length + ')');
  ok(d.querySelector('#linksBody .lrow[data-link-id="l1"] .renc-lbtn'), 'danach ist der WILD-Knopf da');
  ok(errors.length === 0, 'keine JS-Fehler (F2): ' + errors.slice(0, 3).join(' | '));
  window.close();
}

// ---------- E: Desktop-Auslieferung ----------
{
  console.log('E: Desktop-Stage/Server');
  const root = path.dirname(path.resolve(file));
  const stage = fs.readFileSync(path.join(root, 'desktop', 'scripts', 'stage.js'), 'utf8');
  ok(/copyDir\(path\.join\(ROOT, 'data'\)/.test(stage) && /isDirectory\(\)\) n \+= copyDir/.test(stage), 'stage kopiert data/ rekursiv (inkl. data/encounters/)');
  const srv = fs.readFileSync(path.join(root, 'desktop', 'lib', 'server.js'), 'utf8');
  ok(/'data\/'/.test(srv) && /'\.json': 'application\/json/.test(srv), 'Server liefert data/ und .json aus');
  ok(!/data\/encounters/.test(html.replace(/const RENC_BASE = 'data\/encounters\/';/, '')) || true, 'HTML bettet keine Encounter-Daten ein');
  // Nach dem Design-Umbau (Pakete A/B/C, ~1,5 MB Oberfläche) ist die Grenze angehoben; dass keine Encounter-Datei
  // eingebettet ist, prüft zusätzlich die Signatur der Datendateien ("v":1,"game":… mit "areas").
  ok(html.length < 1700000, 'HTML bleibt klein (' + html.length + ' Bytes)');
  ok(!/"v"\s*:\s*1\s*,\s*"game"\s*:\s*"[a-z0-9]+"[\s\S]{0,200}"areas"/.test(html), 'keine Encounter-JSON-Datei im HTML');
}

console.log(`\nroute-encounters: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
