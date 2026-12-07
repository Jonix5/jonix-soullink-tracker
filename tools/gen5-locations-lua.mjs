// Überträgt die Gen-5-Ortsdaten aus data/gen5-locations.js in den erzeugten Block von lua/gen5.lua.
//   node tools/gen5-locations-lua.mjs          -> schreibt lua/gen5.lua
//   node tools/gen5-locations-lua.mjs --check  -> Exit 1, wenn der Block nicht aktuell ist (für Tests)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const LUA = path.join(ROOT, 'lua', 'gen5.lua');
const BEGIN = '-- @@GEN5-LOCATIONS-BEGIN';
const END = '-- @@GEN5-LOCATIONS-END';

export function buildLuaBlock() {
  const { GEN5_PLACE_NAMES, GEN5_ZONES, GEN5_ROUTE_KEYS } = require(path.join(ROOT, 'data', 'gen5-locations.js'));
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const L = [];
  L.push('M.LOC = {}');
  L.push('M.LOC.PLACES = { -- Index = Ortsnamen-/Met-Location-Index, {de, en}');
  GEN5_PLACE_NAMES.forEach((p, i) => { if (p) L.push(`  [${i}] = {${q(p[0])}, ${q(p[1])}},`); });
  L.push('}');
  L.push('M.LOC.ZONES = { -- Zonen-ID -> {Ortsnamen-Index oder nil, Name laut Quelle}');
  for (const g of ['bw', 'b2w2']) {
    L.push(`  ${g} = {`);
    for (const [z, [p, n]] of Object.entries(GEN5_ZONES[g])) L.push(`    [${z}] = {${p === null ? 'nil' : p}, ${q(n)}},`);
    L.push('  },');
  }
  L.push('}');
  L.push('M.LOC.ROUTE_KEYS = { -- Ortsnamen-Index -> routeKey der Routen-DB (Feature 11)');
  for (const g of ['bw', 'b2w2']) {
    const parts = Object.entries(GEN5_ROUTE_KEYS[g]).map(([i, k]) => `[${i}] = ${q(k)}`);
    L.push(`  ${g} = { ${parts.join(', ')} },`);
  }
  L.push('}');
  return L.join('\n');
}

export function currentLuaBlock() {
  const src = fs.readFileSync(LUA, 'utf8');
  const a = src.indexOf(BEGIN), b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error('Marker in lua/gen5.lua fehlen');
  return { src, a, b, block: src.slice(a + BEGIN.length + 1, b).replace(/\n$/, '') };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = buildLuaBlock();
  const { src, a, b, block } = currentLuaBlock();
  if (process.argv.includes('--check')) {
    if (block !== want) { console.error('lua/gen5.lua: Ortsdaten veraltet -> node tools/gen5-locations-lua.mjs'); process.exit(1); }
    console.log('lua/gen5.lua: Ortsdaten aktuell');
  } else {
    const out = src.slice(0, a + BEGIN.length) + '\n' + want + '\n' + src.slice(b);
    fs.writeFileSync(LUA, out);
    console.log('lua/gen5.lua: Ortsdaten geschrieben');
  }
}
