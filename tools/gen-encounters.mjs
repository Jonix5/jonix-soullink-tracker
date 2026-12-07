// Generator für Feature "Encounter je Route" (route-encounters): erzeugt data/encounters/<spiel>.json
// aus den PokéAPI-CSV-Daten (github.com/PokeAPI/pokeapi, data/v2/csv) und – wo PokéAPI Lücken hat – aus
// Zusatzquellen (Datamines/Dumps, tools/encounter-sources.mjs). NICHTS von Hand gepflegt außer der
// Zuordnung Ort -> routeKey der Routen-DB (Feature 11), und auch die nur dort, wo die Namen nicht
// automatisch übereinstimmen (Tabellen LOC_MAP/AREA_MAP unten bzw. in encounter-sources.mjs, jede Zeile mit Begründung).
//
// Aufruf:  node tools/gen-encounters.mjs [--offline] [--refresh] [--report] [--areas=<spiel>]
//   --offline  nur die Caches .tmp/pokeapi-csv/ und .tmp/encounter-sources/ benutzen (sonst wird Fehlendes geladen)
//   --refresh  PokéAPI-CSVs neu herunterladen, auch wenn sie im Cache liegen (Zusatzquellen sind per Commit/SHA-256
//              festgenagelt und werden nie neu geladen, solange die Prüfsumme stimmt)
//   --report   Zuordnungs-Bericht ausgeben (nicht zugeordnete Gebiete/Tabellen, Routen ohne Daten, Quervergleiche)
//
// Warum CSV statt REST-API: dieselben Daten, aber 16 Dateien statt ~10.000 Requests; die SHA-256 jeder Datei
// landet in data/encounters/index.json, damit ein späterer Lauf nachvollziehbar ist.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SOURCES, EXTRA_METHODS, GAME_SOURCES, extraForGame } from './encounter-sources.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CACHE = path.join(ROOT, '.tmp', 'pokeapi-csv');
const OUT = path.join(ROOT, 'data', 'encounters');
const CSV_BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
const FILES = ['encounters', 'encounter_slots', 'encounter_methods', 'encounter_condition_values', 'encounter_condition_value_prose',
  'encounter_condition_value_map', 'location_areas', 'locations', 'location_names', 'location_area_prose', 'pokemon', 'pokemon_species', 'encounter_method_prose', 'versions',
  // nur für die Zusatzquellen (tools/encounter-sources.mjs): englische Artnamen -> Nummer, Spielform -> PokéAPI-Pokémon
  'pokemon_species_names', 'pokemon_forms'];
const args = new Set(process.argv.slice(2));
const LANG_DE = '6', LANG_EN = '9';

// ---------- Editionen des Trackers -> PokéAPI-Versionen (Reihenfolge = Bit im Versions-Feld) ----------
const GAME_VERSIONS = {
  rb: ['red', 'blue'], yellow: ['yellow'], gs: ['gold', 'silver'], crystal: ['crystal'],
  rs: ['ruby', 'sapphire'], emerald: ['emerald'], frlg: ['firered', 'leafgreen'],
  dp: ['diamond', 'pearl'], platinum: ['platinum'], bdsp: ['brilliant-diamond', 'shining-pearl'], hgss: ['heartgold', 'soulsilver'],
  bw: ['black', 'white'], b2w2: ['black-2', 'white-2'], xy: ['x', 'y'], oras: ['omega-ruby', 'alpha-sapphire'],
  sm: ['sun', 'moon'], usum: ['ultra-sun', 'ultra-moon'], swsh: ['sword', 'shield']
};

// ---------- Methoden ----------
// Nicht übernommen (keine Begegnung auf der Route im Nuzlocke-Sinn bzw. externe Spiele):
const SKIP_METHODS = new Set(['max-raid', 'dynamax-adventure', 'npc-trade', 'colosseum-bonus-disc-us', 'colosseum-bonus-disc-jpn',
  'pokemon-channel-pal', 'pokemon-ranger', 'new-york-pokecenter-wish-eggs']);
// Ohne Prozentangabe (feste Begegnung / Geschenk): PokéAPI trägt dort 100 ein, das ist keine Begegnungsrate.
const NO_RATE_METHODS = new Set(['gift', 'gift-egg', 'static', 'pokeflute', 'squirt-bottle', 'wailmer-pail', 'devon-scope',
  'roaming-grass', 'roaming-water', 'island-scan']);

// ---------- Bedingungen ----------
// "Normalzustand": diese Werte beschreiben den Slot-Inhalt OHNE Sonderereignis (kein Schwarm, Radar aus, kein
// GBA-Modul, Radio aus, vor der Ruhmeshalle …). Sie werden mit den Zeilen ohne Bedingung zusammengefasst.
const DEFAULT_CONDS = new Set(['swarm-no', 'radar-off', 'slot2-none', 'radio-off', 'bug-catching-contest-no', 'great-marsh-daily-slot-none',
  'johto-safari-blocks-inactive', 'backlot-not-mentioned', 'story-progress-before-hall-of-fame', 'story-progress-before-national-dex']);
// Dimensionen: Werte, die sich gegenseitig ausschließen und zusammen den Normalfall abdecken -> Rate je Wert.
const DIMS = {
  t: ['time-morning', 'time-day', 'time-night'],
  s: ['season-spring', 'season-summer', 'season-autumn', 'season-winter'],
  w: ['weather-normal', 'weather-overcast', 'weather-raining', 'weather-thunderstorm', 'weather-snowing', 'weather-snowstorm',
      'weather-intense-sun', 'weather-sandstorm', 'weather-fog']
};
const DIM_OF = {}; Object.keys(DIMS).forEach(d => DIMS[d].forEach((v, i) => { DIM_OF[v] = [d, i]; }));

// ---------- Zuordnung PokéAPI -> Routen-DB ----------
// Automatisch: englischer oder deutscher PokéAPI-Ortsname (location_names) == Name/Alias eines Routen-DB-Eintrags
// (gleiche Normalisierung wie routeKeyFor im Tracker). Nur wo das nicht greift, stehen hier explizite Zuordnungen.
// LOC_MAP[spiel][PokéAPI-Ort] = routeKey | null (null = bewusst nicht zugeordnet, Grund im Kommentar)
// '*' gilt für alle Spiele.
const LOC_MAP = {
  '*': {},
  frlg: {
    // M.S. Anne (Außenbereich) = Map 1-4, die die Routen-DB zu Orania City zählt (m-Liste von 3-5). Tabelle identisch mit
    // MAP_SS_ANNE_EXTERIOR/MAP_VERMILION_CITY in pret/pokefirered src/data/wild_encounters.json.
    'ss-anne': '3-5',
    // Die sieben Kammern sind in der Routen-DB Teil der Tanibo-Ruinen (Map-Keys 2-27 … 2-33, data/frlg-map-names.js)
    'monean-chamber': '3-65', 'liptoo-chamber': '3-65', 'weepth-chamber': '3-65', 'dilford-chamber': '3-65',
    'scufib-chamber': '3-65', 'rixy-chamber': '3-65', 'viapos-chamber': '3-65'
  },
  hgss: {
    // Die Routen-DB führt in HGSS genau eine Safari-Zone (zwischen Route 48 und Anemonia/Route 47 = Johto-Safari-Zone)
    'johto-safari-zone': 'safari-zone'
  }
};
// AREA_MAP[spiel][PokéAPI-Gebiet (location_areas.id)] = routeKey – für Teilgebiete, die in der Routen-DB ein eigener Ort sind
const AREA_MAP = {
  frlg: {
    // PokéAPI führt den Rubinpfad als Teil von "mt-ember". Zuordnung über identische Tabellen in pret/pokefirered
    // (wild_encounters.json): 491 "1f-cave-behind-team-rocket" = MAP_MT_EMBER_RUBY_PATH_1F, 492 "b1f" = RUBY_PATH_B1F,
    // 493 "b2f" = RUBY_PATH_B2F, 494 "b3f" = RUBY_PATH_B3F. 489 "cave"/490 "inside" = Gipfelpfad -> bleiben Glutberg.
    '491': '1-103', '492': '1-103', '493': '1-103', '494': '1-103'
  },
  hgss: {
    // PokéAPI führt die Felsschlundhöhle (Routen-DB: cliff-cave) nur als Gebiet 267 "Route 47 (inside cave)". Beleg: dessen
    // Arten (Golbat, Kleinstein, Krabby, Kingler, Machollo, Onix, Felino/Zubat, Morlord/Traunfugil …) sind die Tabelle
    // D50R0101 = MAP_CLIFF_CAVE in pret/pokeheartgold (gs_enc_data.json, include/constants/maps.h).
    '267': 'cliff-cave'
  },
  usum: {
    // PokéAPI hängt die Trainerschule als Gebiet 1038 "trainers-school" an Route 1. Die Routen-DB führt sie als eigenen
    // Ort; der SciresM-Dump (Map 062 "Route 1 (Trainers’ School)") enthält genau diese Tabelle (Mauzi/Zorua/Magnetilo/Sleima).
    '1038': 'trainers-school'
  }
};

// ---------- CSV ----------
function parseCsv(txt) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift().map(s => s.trim());
  return rows.filter(r => r.length > 1).map(r => { const o = {}; head.forEach((h, i) => { o[h] = (r[i] || '').trim(); }); return o; });
}
async function loadCsv(name) {
  fs.mkdirSync(CACHE, { recursive: true });
  const p = path.join(CACHE, name + '.csv');
  if (!fs.existsSync(p) || args.has('--refresh')) {
    if (args.has('--offline')) throw new Error('fehlt im Cache: ' + p);
    const r = await fetch(CSV_BASE + name + '.csv');
    if (!r.ok) throw new Error('Download ' + name + ': HTTP ' + r.status);
    fs.writeFileSync(p, await r.text());
  }
  const txt = fs.readFileSync(p, 'utf8');
  return { rows: parseCsv(txt), sha: crypto.createHash('sha256').update(txt).digest('hex'), date: fs.statSync(p).mtime.toISOString().slice(0, 10) };
}

// ---------- Routen-DB aus dem Tracker lesen (eine Quelle der Wahrheit) ----------
function loadRouteDb() {
  const html = fs.readFileSync(path.join(ROOT, 'soullink-tracker.html'), 'utf8');
  const a = html.indexOf('const RDB_FRLG = ['), b = html.indexOf('// ---- Normalisierung & Matching ----');
  if (a < 0 || b < a) throw new Error('Routen-DB (Slot 11) nicht gefunden');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.ROUTE_DB = ROUTE_DB;', ctx);
  return ctx.ROUTE_DB;
}
// wie rdbNormVariants im Tracker
function normVariants(s) {
  const base = String(s == null ? '' : s).toLowerCase().trim();
  if (!base) return [];
  const fin = x => {
    x = x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\bmount\b/g, 'mt').replace(/[^a-z0-9]+/g, '');
    const m = x.match(/^(?:route|rt|r)0*(\d{1,3})$/);
    return m ? 'route' + m[1] : x;
  };
  const x1 = fin(base.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss'));
  const x2 = fin(base.replace(/ß/g, 'ss'));
  return x1 === x2 ? [x1] : [x1, x2];
}

async function main() {
  const T = {}; const meta = {};
  for (const f of FILES) { const r = await loadCsv(f); T[f] = r.rows; meta[f] = r.sha; if (f === 'encounters') meta._date = r.date; }
  const ROUTE_DB = loadRouteDb();

  const versionId = new Map(T.versions.map(v => [v.identifier, v.id]));
  const slotById = new Map(T.encounter_slots.map(s => [s.id, s]));
  const methodById = new Map(T.encounter_methods.map(m => [m.id, m.identifier]));
  const methodOrder = new Map(T.encounter_methods.map(m => [m.identifier, Number(m.order) || 0]));
  Object.keys(EXTRA_METHODS).forEach(m => { if (!methodOrder.has(m)) methodOrder.set(m, EXTRA_METHODS[m].order); });
  const condIdent = new Map(T.encounter_condition_values.map(c => [c.id, c.identifier]));
  const condProse = {};
  T.encounter_condition_value_prose.forEach(p => {
    const id = condIdent.get(p.encounter_condition_value_id); if (!id) return;
    condProse[id] = condProse[id] || {};
    if (p.local_language_id === LANG_EN) condProse[id].en = p.name;
    if (p.local_language_id === LANG_DE) condProse[id].de = p.name;
  });
  const condsOf = new Map();
  T.encounter_condition_value_map.forEach(r => { const c = condIdent.get(r.encounter_condition_value_id); if (!c) return; if (!condsOf.has(r.encounter_id)) condsOf.set(r.encounter_id, []); condsOf.get(r.encounter_id).push(c); });
  const areaById = new Map(T.location_areas.map(a => [a.id, a]));
  const locById = new Map(T.locations.map(l => [l.id, l]));
  const locName = {}; T.location_names.forEach(n => { const o = locName[n.location_id] = locName[n.location_id] || {}; if (n.local_language_id === LANG_EN) o.en = n.name; if (n.local_language_id === LANG_DE) o.de = n.name; });
  const areaName = {}; T.location_area_prose.forEach(n => { const o = areaName[n.location_area_id] = areaName[n.location_area_id] || {}; if (n.local_language_id === LANG_EN) o.en = n.name; if (n.local_language_id === LANG_DE) o.de = n.name; });
  const pokemon = new Map(T.pokemon.map(p => [p.id, p]));
  const speciesIdent = new Map(T.pokemon_species.map(p => [p.id, p.identifier]));
  const formSuffix = new Map();
  const suffixOf = pid => {
    if (!formSuffix.has(pid)) {
      const p = pokemon.get(String(pid)); const base = speciesIdent.get(p.species_id) || '';
      formSuffix.set(pid, p.identifier.startsWith(base + '-') ? p.identifier.slice(base.length + 1) : p.identifier);
    }
    return formSuffix.get(pid);
  };
  const methodProse = {};
  T.encounter_method_prose.forEach(p => {
    const id = methodById.get(p.encounter_method_id); if (!id) return;
    methodProse[id] = methodProse[id] || {};
    if (p.local_language_id === LANG_EN) methodProse[id].en = p.name;
    if (p.local_language_id === LANG_DE) methodProse[id].de = p.name;
  });
  Object.keys(EXTRA_METHODS).forEach(m => { if (!methodProse[m]) methodProse[m] = { en: EXTRA_METHODS[m].en, de: EXTRA_METHODS[m].de }; });

  // Artnamen (englisch) und Spielformen für die Zusatzquellen
  const normName = s => String(s).normalize('NFC').replace(/[’`]/g, "'").toLowerCase().trim();
  const speciesByName = new Map();
  T.pokemon_species_names.filter(r => r.local_language_id === LANG_EN).forEach(r => speciesByName.set(normName(r.name), Number(r.pokemon_species_id)));
  const speciesByIdent = new Map(T.pokemon_species.map(p => [p.identifier, Number(p.id)]));
  const formsBySpecies = new Map();
  T.pokemon_forms.forEach(f => {
    const p = pokemon.get(f.pokemon_id); if (!p || f.is_mega === '1' || f.is_battle_only === '1') return;
    const sp = Number(p.species_id); if (!formsBySpecies.has(sp)) formsBySpecies.set(sp, []);
    formsBySpecies.get(sp).push(f);
  });
  formsBySpecies.forEach(l => l.sort((a, b) => Number(a.form_order) - Number(b.form_order) || Number(a.order) - Number(b.order)));
  const species = {
    byName(name) { const id = speciesByName.get(normName(name)); if (!id) throw new Error('Artname unbekannt: ' + name); return id; },
    // Spielform n (0 = Grundform) -> PokéAPI-Pokémon-ID der Form, 0 wenn die Form kein eigenes Pokémon ist (nur Aussehen)
    formPokemon(sp, n) {
      if (!n) return 0;
      const f = (formsBySpecies.get(sp) || [])[n];
      if (!f) throw new Error('Form ' + n + ' von Art ' + sp + ' unbekannt');
      const p = pokemon.get(f.pokemon_id); return p.is_default === '1' ? 0 : Number(p.id);
    },
    exists: sp => speciesIdent.has(String(sp)),
    // pret-Bezeichner "SPECIES_MR_MIME" -> Nummer (über den PokéAPI-Bezeichner "mr-mime")
    byIdent(s) { const id = speciesByIdent.get(String(s).replace(/^SPECIES_/, '').toLowerCase().replace(/_/g, '-')); if (!id) throw new Error('Art-Bezeichner unbekannt: ' + s); return id; }
  };

  const index = { v: 1, source: 'PokéAPI CSV (github.com/PokeAPI/pokeapi, data/v2/csv)', fetched: meta._date, sha256: {}, extraSources: {}, games: {} };
  FILES.forEach(f => { index.sha256[f] = meta[f]; });
  const report = [];
  const areaDump = [];
  const dumpGame = (process.argv.find(a => a.startsWith('--areas=')) || '').slice(8);
  fs.mkdirSync(OUT, { recursive: true });

  for (const game of Object.keys(GAME_VERSIONS)) {
    const versions = GAME_VERSIONS[game];
    const vIds = versions.map(v => versionId.get(v));
    const rdb = ROUTE_DB[game] || [];
    // Routen-DB-Index (Name/Alias -> k)
    const byNorm = new Map();
    rdb.forEach(e => [e.en, e.de].concat(e.al || []).forEach(n => normVariants(n).forEach(x => { if (!byNorm.has(x)) byNorm.set(x, e.k); })));
    const rdbKeys = new Set(rdb.map(e => e.k));
    const keyForName = n => { for (const x of normVariants(n)) if (byNorm.has(x)) return byNorm.get(x); return undefined; };
    const locMap = Object.assign({}, LOC_MAP['*'], LOC_MAP[game] || {});
    const areaMap = AREA_MAP[game] || {};

    // Zeilen der Editionen einsammeln
    const rows = T.encounters.filter(e => vIds.includes(e.version_id));
    const areaKey = new Map(); const unmatched = new Map();
    const keyForArea = areaId => {
      if (areaKey.has(areaId)) return areaKey.get(areaId);
      let k;
      const area = areaById.get(areaId), loc = locById.get(area.location_id);
      if (Object.prototype.hasOwnProperty.call(areaMap, areaId)) k = areaMap[areaId];
      else if (Object.prototype.hasOwnProperty.call(locMap, loc.identifier)) k = locMap[loc.identifier];
      else {
        const nm = locName[loc.id] || {};
        k = null;
        for (const n of [nm.en, nm.de, loc.identifier]) { k = keyForName(n) || null; if (k) break; }
        if (k === null) k = undefined;
      }
      if (k !== undefined && k !== null && !rdbKeys.has(k)) throw new Error(game + ': Zuordnung auf unbekannten routeKey ' + k);
      areaKey.set(areaId, k);
      return k;
    };
    // Gebietsbeschreibung (Name nur, wenn der Ort mehrere Gebiete hat – das entscheidet die Ausgabe)
    const areaInfo = new Map();
    const areaOf = areaId => {
      if (!areaInfo.has(areaId)) {
        const an = areaName[areaId] || {};
        const area = areaById.get(areaId), loc = locById.get(area.location_id);
        // Ohne Gebietsnamen in PokéAPI (z. B. Alola): Ortsname + Gebiets-Bezeichner aus der Quelle
        const ln = locName[loc.id] || {}, sub = area.identifier ? area.identifier.replace(/-/g, ' ') : '';
        areaInfo.set(areaId, { key: 'p' + areaId, order: Number(areaId), id: loc.identifier + (area.identifier ? '-' + area.identifier : ''),
          en: an.en || ((ln.en || loc.identifier) + (sub ? ' (' + sub + ')' : '')), de: an.de || ((ln.de || ln.en || loc.identifier) + (sub ? ' (' + sub + ')' : '')) });
      }
      return areaInfo.get(areaId);
    };

    // 1) PokéAPI-Zeilen normalisieren: {k, area, method, conds, sp, form, slot, rate, min, max, vi}
    const pokeRows = [];
    let rowsSkipped = 0;
    for (const e of rows) {
      const slot = slotById.get(e.encounter_slot_id);
      const method = methodById.get(slot.encounter_method_id);
      if (SKIP_METHODS.has(method)) { rowsSkipped++; continue; }
      const k = keyForArea(e.location_area_id);
      if (!k) {
        const area = areaById.get(e.location_area_id), loc = locById.get(area.location_id);
        const lbl = loc.identifier + (area.identifier ? '/' + area.identifier : '') + ' (' + ((locName[loc.id] || {}).en || '?') + ')';
        unmatched.set(lbl, (unmatched.get(lbl) || 0) + 1); rowsSkipped++; continue;
      }
      const p = pokemon.get(e.pokemon_id);
      // Formen (Alola, Galar, Oricorio-Stile …): PokéAPI-Pokémon-ID für das Sprite + Namenszusatz aus dem Bezeichner
      pokeRows.push({ k, area: areaOf(e.location_area_id), pokeArea: e.location_area_id, method, conds: (condsOf.get(e.id) || []).filter(c => !DEFAULT_CONDS.has(c)),
        sp: Number(p.species_id), form: p.is_default === '1' ? 0 : Number(p.id), slot: 'p' + e.encounter_slot_id,
        rate: Number(slot.rarity) || 0, min: Number(e.min_level), max: Number(e.max_level), vi: vIds.indexOf(e.version_id) });
    }

    // 2) Zusatzquellen: ersetzen bzw. ergänzen PokéAPI-Zeilen (siehe tools/encounter-sources.mjs)
    let allRows = pokeRows, extra = null;
    if (GAME_SOURCES[game]) {
      extra = await extraForGame(game, { versions, rdb, rdbKeys, keyForName, species, pokeRows, offline: args.has('--offline'), root: ROOT, DEFAULT_CONDS });
      const drop = extra.drop || new Set();
      allRows = pokeRows.filter(r => !drop.has(r)).concat(extra.rows);
      for (const r of extra.rows) {
        if (!rdbKeys.has(r.k)) throw new Error(game + ': Zusatzquelle ordnet auf unbekannten routeKey ' + r.k);
        if (!species.exists(r.sp)) throw new Error(game + ': Zusatzquelle nennt unbekannte Art ' + r.sp);
      }
    }

    // 3) Gruppieren: routeKey -> Gebiet -> Methode+Bedingung -> Zeilen je Version
    const tree = new Map();
    const usedConds = new Map(); const usedMethods = new Map();
    for (const r of allRows) {
      const dimVals = r.conds.filter(c => DIM_OF[c]);
      const special = r.conds.filter(c => !DIM_OF[c]).sort();
      if (r.form) suffixOf(r.form);
      const row = { sp: r.sp, form: r.form, slot: r.slot, rate: r.rate, min: r.min, max: r.max, upper: !!r.upper, dim: dimVals.length === 1 ? DIM_OF[dimVals[0]] : null };
      // Mehr als eine Dimension an einer Zeile (kommt in den Daten nicht vor) -> als Sonderbedingung führen statt raten
      let condKey = special.join('+');
      if (dimVals.length > 1) { condKey = r.conds.slice().sort().join('+'); row.dim = null; }
      if (!tree.has(r.k)) tree.set(r.k, new Map());
      const byArea = tree.get(r.k);
      if (!byArea.has(r.area.key)) byArea.set(r.area.key, { info: r.area, groups: new Map() });
      const byGroup = byArea.get(r.area.key).groups;
      const gk = r.method + '|' + condKey;
      if (!byGroup.has(gk)) byGroup.set(gk, { method: r.method, condKey, v: vIds.map(() => []) });
      byGroup.get(gk).v[r.vi].push(row);
      usedMethods.set(r.method, true);
      if (condKey) usedConds.set(condKey, true);
    }
    const rowsUsed = allRows.length;

    // Methoden- und Bedingungs-Tabellen dieser Datei
    const methods = [...usedMethods.keys()].sort((a, b) => (methodOrder.get(a) || 0) - (methodOrder.get(b) || 0));
    const methodNames = methods.map(m => [(methodProse[m] || {}).en || '', (methodProse[m] || {}).de || '']);
    const condKeys = [...usedConds.keys()].sort();
    const conds = condKeys.map(ck => ck.split('+').map(c => { const pr = condProse[c] || {}; return [c, pr.en || '', pr.de || '']; }));

    // Aggregation je Gruppe und Version: Art+Form -> {Rate je Dimensionswert oder gesamt, Level}
    // Slot-Dubletten: Ein Slot kann pro Bedingungslage nur EIN Pokémon liefern. Führt PokéAPI denselben Slot mehrfach
    // ohne unterscheidende Bedingung (z. B. Silber-Superangel: 3 Kopien, bei Gold mit Tageszeit), dann
    //   - gleiche Art in allen Kopien  -> Rate einmal zählen (sicher),
    //   - verschiedene Arten           -> jede Art bekommt die Slot-Rate als OBERGRENZE (negativ gespeichert = "bis x %").
    // Zusatzquellen markieren Obergrenzen selbst (upper), z. B. SOS-Rufe oder Tagesslots im Großmoor.
    // So wird nichts erfunden und keine Summe über 100 % angezeigt.
    function aggregate(rowsOfVersion) {
      const dimsPresent = new Set(rowsOfVersion.filter(r => r.dim).map(r => r.dim[0]));
      const dim = dimsPresent.size === 1 ? [...dimsPresent][0] : null;
      const bySlot = new Map();
      for (const r of rowsOfVersion) {
        const dk = (dim && r.dim && r.dim[0] === dim) ? r.dim[1] : -1;
        const sk = r.slot + '|' + dk;
        if (!bySlot.has(sk)) bySlot.set(sk, { dk, rate: r.rate, rows: [] });
        bySlot.get(sk).rows.push(r);
      }
      const res = new Map();
      for (const sl of bySlot.values()) {
        const kinds = new Map();
        sl.rows.forEach(r => { const key = r.sp + '|' + r.form; if (!kinds.has(key)) kinds.set(key, []); kinds.get(key).push(r); });
        const unsure = kinds.size > 1 || sl.rows.some(r => r.upper);
        for (const [key, rs] of kinds) {
          const r0 = rs[0];
          if (!res.has(key)) res.set(key, { sp: r0.sp, form: r0.form, min: r0.min, max: r0.max, base: 0, baseU: false,
            per: dim ? DIMS[dim].map(() => 0) : null, perU: dim ? DIMS[dim].map(() => false) : null });
          const o = res.get(key);
          rs.forEach(r => { o.min = Math.min(o.min, r.min); o.max = Math.max(o.max, r.max); });
          if (sl.dk < 0) { o.base += sl.rate; o.baseU = o.baseU || unsure; }
          else { o.per[sl.dk] += sl.rate; o.perU[sl.dk] = o.perU[sl.dk] || unsure; }
        }
      }
      const out = [];
      for (const o of res.values()) {
        let rate;
        if (dim) {
          // Zeilen ohne Dimensions-Bedingung gelten zu jeder Zeit/Jahreszeit/jedem Wetter. Werte, für die es in der
          // Gruppe keine eigene Zeile gibt, bekommen nur die Basisrate – so steht es in der Quelle, nichts wird ergänzt.
          const per = o.per.map((x, i) => { const v = x + o.base; return (o.baseU || o.perU[i]) && v ? -v : v; });
          rate = per.every(x => x === per[0]) ? per[0] : [dim].concat(per);
        } else rate = o.baseU && o.base ? -o.base : o.base;
        out.push({ sp: o.sp, form: o.form, min: o.min, max: o.max, rate });
      }
      return out;
    }

    // Summe einer Gruppe (Methode + Bedingung, je Edition und Dimensionswert) über 100 %: der Quelle fehlt eine
    // unterscheidende Bedingung (z. B. Tag/Nacht in Sonne/Mond, Horden in X/Y). Dann ist jeder Einzelwert nur noch eine
    // Obergrenze -> alle Werte der Gruppe negativ ("bis x %"), höchstens 100.
    function capGroup(list) {
      if (!list.length) return list;
      const n = list.reduce((mx, x) => Math.max(mx, Array.isArray(x.rate) ? x.rate.length - 1 : 1), 1);
      const sums = new Array(n).fill(0);
      list.forEach(x => { for (let i = 0; i < n; i++) { const v = Array.isArray(x.rate) ? x.rate[i + 1] : x.rate; if (v > 0) sums[i] += v; } });
      if (!sums.some(s => s > 100)) return list;
      cappedGroups++;
      if (process.env.RENC_CAPPED) console.log('   >100 %: ' + game + ' ' + capCtx);
      const neg = v => (v > 0 ? -Math.min(v, 100) : (v < 0 ? -Math.min(-v, 100) : 0));
      return list.map(x => Object.assign({}, x, { rate: Array.isArray(x.rate) ? [x.rate[0]].concat(x.rate.slice(1).map(neg)) : neg(x.rate) }));
    }
    let cappedGroups = 0, capCtx = '';
    const areasOut = {};
    let entryCount = 0;
    const sortedKeys = rdb.map(e => e.k).filter(k => tree.has(k));
    for (const k of sortedKeys) {
      const byArea = tree.get(k);
      const areaList = [];
      for (const { info, groups: byGroup } of [...byArea.values()].sort((a, b) => a.info.order - b.info.order)) {
        const entries = [];
        const groups = [...byGroup.values()].sort((a, b) => (methodOrder.get(a.method) - methodOrder.get(b.method)) || (a.condKey === '' ? -1 : b.condKey === '' ? 1 : a.condKey.localeCompare(b.condKey)));
        for (const g of groups) {
          capCtx = k + ' ' + info.id + ' ' + g.method + (g.condKey ? ' [' + g.condKey + ']' : '');
          const perV = g.v.map(aggregate).map(capGroup);
          // gleiche Einträge in beiden Editionen zusammenfassen (Bitmaske), sonst je Edition getrennt
          const merged = new Map();
          perV.forEach((list, vi) => list.forEach(x => {
            const sig = x.sp + '|' + x.form + '|' + x.min + '|' + x.max + '|' + JSON.stringify(x.rate);
            if (!merged.has(sig)) merged.set(sig, Object.assign({ vm: 0 }, x));
            merged.get(sig).vm |= (1 << vi);
          }));
          const allMask = (1 << vIds.length) - 1;
          const noRate = NO_RATE_METHODS.has(g.method);
          const rateNum = r => Array.isArray(r) ? Math.max(...r.slice(1).map(Math.abs)) : Math.abs(r);
          [...merged.values()].sort((a, b) => rateNum(b.rate) - rateNum(a.rate) || a.sp - b.sp).forEach(x => {
            const arr = [x.sp, methods.indexOf(g.method), x.min, x.max, noRate ? 0 : x.rate];
            const vmask = x.vm === allMask ? 0 : x.vm;
            const ci = g.condKey ? condKeys.indexOf(g.condKey) : -1;
            if (vmask || ci >= 0 || x.form) arr.push(vmask);
            if (ci >= 0 || x.form) arr.push(ci);
            if (x.form) arr.push(x.form, suffixOf(x.form));
            entries.push(arr);
          });
        }
        entryCount += entries.length;
        areaList.push({ id: info.id, en: info.en, de: info.de, e: entries });
      }
      // Nur ein Gebiet: Name weglassen (der Ort steht schon in der Routen-DB)
      if (areaList.length === 1) { delete areaList[0].en; delete areaList[0].de; }
      areasOut[k] = areaList;
    }

    if (dumpGame === game) {
      for (const [areaId, k] of [...areaKey.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
        const area = areaById.get(areaId), loc = locById.get(area.location_id);
        areaDump.push(areaId.padStart(4) + '  ' + (loc.identifier + (area.identifier ? '/' + area.identifier : '')).padEnd(46) + ' ' + ((areaName[areaId] || {}).en || '').padEnd(34) + ' -> ' + (k || '—'));
      }
    }
    const covered = sortedKeys.length;
    const missing = rdb.filter(e => !tree.has(e.k)).map(e => e.k);
    const srcIds = extra ? extra.sources : [];
    const srcShort = ['PokéAPI'].concat(srcIds.map(s => SOURCES[s].short)).filter((x, i, a) => a.indexOf(x) === i);
    const file = { v: 1, game, versions, source: index.source + (srcIds.length ? ' + ' + srcIds.map(s => SOURCES[s].name).join(' + ') : ''),
      fetched: meta._date, methods, methodNames, conds, areas: areasOut };
    // Kurzname der Quellen für die Anzeige ("Quelle: PokéAPI + SciresM-Dump"); fehlt er, zeigt der Tracker "PokéAPI"
    if (srcIds.length) file.sourceShort = srcShort.join(' + ');
    const json = JSON.stringify(file);
    if (allRows.length === 0) {
      // Keine Daten in keiner Quelle: keine Datei schreiben, im Index vermerken.
      index.games[game] = { versions, file: null, rowsTotal: 0, note: 'keine Begegnungsdaten in PokéAPI und keine Zusatzquelle' };
      const p = path.join(OUT, game + '.json'); if (fs.existsSync(p)) fs.unlinkSync(p);
    } else {
      fs.writeFileSync(path.join(OUT, game + '.json'), json);
      index.games[game] = { versions, file: game + '.json', bytes: Buffer.byteLength(json), routes: covered, routesTotal: rdb.length,
        entries: entryCount, upperBoundGroups: cappedGroups, rowsTotal: rows.length, rowsUsed, rowsSkipped, missing, unmatched: [...unmatched.keys()].sort() };
      if (extra) Object.assign(index.games[game], { sources: ['pokeapi'].concat(srcIds), extraRows: extra.rows.length, replacedPokeApiRows: (extra.drop || new Set()).size, extraNotes: extra.notes || [], checks: extra.checks || {} });
    }
    srcIds.forEach(s => { const S = SOURCES[s]; index.extraSources[s] = { name: S.name, repo: S.repo, rev: S.rev, license: S.license, files: S.files }; });
    report.push({ game, capped: cappedGroups, rows: rows.length, rowsUsed, covered, total: rdb.length, missing, unmatched: [...unmatched.entries()].sort((a, b) => b[1] - a[1]), bytes: Buffer.byteLength(json), extra });
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  if (areaDump.length) console.log(areaDump.join('\n'));
  for (const r of report) {
    console.log(r.game.padEnd(9) + ' Zeilen ' + String(r.rows).padStart(5) + ' genutzt ' + String(r.rowsUsed).padStart(5) + '  Orte ' + r.covered + '/' + r.total + '  ' + (r.bytes / 1024).toFixed(1) + ' KB' + (r.capped ? '  Gruppen >100 %: ' + r.capped : '') + (r.extra ? '  + Zusatz ' + r.extra.rows.length + ' (ersetzt ' + (r.extra.drop || new Set()).size + ')' : ''));
    if (args.has('--report')) {
      if (r.missing.length) console.log('   ohne Daten: ' + r.missing.join(', '));
      if (r.unmatched.length) console.log('   nicht zugeordnet: ' + r.unmatched.map(u => u[0] + '×' + u[1]).join(', '));
      if (r.extra && r.extra.report) r.extra.report.forEach(l => console.log('   ' + l));
    }
  }
}
main().catch(e => { console.error(e); process.exit(1); });
