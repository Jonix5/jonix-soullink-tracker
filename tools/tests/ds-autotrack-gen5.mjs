// Test DS-Auto-Tracking Gen 5 (lua/gen5.lua + data/gen5-locations.js).
// - PK5-Entschlüsselung: JS-Referenz-Verschlüsselung (nach PKHeX PokeCrypto.Encrypt45) -> Lua decryptPk5 -> Felder gleich,
//   alle 24 Blockreihenfolgen, Checksummen-Fehler wird erkannt.
// - Game-Code-Erkennung (EN + DE belegt, FR/... ohne Adressen), Zeigerauflösung S2W2, DE-Trainer-ID, Box/Pokédex-Adressen.
// - Tracker-Zustandsmaschine mit simuliertem RAM: Wildkampf -> encounter, Fang -> caught, Trainerkampf, Doppelkampf,
//   Geschenk -> static, volles Team (Fang in die Box), Box-Tausch-/Pokédex-Schutz, DE Wild/Trainer/Doppel, Weiß-2-Zeiger.
// - Ortsdaten: Lua-Block synchron zu data/gen5-locations.js, jede Routen-DB-Station (bw/b2w2) hat einen Ortsnamen-Index.
// Aufruf: node tools/tests/ds-autotrack-gen5.mjs   (braucht ein Lua 5.3/5.4 im PATH: lua5.4, lua5.3 oder lua; sonst SKIP)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const LOC = require(path.join(ROOT, 'data', 'gen5-locations.js'));
const { buildLuaBlock, currentLuaBlock } = await import(pathToFileURL(path.join(ROOT, 'tools', 'gen5-locations-lua.mjs')).href);

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

// ---------- Lua finden ----------
// Kein lua im PATH (z. B. Windows): SOULLINK_LUA=<Node-Skript, das sich wie `lua` verhält, z. B. ein wasmoon-Wrapper>
const LUA_SHIM = process.env.SOULLINK_LUA || '';
const luaSpawn = (bin, args, opts) => LUA_SHIM ? spawnSync(process.execPath, [LUA_SHIM, ...args], opts) : spawnSync(bin, args, opts);
let LUA = LUA_SHIM ? 'lua (SOULLINK_LUA)' : null;
if (!LUA) for (const cand of ['lua5.4', 'lua5.3', 'lua']) {
  const r = spawnSync(cand, ['-e', 'print(_VERSION)'], { encoding: 'utf8' });
  if (r.status === 0 && /Lua 5\.[34]/.test(r.stdout)) { LUA = cand; break; }
}

// ---------- JS-Referenz PK5 (nach PKHeX PokeCrypto.cs Encrypt45 / PK5.cs) ----------
const ORDER = ['ABCD', 'ABDC', 'ACBD', 'ACDB', 'ADBC', 'ADCB', 'BACD', 'BADC', 'BCAD', 'BCDA', 'BDAC', 'BDCA',
  'CABD', 'CADB', 'CBAD', 'CBDA', 'CDAB', 'CDBA', 'DABC', 'DACB', 'DBAC', 'DBCA', 'DCAB', 'DCBA'];
function makeMon({ pid, species, level = 5, tid = 12345, sid = 54321, met = 14, egg = false, ball = 4, metLevel }) {
  const b = Buffer.alloc(220);
  b.writeUInt32LE(pid >>> 0, 0);
  b.writeUInt16LE(species, 0x08);
  b.writeUInt16LE(tid, 0x0C); b.writeUInt16LE(sid, 0x0E);
  b.writeUInt32LE(((egg ? 1 : 0) << 30) >>> 0 | 0x1F, 0x38);
  b[0x5F] = 21;
  b.writeUInt16LE(met, 0x80);
  b[0x83] = ball; b[0x84] = (metLevel ?? level) & 0x7F;
  b[0x8C] = level; b.writeUInt16LE(20, 0x8E); b.writeUInt16LE(20, 0x90);
  let s = 0; for (let i = 8; i < 0x88; i += 2) s = (s + b.readUInt16LE(i)) & 0xFFFF;
  b.writeUInt16LE(s, 0x06);
  return b;
}
function crypt(b, from, to, seed) {
  for (let o = from; o < to; o += 2) {
    seed = (Math.imul(seed, 0x41C64E6D) + 0x6073) >>> 0;
    b.writeUInt16LE(b.readUInt16LE(o) ^ (seed >>> 16), o);
  }
}
function encrypt(dec) {
  const b = Buffer.from(dec);
  const pid = b.readUInt32LE(0), chk = b.readUInt16LE(6);
  const order = ORDER[((pid >>> 13) & 31) % 24];
  const blocks = [0, 1, 2, 3].map(i => Buffer.from(dec.subarray(8 + 32 * i, 8 + 32 * i + 32)));
  for (let pos = 0; pos < 4; pos++) blocks[order.charCodeAt(pos) - 65].copy(b, 8 + 32 * pos);
  crypt(b, 0x08, 0x88, chk);
  crypt(b, 0x88, 220, pid);
  return b;
}
const hex = b => Buffer.from(b).toString('hex');

// ---------- Lua-Harness ----------
const PRELUDE = `
package.path = ${JSON.stringify(path.join(ROOT, 'lua', '?.lua'))} .. ";" .. package.path
local gen5 = dofile(${JSON.stringify(path.join(ROOT, 'lua', 'gen5.lua'))})
local RAM = {}
local function W(addr, h) for i = 1, #h, 2 do RAM[addr + (i - 1) // 2] = tonumber(h:sub(i, i + 1), 16) end end
local function W8(a, v) RAM[a] = v & 0xFF end
local function W16(a, v) W8(a, v) W8(a + 1, v >> 8) end
local function W32(a, v) W16(a, v & 0xFFFF) W16(a + 2, (v >> 16) & 0xFFFF) end
local function CODE(s) for i = 1, 4 do RAM[gen5.HEADER_GAME_CODE + i - 1] = s:byte(i) end end
local mem = {}
function mem.u8(a) return RAM[a] or 0 end
function mem.u16(a) return mem.u8(a) | (mem.u8(a + 1) << 8) end
function mem.u32(a) return mem.u16(a) | (mem.u16(a + 2) << 16) end
local function J(v)
  local t = type(v)
  if t == "table" then
    local keys = {}
    for k in pairs(v) do keys[#keys + 1] = k end
    if #keys == 0 then return "[]" end
    local isArr = #v == #keys
    local parts = {}
    if isArr then for i = 1, #v do parts[#parts + 1] = J(v[i]) end return "[" .. table.concat(parts, ",") .. "]" end
    table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
    for _, k in ipairs(keys) do parts[#parts + 1] = J(tostring(k)) .. ":" .. J(v[k]) end
    return "{" .. table.concat(parts, ",") .. "}"
  elseif t == "string" then return '"' .. v:gsub('[%c"\\\\]', function(ch) return string.format("\\\\u%04x", ch:byte()) end) .. '"'
  elseif t == "nil" then return "null"
  else return tostring(v) end
end
local function OUT(tag, v) print("@@" .. tag .. " " .. J(v)) end
local LOGS = {}
local function newT(opts) opts = opts or {} opts.log = function(m) LOGS[#LOGS + 1] = m end return gen5.newTracker(mem, opts) end
local function RUN(t, n) local evs = {} for _ = 1, n do for _, e in ipairs(t:tick()) do evs[#evs + 1] = e end end return evs end
`;
function runLua(body) {
  if (!LUA) return null;
  const f = path.join(os.tmpdir(), 'gen5-test-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.lua');
  fs.writeFileSync(f, PRELUDE + body);
  const r = luaSpawn(LUA, [f], { encoding: 'utf8' });
  fs.unlinkSync(f);
  if (r.status !== 0) { console.log(r.stderr); return { __error: r.stderr }; }
  const res = {};
  for (const line of r.stdout.split('\n')) {
    const m = line.match(/^@@(\S+) (.*)$/);
    if (m) res[m[1]] = JSON.parse(m[2]);
  }
  return res;
}

// ================= 1. Ortsdaten (reines JS) =================
console.log('[1] Ortsdaten data/gen5-locations.js');
check('151 Ortsnamen (Index 0-153, 3 Platzhalter null)', LOC.GEN5_PLACE_NAMES.length === 154 && LOC.GEN5_PLACE_NAMES.filter(Boolean).length === 151);
check('Index 14 = Route 1, 33 = Ewigenwald/Pinwheel Forest, 129 = Stratos-Kanalisation',
  LOC.GEN5_PLACE_NAMES[14][1] === 'Route 1' && LOC.GEN5_PLACE_NAMES[33][0] === 'Ewigenwald' && LOC.GEN5_PLACE_NAMES[129][1] === 'Castelia Sewers');
check('Zonen BW: 317 -> Route 1, 155 (Pinwheel Interior) -> Ewigenwald', LOC.GEN5_ZONES.bw[317][0] === 14 && LOC.GEN5_ZONES.bw[155][0] === 33);
check('Zonen S2W2: 437 -> Route 19, 495 -> Stratos-Kanalisation', LOC.GEN5_ZONES.b2w2[437][0] === 124 && LOC.GEN5_ZONES.b2w2[495][0] === 129);
check('Arena-Zonen zeigen auf die Stadt (BW 29 Castelia gym -> 8)', LOC.GEN5_ZONES.bw[29][0] === 8);
check('Zonen vollständig ([PB] gen_v.lua): 615 je Spiel, 391 (Labor) -> Avenitia', Object.keys(LOC.GEN5_ZONES.bw).length === 615 && Object.keys(LOC.GEN5_ZONES.b2w2).length === 615 && LOC.GEN5_ZONES.bw[391][0] === 4);
check('S2W2: Unterirdische Ruine hat eine Zonen-ID (routeKey underground-ruins)', Object.entries(LOC.GEN5_ZONES.b2w2).some(([z, v]) => v[0] === 149 && LOC.gen5LocationInfo('b2w2', +z).routeKey === 'underground-ruins'));
check('Widerspruch [PB]/[IRON] -> kein Ortsname (S2W2 191 PWT/Cold Storage)', LOC.GEN5_ZONES.b2w2[191][0] === null && /PWT/.test(LOC.GEN5_ZONES.b2w2[191][1]));
check('Schwarz/Weiß-Ersetzung ([PB] _MAP[192]): Zone 191 = Kühlhaus', LOC.GEN5_ZONES.bw[191][0] === 84);
for (const g of ['bw', 'b2w2']) {
  const reach = new Set(Object.keys(LOC.GEN5_ZONES[g]).map((z) => LOC.gen5LocationInfo(g, +z).routeKey).filter(Boolean));
  const miss = Object.values(LOC.GEN5_ROUTE_KEYS[g]).filter((k) => !reach.has(k));
  check(`Routen-DB ${g}: jeder routeKey über mindestens eine Zone erreichbar`, miss.length === 0, miss);
}
let info = LOC.gen5LocationInfo('bw', 317);
check('gen5LocationInfo bw 317 -> Route 1 / route-1', info.known && info.de === 'Route 1' && info.routeKey === 'route-1' && info.placeId === 14, info);
info = LOC.gen5LocationInfo('b2w2', 9999);
check('gen5LocationInfo unbekannt -> "Zone 9999", known=false', !info.known && info.de === 'Zone 9999' && info.routeKey === null, info);
info = LOC.gen5LocationInfo('b2w2', 317, 147);
check('placeId hat Vorrang (147 Naturschutzgebiet -> nature-sanctuary)', info.de === 'Naturschutzgebiet' && info.routeKey === 'nature-sanctuary', info);
// jede Station der Routen-DB (Feature 11) ist über einen Ortsnamen-Index erreichbar
const html = fs.readFileSync(path.join(ROOT, 'soullink-tracker.html'), 'utf8');
for (const g of ['bw', 'b2w2']) {
  const src = html.match(new RegExp('RDB_SRC\\.' + g + ' = `([\\s\\S]*?)`;'))[1];
  const keys = src.split('\n').map(s => s.trim()).filter(Boolean).map(line => {
    const p = line.split('|'); const en = p[0][0] === '#' ? 'Route ' + p[0].slice(1) : (p[1] || p[0]);
    return en.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  });
  const have = new Set(Object.values(LOC.GEN5_ROUTE_KEYS[g]));
  const missing = keys.filter(k => !have.has(k));
  check(`Routen-DB ${g}: alle ${keys.length} Orte haben einen Ortsnamen-Index`, missing.length === 0, missing);
}
check('Lua-Ortsblock synchron zu data/gen5-locations.js', currentLuaBlock().block === buildLuaBlock());

if (!LUA) {
  console.log('\nSKIP: kein Lua 5.3/5.4 im PATH (lua5.4/lua5.3/lua) - Lua-Teil nicht getestet');
  console.log(`\n${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
console.log('    (Lua: ' + LUA + ')');

// ================= 2. PK5-Entschlüsselung =================
console.log('[2] PK5-Entschlüsselung (alle 24 Blockreihenfolgen)');
const mons = [];
for (let sv = 0; sv < 32; sv++) {
  const pid = ((sv << 13) | 0x1234 | ((sv * 7919) << 18)) >>> 0;
  mons.push({ pid, species: 1 + (sv * 20) % 649, level: 1 + sv * 3, met: 14 + sv, tid: 1000 + sv, sid: 2000 + sv, egg: sv === 5 });
}
let body = 'local R = {}\n';
mons.forEach((m, i) => {
  body += `do local h = "${hex(encrypt(makeMon(m)))}"; local b = {} for j = 1, #h, 2 do b[#b + 1] = tonumber(h:sub(j, j + 1), 16) end
  local mon = gen5.parsePk5(gen5.decryptPk5(b)); R[${i + 1}] = {mon.pid, mon.species, mon.level, mon.metLocation, mon.tid, mon.sid, mon.isEgg, mon.checksumOk} end\n`;
});
const bad = encrypt(makeMon({ pid: 0xDEADBEEF, species: 25 })); bad[0x20] ^= 0x01;
body += `do local h = "${hex(bad)}"; local b = {} for j = 1, #h, 2 do b[#b + 1] = tonumber(h:sub(j, j + 1), 16) end
  R.bad = gen5.parsePk5(gen5.decryptPk5(b)).checksumOk end
R.short = gen5.decryptPk5({1, 2, 3}) == nil
OUT("dec", R)\n`;
let r = runLua(body);
const dec = r.dec;
let allOk = true;
mons.forEach((m, i) => {
  const got = dec[String(i + 1)] || dec[i];
  const want = [m.pid, m.species, m.level, m.met, m.tid, m.sid, m.egg, true];
  if (JSON.stringify(got) !== JSON.stringify(want)) { allOk = false; console.log('   ', i, got, want); }
});
check('32 PIDs (alle 24 Reihenfolgen + Modulo-Duplikate): PID/Art/Level/Met/TID/SID/Ei/Checksumme', allOk);
check('gekipptes Bit -> checksumOk=false', dec.bad === false);
check('falsche Länge -> nil', dec.short === true);

// ================= 3. Erkennung & Adressen =================
console.log('[3] Game-Code-Erkennung und Adressen');
r = runLua(`
local res = {}
for _, c in ipairs({"IRBO","IRAO","IREO","IRDO","IRBD","IRAD","IRED","IRDD","IRBF","CPUE"}) do
  CODE(c)
  local info, why = gen5.detect(mem)
  res[c] = info and {info.profile.id, info.game, info.lang} or {"nil", why}
end
CODE("IRBF")
local u = gen5.detect(mem, {allowUnverifiedLanguage = true})
res.unverified = {u.profile.id, u.unverified}
-- Weiß 2: Zeiger wie von PokeAByte beobachtet (party 0x0221E42C, trainer 0x02257332)
W32(0x02000024, 0x02204D04)
local A = gen5.resolve(gen5.PROFILES.WHITE2_EN, mem)
res.w2 = {A.party, A.enemyTrainerId, A.playerBattleParty, A.partyCount, A.battleStatus}
W32(0x02000024, 0)
res.w2nil = gen5.resolve(gen5.PROFILES.WHITE2_EN, mem) == nil
local B, Wt = gen5.PROFILES.BLACK_EN.addr, gen5.PROFILES.WHITE_EN.addr
res.white = {Wt.party - B.party, Wt.battleStatus - B.battleStatus, Wt.zoneChild - B.zoneChild}
local D, WD, D2, W2D = gen5.PROFILES.BLACK_DE.addr, gen5.PROFILES.WHITE_DE.addr, gen5.PROFILES.BLACK2_DE.addr, gen5.PROFILES.WHITE2_DE.addr
res.de = {D.party, D.partyCount, D.enemyParty, D.zoneChild, WD.party, D2.party, W2D.party, D2.enemyPartyAlt, D2.enemyParty, B.enemyParty, Wt.enemyParty,
  D.battleIndicator, D2.zoneChild}
res.tid = {D.enemyTrainerId, WD.enemyTrainerId, D2.enemyTrainerId, W2D.enemyTrainerId, D2.enemyCount, D2.enemyCountAlt}
res.box = {B.box, Wt.box, D.box, WD.box, D2.box, W2D.box, B.dexCaught, Wt.dexCaught, D.dexCaught, D2.dexCaught}
W32(0x02000024, 0x02204D04)
local A2 = gen5.resolve(gen5.PROFILES.WHITE2_EN, mem)
res.w2box = {A2.box, A2.dexCaught, A2.party - A2.box}
W32(0x02000024, 0)
OUT("det", res)
`).det;
check('IRBO -> BLACK_EN (bw, en)', JSON.stringify(r.IRBO) === '["BLACK_EN","bw","en"]', r.IRBO);
check('IRAO -> WHITE_EN', r.IRAO[0] === 'WHITE_EN');
check('IREO -> BLACK2_EN (b2w2)', r.IREO[0] === 'BLACK2_EN' && r.IREO[1] === 'b2w2');
check('IRDO -> WHITE2_EN', r.IRDO[0] === 'WHITE2_EN');
check('deutsche Codes -> DE-Profile (IRBD BLACK_DE, IRAD WHITE_DE, IRED BLACK2_DE, IRDD WHITE2_DE)',
  r.IRBD[0] === 'BLACK_DE' && r.IRAD[0] === 'WHITE_DE' && r.IRED[0] === 'BLACK2_DE' && r.IRDD[0] === 'WHITE2_DE' && r.IRBD[2] === 'de', r);
check('französisch IRBF -> nil mit Grund "nicht belegt"', r.IRBF[0] === 'nil' && /nicht belegt/.test(r.IRBF[1]));
// [R96] BW Z. 434-443 / B2W2 Z. 390-397, [PB] detect_game.lua (DE -0xC0 / -0xA0), gen_v.lua Z. 45
check('DE-Adressen: Schwarz Party 0x022348F4 (Anzahl 0x022348F0), Gegner 0x0226AC34, Zone 0x0224F84C, Weiß Party 0x02234914',
  r.de[0] === 0x022348F4 && r.de[1] === 0x022348F0 && r.de[2] === 0x0226AC34 && r.de[3] === 0x0224F84C && r.de[4] === 0x02234914, r.de.map(x => x.toString(16)));
check('DE-Adressen: Schwarz 2 Party 0x0221E32C, Weiß 2 0x0221E34C, Gegner [PB] 0x02258CD4 (Alt) + [R96] 0x02258774, Zone 0x0223B384',
  r.de[5] === 0x0221E32C && r.de[6] === 0x0221E34C && r.de[7] === 0x02258CD4 && r.de[8] === 0x02258774 && r.de[12] === 0x0223B384, r.de.map(x => x.toString(16)));
check('EN-Gegner Schwarz 0x0226ACF4 (3 Quellen), Weiß 0x0226AD14; DE-Kampfindikator 0x0226AC26',
  r.de[9] === 0x0226ACF4 && r.de[10] === 0x0226AD14 && r.de[11] === 0x0226AC26, r.de.map(x => x.toString(16)));
// [OBS] pointer_gen5.yml Z. 27/59; [R96]-Gegner - Strukturabstand [PAB]/[IRON]; [PB] -0xC0
check('DE-Trainer-ID: Schwarz 0x022696FE, Weiß 0x0226971E, Schwarz 2 0x02257232, Weiß 2 0x02257252; S2-Anzahl 4 Byte vor Gegner',
  r.tid[0] === 0x022696FE && r.tid[1] === 0x0226971E && r.tid[2] === 0x02257232 && r.tid[3] === 0x02257252 && r.tid[4] === 0x02258770 && r.tid[5] === 0x02258CD0, r.tid.map(x => x.toString(16)));
// Strukturabstände: EN Schwarz Gegner - Trainer-ID = 0x1536 ([PAB] xml Z. 886/888), S2W2 0x1542 ([PAB] w2 xml Z. 1054/1058)
check('Strukturabstand Gegner - Trainer-ID gilt auch für DE (BW 0x1536, S2W2 0x1542)',
  r.de[2] - r.tid[0] === 0x1536 && r.de[9] - 0x022697BE === 0x1536 && r.de[8] - r.tid[2] === 0x1542 && 0x2258874 - 0x2257332 === 0x1542, [r.de[2] - r.tid[0], r.de[8] - r.tid[2]]);
// [R96] boxAddr EN/DE, [OBS] box_pointer, [PB] dex caught
check('Box 1: Schwarz EN 0x0221BFAC, Weiß EN 0x0221BFCC, Schwarz DE 0x0221BEEC, Weiß DE 0x0221BF0C, S2 DE 0x02205924, W2 DE 0x02205944',
  r.box[0] === 0x0221BFAC && r.box[1] === 0x0221BFCC && r.box[2] === 0x0221BEEC && r.box[3] === 0x0221BF0C && r.box[4] === 0x02205924 && r.box[5] === 0x02205944, r.box.map(x => x.toString(16)));
check('Pokédex gefangen: Schwarz EN 0x0223D1B4 ([PB]), Weiß EN 0x0223D1D4, Schwarz DE 0x0223D0F4, S2 DE 0x0222692C',
  r.box[6] === 0x0223D1B4 && r.box[7] === 0x0223D1D4 && r.box[8] === 0x0223D0F4 && r.box[9] === 0x0222692C, r.box.slice(6).map(x => x.toString(16)));
check('Spielstand-Modell: Team - Box = 0x18A08 überall (EN/DE, BW/S2W2, W2 über Zeiger: Box 0x02205A24 = [R96] 0x22059E4 + 0x40)',
  r.w2box[0] === 0x02205A24 && r.w2box[2] === 0x18A08 && r.de[0] - r.box[2] === 0x18A08 && r.de[5] - r.box[4] === 0x18A08 && 0x022349B4 - r.box[0] === 0x18A08, r.w2box.map(x => x.toString(16)));
check('fremdes Spiel -> nil "kein Gen-5-Spiel"', r.CPUE[0] === 'nil' && /kein Gen-5/.test(r.CPUE[1]));
check('allowUnverifiedLanguage: IRBF -> BLACK_EN, unverified', r.unverified[0] === 'BLACK_EN' && r.unverified[1] === true);
check('W2-Zeiger 0x02204D04 -> party 0x0221E42C, Trainer-ID 0x02257332, Kampfteam 0x02258314 (= PokeAByte white_2.xml)',
  r.w2[0] === 0x0221E42C && r.w2[1] === 0x02257332 && r.w2[2] === 0x02258314 && r.w2[3] === 0x0221E428 && r.w2[4] === 0x021B5178, r.w2.map(x => x.toString(16)));
check('Zeiger 0 -> nil (noch kein Spielstand)', r.w2nil === true);
check('Weiß = Schwarz + 0x20', r.white.every(x => x === 0x20), r.white);

// ================= 4. Tracker-Szenarien =================
console.log('[4] Tracker (simuliertem RAM)');
const P1 = makeMon({ pid: 0x11112222, species: 495, level: 6, met: 4 });      // Serpifeu, Avenitia
const P2 = makeMon({ pid: 0x33334444, species: 504, level: 4, met: 14 });
const WILD = makeMon({ pid: 0x5A5A1234, species: 506, level: 3, met: 0 });    // Yorkleff im Kampf
const WILD_CAUGHT = makeMon({ pid: 0x5A5A1234, species: 506, level: 3, met: 14 }); // nach dem Fang: Met-Location gesetzt
const WILD2 = makeMon({ pid: 0x0BADF00D, species: 519, level: 4, met: 0 });
const WILD3 = makeMon({ pid: 0x0C0FFEE0, species: 509, level: 4, met: 14 });
const GIFT = makeMon({ pid: 0x77778888, species: 511, level: 10, met: 6 });  // Vegimak (Orion City)
const enc = b => hex(encrypt(b));

function scenario(profileSetup, steps) {
  return runLua(`${profileSetup}
local t = newT(OPTS)
local R = {}
${steps}
R.logs = LOGS
OUT("s", R)
`).s;
}
const BW = `CODE("IRBO") local A = gen5.PROFILES.BLACK_EN.addr local OPTS = {}
local function party(list) W8(A.partyCount, #list) for i, h in ipairs(list) do W(A.party + (i - 1) * 220, h) end end
local function battle(on, trainer, enemyHex) W16(A.battleStatus, on and 0x2100 or 0)
  if on then W16(A.enemyTrainerId, trainer or 0) W(A.enemyParty, enemyHex) W32(A.playerBattleParty, mem.u32(A.party)) end end
`;
const BW_STEPS = `
party({"${enc(P1)}", "${enc(P2)}"}) W16(A.zoneChild, 317) W16(A.zoneParent, 317)
R.boot = RUN(t, 5)
battle(true, 0, "${enc(WILD)}")
R.early = RUN(t, 59)
R.enc = RUN(t, 5)
battle(false)
party({"${enc(P1)}", "${enc(P2)}", "${enc(WILD_CAUGHT)}"})
R.caught = RUN(t, 40)
-- zweiter Wildkampf auf derselben Route
battle(true, 0, "${enc(WILD2)}")
R.dup = RUN(t, 70)
battle(false)
R.after = RUN(t, 700)
-- dritter Wildkampf dort, diesmal gefangen: Ort schon gemeldet -> encounter + caught mit again=1 (repeats=false: still)
battle(true, 0, "${enc(WILD3)}")
R.dup2 = RUN(t, 70)
battle(false)
party({"${enc(P1)}", "${enc(P2)}", "${enc(WILD_CAUGHT)}", "${enc(WILD3)}"})
R.silent = RUN(t, 40)
party({"${enc(P1)}", "${enc(P2)}", "${enc(WILD_CAUGHT)}"})
RUN(t, 40)
-- Trainerkampf auf neuer Route
W16(A.zoneChild, 321) W16(A.zoneParent, 321)
battle(true, 1234, "${enc(WILD2)}")
R.trainer = RUN(t, 70)
battle(false)
R.after2 = RUN(t, 40)
-- Geschenk außerhalb des Kampfes
W16(A.zoneChild, 6) W16(A.zoneParent, 6)
party({"${enc(P1)}", "${enc(P2)}", "${enc(WILD_CAUGHT)}", "${enc(GIFT)}"})
R.gift = RUN(t, 40)
`;
let s = scenario(BW, BW_STEPS);
check('Start: kein Event, Ausgangsstand geloggt', s.boot.length === 0 && s.logs.some(l => /Ausgangsstand: 2/.test(l)), s.logs);
check('vor 60 Frames kein Encounter', s.early.length === 0);
const e = s.enc[0] || {};
check('Wildkampf -> encounter #506 Lv.3 Route 1 (route-1, Zone 317, Ort 14)',
  s.enc.length === 1 && e.type === 'encounter' && e.species === 506 && e.dex === 506 && e.level === 3 && e.location === 'Route 1'
  && e.locationDe === 'Route 1' && e.routeKey === 'route-1' && e.zoneId === 317 && e.placeId === 14 && e.gen === 5 && e.game === 'bw'
  && e.gameCode === 'IRBO' && e.lang === 'en' && e.pid === 0x5A5A1234 && !e.unverified, e);
const c = s.caught[0] || {};
check('nach dem Kampf im Team -> caught #506 mit Met-Location Route 1', s.caught.length === 1 && c.type === 'caught' && c.species === 506 && c.placeId === 14 && c.routeKey === 'route-1', s.caught);
// Dupes-Clause: weitere Kämpfe auf einem gemeldeten Ort kommen mit again=1 – der Tracker entscheidet, ob sie zählen
check('zweiter Wildkampf auf derselben Route -> encounter mit again=1', s.dup.length === 1 && s.dup[0].type === 'encounter' && s.dup[0].again === 1 && s.logs.some(l => /weiterer Kampf \(again\)/.test(l)), s.dup);
check('erster Wildkampf trägt kein again', s.enc[0] && s.enc[0].again === undefined, s.enc);
check('danach kein Fang -> Log "kein Fang erkannt"', s.after.length === 0 && s.logs.some(l => /kein Fang erkannt/.test(l)));
check('Fang nach weiterem Kampf (Ort schon gemeldet) -> encounter + caught #509 mit again=1, kein static',
  s.dup2.length === 1 && s.dup2[0].again === 1 && s.silent.length === 1 && s.silent[0].type === 'caught' && s.silent[0].species === 509 && s.silent[0].again === 1, [s.dup2, s.silent]);
{
  const q = scenario(BW.replace('local OPTS = {}', 'local OPTS = { repeats = false }'), BW_STEPS);
  check('repeats=false: zweiter Kampf still, Fang danach weder caught noch static (alter Modus)', q.enc.length === 1 && q.dup.length === 0 && q.dup2.length === 0 && q.silent.length === 0
    && q.logs.some(l => /Fang #509 erkannt, aber der Ort war schon gemeldet/.test(l)), [q.dup, q.dup2, q.silent]);
}
check('Trainerkampf -> kein Event, Log mit Trainer-ID', s.trainer.length === 0 && s.logs.some(l => /Trainerkampf \(Trainer-ID 1234\)/.test(l)));
const gft = s.gift[0] || {};
check('Geschenk -> static #511 in Orion City (Zone 6), metPlaceId 6', s.gift.length === 1 && gft.type === 'static' && gft.species === 511 && gft.locationDe === 'Orion City' && gft.metPlaceId === 6, s.gift);

// Deutsch (Schwarz DE): Kampf über [PB]-Indikator, Wild/Trainer über die belegte DE-Trainer-ID (0 = wild),
// Doppel über die Gegner-Anzahl; unplausible Trainer-ID -> Rückfall auf Rückfrage (unsureWild/confirm, Ort nicht gesperrt)
const BWDE = `CODE("IRBD") local A = gen5.PROFILES.BLACK_DE.addr local OPTS = {}
local function party(list) W8(A.partyCount, #list) for i, h in ipairs(list) do W(A.party + (i - 1) * 220, h) end end
local function battle(on, enemyHex, tid, second) W8(A.battleIndicator, on and 0x41 or 0)
  if on then W16(A.enemyTrainerId, tid or 0) W8(A.enemyCount, second and 2 or 1) W(A.enemyParty, enemyHex)
    if second then W(A.enemyParty + 220, second) end end end
`;
s = scenario(BWDE, `
party({"${enc(P1)}"}) W16(A.zoneChild, 317)
R.boot = RUN(t, 5)
battle(true, "${enc(WILD)}", 0)
R.enc = RUN(t, 70)
battle(false)
party({"${enc(P1)}", "${enc(WILD_CAUGHT)}"})
R.caught = RUN(t, 40)
battle(true, "${enc(WILD)}", 0)       -- alte Daten stehen noch da -> nicht nochmal melden
R.stale = RUN(t, 70)
W(A.enemyParty, "${enc(WILD2)}")      -- neuer Gegner auf derselben Route -> Ort schon gemeldet
R.again = RUN(t, 10)
battle(false)
RUN(t, 700)
W16(A.zoneChild, 321)                 -- Route 3: Trainerkampf (Trainer-ID 57)
battle(true, "${enc(WILD3)}", 57)
R.trainer = RUN(t, 70)
battle(false)
RUN(t, 40)
W16(A.zoneChild, 326)                 -- Route 4: Müll an der Trainer-ID -> unsicher -> Rückfrage, Ort bleibt frei
battle(true, "${enc(WILD)}", 0xBEEF)
R.unsure = RUN(t, 70)
battle(false)
RUN(t, 700)
battle(true, "${enc(WILD2)}", 0, "${enc(WILD3)}") -- danach Doppel-Wildkampf auf Route 4 (Anzahl 2)
R.dbl = RUN(t, 70)
battle(false)
RUN(t, 40)
`);
const de = s.enc[0] || {};
check('DE: Wildkampf (Trainer-ID 0) -> encounter #506 Route 1 OHNE Rückfrage (kein unsureWild/confirm), lang de',
  s.enc.length === 1 && de.species === 506 && de.routeKey === 'route-1' && de.unsureWild === undefined && de.confirm === undefined && de.lang === 'de' && de.gameCode === 'IRBD', s.enc);
check('DE: Fang danach -> caught #506', s.caught.length === 1 && s.caught[0].type === 'caught' && s.caught[0].species === 506, s.caught);
check('DE: alte Gegnerdaten -> kein Event; neuer Wildkampf auf gleicher Route -> encounter #519 mit again=1 (wie EN)',
  s.stale.length === 0 && s.again.length === 1 && s.again[0].species === 519 && s.again[0].again === 1, [s.stale, s.again]);
check('DE: Trainerkampf (Trainer-ID 57) -> kein Event, Log', s.trainer.length === 0 && s.logs.some(l => /Trainerkampf \(Trainer-ID 57\)/.test(l)), s.trainer);
const un = s.unsure[0] || {};
check('DE: unplausible Trainer-ID 0xBEEF -> Rückfall: encounter mit unsureWild=1/confirm=1', s.unsure.length === 1 && un.unsureWild === 1 && un.confirm === 1 && un.routeKey === 'route-4', s.unsure);
const dd = s.dbl[0] || {};
check('DE: Doppel-Wildkampf (Gegner-Anzahl 2) auf derselben Route -> encounter mit dex2 (Ort war nach Rückfrage nicht gesperrt)',
  s.dbl.length === 1 && dd.double === true && dd.species === 519 && dd.dex2 === 509 && dd.level2 === 4 && dd.confirm === undefined, s.dbl);

// Schwarz 2 DE: Gegner nur im [PB]-Block (Alt) -> wird mit der Anzahl davor gelesen; Trainer-ID 0 -> wild
const B2DE = `CODE("IRED") local A = gen5.PROFILES.BLACK2_DE.addr local OPTS = {}
local function party(list) W8(A.partyCount, #list) for i, h in ipairs(list) do W(A.party + (i - 1) * 220, h) end end
`;
s = scenario(B2DE, `
party({"${enc(P1)}"}) W16(A.zoneChild, 437)
RUN(t, 5)
W8(A.battleIndicator, 0x41) W16(A.enemyTrainerId, 0) W8(A.enemyCountAlt, 1) W(A.enemyPartyAlt, "${enc(WILD)}")
R.enc = RUN(t, 70)
`);
check('S2 DE: Gegner im [PB]-Block, Trainer-ID 0 -> encounter Route 19 (b2w2) ohne Rückfrage',
  s.enc.length === 1 && s.enc[0].game === 'b2w2' && s.enc[0].routeKey === 'route-19' && s.enc[0].confirm === undefined, s.enc);

// EN: im neuen Kampf stehen kurz noch die Gegnerdaten des vorigen Kampfes -> nicht erneut melden (wie DE/gen4)
s = scenario(BW, `
party({"${enc(P1)}"}) W16(A.zoneChild, 317) W16(A.zoneParent, 317)
RUN(t, 2)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 70)
battle(false)
RUN(t, 700)
W16(A.zoneChild, 321) W16(A.zoneParent, 321)   -- neue Route, Kampf beginnt, Gegner-RAM noch alt
battle(true, 0, "${enc(WILD)}")
R.stale = RUN(t, 70)
W(A.enemyParty, "${enc(WILD2)}")                -- jetzt echte Daten des neuen Gegners
R.fresh = RUN(t, 5)
battle(false)
RUN(t, 40)
`);
check('EN: alte Gegnerdaten (gleiche PID) im neuen Kampf -> kein Event; echte neue Daten -> encounter auf der neuen Route',
  s.enc.length === 1 && s.stale.length === 0 && s.fresh.length === 1 && s.fresh[0].species === 519 && s.fresh[0].zoneId === 321, [s.enc, s.stale, s.fresh]);

// volles Team, Doppelkampf, Script im Kampf geladen
const full = [P1, P2, GIFT, makeMon({ pid: 0x1, species: 1 }), makeMon({ pid: 0x2, species: 4 }), makeMon({ pid: 0x3, species: 7 })].map(enc);
s = scenario(BW, `
party({${full.map(h => `"${h}"`).join(',')}}) W16(A.zoneChild, 155) W16(A.zoneParent, 154)
RUN(t, 2)
battle(true, 0, "${enc(WILD)}")
W8(A.doubleTripleFlag, 1) W(A.enemyParty + 220, "${enc(WILD2)}")
R.enc = RUN(t, 70)
battle(false)
R.after = RUN(t, 700)
`);
const d = s.enc[0] || {};
check('Doppelkampf (Flag 1): encounter mit dex2/level2', d.double === true && d.dex2 === 519 && d.level2 === 4, d);
check('Zone 155 (Pinwheel Interior) -> Ewigenwald / pinwheel-forest', d.locationDe === 'Ewigenwald' && d.routeKey === 'pinwheel-forest', d);
check('volles Team, kein Fang -> "kein Fang erkannt" (Box wurde durchsucht)', s.logs.some(l => /kein Fang erkannt/.test(l)) && s.after.length === 0, s.logs);

// Fang direkt in die Box (Team voll): Box-Mon 136 Byte an Box 2, Platz 5 (Box-Lage [R96]/[OBS]/[PKHX], M.SAVE)
const BOXED = encrypt(makeMon({ pid: 0x5A5A1234, species: 506, level: 3, met: 33 })).subarray(0, 136);
s = scenario(BW, `
party({${full.map(h => `"${h}"`).join(',')}}) W16(A.zoneChild, 155) W16(A.zoneParent, 154)
RUN(t, 40)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 70)
battle(false)
W(gen5.boxSlotAddr(A, 1, 4), "${hex(BOXED)}")
R.caught = RUN(t, 40)
R.addr = gen5.boxSlotAddr(A, 1, 4)
`);
const bc = s.caught[0] || {};
check('Fang bei vollem Team -> caught #506 aus der Box (Box 2, Platz 5), Ort aus Met-Location, Level aus dem Kampf',
  s.enc.length === 1 && s.caught.length === 1 && bc.type === 'caught' && bc.species === 506 && bc.box === 2 && bc.boxSlot === 5 && bc.placeId === 33 && bc.level === 3
  && s.addr === 0x0221BFAC + 0x1000 + 4 * 136, [s.caught, s.addr]);

// Box-Tausch-Schutz: Mon aus der Box ins Team -> kein 'static'; Pokédex-Schutz: Art schon gefangen -> kein 'static';
// neue Art bei plausiblem Pokédex -> 'static'
const FROMBOX = makeMon({ pid: 0x0B0B0B0B, species: 522, level: 12, met: 17 });
const GIFT2 = makeMon({ pid: 0x0C0C0C0C, species: 504, level: 5, met: 6 });   // Art #504 schon gefangen (P2)
const GIFT3 = makeMon({ pid: 0x0D0D0D0D, species: 511, level: 10, met: 6 });  // neue Art
s = scenario(BW, `
local function dex(list) for _, sp in ipairs(list) do local i = sp - 1 local a = A.dexCaught + (i >> 3) W8(a, mem.u8(a) | (1 << (i & 7))) end end
party({"${enc(P1)}", "${enc(P2)}"}) dex({495, 504, 522}) W16(A.zoneChild, 6) W16(A.zoneParent, 6)
W(gen5.boxSlotAddr(A, 0, 0), "${hex(encrypt(FROMBOX).subarray(0, 136))}")
R.boot = RUN(t, 40)
party({"${enc(P1)}", "${enc(P2)}", "${enc(FROMBOX)}"}) W32(gen5.boxSlotAddr(A, 0, 0), 0) W16(gen5.boxSlotAddr(A, 0, 0) + 6, 0)
R.fromBox = RUN(t, 40)
party({"${enc(P1)}", "${enc(P2)}", "${enc(FROMBOX)}", "${enc(GIFT2)}"}) dex({504})
R.known = RUN(t, 40)
party({"${enc(P1)}", "${enc(P2)}", "${enc(FROMBOX)}", "${enc(GIFT2)}", "${enc(GIFT3)}"}) dex({511})
R.gift = RUN(t, 40)
`);
check('Box -> Team: kein static, Log "kam aus der Box (Box 1, Platz 1)"', s.fromBox.length === 0 && s.logs.some(l => /#522 kam aus der Box \(Box 1, Platz 1\)/.test(l)), s.logs);
check('Pokédex: Art schon gefangen -> kein static (Log)', s.known.length === 0 && s.logs.some(l => /#504 war schon im Pokédex/.test(l)), s.logs);
check('neue Art, Pokédex plausibel -> static #511', s.gift.length === 1 && s.gift[0].type === 'static' && s.gift[0].species === 511, s.gift);
check('Pokédex plausibel -> kein "nicht plausibel"-Log', !s.logs.some(l => /nicht plausibel/.test(l)), s.logs);

s = scenario(BW, `
party({"${enc(P1)}"}) W16(A.zoneChild, 317)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 80)
`);
check('Script mitten im Wildkampf geladen -> kein Event', s.enc.length === 0 && s.logs.some(l => /schon beim Laden/.test(l)), s.logs);

s = scenario(BW, `
party({"${enc(P1)}"}) W16(A.zoneChild, 317)
RUN(t, 2)
W16(A.battleStatus, 0x2100) W16(A.enemyTrainerId, 0) W(A.enemyParty, "${enc(WILD)}") W32(A.playerBattleParty, 0x99999999)
R.enc = RUN(t, 120)
W32(A.playerBattleParty, mem.u32(A.party))
R.enc2 = RUN(t, 5)
`);
check('Kampfdaten noch nicht bereit (Kampfkopie-PID != Team-PID) -> warten', s.enc.length === 0 && s.enc2.length === 1);

// kaputter Gegner
const BROKEN = encrypt(makeMon({ pid: 0x42424242, species: 600 })); BROKEN[0x30] ^= 0xFF;
s = scenario(BW, `
party({"${enc(P1)}"}) W16(A.zoneChild, 317)
RUN(t, 2)
battle(true, 0, "${hex(BROKEN)}")
R.enc = RUN(t, 70)
`);
check('Gegner mit falscher Checksumme -> kein Event, Log "von Hand"', s.enc.length === 0 && s.logs.some(l => /nicht lesbar \(checksumme\)/.test(l)), s.logs);

// Weiß (Versatz 0x20)
const WHITE = BW.replace('CODE("IRBO") local A = gen5.PROFILES.BLACK_EN.addr', 'CODE("IRAO") local A = gen5.PROFILES.WHITE_EN.addr');
s = scenario(WHITE, `
party({"${enc(P1)}"}) W16(A.zoneChild, 326)
RUN(t, 2)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 70)
`);
check('Weiß: encounter auf Route 4 (Zone 326), gameCode IRAO', s.enc.length === 1 && s.enc[0].routeKey === 'route-4' && s.enc[0].gameCode === 'IRAO', s.enc);

// Weiß 2 über Zeiger
const W2 = `CODE("IRDO") W32(0x02000024, 0x02204D04) local A = gen5.resolve(gen5.PROFILES.WHITE2_EN, mem) local OPTS = {}
local function party(list) W8(A.partyCount, #list) for i, h in ipairs(list) do W(A.party + (i - 1) * 220, h) end end
local function battle(on, trainer, enemyHex) W16(A.battleStatus, on and 0x2100 or 0)
  if on then W16(A.enemyTrainerId, trainer or 0) W(A.enemyParty, enemyHex) W32(A.playerBattleParty, mem.u32(A.party)) end end
`;
s = scenario(W2, `
party({"${enc(P1)}"}) W16(A.zoneChild, 437) W16(A.zoneParent, 437)
RUN(t, 2)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 70)
battle(false)
party({"${enc(P1)}", "${hex(encrypt(makeMon({ pid: 0x5A5A1234, species: 506, level: 3, met: 124 })))}"})
R.caught = RUN(t, 40)
`);
check('Weiß 2: encounter Route 19 (Zone 437, b2w2)', s.enc.length === 1 && s.enc[0].game === 'b2w2' && s.enc[0].routeKey === 'route-19' && s.enc[0].locationDe === 'Route 19', s.enc);
check('Weiß 2: caught mit Met-Location 124 (Route 19)', s.caught.length === 1 && s.caught[0].placeId === 124);

// Unbekannte Zone: Name "Zone N", Fang bringt den echten Ort über die Met-Location
s = scenario(BW, `
party({"${enc(P1)}"}) W16(A.zoneChild, 999) W16(A.zoneParent, 998)
RUN(t, 2)
battle(true, 0, "${enc(WILD)}")
R.enc = RUN(t, 70)
battle(false)
party({"${enc(P1)}", "${hex(encrypt(makeMon({ pid: 0x5A5A1234, species: 506, level: 3, met: 53 })))}"})
R.caught = RUN(t, 40)
`);
check('unbekannte Zone -> location "Zone 999", ohne routeKey', s.enc.length === 1 && s.enc[0].location === 'Zone 999' && s.enc[0].routeKey === undefined, s.enc);
check('Fang dort -> Ort aus Met-Location (53 Grundwassersenke) + Hinweis-Log', s.caught[0] && s.caught[0].locationDe === 'Grundwassersenke' && s.logs.some(l => /Zonen-Tabelle prüfen/.test(l)), s);

// Deutsche Edition ohne Freigabe: stumm; mit Freigabe: Probebetrieb, bricht bei unlesbarem Team ab
s = runLua(`CODE("IRBF") local t = newT() local R = {} R.ev = RUN(t, 50) R.logs = LOGS OUT("s", R)`).s;
check('IRBF (französisch) ohne Freigabe: keine Events, ein Log "nicht belegt"', s.ev.length === 0 && s.logs.filter(l => /nicht belegt/.test(l)).length === 1, s.logs);
s = runLua(`CODE("IRBF") local t = newT({allowUnverifiedLanguage = true}) local R = {} R.ev = RUN(t, 700) R.logs = LOGS OUT("s", R)`).s;
check('IRBF Probebetrieb, Team nicht lesbar -> abgeschaltet', s.ev.length === 0 && s.logs.some(l => /Probebetrieb beendet/.test(l)), s.logs);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
