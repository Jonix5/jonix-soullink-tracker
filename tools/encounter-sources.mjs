// Zusatzquellen für tools/gen-encounters.mjs (Feature 24 "Encounter je Route"): füllen Lücken, die PokéAPI nicht hat.
// Alles wird aus maschinenlesbaren Datamines/Dumps per Skript eingelesen – nichts von Hand abgetippt, auch die
// Slot-Raten nicht (die stehen nicht in den Tabellen selbst, sondern im Spielcode; sie werden aus dem Quelltext der
// Werkzeuge gelesen, die die Tabellen auswerten). Jede Quelle ist auf einen festen Stand (Commit/Revision) und die
// SHA-256 jeder Datei festgenagelt; weicht eine Datei ab, bricht der Generator ab, statt still andere Daten zu nehmen.
//
//   bdsp  Strahlender Diamant/Leuchtende Perle  Spiel-Dump FieldEncountTable_d/_p (Admiral-Fish/EncounterTableGenerator)
//                                                + Slot-Raten und Slot-Ersetzungen aus PokéFinder (Admiral-Fish/PokeFinder)
//   oras  Omega Rubin/Alpha Saphir              Roh-Slottabellen encounter_or/as.pkl aus PKHeX (kwsch/PKHeX)
//                                                + Tabellenaufbau und Slot-Raten aus pk3DS (kwsch/pk3DS, ORAS-Editor RSWE)
//   usum  Ultrasonne/Ultramond                  Encounter-Dump von SciresM (Gists, Tag/Nacht und SOS getrennt)
//   sm    Sonne/Mond                            3DSRNGTool (wwwwwwzx/3DSRNGTool, Tabellen je Ort mit Tag/Nacht-Tausch);
//                                                der Decoder wird an USUM gegen den SciresM-Dump geprüft, jede SM-Tabelle
//                                                nur übernommen, wenn PokéAPI sie bestätigt (siehe sm())
//   hgss  HeartGold/SoulSilver                  nur Felsschlundhöhle: pret/pokeheartgold (gs_enc_data.json, encounter_check.c)
//
// Jeder Adapter liefert Zeilen in der Form des Generators ({k, area, method, conds, sp, form, slot, rate, min, max, vi,
// upper?}), die Menge der PokéAPI-Zeilen, die er ersetzt (drop), Hinweise (notes), Bericht (report) und Kennzahlen der
// Quervergleiche (checks, landen in index.json).
//
// Lizenzen/Herkunft stehen in SOURCES (landen in data/encounters/index.json).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const GH = 'https://raw.githubusercontent.com/';
const GIST = 'https://gist.githubusercontent.com/';

export const SOURCES = {
  etg: {
    short: 'SDLP-Spieldump', name: 'EncounterTableGenerator (Admiral-Fish): BDSP-Spieldump FieldEncountTable',
    repo: 'github.com/Admiral-Fish/EncounterTableGenerator', rev: '84593ad6fe7f6215609f81632da2b50d968ff305',
    license: 'keine Lizenzangabe im Repository; unveränderte Spieldaten (romfs-Export). Übernommen werden nur Fakten (Art, Level, Slot).',
    base: GH + 'Admiral-Fish/EncounterTableGenerator/84593ad6fe7f6215609f81632da2b50d968ff305/',
    files: {
      'Gen8/bdsp/FieldEncountTable_d.json': 'b1b917f62ab4e5d0dea592d41253b5b137255bdb4178ab1e467935a7475333d7',
      'Gen8/bdsp/FieldEncountTable_p.json': 'abc33ade1d1c49851086070c5f81c97922f6616674bce79909a17ba8db03e049',
      'Gen8/bdsp/MapInfo.json': '311d0f7bb76d4da2862f0be3ce811ff1a4652e37ca8547ef324425c7e046ebed',
      'Gen8/bdsp/english_dp_fld_areaname.json': '30e1a753e577ec2e783077aa95f90beeb1ffc99766bcb4a888f6e8eb43fd2cd4',
      'Gen8/location_modifier.json': 'e1d708df084fc0e3ab76ea4bf8ae8bafb2637207c2657522da0a460b8f98ff3b'
    }
  },
  pokefinder: {
    short: 'PokéFinder', name: 'PokéFinder (Admiral-Fish): Slot-Raten und Slot-Ersetzungen (Schwarm, Tageszeit, Pokéradar, Großmoor, Trophäengarten) für SDLP',
    repo: 'github.com/Admiral-Fish/PokeFinder', rev: '32714ef86aa838ba9029c35db4f777c00566bc04', license: 'GPL-3.0',
    base: GH + 'Admiral-Fish/PokeFinder/32714ef86aa838ba9029c35db4f777c00566bc04/',
    files: {
      'Core/Util/EncounterSlot.cpp': '00a8e69e44953041fc9ecf588a3d156bf8038e8dbeaf11cb45c8b92c37d2cb82',
      'Core/Gen8/Encounters8.cpp': '6ce2092875b040192c95175e27d95fdf93c21c13de673151efa7ba42ba3b0a70'
    }
  },
  pkhex: {
    short: 'PKHeX', name: 'PKHeX (kwsch): Legalitätsdaten encounter_or/as.pkl (Roh-Slottabellen ORAS) und Ortsnamen Gen 6',
    repo: 'github.com/kwsch/PKHeX', rev: '09e7f18fbb33635e35cf9ffcbfd3322403780f8e', license: 'GPL-3.0',
    base: GH + 'kwsch/PKHeX/09e7f18fbb33635e35cf9ffcbfd3322403780f8e/',
    files: {
      'PKHeX.Core/Resources/legality/wild/Gen6/encounter_or.pkl': '2de26987041c94c0e6723e7b7a7093c6d2f3f93283d8a2e51610077873b33fbc',
      'PKHeX.Core/Resources/legality/wild/Gen6/encounter_as.pkl': '76435b4e70befeefe3de53e5802731347290f2a5e22c48d8a2a144d702178dd9',
      'PKHeX.Core/Resources/text/locations/gen6/text_xy_00000_en.txt': 'ea978f8fdb7e39d57af919a153ba635bf99163202ec808ac2b5c17b0c15066e1',
      'PKHeX.Core/Resources/text/locations/gen6/text_xy_00000_de.txt': 'b496155175acd46544c242c3607243b875d69880e5ff0f6fec2c3d95e2b17383'
    }
  },
  pk3ds: {
    short: 'pk3DS', name: 'pk3DS (kwsch): ORAS-Wild-Editor RSWE – Tabellenaufbau (Gras 12, Hohes Gras 12, Schwarm 3, Surfer 5, Zertrümmerer 5, Angeln je 3, Horden 3×5) und Slot-Raten',
    repo: 'github.com/kwsch/pk3DS', rev: '6daaca934ca2284a73ab743bf89c848c57cd9de1', license: 'GPL-3.0',
    base: GH + 'kwsch/pk3DS/6daaca934ca2284a73ab743bf89c848c57cd9de1/',
    files: {
      'pk3DS.WinForms/Subforms/Gen6/RSWE.cs': '7c79e4d38e30b8c0f0916418434355ec590befe2209f1329a8a005a0e1140487',
      'pk3DS.WinForms/Subforms/Gen6/RSWE.Designer.cs': 'ff122a811fc2a42cc06cd6318d8c1f6862989552e471bb63692c9d6c0cb7295a'
    }
  },
  rng3ds: {
    short: '3DSRNGTool', name: '3DSRNGTool (wwwwwwzx): Gen-7-Tabellen je Ort mit Tag/Nacht- und Sonne/Mond-Tausch (LocationTable7/EncounterArea7) und Slot-Raten (WildRNG)',
    repo: 'github.com/wwwwwwzx/3DSRNGTool', rev: 'ae5d1762ddc7ba99d2ea1d916e6b8a84512d50ea', license: 'MIT',
    base: GH + 'wwwwwwzx/3DSRNGTool/ae5d1762ddc7ba99d2ea1d916e6b8a84512d50ea/',
    files: {
      '3DSRNGTool/Gen7/Gen7Encounter/LocationTable7.cs': '4da12fcfc064041ebfac306b2af6dae31a3f2ba5195781f16ec4b15fe32d38db',
      '3DSRNGTool/Gen7/Gen7Encounter/EncounterArea7.cs': '50c5995d2d5916bb964565fb118460d638e51013250a74b270eb299008dfcd7a',
      '3DSRNGTool/Core/WildRNG.cs': '68c392cd71d886906fdae90bdad3ee2e0a6e874bb864f65bd46a58cc4a5117dc',
      '3DSRNGTool/Pokemon/Pokemon.cs': '664def78350036b49a4a88922dd906bcfb1c9e5a888fe9908273ba67c0e36118',
      '3DSRNGTool/MainForm.cs': 'fb3956eef0c43701d1361ddf5cdd5efe2999f5c4c2079e0b488f8e2279006bb0'
    }
  },
  pkhex7: {
    short: 'PKHeX', name: 'PKHeX (kwsch): Ortsnamen Gen 7 (text_sm_00000_en)',
    repo: 'github.com/kwsch/PKHeX', rev: '09e7f18fbb33635e35cf9ffcbfd3322403780f8e', license: 'GPL-3.0',
    base: GH + 'kwsch/PKHeX/09e7f18fbb33635e35cf9ffcbfd3322403780f8e/',
    files: {
      'PKHeX.Core/Resources/text/locations/gen7/text_sm_00000_en.txt': 'eaac1160b80e698fa1df7f8fb2bf1d3930abbeb2e347a06a87d9ea2cf6ee10f7'
    }
  },
  prethgss: {
    short: 'pret/pokeheartgold', name: 'pret/pokeheartgold: Disassembly HeartGold/SoulSilver – gs_enc_data.json (Begegnungstabellen) und encounter_check.c (Slot-Raten, Radio-Slots)',
    repo: 'github.com/pret/pokeheartgold', rev: '9d8b7591f09b65804da2fb2dfd56f320633e0d36',
    license: 'keine Lizenzdatei im Repository (Disassembly/Datenextrakt der Spiel-ROM); übernommen werden nur Fakten (Art, Level, Slot).',
    base: GH + 'pret/pokeheartgold/9d8b7591f09b65804da2fb2dfd56f320633e0d36/',
    files: {
      'files/fielddata/encountdata/gs_enc_data.json': 'ae0895407231448bbf12be33480e534e5ca812d9f172ffd0b0918c29070f4ab1',
      'src/field/encounter_check.c': 'a91dad88736b55698c9d06485c98167b48b732f81469c75234327cb5d9dc1c18'
    }
  },
  sciresm: {
    short: 'SciresM-Dump', name: 'SciresM: Encounter Tables Ultra Sun / Ultra Moon (Datamine-Dump mit Tag/Nacht und SOS)',
    repo: 'gist.github.com/SciresM/a539739085e24af55dffdf443cb70eb2 (Ultra Sun), gist.github.com/SciresM/deecdcf5fc49fc8191a29d111643c6b6 (Ultra Moon)',
    rev: 'e9f9a551a7ad34a66f6812aa77e526cd21ee79f3 / 5e146ae32a61b7f5baa8519120d6b948f62617a5',
    license: 'keine Lizenzangabe (öffentlicher Gist); Datamine der Spieldaten. Übernommen werden nur Fakten (Art, Level, Rate, Tageszeit).',
    base: GIST + 'SciresM/',
    files: {
      'a539739085e24af55dffdf443cb70eb2/raw/e9f9a551a7ad34a66f6812aa77e526cd21ee79f3/Pokemon%20Ultra%20Sun%20-%20Encounter%20Tables.txt': 'a61928a01e10554aa0163dbee6017d9a1ce94b06e966d37629d67c29500bbb30',
      'deecdcf5fc49fc8191a29d111643c6b6/raw/5e146ae32a61b7f5baa8519120d6b948f62617a5/Pokemon%20Ultra%20Moon%20-%20Encounter%20Tables.txt': '3b9b39cd549ba42b4286fa7970678fac7273f56725f3b1a5fcdd64612dba6241'
    }
  }
};

// Methoden, die PokéAPI nicht kennt (Reihenfolge wie encounter_methods.order)
export const EXTRA_METHODS = {
  // ORAS "Tall Grass" (pk3DS RSWE) = das lange Gras auf Route 119/120/121/123 u. a.
  'long-grass': { order: 5.5, en: 'Walking in long grass', de: 'Im hohen (langen) Gras laufen' }
};

// Welche Quellen je Edition
export const GAME_SOURCES = { bdsp: ['etg', 'pokefinder'], oras: ['pkhex', 'pk3ds'], usum: ['sciresm'], sm: ['rng3ds', 'pkhex7'], hgss: ['prethgss'] };

// ---------- Laden (Cache .tmp/encounter-sources/<quelle>/…, SHA-256-geprüft) ----------
async function loadFiles(id, ctx) {
  const S = SOURCES[id], out = {};
  const dir = path.join(ctx.root, '.tmp', 'encounter-sources', id);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, sha] of Object.entries(S.files)) {
    const p = path.join(dir, decodeURIComponent(rel).replace(/[\\/:]+/g, '__'));
    if (!fs.existsSync(p)) {
      if (ctx.offline) throw new Error('Zusatzquelle fehlt im Cache: ' + p + ' (Download: ' + S.base + rel + ')');
      const r = await fetch(S.base + rel);
      if (!r.ok) throw new Error('Download ' + S.base + rel + ': HTTP ' + r.status + ' – Datei alternativ von Hand nach ' + p + ' legen (SHA-256 wird geprüft)');
      fs.writeFileSync(p, Buffer.from(await r.arrayBuffer()));
    }
    const buf = fs.readFileSync(p);
    const got = crypto.createHash('sha256').update(buf).digest('hex');
    if (got !== sha) throw new Error('SHA-256 von ' + p + ' ist ' + got + ', erwartet ' + sha + ' (Quelle geändert? Stand ' + S.rev + ')');
    out[rel] = buf;
  }
  return out;
}
const fileOf = (files, suffix) => { const k = Object.keys(files).find(x => decodeURIComponent(x).endsWith(suffix)); if (!k) throw new Error('Datei fehlt: ' + suffix); return files[k]; };
const must = (cond, msg) => { if (!cond) throw new Error('Quelle hat unerwartetes Format: ' + msg); };
const diffRates = thresholds => thresholds.map((v, i) => v - (i ? thresholds[i - 1] : 0));

export async function extraForGame(game, ctx) {
  if (game === 'bdsp') return bdsp(ctx);
  if (game === 'oras') return oras(ctx);
  if (game === 'usum') return usum(ctx);
  if (game === 'sm') return sm(ctx);
  if (game === 'hgss') return hgss(ctx);
  throw new Error('keine Zusatzquelle für ' + game);
}

// Gebiets-Objekt für Zeilen aus Zusatzquellen (Name nur sichtbar, wenn der Ort mehrere Gebiete hat)
function extraArea(key, order, id, en, de) { return { key, order, id, en, de }; }

// =====================================================================================================================
// SDLP (Strahlender Diamant / Leuchtende Perle)
// =====================================================================================================================
// Aus PokéFinder gelesen (nicht abgetippt):
//  - Slot-Raten: EncounterSlot.cpp, Tabellen "grass" (12 Slots) und "water2"/"water4" (je 5 Slots); welche Tabelle für
//    welche Methode gilt, steht in Utilities::bdspSlot (Profiangel/Superangel -> water2, Angel/Surfer -> water4, sonst grass).
//  - Slot-Ersetzungen: Encounters8.cpp modifySwarm/modifyTime/modifyRadar/modifyGreatMarsh/modifyTrophyGarden
//    (welcher Gras-Slot durch welche Liste ersetzt wird) und die Barschwa-Felder (Kraterberg).
function parsePokeFinder(slotCpp, enc8) {
  const table = name => {
    const m = slotCpp.match(new RegExp('constexpr auto ' + name + ' = computeTable<(\\d+)>\\(std::array<int, \\d+> \\{([^}]*)\\}\\);'));
    must(m, 'PokéFinder-Tabelle ' + name);
    const r = diffRates(m[2].split(',').map(s => Number(s.trim())));
    must(r.length === Number(m[1]) && r.reduce((a, b) => a + b, 0) === 100, 'Tabelle ' + name + ' summiert nicht auf 100');
    return r;
  };
  const fnStart = slotCpp.indexOf('u8 bdspSlot(');
  must(fnStart > 0, 'bdspSlot');
  const fn = slotCpp.slice(fnStart, slotCpp.indexOf('\n    }', fnStart));
  const kind = {}; let pending = [];
  for (const m of fn.matchAll(/case Encounter::(\w+):|default:|return (\w+)\[rand\];/g)) {
    if (m[1]) pending.push(m[1]);
    else if (m[0] === 'default:') pending.push('*');
    else { pending.forEach(p => { kind[p] = m[2]; }); pending = []; }
  }
  must(kind.OldRod && kind.GoodRod && kind.SuperRod && kind.Surfing && kind['*'], 'bdspSlot-Zuordnung ' + JSON.stringify(kind));
  const rates = { walk: table(kind['*']), surf: table(kind.Surfing), 'old-rod': table(kind.OldRod), 'good-rod': table(kind.GoodRod), 'super-rod': table(kind.SuperRod) };
  must(rates.walk.length === 12 && ['surf', 'old-rod', 'good-rod', 'super-rod'].every(m => rates[m].length === 5), 'Slotzahlen');
  const body = name => { const i = enc8.indexOf('static void ' + name + '('); must(i > 0, name); return enc8.slice(i, enc8.indexOf('\n}', i)); };
  const slotsFrom = (src, list) => { const o = []; for (const m of src.matchAll(new RegExp('mons\\[(\\d+)\\]\\.setSpecie\\(entry->' + list + '\\[(\\d+)\\]', 'g'))) o[Number(m[2])] = Number(m[1]); return o; };
  const swarm = slotsFrom(body('modifySwarm'), 'swarm'), radar = slotsFrom(body('modifyRadar'), 'radar');
  must(swarm.length === 2 && radar.length === 4, 'Schwarm/Radar-Slots');
  const tb = body('modifyTime');
  must(/time == 1\)\s*\{\s*specie1 = entry->day\[0\];\s*specie2 = entry->day\[1\];/.test(tb) && /time == 2\)\s*\{\s*specie1 = entry->night\[0\];\s*specie2 = entry->night\[1\];/.test(tb) && /else\s*\{\s*return;/.test(tb), 'modifyTime');
  const t1 = tb.match(/mons\[(\d+)\]\.setSpecie\(specie1/), t2 = tb.match(/mons\[(\d+)\]\.setSpecie\(specie2/);
  const time = [Number(t1[1]), Number(t2[1])];
  const gm = body('modifyGreatMarsh').match(/location >= (\d+) && location <= (\d+)[\s\S]*?pokemon\[(\d+)\]\.setSpecie\(specie[\s\S]*?pokemon\[(\d+)\]\.setSpecie\(specie/);
  must(gm, 'modifyGreatMarsh');
  const tg = body('modifyTrophyGarden').match(/location == (\d+)[\s\S]*?specie1 = replacement\[0\][\s\S]*?specie2 = replacement\[1\][\s\S]*?pokemon\[(\d+)\]\.setSpecie\(specie1[\s\S]*?pokemon\[(\d+)\]\.setSpecie\(specie2/);
  must(tg, 'modifyTrophyGarden');
  const list = name => { const m = enc8.match(new RegExp('constexpr std::array<u16, \\d+> ' + name + ' = \\{([^}]*)\\};')); must(m, name); return m[1].split(',').map(s => Number(s.trim())); };
  const feebas = [...enc8.matchAll(/settings\.feebasTile && data\[i\]\.location == (\d+)\)\s*\{\s*slots\[\d+\] = Slot\((\d+), (\d+), (\d+)/g)].map(m => m.slice(1).map(Number));
  must(feebas.length >= 1 && feebas.every(f => f.join() === feebas[0].join()), 'Barschwa-Felder');
  return { rates, swarm, radar, time, greatMarsh: { from: Number(gm[1]), to: Number(gm[2]), slots: [Number(gm[3]), Number(gm[4])] },
    trophy: { map: Number(tg[1]), slots: [Number(tg[2]), Number(tg[3])] }, greatMarshList: list('greatMarsh'), greatMarshDex: list('greatMarshDex'),
    trophyList: list('trophyGarden'), feebas: { map: feebas[0][0], sp: feebas[0][1], min: feebas[0][2], max: feebas[0][3] } };
}

// Tabellen des Dumps, die in der Routen-DB ein eigener Ort sind, obwohl ihre Zone zu einem anderen Ort gehört.
// Beleg: location_modifier.json des EncounterTableGenerator benennt Tabelle 151–155 als "Lost Tower 1F" … "5F"
// (Zone "Route 209"); die Routen-DB führt den Turm der Ruhenden als eigenen Ort.
const BDSP_TABLE_MAP = { 151: 'lost-tower', 152: 'lost-tower', 153: 'lost-tower', 154: 'lost-tower', 155: 'lost-tower' };

async function bdsp(ctx) {
  const E = await loadFiles('etg', ctx), P = await loadFiles('pokefinder', ctx);
  const pf = parsePokeFinder(fileOf(P, 'EncounterSlot.cpp').toString('utf8'), fileOf(P, 'Encounters8.cpp').toString('utf8'));
  const dump = [JSON.parse(fileOf(E, 'FieldEncountTable_d.json')), JSON.parse(fileOf(E, 'FieldEncountTable_p.json'))];
  const zones = JSON.parse(fileOf(E, 'MapInfo.json')).ZoneData;
  const labels = JSON.parse(fileOf(E, 'english_dp_fld_areaname.json')).labelDataArray;
  const modifier = JSON.parse(fileOf(E, 'location_modifier.json')).bdsp;
  must(dump[0].table.length === dump[1].table.length, 'D/P-Tabellenzahl');
  // Großmoor-Tagesslot: Liste "safari" (64 Einträge) – erste 32 vor, letzte 32 nach dem Nationaldex. Geprüft gegen
  // PokéFinders greatMarsh / greatMarshDex (gleiche Arten).
  const set = a => [...new Set(a)].sort((x, y) => x - y).join();
  dump.forEach((d, vi) => {
    const s = d.safari.map(x => x.MonsNo);
    must(s.length === 64 && set(s.slice(0, 32)) === set(pf.greatMarshList) && set(s.slice(32)) === set(pf.greatMarshDex), 'Großmoor-Liste Version ' + vi);
    must(set(d.urayama.map(x => x.monsNo)) === set(pf.trophyList), 'Trophäengarten-Liste Version ' + vi);
  });
  const nameOf = (i, e) => {
    const z = zones.find(x => x.ZoneID === e.zoneID); if (!z) return null;
    const l = labels.find(x => x.labelName === z.PokePlaceName); if (!l) return null;
    const base = l.wordDataArray[0].str;
    return { base, sub: (modifier[base] || {})[String(i)] || null };
  };
  const rows = [], notes = [], report = [];
  const tables = new Map(); // routeKey -> [{i, name, sig}]
  const unmapped = [];
  const n = dump[0].table.length;
  for (let i = 0; i < n; i++) {
    const e0 = dump[0].table[i];
    if (e0.zoneID < 0) continue; // Tabellen ohne Zone (Höhle der Umkehr, Rest-Tabellen) – vom Spiel nicht benutzt
    const nm = nameOf(i, e0);
    if (!nm) { unmapped.push(i + ' (Zone ' + e0.zoneID + ')'); continue; }
    const k = BDSP_TABLE_MAP[i] || ctx.keyForName(nm.base);
    if (!k) { unmapped.push(i + ' ' + nm.base + (nm.sub ? ' / ' + nm.sub : '')); continue; }
    // Tabellen, die sich in beiden Versionen nicht unterscheiden (Trostu-Ruinen-Räume, Alte Villa, Höhle der Umkehr …),
    // nur einmal übernehmen. Die Icognito-Formtabelle (AnnoonTable) wird nicht ausgewertet (Icognito = eine Art).
    // Die Begegnungshäufigkeit (encRate_*) zeigt der Tracker nicht; für den Vergleich zählt nur, OB es die Methode gibt.
    const sig = JSON.stringify(dump.map(d => { const x = Object.assign({}, d.table[i]); delete x.zoneID; delete x.AnnoonTable;
      Object.keys(x).filter(f => f.startsWith('encRate_')).forEach(f => { x[f] = x[f] > 0; }); return x; }));
    if (!tables.has(k)) tables.set(k, []);
    const list = tables.get(k);
    const same = list.find(t => t.sig === sig);
    if (same) { if (nm.sub && !same.names.includes(nm.sub)) same.names.push(nm.sub); continue; }
    list.push({ i, nm, sig, names: nm.sub ? [nm.sub] : [] });
  }
  // Gebietsname: Unterbereich aus location_modifier.json ohne den Ortsnamen ("Mt. Coronet 2F" -> "2F"), davor der Ortsname
  // der Routen-DB in der jeweiligen Sprache. Mehrere gleiche Tabellen (z. B. Großmoor Areal 1 und 2) -> "Area 1 / Area 2".
  const rest = (k, sub) => {
    const w = sub.split(' ');
    for (let j = w.length - 1; j >= 1; j--) if (ctx.keyForName(w.slice(0, j).join(' ')) === k) return w.slice(j).join(' ').replace(/^\((.*)\)$/, '$1');
    return sub;
  };
  const R = pf.rates;
  for (const [k, list] of tables) {
    const R0 = ctx.rdb.find(e => e.k === k);
    list.forEach((t, idx) => {
      const subs = t.names.filter(x => x !== t.nm.base).map(x => rest(k, x));
      const sub = subs.length ? subs.join(' / ') : (list.length > 1 ? String(idx + 1) : '');
      const area = extraArea('bdsp' + t.i, 100000 + t.i, 'bdsp-table-' + t.i,
        R0.en + (sub ? ' (' + sub + ')' : ''), R0.de + (sub ? ' (' + sub + ')' : ''));
      dump.forEach((d, vi) => {
        const e = d.table[t.i];
        const add = (method, slot, sp, min, max, rate, conds, upper) => { if (sp > 0) rows.push({ k, area, method, conds: conds || [], sp, form: 0, slot: 'b' + t.i + method + slot, rate, min, max, vi, upper: !!upper }); };
        if (e.encRate_gr > 0) {
          e.ground_mons.forEach((s, j) => {
            if (pf.time.includes(j)) {
              // Tageszeit-Slots: Grundtabelle = morgens (PokéFinder ändert bei "Morning" nichts), day[]/night[] ersetzen
              const q = pf.time.indexOf(j);
              add('walk', j, s.monsNo, s.minlv, s.maxlv, R.walk[j], ['time-morning']);
              add('walk', j, e.day[q].monsNo, s.minlv, s.maxlv, R.walk[j], ['time-day']);
              add('walk', j, e.night[q].monsNo, s.minlv, s.maxlv, R.walk[j], ['time-night']);
            } else add('walk', j, s.monsNo, s.minlv, s.maxlv, R.walk[j]);
          });
          pf.swarm.forEach((j, q) => add('walk', j, e.tairyo[q].monsNo, e.ground_mons[j].minlv, e.ground_mons[j].maxlv, R.walk[j], ['swarm-yes']));
          pf.radar.forEach((j, q) => add('walk', j, e.swayGrass[q].monsNo, e.ground_mons[j].minlv, e.ground_mons[j].maxlv, R.walk[j], ['radar-on']));
          if (t.i >= pf.greatMarsh.from && t.i <= pf.greatMarsh.to) {
            // Tagesslot im Großmoor: beide Slots bekommen dieselbe Tagesart. Rate je Art höchstens Summe der zwei Slots.
            const lvMin = Math.min(...pf.greatMarsh.slots.map(j => e.ground_mons[j].minlv)), lvMax = Math.max(...pf.greatMarsh.slots.map(j => e.ground_mons[j].maxlv));
            const rate = pf.greatMarsh.slots.reduce((a, j) => a + R.walk[j], 0);
            const s = d.safari.map(x => x.MonsNo);
            [[s.slice(0, 32), []], [s.slice(32), ['story-progress-national-dex']]].forEach(([half, extraCond]) => {
              const cnt = new Map(); half.forEach(x => cnt.set(x, (cnt.get(x) || 0) + 1));
              for (const [sp, c] of cnt) add('walk', 'gm', sp, lvMin, lvMax, rate, ['great-marsh-daily-slot-' + c + '-of-32'].concat(extraCond), true);
            });
          }
          if (t.i === pf.trophy.map) {
            // Trophäengarten: zwei Slots werden durch die von Herrn Pfeiffer genannten Arten ersetzt (Liste "urayama")
            const lvMin = Math.min(...pf.trophy.slots.map(j => e.ground_mons[j].minlv)), lvMax = Math.max(...pf.trophy.slots.map(j => e.ground_mons[j].maxlv));
            const rate = pf.trophy.slots.reduce((a, j) => a + R.walk[j], 0);
            d.urayama.forEach(x => add('walk', 'tg', x.monsNo, lvMin, lvMax, rate, ['backlot-mentioned'], true));
          }
        }
        [['surf', 'encRate_wat', 'water_mons'], ['old-rod', 'encRate_turi_boro', 'boro_mons'], ['good-rod', 'encRate_turi_ii', 'ii_mons'], ['super-rod', 'encRate_sugoi', 'sugoi_mons']].forEach(([m, rk, lk]) => {
          if (e[rk] > 0) e[lk].forEach((s, j) => add(m, j, s.monsNo, s.minlv, s.maxlv, R[m][j]));
        });
        if (t.i === pf.feebas.map) add('feebas-tile-fishing', 'fb', pf.feebas.sp, pf.feebas.min, pf.feebas.max, 0);
      });
    });
  }
  notes.push('SDLP: nicht übernommen – Honigbäume (Tabelle "mistu"), Untergrundhöhlen (UgEncount), GBA-Slots (Switch ohne GBA-Schacht), Umherstreifende, Statische/Geschenke.');
  if (unmapped.length) report.push('SDLP-Tabellen ohne Ort: ' + unmapped.join(', '));
  return { rows, drop: new Set(), sources: ['etg', 'pokefinder'], notes, report,
    checks: { tables: n, used: [...tables.values()].reduce((a, l) => a + l.length, 0), withoutPlace: unmapped.length, slotRates: { walk: R.walk.join('/'), surfOldRod: R.surf.join('/'), goodSuperRod: R['good-rod'].join('/') } } };
}

// =====================================================================================================================
// ORAS (Omega Rubin / Alpha Saphir)
// =====================================================================================================================
// pk3DS RSWE: Reihenfolge der Slots (All_Species) und Raten (Beschriftungen label… im Designer, "Horde A (60%)" …).
function parseRswe(cs, designer) {
  const m = cs.match(/All_Species =\s*\[([\s\S]*?)\];/); must(m, 'All_Species');
  const layout = [...m[1].matchAll(/CB_([A-Za-z]+?)(\d+)\b/g)].map(x => [x[1], Number(x[2])]);
  const labelText = {}; for (const x of designer.matchAll(/this\.(label\d+)\.Text = "([^"]*)";/g)) labelText[x[1]] = x[2];
  const rate = {};
  for (const line of cs.matchAll(/toret \+= "([A-Za-z ]+?)(?: \((\d+)%\))?: " \+ (.*?)Environment\.NewLine/g)) {
    const pairs = [...line[3].matchAll(/(?:(label\d+)\.Text \+ " - " \+ )?CB_([A-Za-z]+?)(\d+)\.Text/g)];
    pairs.forEach(p => { rate[p[2] + p[3]] = p[1] ? labelText[p[1]] : line[2] + '%'; });
  }
  return layout.map(([kind, n]) => { const r = rate[kind + n]; return { kind, n, rate: r && /^\d+%$/.test(r) ? Number(r.slice(0, -1)) : null }; });
}
// Aufbau der PKHeX-Tabellen: PKHeX trennt Zertrümmerer (Typ 6) und Horden (Typ 7) ab; der Rest (Typ 0, 41 Slots) ist die
// Rohtabelle in pk3DS-Reihenfolge ohne Zertrümmerer.
const ORAS_KIND_METHOD = { Grass: 'walk', TallGrass: 'long-grass', Surf: 'surf', Old: 'old-rod', Good: 'good-rod', Super: 'super-rod' };
// Unterwasser-Zonen: Die Tauch-Tabellen stehen in ORAS in den Gras-Slots einer eigenen Zone mit derselben Ortsnummer.
// Tauchgründe gibt es auf den Routen 107, 124, 126, 128, 129 und 130 (Ortsnummern unten). An diesen Orten gilt eine
// Tabelle, die NUR Gras-Slots füllt, als Tauch-Tabelle (Methode "seaweed"); der Generator prüft zusätzlich, dass sie nur
// Unterwasser-Arten enthält (Lampi/Lanturn, Perlu, Relicanth, Corasonn, Liebiskus – wie in den Gen-3-Unterwasser-
// tabellen von pret/pokeemerald) – sonst Abbruch statt Fehlzuordnung.
const ORAS_UNDERWATER_LOCS = new Set([216, 250, 254, 258, 260, 262]);
const ORAS_UNDERWATER_SPECIES = new Set([170, 171, 366, 369, 222, 370]);
function parsePkl(buf) {
  must(buf.readUInt16LE(2) > 0 && buf.toString('latin1', 0, 2) === 'ao', 'PKHeX-pkl-Kopf');
  const count = buf.readUInt16LE(2), off = i => buf.readUInt32LE(4 + i * 4);
  const out = [];
  for (let i = 0; i < count; i++) {
    const d = buf.subarray(off(i), off(i + 1));
    const slots = [];
    for (let o = 4; o + 4 <= d.length; o += 4) { const v = d.readUInt16LE(o); slots.push({ sp: v & 0x3ff, form: v >> 11, min: d[o + 2], max: d[o + 3] }); }
    out.push({ idx: i, loc: d.readUInt16LE(0), type: d[2], slots });
  }
  return out;
}

async function oras(ctx) {
  const X = await loadFiles('pkhex', ctx), K = await loadFiles('pk3ds', ctx);
  const layout = parseRswe(fileOf(K, 'RSWE.cs').toString('utf8'), fileOf(K, 'RSWE.Designer.cs').toString('utf8'));
  const std = layout.filter(s => !['RockSmash', 'HordeA', 'HordeB', 'HordeC'].includes(s.kind));
  must(std.length === 41, 'ORAS-Standardtabelle hat ' + std.length + ' Slots');
  const hordeRate = { HordeA: null, HordeB: null, HordeC: null }; layout.filter(s => hordeRate[s.kind] !== undefined).forEach(s => { hordeRate[s.kind] = s.rate; });
  const rock = layout.filter(s => s.kind === 'RockSmash').map(s => s.rate);
  for (const kind of Object.keys(ORAS_KIND_METHOD)) {
    const r = std.filter(s => s.kind === kind).map(s => s.rate);
    must(r.every(x => x != null) && r.reduce((a, b) => a + b, 0) === 100, 'Raten ' + kind + ' ' + r.join(','));
  }
  must(std.filter(s => s.kind === 'Swarm').length === 3, 'Schwarm-Slots');
  const names = ['en', 'de'].map(l => fileOf(X, 'text_xy_00000_' + l + '.txt').toString('utf8').split(/\r?\n/));
  const pkl = [parsePkl(fileOf(X, 'encounter_or.pkl')), parsePkl(fileOf(X, 'encounter_as.pkl'))];
  const rows = [], notes = [], report = [];
  const drop = new Set();
  // Standardtabellen je Ort und Version (identische Tabellen eines Orts nur einmal)
  const perLoc = [new Map(), new Map()];
  pkl.forEach((areas, vi) => areas.filter(a => a.type === 0).forEach(a => {
    if (!perLoc[vi].has(a.loc)) perLoc[vi].set(a.loc, []);
    const l = perLoc[vi].get(a.loc), sig = JSON.stringify(a.slots);
    if (!l.some(x => x.sig === sig)) l.push({ sig, slots: a.slots, idx: a.idx });
  }));
  const locs = [...new Set([...perLoc[0].keys(), ...perLoc[1].keys()])].sort((a, b) => a - b);
  const unmapped = [];
  const pokeAreasOf = k => [...new Map(ctx.pokeRows.filter(r => r.k === k).map(r => [r.area.key, r.area])).values()];
  const formOf = (sp, f) => { try { return ctx.species.formPokemon(sp, f); } catch (e) { return 0; } }; // Form außerhalb der Liste (Icognito 31 = zufällig) -> Grundform
  const walkFromPkhex = new Set();
  for (const loc of locs) {
    const en = names[0][loc], de = names[1][loc];
    const k = ctx.keyForName(en) || ctx.keyForName(de);
    if (!k) { unmapped.push(loc + ' ' + en); continue; }
    const lists = [perLoc[0].get(loc) || [], perLoc[1].get(loc) || []];
    must(lists[0].length === lists[1].length, 'OR/AS haben an Ort ' + loc + ' unterschiedlich viele Tabellen');
    const pa = pokeAreasOf(k);
    lists[0].forEach((_, ti) => {
      const single = lists[0].length === 1;
      const area = single && pa.length === 1 ? pa[0]
        : extraArea('oras' + loc + '-' + ti, 200000 + loc * 10 + ti, 'pkhex-oras-' + loc + (single ? '' : '-' + (ti + 1)), en + (single ? '' : ' (table ' + (ti + 1) + ')'), de + (single ? '' : ' (Tabelle ' + (ti + 1) + ')'));
      lists.forEach((l, vi) => {
        const t = l[ti];
        const filled = kind => std.some((s, j) => s.kind === kind && t.slots[j].sp);
        const underwater = ORAS_UNDERWATER_LOCS.has(loc) && filled('Grass') && !['TallGrass', 'Surf', 'Old', 'Good', 'Super'].some(filled);
        if (underwater) must(t.slots.every(s => !s.sp || ORAS_UNDERWATER_SPECIES.has(s.sp)), 'Unterwasser-Tabelle an Ort ' + loc + ' mit unerwarteten Arten');
        std.forEach((s, j) => {
          const x = t.slots[j];
          let method = ORAS_KIND_METHOD[s.kind];
          if (!method || !x.sp) return; // Schwarm-Slots: Rate unbekannt ("?%" in pk3DS) -> nicht übernommen
          if (underwater && method === 'walk') method = 'seaweed';
          if (method === 'walk') walkFromPkhex.add(k);
          rows.push({ k, area, method, conds: [], sp: x.sp, form: formOf(x.sp, x.form), slot: 'o' + t.idx + '-' + j, rate: s.rate, min: x.min, max: x.max, vi });
        });
      });
    });
  }
  // PokéAPI-Grasdaten (nur einzelne Orte) durch die vollständigen Tabellen ersetzen; vorher vergleichen (Bericht)
  const cmp = compareGroups(ctx.pokeRows.filter(r => r.method === 'walk' && walkFromPkhex.has(r.k)), rows.filter(r => r.method === 'walk'));
  report.push('ORAS Gras PokéAPI vs. PKHeX/pk3DS: ' + cmp.summary);
  cmp.diffs.slice(0, 20).forEach(d => report.push('  Abweichung ' + d));
  ctx.pokeRows.forEach(r => { if (r.method === 'walk' && walkFromPkhex.has(r.k)) drop.add(r); });
  // Horden und Zertrümmerer bleiben aus PokéAPI (mit Gebietsnamen); Gegenprobe gegen PKHeX (Artenmengen je Ort)
  const hordeCheck = crossCheckSets(ctx, pkl, names, 7, 'horde'), rockCheck = crossCheckSets(ctx, pkl, names, 6, 'rock-smash');
  report.push('ORAS Horden PokéAPI vs. PKHeX (Artenmenge je Ort und Version): ' + hordeCheck.summary);
  hordeCheck.diffs.forEach(d => report.push('  Abweichung ' + d));
  report.push('ORAS Zertrümmerer PokéAPI vs. PKHeX: ' + rockCheck.summary);
  rockCheck.diffs.forEach(d => report.push('  Abweichung ' + d));
  notes.push('ORAS: Gras, hohes Gras, Surfer, Angeln, Tauchen aus PKHeX (encounter_or/as.pkl) mit Raten aus pk3DS; Horden/Zertrümmerer/Statische/Geschenke aus PokéAPI. Nicht übernommen: 3 Schwarm-Slots je Tabelle (Rate in pk3DS "?%"), DexNav-Begegnungen.');
  if (unmapped.length) report.push('ORAS-Orte ohne routeKey: ' + unmapped.join(', '));
  return { rows, drop, sources: ['pkhex', 'pk3ds'], notes, report,
    checks: { grassVsPokeApi: cmp.summary, hordeSpeciesVsPokeApi: hordeCheck.summary, rockSmashSpeciesVsPokeApi: rockCheck.summary } };
}
// Artenmengen je (Ort, Version) für eine PKHeX-Tabellenart mit PokéAPI vergleichen
function crossCheckSets(ctx, pkl, names, type, method) {
  const diffs = []; let same = 0, total = 0;
  pkl.forEach((areas, vi) => {
    const byK = new Map();
    areas.filter(a => a.type === type).forEach(a => {
      const k = ctx.keyForName(names[0][a.loc]) || ctx.keyForName(names[1][a.loc]); if (!k) return;
      if (!byK.has(k)) byK.set(k, new Set()); a.slots.forEach(s => { if (s.sp) byK.get(k).add(s.sp); });
    });
    for (const [k, s] of byK) {
      const p = new Set(ctx.pokeRows.filter(r => r.k === k && r.vi === vi && r.method === method).map(r => r.sp));
      if (!p.size) continue;
      total++;
      const a = [...s].sort((x, y) => x - y).join(), b = [...p].sort((x, y) => x - y).join();
      if (a === b) same++; else diffs.push(method + ' ' + k + ' v' + vi + ': PKHeX ' + a + ' / PokéAPI ' + b);
    }
  });
  return { summary: same + '/' + total + ' Orte gleich', diffs };
}
// Raten je Art (Summe) je routeKey/Version zweier Zeilenmengen vergleichen
function compareGroups(a, b) {
  const sum = rs => { const m = new Map(); rs.forEach(r => { const key = r.k + '|' + r.vi; if (!m.has(key)) m.set(key, new Map()); const x = m.get(key); x.set(r.sp, (x.get(r.sp) || 0) + r.rate); }); return m; };
  const A = sum(a), B = sum(b); const diffs = []; let same = 0;
  for (const [key, m] of A) {
    const n = B.get(key); const fa = [...m].sort((x, y) => x[0] - y[0]).map(x => x.join(':')).join(' '), fb = n ? [...n].sort((x, y) => x[0] - y[0]).map(x => x.join(':')).join(' ') : '—';
    if (fa === fb) same++; else diffs.push(key + ' PokéAPI ' + fa + ' | neu ' + fb);
  }
  return { summary: same + '/' + A.size + ' Ort/Version-Kombinationen identisch', diffs, same, total: A.size };
}

// =====================================================================================================================
// USUM (Ultrasonne / Ultramond) – SciresM-Dump
// =====================================================================================================================
// Aufbau: "Map: 000 - Route 1 (Hau’oli Outskirts) / 003 - Route 1 / …", "Tables: n", je Tabelle "(Day)" und "(Night)" mit
// "Encounters (Levels a-b): Art (x%), …", "SOS Slot 1…7 (Levels a-b): …", "Additional SOS encounters: …".
// Der Dump nennt weder die Methode (Gras/Surfer/Angeln) noch, zu welcher der genannten Zonen eine Tabelle gehört. Beides
// kommt aus PokéAPI: Jede Tabelle wird der PokéAPI-Gruppe (Gebiet + Methode) zugeordnet, deren Artenmenge und Level am
// besten passt (nur Gebiete der im Dump genannten Zonen). Die Raten und die Tag/Nacht-Trennung kommen aus dem Dump.
function parseSciresM(txt, species) {
  const blocks = txt.split(/^==========\s*$/m).filter(b => b.trim());
  return blocks.map(b => {
    const lines = b.trim().split(/\r?\n/);
    must(/^Map: /.test(lines[0]) && /^Tables: \d+/.test(lines[1]), 'SciresM-Kopf ' + lines[0]);
    const zones = lines[0].replace(/^Map: /, '').split(' / ').map(s => { const m = s.match(/^(\d+) - (.*)$/); must(m, 'Zone ' + s); return { zone: Number(m[1]), name: m[2].replace(/’/g, "'") }; });
    const tables = new Map(); let cur = null;
    for (const l of lines.slice(2)) {
      let m;
      if ((m = l.match(/^Table (\d+) \((Day|Night)\):$/))) {
        if (!tables.has(m[1])) tables.set(m[1], { t: Number(m[1]) });
        cur = { sos: [] }; tables.get(m[1])[m[2] === 'Day' ? 'day' : 'night'] = cur; continue;
      }
      if ((m = l.match(/^(Encounters|SOS Slot (\d+)) \(Levels (\d+)-(\d+)\): (.*)$/))) {
        const list = [];
        for (const e of m[5].matchAll(/(.+?)(?: \(Forme (\d+)\))? \((\d+)%\)(?:, |$)/g)) {
          const nm = e[1].trim(); if (nm === '(None)') continue;
          const sp = species.byName(nm);
          list.push({ sp, form: species.formPokemon(sp, e[2] ? Number(e[2]) : 0), r: Number(e[3]) });
        }
        const o = { lo: Number(m[3]), hi: Number(m[4]), list };
        if (m[2]) cur.sos[Number(m[2]) - 1] = o; else cur.enc = o;
        continue;
      }
      if ((m = l.match(/^Additional SOS encounters: (.*)$/))) { cur.additional = m[1] === '(None)' ? [] : m[1].split(', '); continue; }
      must(!l.trim(), 'unbekannte Zeile: ' + l);
    }
    const tl = [...tables.values()];
    tl.forEach(t => {
      must(t.day && t.night && t.day.enc && t.night.enc, 'Tabelle ohne Tag/Nacht');
      ['day', 'night'].forEach(tod => { const s = t[tod].enc.list.reduce((a, x) => a + x.r, 0); must(s === 100, 'Summe ' + s + ' in ' + lines[0] + ' T' + t.t); });
      must(t.day.enc.lo === t.night.enc.lo && t.day.enc.hi === t.night.enc.hi, 'Level Tag/Nacht');
    });
    return { zones, tables: tl };
  });
}

// Methoden, deren PokéAPI-Zeilen durch Dump-Tabellen ersetzt werden (Zuordnung Tabelle -> PokéAPI-Gruppe)
const G7_MATCH_METHODS = new Set(['walk', 'surf', 'super-rod', 'bubbling-spots']);
// SOS-Methode je Ausgangsmethode (wie in PokéAPI)
const G7_SOS_METHOD = { walk: 'sos', surf: 'sos', 'super-rod': 'sos', 'bubbling-spots': 'sos-from-bubbling-spot' };

// opts.anyLevel: Level nicht vergleichen, nur exakt gleiche Artenmenge zulassen (für 3DSRNGTool, dessen Level teils abweichen)
function gen7Assign(ctx, versionTables, opts = {}) {
  // PokéAPI-Gruppen: Gebiet + Methode + Version -> Artenmenge, Level
  const groups = new Map();
  for (const r of ctx.pokeRows) {
    if (!G7_MATCH_METHODS.has(r.method) || r.conds.length) continue;
    const key = r.area.key + '|' + r.method + '|' + r.vi;
    if (!groups.has(key)) groups.set(key, { key, k: r.k, area: r.area, method: r.method, vi: r.vi, set: new Set(), lo: 999, hi: 0, rows: [] });
    const g = groups.get(key); g.set.add(r.sp + '|' + r.form); g.lo = Math.min(g.lo, r.min); g.hi = Math.max(g.hi, r.max); g.rows.push(r);
  }
  const assigned = new Map(); // group key -> [table]
  const stats = { tables: 0, exact: 0, fuzzy: 0, none: 0, noneList: [] };
  versionTables.forEach((maps, vi) => maps.forEach(mp => {
    // Zonen -> routeKeys: voller Name, Name ohne Klammerzusatz und der Klammerzusatz selbst
    // ("Route 1 (Trainers' School)" -> route-1 und trainers-school, "Hau'oli City (Beachfront)" -> hauoli-city)
    const zoneKeys = new Set(mp.zones.flatMap(z => { const m = z.name.match(/^(.*?)\s*\((.*)\)$/); return [z.name].concat(m ? [m[1], m[2]] : []); })
      .map(n => ctx.keyForName(n)).filter(Boolean));
    mp.tables.forEach(t => {
      stats.tables++;
      const set = new Set(); t.day.enc.list.concat(t.night.enc.list).forEach(x => set.add(x.sp + '|' + x.form));
      let best = [], bestScore = 0;
      for (const g of groups.values()) {
        if (g.vi !== vi || (!opts.anyLevel && (g.lo !== t.day.enc.lo || g.hi !== t.day.enc.hi))) continue;
        if (zoneKeys.size && !zoneKeys.has(g.k)) continue;
        const inter = [...set].filter(x => g.set.has(x)).length, score = inter / (set.size + g.set.size - inter);
        if (score > bestScore + 1e-9) { best = [g]; bestScore = score; } else if (Math.abs(score - bestScore) < 1e-9 && score > 0) best.push(g);
      }
      if (opts.anyLevel && bestScore < 1) best = [];
      else if (bestScore < 1) {
        // Zweiter Versuch: gleiche Artenmenge, Level überlappend (PokéAPI führt bei Angeltabellen teils andere Level-
        // spannen als der Dump, z. B. Route 9 Superangel 10–23 statt 10–28)
        const same = [...groups.values()].filter(g => g.vi === vi && (!zoneKeys.size || zoneKeys.has(g.k)) && g.lo <= t.day.enc.hi && t.day.enc.lo <= g.hi
          && g.set.size === set.size && [...set].every(x => g.set.has(x)));
        if (same.length) { best = same; bestScore = 1; }
        else {
          // Dritter Versuch: alle Arten der Tabelle stehen in genau einer PokéAPI-Gruppe (Level überlappend), die höchstens
          // eine Art mehr hat (Poni-Hain: PokéAPI führt dort zusätzlich Ultrabestien als Gras-Begegnung)
          const sup = [...groups.values()].filter(g => g.vi === vi && (!zoneKeys.size || zoneKeys.has(g.k)) && g.lo <= t.day.enc.hi && t.day.enc.lo <= g.hi
            && [...set].every(x => g.set.has(x)) && g.set.size - set.size <= 1 && set.size >= 4);
          if (sup.length === 1) { best = sup; bestScore = set.size / sup[0].set.size; }
        }
      }
      const methodsOfBest = new Set(best.map(g => g.method));
      if (!best.length || bestScore < 0.5 || methodsOfBest.size > 1) {
        // Diagnose: ähnlichste Gruppe ohne Level-Bedingung
        let near = null, ns = 0;
        for (const g of groups.values()) { if (g.vi !== vi || (zoneKeys.size && !zoneKeys.has(g.k))) continue; const inter = [...set].filter(x => g.set.has(x)).length, sc = inter / (set.size + g.set.size - inter); if (sc > ns) { ns = sc; near = g; } }
        stats.none++; stats.noneList.push('v' + vi + ' ' + mp.zones.map(z => z.zone + ' ' + z.name).join('/') + ' T' + t.t + ' Lv ' + t.day.enc.lo + '-' + t.day.enc.hi + ' ' + [...set].map(x => x.replace(/\|0$/, '')).join(',')
          + (near ? '  [nächste: ' + near.area.id + ' ' + near.method + ' Lv ' + near.lo + '-' + near.hi + ' ' + [...near.set].map(x => x.replace(/\|0$/, '')).join(',') + ' (' + Math.round(ns * 100) + ' %)]' : ''));
        return;
      }
      if (bestScore === 1) stats.exact++; else stats.fuzzy++;
      best.forEach(g => { if (!assigned.has(g.key)) assigned.set(g.key, { g, tables: [] }); assigned.get(g.key).tables.push(t); });
    });
  }));
  return { groups, assigned, stats };
}

// opts.sos: SOS-Tabellen übernehmen; opts.requireCheck: Gruppe nur ersetzen, wenn genau eine Tabelle(nart) zugeordnet ist und
// die Gegenprobe gegen PokéAPI stimmt; opts.pokeLevels: Level aus PokéAPI statt aus der Tabelle
function gen7Rows(ctx, assigned, opts = {}) {
  const withSos = !!opts.sos;
  const rows = [], drop = new Set();
  let rejected = 0;
  const sosAreas = new Set();
  const leftovers = [];
  // Gegenprobe: PokéAPI führt Tag- und Nachttabelle ohne Bedingung nebeneinander (Slots mit gleicher Art am Tag und in
  // der Nacht nur einmal). Hat eine Gruppe genau eine Tabelle, muss je Art gelten: PokéAPI-Summe == max(Tag, Nacht).
  const sumCheck = { same: 0, total: 0, diffs: [] };
  for (const { g, tables } of assigned.values()) {
    // Tabellen, die sich nur in den Leveln unterscheiden, haben dieselben Raten (Level werden zur Spanne)
    const sigs = new Set(tables.map(t => JSON.stringify([t.day.enc.list, t.night.enc.list])));
    let pass = false;
    if (sigs.size === 1) {
      const t = tables[0], a = new Map(), b = new Map();
      g.rows.forEach(r => a.set(r.sp + '|' + r.form, (a.get(r.sp + '|' + r.form) || 0) + r.rate));
      [t.day.enc.list, t.night.enc.list].forEach(l => l.forEach(x => b.set(x.sp + '|' + x.form, Math.max(b.get(x.sp + '|' + x.form) || 0, x.r))));
      const f = m => [...m].sort().map(x => x.join(':')).join(' ');
      sumCheck.total++; pass = f(a) === f(b);
      if (pass) sumCheck.same++; else sumCheck.diffs.push(g.area.id + ' ' + g.method + ' v' + g.vi + ': PokéAPI ' + f(a) + ' | Tabelle max(Tag,Nacht) ' + f(b));
    }
    if (opts.requireCheck && !pass) { rejected++; continue; }
    g.rows.forEach(r => drop.add(r));
    const inDump = new Set(tables.flatMap(t => t.day.enc.list.concat(t.night.enc.list).map(x => x.sp + '|' + x.form)));
    const left = [...g.set].filter(x => !inDump.has(x));
    if (left.length) leftovers.push(g.area.id + ' ' + g.method + ' v' + g.vi + ': ' + left.map(x => x.replace(/\|0$/, '')).join(','));
    // Mehrere Tabellen für dieselbe Gruppe (z. B. Angelstellen eines Gebiets): gleiche Tabellen -> exakte Raten;
    // unterschiedliche -> je Art die höchste Rate als Obergrenze ("≤"), Level als Spanne. Nichts wird addiert.
    const upper = sigs.size > 1;
    const agg = (pick) => {
      const m = new Map();
      tables.forEach(t => ['day', 'night'].forEach(tod => pick(t[tod]).forEach(({ lo, hi, list }) => list.forEach(x => {
        const key = x.sp + '|' + x.form;
        if (!m.has(key)) m.set(key, { sp: x.sp, form: x.form, day: 0, night: 0, lo, hi });
        const o = m.get(key); o[tod] = Math.max(o[tod], x.r); o.lo = Math.min(o.lo, lo); o.hi = Math.max(o.hi, hi);
      }))));
      return m;
    };
    const emit = (method, m, isUpper) => {
      for (const o of m.values()) {
        [['time-morning', o.day], ['time-day', o.day], ['time-night', o.night]].forEach(([c, r]) => {
          if (r > 0) rows.push({ k: g.k, area: g.area, method, conds: [c], sp: o.sp, form: o.form, slot: 'u' + method + o.sp + '|' + o.form + c, rate: r,
            min: opts.pokeLevels ? Math.min(...g.rows.filter(x => x.sp === o.sp && x.form === o.form).map(x => x.min)) : o.lo,
            max: opts.pokeLevels ? Math.max(...g.rows.filter(x => x.sp === o.sp && x.form === o.form).map(x => x.max)) : o.hi, vi: g.vi, upper: isUpper });
        });
      }
    };
    emit(g.method, agg(x => [x.enc]), upper);
    if (withSos) {
      // SOS: Welche der 7 Rufslot-Tabellen greift, hängt von Zufall/Kette ab – der Dump nennt keine Gewichte.
      // Deshalb je Art die höchste Rate über alle Rufslots, immer als Obergrenze. "Additional SOS encounters" (Wetter,
      // ohne Rate) werden nicht übernommen.
      emit(G7_SOS_METHOD[g.method], agg(x => x.sos.filter(Boolean)), true);
      sosAreas.add(g.area.key + '|' + G7_SOS_METHOD[g.method] + '|' + g.vi);
    }
  }
  // PokéAPI-SOS-Zeilen der Gebiete, die jetzt SOS aus dem Dump haben, ersetzen
  if (withSos) ctx.pokeRows.forEach(r => { if (sosAreas.has(r.area.key + '|' + r.method + '|' + r.vi)) drop.add(r); });
  return { rows, drop, leftovers, sumCheck, rejected };
}

async function usum(ctx) {
  const F = await loadFiles('sciresm', ctx);
  const us = parseSciresM(fileOf(F, 'Ultra Sun - Encounter Tables.txt').toString('utf8'), ctx.species);
  const um = parseSciresM(fileOf(F, 'Ultra Moon - Encounter Tables.txt').toString('utf8'), ctx.species);
  const { assigned, stats } = gen7Assign(ctx, [us, um]);
  const { rows, drop, leftovers, sumCheck } = gen7Rows(ctx, assigned, { sos: true });
  const report = ['USUM SciresM-Tabellen: ' + stats.tables + ', davon exakt einer PokéAPI-Gruppe zugeordnet ' + stats.exact + ', ähnlichste Gruppe (≥50 % gleiche Arten) ' + stats.fuzzy + ', ohne Zuordnung ' + stats.none];
  stats.noneList.forEach(x => report.push('  ohne Zuordnung: ' + x));
  leftovers.forEach(x => report.push('  PokéAPI-Art ohne Entsprechung im Dump (entfällt): ' + x));
  report.push('USUM Gegenprobe PokéAPI-Summe == max(Tag, Nacht) je Art (Gruppen mit genau einer Tabelle): ' + sumCheck.same + '/' + sumCheck.total);
  sumCheck.diffs.slice(0, 15).forEach(x => report.push('  Abweichung ' + x));
  const notes = ['USUM: Gras/Surfer/Angeln/blubbernde Stellen und SOS mit Tag/Nacht-Raten aus dem SciresM-Dump; Methode und Gebiet über den Tabellenabgleich mit PokéAPI. ' +
    stats.none + ' Dump-Tabellen ohne passende PokéAPI-Gruppe sind nicht übernommen (meist Einzel-Art-Tabellen wie Krabbox in Beerenbüschen oder unbenutzte Platzhalter).'];
  return { rows, drop, sources: ['sciresm'], notes, report,
    checks: { dumpTables: stats.tables, assignedExact: stats.exact, assignedSimilar: stats.fuzzy, unassigned: stats.none, pokeApiEqualsMaxDayNight: sumCheck.same + '/' + sumCheck.total } };
}

// =====================================================================================================================
// Sonne/Mond – 3DSRNGTool
// =====================================================================================================================
// 3DSRNGTool speichert je Gras-/Höhlen-/Wassertabelle: Slot-Muster (SlotType[Species[0]] = welche der Arten in welchem
// der 10 Slots steht), die Arten und die Tauschlisten Day2Night/Sun2Moon (Yungoos -> Rattfratz nachts usw.). Daraus wird
// hier je Version und Tageszeit die Tabelle berechnet (wie getSpecies/getslot im Tool). Slot-Raten: WildRNG.SlotDistribution
// (Poni-Ebene: eigene Verteilung, MainForm "Locationidx == 1190").
// Absicherung, weil das kein Rohdump ist:
//  1. Der Decoder wird an den USUM-Tabellen des Tools gegen den SciresM-Dump geprüft (Bericht: Anteil exakt gleicher Tabellen).
//  2. Eine SM-Tabelle ersetzt PokéAPI nur, wenn (a) ihre Artenmenge exakt einer PokéAPI-Gruppe desselben Orts entspricht und
//     (b) je Art PokéAPI-Rate == max(Tag, Nacht) gilt (PokéAPI führt Tag- und Nachttabelle ohne Bedingung nebeneinander).
//     Level kommen aus PokéAPI (die Level-Angaben des Tools weichen teils um 1–3 ab). Sonst bleibt PokéAPI (Obergrenzen).
function parseRngTool(files, species) {
  const lt = fileOf(files, 'LocationTable7.cs').toString('utf8'), ea = fileOf(files, 'EncounterArea7.cs').toString('utf8');
  const wr = fileOf(files, 'WildRNG.cs').toString('utf8'), pk = fileOf(files, 'Pokemon.cs').toString('utf8'), mf = fileOf(files, 'MainForm.cs').toString('utf8');
  const st = ea.match(/SlotType = new byte\[\]\[\]\s*\{([\s\S]*?)\n\s*\};/); must(st, 'SlotType');
  const slotType = [...st[1].matchAll(/new byte\[\]\{([^}]*)\}/g)].map(m => m[1].split(',').map(Number));
  must(slotType.length >= 50 && slotType.every(x => x.length === 10), 'SlotType-Muster');
  const sd = wr.match(/SlotDistribution = new byte\[\]\[\]\s*\{([\s\S]*?)\n\s*\};/); must(sd, 'SlotDistribution');
  const dist = [...sd[1].matchAll(/new byte\[\] \{([^}]*)\}/g)].map(m => m[1].split(',').filter(x => x.trim()).map(Number));
  must(dist[0].length === 10 && dist[1].length === 10 && dist[0].reduce((a, b) => a + b, 0) === 100 && dist[1].reduce((a, b) => a + b, 0) === 100, 'SlotDistribution 0/1');
  const special = mf.match(/if \(ea\.Locationidx == (\d+)\) slottype = 1;/); must(special, 'Poni-Ebene-Verteilung');
  const alolan = new Set(pk.match(/AlolanForms = new HashSet<int> \{([^}]*)\}/)[1].split(',').filter(x => x.trim()).map(Number));
  const dict = (cls, name) => {
    const i = ea.indexOf('class ' + cls); const j = ea.indexOf(name + ' => new Dictionary<int, int>', i); must(i > 0 && j > i, cls + '.' + name);
    return new Map([...ea.slice(j, ea.indexOf('};', j)).matchAll(/\{(\d+), ?(\d+)\}/g)].map(m => [Number(m[1]), Number(m[2])]));
  };
  // getSpecies: IsNight ^= Reverse; IsMoon ^= Reverse; dann Day2Night/Sun2Moon je Art; USUM zusätzlich Sonderfälle
  must(/IsNight \^= Reverse;\s*IsMoon \^= Reverse;/.test(ea), 'getSpecies/Reverse');
  const usumBody = ea.slice(ea.indexOf('class EncounterArea_USUM'), ea.indexOf('class EncounterArea_Crabrawler'));
  must(/table\[i\] == 173\)[\s\S]*?i == 6 \? 774\s*: i == 4 \? 605\s*: 022/.test(usumBody) && /table\[i\] == 174\)[\s\S]*?i == 7 \? 731 : 506/.test(usumBody) && /Location == 90 && table\[0\] == 44\)[\s\S]*?table\[2\] = 163/.test(usumBody), 'USUM-Sonderfälle');
  const models = { sm: { d2n: dict('EncounterArea_SM', 'Day2Night'), s2m: dict('EncounterArea_SM', 'Sun2Moon') }, usum: { d2n: dict('EncounterArea_USUM', 'Day2Night'), s2m: dict('EncounterArea_USUM', 'Sun2Moon') } };
  const parseTable = (name, cls) => {
    const i = lt.indexOf('public readonly static EncounterArea7[] ' + name); must(i > 0, name);
    const body = lt.slice(i, lt.indexOf('\n        };', i));
    return body.split('new ' + cls).slice(1).map(chunk => {
      const end = chunk.indexOf('\n            },');
      const b = (end >= 0 ? chunk.slice(0, end) : chunk).replace(/\/\/.*$/gm, '');
      const num = f => { const x = b.match(new RegExp('\\b' + f + ' = (-?\\d+)')); return x ? Number(x[1]) : undefined; };
      const sp = b.match(/Species = new\[\] \{([^}]*)\}/);
      return { Location: num('Location'), idx: num('idx') || 0, LevelMin: num('LevelMin'), LevelMax: num('LevelMax'), lvldiff: num('lvldiff') || 0, Reverse: /Reverse = true/.test(b), Species: sp ? sp[1].split(',').map(Number) : null };
    }).filter(a => a.Species);
  };
  const decode = (a, ultra, isMoon, isNight) => {
    const M = models[ultra ? 'usum' : 'sm'];
    const n = isNight !== a.Reverse, mo = isMoon !== a.Reverse;
    const t = a.Species.slice(), al = t.map(() => false);
    for (let i = 1; i < t.length; i++) {
      if (n && M.d2n.has(t[i])) t[i] = M.d2n.get(t[i]);
      if (mo && M.s2m.has(t[i])) t[i] = M.s2m.get(t[i]);
    }
    if (ultra && n) for (let i = 1; i < t.length; i++) {
      if (t[i] === 173) t[i] = i === 6 ? 774 : i === 4 ? 605 : 22;
      if (t[i] === 174) t[i] = i === 7 ? 731 : 506;
      if (a.Location === 90 && t[0] === 44) t[2] = 163;
    }
    // Werte > 2047 = Art + Form 1 (z. B. 2793 = Wolwerock Zwielichtform); Alola-Formen laut AlolanForms
    const form = t.map(() => 0);
    for (let i = 1; i < t.length; i++) { if (t[i] > 2047) { form[i] = t[i] >> 11; t[i] &= 0x7ff; } if (alolan.has(t[i])) form[i] = 1; }
    const d = dist[(a.Location + (a.idx << 8)) === Number(special[1]) ? 1 : 0];
    const res = new Map();
    slotType[t[0]].forEach((si, s) => { const key = t[si] + '|' + form[si]; res.set(key, (res.get(key) || 0) + d[s]); });
    const list = [...res].map(([k, r]) => { const [sp, f] = k.split('|').map(Number); return { sp, form: species.formPokemon(sp, f), r }; });
    const lo = a.LevelMin + (isMoon ? a.lvldiff : 0), hi = (a.LevelMax !== undefined ? a.LevelMax : a.LevelMin + 3) + (isMoon ? a.lvldiff : 0);
    return { lo, hi, list };
  };
  return { sm: parseTable('SMTable', 'EncounterArea_SM'), usum: parseTable('USUMTable', 'EncounterArea_USUM'), decode };
}

async function sm(ctx) {
  const F = await loadFiles('rng3ds', ctx), N = await loadFiles('pkhex7', ctx);
  const tool = parseRngTool(F, ctx.species);
  const names = fileOf(N, 'text_sm_00000_en.txt').toString('utf8').split(/\r?\n/).map(x => x.replace(/’/g, "'"));
  // Gen-7-Ortsnummer (Zeile der PKHeX-Ortsliste) -> englischer Ortsname
  const locName = loc => names[loc];
  const report = [], notes = [];
  // 1. Decoder-Prüfung an USUM gegen den SciresM-Dump (Artenraten Tag und Nacht, beide Versionen)
  let check = null;
  try {
    const S = await loadFiles('sciresm', ctx);
    const dumps = [parseSciresM(fileOf(S, 'Ultra Sun - Encounter Tables.txt').toString('utf8'), ctx.species), parseSciresM(fileOf(S, 'Ultra Moon - Encounter Tables.txt').toString('utf8'), ctx.species)];
    const sig = l => l.map(x => x.sp + '|' + x.form + ':' + x.r).sort().join(' ');
    let same = 0, total = 0;
    dumps.forEach((maps, vi) => {
      const all = new Set(maps.flatMap(m => m.tables.map(t => sig(t.day.enc.list) + ' / ' + sig(t.night.enc.list))));
      tool.usum.forEach(a => { total++; if (all.has(sig(tool.decode(a, true, vi === 1, false).list) + ' / ' + sig(tool.decode(a, true, vi === 1, true).list))) same++; });
    });
    check = { same, total };
    report.push('3DSRNGTool-Decoder an USUM gegen SciresM: ' + same + '/' + total + ' Tabellen (Tag und Nacht je Version) exakt gleich');
  } catch (e) { report.push('3DSRNGTool-Decoder-Prüfung übersprungen: ' + e.message); }
  // 2. SM-Tabellen je Version -> Zuordnung wie bei USUM (nur exakt gleiche Artenmenge), Gegenprobe Pflicht
  const versionTables = [0, 1].map(vi => tool.sm.map((a, i) => ({ zones: [{ zone: a.Location, name: locName(a.Location) }],
    tables: [{ t: i + 1, day: { enc: tool.decode(a, false, vi === 1, false), sos: [] }, night: { enc: tool.decode(a, false, vi === 1, true), sos: [] } }] })));
  const { assigned, stats } = gen7Assign(ctx, versionTables, { anyLevel: true });
  const { rows, drop, sumCheck, rejected } = gen7Rows(ctx, assigned, { requireCheck: true, pokeLevels: true });
  report.push('SM 3DSRNGTool-Tabellen: ' + stats.tables + ' (beide Versionen), einer PokéAPI-Gruppe mit gleicher Artenmenge zugeordnet ' + stats.exact + ', ohne Zuordnung ' + stats.none);
  report.push('SM Gegenprobe PokéAPI == max(Tag, Nacht): ' + sumCheck.same + '/' + sumCheck.total + ' Gruppen bestätigt und ersetzt, ' + rejected + ' verworfen (PokéAPI bleibt)');
  sumCheck.diffs.forEach(x => report.push('  verworfen ' + x));
  stats.noneList.forEach(x => report.push('  ohne Zuordnung: ' + x));
  notes.push('SM: Tag/Nacht-Raten für ' + sumCheck.same + ' Gruppen aus 3DSRNGTool, jeweils gegen PokéAPI bestätigt (PokéAPI-Rate == max(Tag, Nacht) je Art); übrige Gruppen weiter aus PokéAPI (Obergrenzen). SOS, Angeln, blubbernde Stellen aus PokéAPI.');
  return { rows, drop, sources: ['rng3ds', 'pkhex7'], notes, report,
    checks: { decoderVsSciresmUsum: check ? check.same + '/' + check.total : null, tables: stats.tables, assigned: stats.exact, confirmedReplaced: sumCheck.same + '/' + sumCheck.total, rejected } };
}

// =====================================================================================================================
// HGSS – Felsschlundhöhle aus der pret-Disassembly (pokeheartgold)
// =====================================================================================================================
// PokéAPI führt die Felsschlundhöhle nur als Gebiet "Route 47 (inside cave)" (per AREA_MAP im Generator dem Ort
// cliff-cave zugeordnet) und dort ohne Stahlos-Slots und ohne Zertrümmerer. Primärquelle: pret/pokeheartgold,
// files/fielddata/encountdata/gs_enc_data.json, Tabelle "D50R0101" (= MAP_CLIFF_CAVE laut include/constants/maps.h und
// src/data/map_headers.h). Slot-Raten werden aus src/field/encounter_check.c gelesen, indem die C-Funktionen
// EncounterSlot_WildMonSlotRoll_Land/_RockSmash für jeden Zufallswert 0–99 ausgewertet werden; die Radio-Slots
// (Hoenn-/Sinnoh-Klang) aus EncSlotArray_Update_HoennSinnohSounds. Schwärme werden nicht übernommen (ob an einem Ort ein
// Schwarm möglich ist, steht nicht in dieser Tabelle).
const PRET_HGSS_MAPS = { D50R0101: 'cliff-cave' };
function slotRates(csrc, fn) {
  const i = csrc.indexOf('static u8 ' + fn + '(void) {'); must(i >= 0, fn);
  const body = csrc.slice(csrc.indexOf('{', i) + 1, csrc.indexOf('\n}', i));
  must(/u8 rnd = LCRandRange\(100\);/.test(body), fn + ' Zufall');
  // Der Rumpf ist bis auf die Typangabe gültiges JavaScript (if/else, Vergleiche, return, ?:)
  const js = body.replace(/u8 rnd = LCRandRange\(100\);/, '');
  must(!/[a-zA-Z_]+\(/.test(js), fn + ' enthält Aufrufe');
  const f = new Function('rnd', js);
  const rates = [];
  for (let r = 0; r < 100; r++) { const s = f(r); rates[s] = (rates[s] || 0) + 1; }
  return rates;
}
async function hgss(ctx) {
  const F = await loadFiles('prethgss', ctx);
  const enc = JSON.parse(fileOf(F, 'gs_enc_data.json')).encounters;
  const csrc = fileOf(F, 'encounter_check.c').toString('utf8');
  const land = slotRates(csrc, 'EncounterSlot_WildMonSlotRoll_Land'), rock = slotRates(csrc, 'EncounterSlot_WildMonSlotRoll_RockSmash');
  must(land.length === 12 && rock.length === 2, 'Slotzahlen Land/Zertrümmerer');
  const radio = csrc.slice(csrc.lastIndexOf('static void EncSlotArray_Update_HoennSinnohSounds('), csrc.lastIndexOf('static void EncSlots_Update_LandSwarm('));
  const radioSlots = which => [...radio.matchAll(new RegExp('encSlots\\[(\\d+)\\]\\.species = encData->' + which + 'SoundsSpecies\\[(\\d+)\\]', 'g'))].map(m => [Number(m[1]), Number(m[2])]);
  const hoenn = radioSlots('hoenn'), sinnoh = radioSlots('sinnoh');
  must(hoenn.length === 4 && sinnoh.length === 4, 'Radio-Slots');
  const rows = [], drop = new Set(), report = [];
  for (const [map, k] of Object.entries(PRET_HGSS_MAPS)) {
    const x = enc.filter(e => e.map === map); must(x.length === 1, 'Tabelle ' + map);
    const e = x[0];
    const pa = [...new Map(ctx.pokeRows.filter(r => r.k === k).map(r => [r.area.key, r.area])).values()];
    must(pa.length <= 1, map + ': mehrere PokéAPI-Gebiete');
    const area = pa[0] || extraArea('pret-' + map, 300000, 'pret-' + map.toLowerCase(), k, k);
    const sp = s => ctx.species.byIdent(s);
    // beide Editionen (HeartGold, SoulSilver) nutzen dieselbe Datei
    [0, 1].forEach(vi => {
      if (e.land.rate > 0) e.land.mons.forEach((m, j) => {
        [['time-morning', 'morn'], ['time-day', 'day'], ['time-night', 'nite']].forEach(([c, t]) =>
          rows.push({ k, area, method: 'walk', conds: [c], sp: sp(m.species[t]), form: 0, slot: 'h' + map + j, rate: land[j], min: m.level, max: m.level, vi }));
      });
      if (e.land.rate > 0) [['radio-hoenn', hoenn, e.hoenn], ['radio-sinnoh', sinnoh, e.sinnoh]].forEach(([c, slots, list]) => slots.forEach(([j, q]) =>
        rows.push({ k, area, method: 'walk', conds: [c], sp: sp(list[q]), form: 0, slot: 'h' + map + j, rate: land[j], min: e.land.mons[j].level, max: e.land.mons[j].level, vi })));
      if (e.rock_smash.rate > 0) e.rock_smash.mons.forEach((m, j) => rows.push({ k, area, method: 'rock-smash', conds: [], sp: sp(m.species), form: 0, slot: 'hr' + map + j, rate: rock[j], min: m.level.min, max: m.level.max, vi }));
      must(!e.surf.rate && !e.fishing.old_rod.rate && !e.fishing.good_rod.rate && !e.fishing.super_rod.rate, map + ': Wasser-Tabellen nicht vorgesehen');
    });
    // PokéAPI-Zeilen dieses Orts für dieselben Methoden ersetzen; Vergleich für den Bericht
    const old = ctx.pokeRows.filter(r => r.k === k && (r.method === 'walk' || r.method === 'rock-smash'));
    const setOf = rs => [...new Set(rs.map(r => r.sp))].sort((a, b) => a - b).join(',');
    report.push('HGSS ' + map + ' -> ' + k + ': PokéAPI-Arten ' + (setOf(old.filter(r => r.method === 'walk' && !r.conds.some(c => c.startsWith('radio') || c.startsWith('swarm')))) || '—') + ' | pret ' + setOf(rows.filter(r => r.k === k && r.method === 'walk' && !r.conds.some(c => c.startsWith('radio')))));
    old.forEach(r => drop.add(r));
  }
  report.push('HGSS Slot-Raten laut pret: Land ' + land.join('/') + ', Zertrümmerer ' + rock.join('/') + ' (PokéAPI führt für HGSS-Zertrümmerer 90/10 – nicht korrigiert, nur hier für die Felsschlundhöhle aus pret)');
  const notes = ['HGSS: Felsschlundhöhle (Gras/Höhle mit Tageszeit, Radio-Slots, Zertrümmerer) aus pret/pokeheartgold statt PokéAPI.'];
  return { rows, drop, sources: ['prethgss'], notes, report, checks: { landRates: land.join('/'), rockSmashRates: rock.join('/') } };
}
