#!/usr/bin/env node
// Erzeugt die Map-ID -> Ortsname-Tabellen für Gen 4 (Diamant/Perl, Platin, HeartGold/SoulSilver)
//   -> data/gen4-map-names.js   (Tracker, Vanilla-JS)
//   -> lua/gen4_maps.lua        (Lua-Modul für das DS-Auto-Tracking)
//
// Warum ein Generator: Die Map-Header-Tabellen der Spiele haben 540–593 Einträge. Abtippen wäre fehleranfällig;
// hier stammt jeder Eintrag direkt aus den pret-Dekompilierungen.
//
// Aufruf (Quellen lokal klonen, Pfade anpassen):
//   node tools/gen4/build-gen4-maps.mjs \
//     --pokediamond  ../pokediamond      (github.com/pret/pokediamond)
//     --pokeplatinum ../pokeplatinum     (github.com/pret/pokeplatinum)
//     --pokeheartgold ../pokeheartgold   (github.com/pret/pokeheartgold)
//     --pokeapi ../pokeapi-csv           (Ordner mit locations.csv + location_names.csv aus
//                                         github.com/PokeAPI/pokeapi/tree/master/data/v2/csv)
//     [--pokebot ../pokebot-nds]         (optional: Gegenprobe mit lua/data/maps/*.lua aus github.com/wyanido/pokebot-nds)
//     [--check]                          (nur prüfen, nichts schreiben)
//
// Map-ID = Index in sMapHeaders[] (der Wert, den das Spiel als "Map-Header-ID" im RAM hält).
// Ortsname = Map-Section (mapsec) des Headers -> Text aus der
// Ortsnamen-Nachrichtendatei. Gruppierung/Schlüssel: Routen-DB des Trackers (Feature 11, ROUTE_DB in
// soullink-tracker.html) – k ist dort der englische Name in kebab-case.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
const CHECK_ONLY = args.includes('--check');
const need = n => { const v = opt(n); if (!v) { console.error('Fehlt: --' + n); process.exit(2); } return path.resolve(v); };
const DP = need('pokediamond'), PT = need('pokeplatinum'), HG = need('pokeheartgold'), API = need('pokeapi');
const BOT = opt('pokebot') ? path.resolve(opt('pokebot')) : null;
const read = p => fs.readFileSync(p, 'utf8');

// ---------- Ortsnamen-Texte ----------
function gmmTexts(file){
  const out = [];
  const re = /<row id="[^"]*" index="(\d+)">[\s\S]*?<language name="English">([\s\S]*?)<\/language>/g;
  let m; while ((m = re.exec(read(file)))) out[+m[1]] = decodeXml(m[2]);
  return out;
}
function decodeXml(s){ return s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
function mapsecDefines(file){
  const o = {}; const re = /#define\s+(MAPSEC_\w+)\s+(\d+)/g; let m;
  while ((m = re.exec(read(file)))) o[m[1]] = +m[2];
  return o;
}

// ---------- Diamant/Perl (pokediamond arm9/src/map_header.c, positionale Initialisierer) ----------
function loadDP(){
  const src = read(path.join(DP, 'arm9/src/map_header.c'));
  const body = src.slice(src.indexOf('static const struct MapHeader sMapHeaders[] = {'));
  const secs = mapsecDefines(path.join(DP, 'include/constants/map_sections.h'));
  const names = gmmTexts(path.join(DP, 'files/msgdata/msg/narc_0382.gmm'));
  const rows = [];
  const re = /^\s*\{\s*([^}]*)\}\s*,\s*\/\/\s*(MAP_\w+)/gm; let m;
  while ((m = re.exec(body))) {
    // ENCDATA(diamant, perl) = eigene Tabelle je Edition (enthält ein Komma) -> als ein Feld behandeln
    const f = m[1].replace(/ENCDATA\([^)]*\)/g, 'ENCDATA').split(',').map(s => s.trim());
    // struct MapHeader (include/map_header.h): ... [8] wild_encounter_bank, [9] events_bank, [10] mapsec
    const enc = f[8], sec = f[10];
    const secId = /^\d+$/.test(sec) ? +sec : secs[sec];
    if (secId == null) throw new Error('DP: unbekannte mapsec ' + sec);
    rows.push({ id: rows.length, sym: m[2], mapsec: secId, en: names[secId], enc: enc !== '0xFFFF' });
  }
  return rows;
}

// ---------- Platin (pokeplatinum include/data/map_headers.h + generated/map_headers.txt) ----------
function loadPT(){
  const order = read(path.join(PT, 'generated/map_headers.txt')).split('\n').map(s => s.trim())
    .filter(s => /^MAP_HEADER_\w+$/.test(s) && s !== 'MAP_HEADER_COUNT');
  const src = read(path.join(PT, 'include/data/map_headers.h'));
  const texts = {};
  JSON.parse(read(path.join(PT, 'res/text/location_names.json'))).messages.forEach(x => { texts[x.id] = x.en_US; });
  const byId = {};
  const re = /\[(MAP_HEADER_\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g; let m;
  while ((m = re.exec(src))) {
    const enc = /\.wildEncountersArchiveID\s*=\s*(\w+)/.exec(m[2])[1];
    const lab = /\.mapLabelTextID\s*=\s*(\w+)/.exec(m[2])[1];
    byId[m[1]] = { enc: enc !== 'ENCOUNTERS_NONE', label: lab };
  }
  const labelOrder = JSON.parse(read(path.join(PT, 'res/text/location_names.json'))).messages.map(x => x.id);
  return order.map((sym, id) => {
    const h = byId[sym]; if (!h) throw new Error('PT: Header fehlt ' + sym);
    return { id, sym, mapsec: labelOrder.indexOf(h.label), en: texts[h.label], enc: h.enc };
  });
}

// ---------- HeartGold/SoulSilver (pokeheartgold src/data/map_headers.h + include/constants/maps.h) ----------
function loadHG(){
  const ids = {}; let m;
  const reId = /#define\s+(MAP_\w+)\s+(\d+)/g; const maps = read(path.join(HG, 'include/constants/maps.h'));
  while ((m = reId.exec(maps))) ids[m[1]] = +m[2];
  const secs = mapsecDefines(path.join(HG, 'include/constants/map_sections.h'));
  const names = gmmTexts(path.join(HG, 'files/msgdata/msg/msg_0279.gmm'));
  const src = read(path.join(HG, 'src/data/map_headers.h'));
  const rows = [];
  const re = /\[(MAP_\w+)\]\s*=\s*\{([\s\S]*?)\n\s*\},/g;
  while ((m = re.exec(src))) {
    const enc = /\.wildEncounterBank\s*=\s*(\w+)/.exec(m[2])[1];
    const sec = /\.mapsec\s*=\s*(\w+)/.exec(m[2])[1];
    const secId = secs[sec]; if (secId == null) throw new Error('HG: mapsec ' + sec);
    rows[ids[m[1]]] = { id: ids[m[1]], sym: m[1], mapsec: secId, en: names[secId], enc: enc !== 'ENCDATA_NA' };
  }
  if (rows.length !== ids.MAP_ID_MAX || rows.some(r => !r)) throw new Error('HG: Lücke in der Header-Tabelle');
  return rows;
}

// ---------- Routen-DB des Trackers (Feature 11) ----------
function loadRouteDb(){
  const html = read(path.join(ROOT, 'soullink-tracker.html'));
  const a = html.indexOf('const RDB_FRLG = [');
  const b = html.indexOf('// ---- Normalisierung & Matching ----', a);
  if (a < 0 || b < 0) throw new Error('ROUTE_DB nicht gefunden');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.ROUTE_DB = ROUTE_DB;', ctx);
  return ctx.ROUTE_DB;
}
function norm(s){
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '').replace(/\bmount\b/g, 'mt').replace(/[^a-z0-9]+/g, '');
}
function kebab(s){
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Ortsname (mapsec) -> Routen-DB-Schlüssel, wo der Spieltext anders heißt als der DB-Eintrag.
// Nur eindeutige Fälle: Teilgebiete, die im Spiel eine eigene mapsec haben, aber zum selben Ort gehören.
const MANUAL = {
  sinnoh: {
    'Verity Cavern': 'lake-verity',      // Höhle im See der Wahrheit (Karte liegt im See)
    'Valor Cavern': 'lake-valor',
    'Acuity Cavern': 'lake-acuity',
  },
  hgss: {
    'Mt. Silver Cave': 'mt-silver',      // Silberberg-Höhle = Innenteil des Silberbergs
  },
};
// Header, deren mapsec ein anderer Ort ist, die aber laut Decomp-Symbol ein eigener Routen-DB-Ort sind.
// Turm der Ruhenden: mapsec = Route 209 (Kartenname im Spiel), aber eigene Wild-Tabellen
// (pokeplatinum: encounters_route_209_lost_tower_1f …, Symbole MAP_HEADER_ROUTE_209_LOST_TOWER_*).
const MANUAL_SYM = {
  sinnoh: [[/_LOST_TOWER_/, 'lost-tower']],
  hgss: [],
};

// ---------- PokéAPI (deutsche Namen für Orte, die nicht in der Routen-DB stehen) ----------
function loadPokeApiDe(){
  const loc = {}; const de = {};
  read(path.join(API, 'locations.csv')).split('\n').slice(1).forEach(l => { const [id, reg, ident] = l.split(','); if (ident) loc[ident.trim()] = { id, reg }; });
  read(path.join(API, 'location_names.csv')).split('\n').slice(1).forEach(l => {
    const p = l.split(','); if (p[1] === '6') de[p[0]] = p[2];
  });
  return (en, regions) => {
    const base = kebab(en);
    const prefixes = { 1: 'kanto-', 2: 'johto-', 4: 'sinnoh-' };
    for (const r of regions) {
      for (const cand of [base, prefixes[r] + base]) {
        const L = loc[cand]; if (L && +L.reg === r && de[L.id]) return de[L.id];
      }
    }
    return null;
  };
}

function build(rows, dbList, manual, apiDe, regions, manualSym){
  const idx = new Map();
  dbList.forEach(e => [e.de, e.en].concat(e.al || []).forEach(n => { const k = norm(n); if (k && !idx.has(k)) idx.set(k, e); }));
  const byK = new Map(dbList.map(e => [e.k, e]));
  const unmatched = new Set();
  const out = rows.map(r => {
    const sym = (manualSym || []).find(([re]) => re.test(r.sym));
    let e = sym ? byK.get(sym[1]) : manual[r.en] ? byK.get(manual[r.en]) : idx.get(norm(r.en));
    const o = { id: r.id, k: e ? e.k : kebab(r.en), de: e ? e.de : apiDe(r.en, regions), en: e ? e.en : r.en, enc: r.enc, db: !!e };
    if (!e && r.enc) unmatched.add(r.en);
    return o;
  });
  return { out, unmatched: [...unmatched] };
}

// ---------- Gegenprobe pokebot-nds ----------
function pokebotList(file){
  const s = read(file);
  const lists = []; const re = /_MAP=\{([^}]*)\}/g; let m;
  while ((m = re.exec(s))) lists.push(m[1].split('","').map(x => x.replace(/^"|"$/g, '')));
  return lists[0] || null;
}
function crossCheck(label, rows, list){
  if (!list) return;
  const n = Math.min(rows.length, list.length); let same = 0; const diff = [];
  for (let i = 0; i < n; i++) { if (norm(rows[i].en) === norm(list[i])) same++; else diff.push(i + ':' + rows[i].en + '|' + list[i]); }
  console.log(`[check] ${label}: ${same}/${n} gleich (Decomp ${rows.length}, pokebot ${list.length})` + (diff.length ? ' Abweichungen: ' + diff.slice(0, 12).join(' ; ') : ''));
}

const db = loadRouteDb();
const apiDe = loadPokeApiDe();
const dp = loadDP(), pt = loadPT(), hg = loadHG();
const R = {
  dp: build(dp, db.dp, MANUAL.sinnoh, apiDe, [4], MANUAL_SYM.sinnoh),
  platinum: build(pt, db.platinum, MANUAL.sinnoh, apiDe, [4], MANUAL_SYM.sinnoh),
  hgss: build(hg, db.hgss, MANUAL.hgss, apiDe, [2, 1, 4], MANUAL_SYM.hgss),
};
for (const g of Object.keys(R)) {
  const o = R[g].out;
  console.log(`${g}: ${o.length} Header, ${o.filter(x => x.enc).length} mit Wild-Tabelle, ${o.filter(x => x.db).length} einem Routen-DB-Ort zugeordnet, ohne DE-Namen: ${o.filter(x => !x.de).length}`);
  if (R[g].unmatched.length) console.log('  Wild-Maps ohne Routen-DB-Ort: ' + R[g].unmatched.join(', '));
  const dbKeys = new Set(o.filter(x => x.db).map(x => x.k));
  const missing = db[g].filter(e => !dbKeys.has(e.k)).map(e => e.en);
  if (missing.length) console.log('  Routen-DB-Orte ohne Map-Header: ' + missing.join(', '));
}
if (BOT) {
  crossCheck('Platin vs pokebot gen_iv', pt, pokebotList(path.join(BOT, 'lua/data/maps/gen_iv.lua')));
  crossCheck('DP vs pokebot gen_iv', dp, pokebotList(path.join(BOT, 'lua/data/maps/gen_iv.lua')));
  crossCheck('HGSS vs pokebot hgss', hg, pokebotList(path.join(BOT, 'lua/data/maps/hgss.lua')));
}
if (CHECK_ONLY) process.exit(0);

// ---------- Ausgabe ----------
const HEAD = [
  'Gen-4-Map-Namen für den Jonix Soullink Tracker (Diamant/Perl, Platin, HeartGold/SoulSilver).',
  'GENERIERT von tools/gen4/build-gen4-maps.mjs – nicht von Hand ändern.',
  '',
  'Schlüssel = Map-Header-ID (Index in sMapHeaders[], so wie das Spiel sie im RAM hält).',
  'Quellen: pret/pokediamond arm9/src/map_header.c + files/msgdata/msg/narc_0382.gmm,',
  '         pret/pokeplatinum include/data/map_headers.h + generated/map_headers.txt + res/text/location_names.json,',
  '         pret/pokeheartgold src/data/map_headers.h + include/constants/maps.h + files/msgdata/msg/msg_0279.gmm.',
  'k/de/en: Ort der Routen-DB (Feature 11, ROUTE_DB), falls zugeordnet (db = 1); sonst en = Spieltext (mapsec),',
  '         k = en in kebab-case, de = PokéAPI location_names (Sprache 6) oder null.',
  'enc = 1: der Header hat eine Wild-Encounter-Tabelle (Gras/Höhle/Wasser/Angeln).',
  'Gleiche Werte für Perl wie Diamant (gemeinsame Header-Tabelle), gleiche für SoulSilver wie HeartGold.',
];
const js = [];
js.push(...HEAD.map(l => '// ' + l).map(s => s.trimEnd()));
js.push('// Wert: [k, de, en, enc, db]    Verwendung: GEN4_MAP_NAMES.platinum[342][0] -> "route-201"');
js.push('const GEN4_MAP_NAMES = {');
for (const g of Object.keys(R)) {
  js.push(`  ${g}: {`);
  R[g].out.forEach(o => js.push(`    ${o.id}: ${JSON.stringify([o.k, o.de, o.en, o.enc ? 1 : 0, o.db ? 1 : 0])},`));
  js.push('  },');
}
js.push('};');
js.push("if (typeof module !== 'undefined' && module.exports) module.exports = { GEN4_MAP_NAMES };");
fs.writeFileSync(path.join(ROOT, 'data/gen4-map-names.js'), js.join('\n') + '\n');

const luaStr = s => s == null ? 'nil' : '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const lua = [];
lua.push(...HEAD.map(l => ('-- ' + l).trimEnd()));
lua.push('-- Wert: { k, de, en, enc, db }  (enc/db als true/false)');
lua.push('return {');
for (const g of Object.keys(R)) {
  lua.push(`  ${g} = {`);
  R[g].out.forEach(o => lua.push(`    [${o.id}] = { ${luaStr(o.k)}, ${luaStr(o.de)}, ${luaStr(o.en)}, ${o.enc}, ${o.db} },`));
  lua.push('  },');
}
lua.push('}');
fs.mkdirSync(path.join(ROOT, 'lua'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'lua/gen4_maps.lua'), lua.join('\n') + '\n');
console.log('geschrieben: data/gen4-map-names.js, lua/gen4_maps.lua');
