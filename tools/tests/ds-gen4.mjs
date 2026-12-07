// Test DS-Auto-Tracking Gen 4: lua/gen4.lua (Entschlüsselung, Spielerkennung, Adressauflösung, Event-Automat)
// und die Map-Tabellen data/gen4-map-names.js / lua/gen4_maps.lua.
// Aufruf: node tools/tests/ds-gen4.mjs     (braucht `lua` 5.1–5.4 im PATH für die Lua-Teile; ohne Lua werden
//                                          nur die JS-Teile geprüft und die Lua-Teile als SKIP gemeldet)
//
// Echte Beispiel-Bytes: drei PK4-Dateien aus den PKHeX-Legalitätstests (github.com/kwsch/PKHeX, Commit 09e7f18,
// Tests/PKHeX.Core.Tests/Legality/Legal/...). PK4-Dateien sind ENTschlüsselt und in Blockreihenfolge A-B-C-D gespeichert.
// Der Test prüft zuerst, dass die Prüfsummen-Regel aus der Decomp auf diese echten Daten passt, verschlüsselt sie dann
// genau nach Decomp-Regeln (Blockreihenfolge + LCRNG-XOR) in einen simulierten DS-Speicher und lässt lua/gen4.lua sie
// wieder lesen.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const require = createRequire(import.meta.url);
let pass = 0, fail = 0, skip = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }

// ---------- echte PK4-Daten (PKHeX Commit 09e7f18fbb33635e35cf9ffcbfd3322403780f8e) ----------
const PK4 = {
  // Tests/PKHeX.Core.Tests/Legality/Legal/Generation 4 GroundTile/Rock Smash/074 - GEODUDE - B16E2318D744.pk4 (136 Byte)
  geodude: '44d7182300006eb14a000000a8a3f7893a010000464500020000000000000000000000000000000021006f002c018d0123280f14000000006277743000000000020000000000d10031012f0139012e013f012e012f01ffff000000000000000700000000000000003c0153012d01ffff000000000000000000000013011c0000ba0b000108040100',
  // Tests/PKHeX.Core.Tests/Legality/Legal/Generation 4/0095 - ONIX - D1BE00E5AE9E pt2hg hatch.pk4 (236 Byte, mit Party-Teil)
  onix: '9eaee5000000bed15f00000002006cf20000000078450002000000000000000000000000000000006a001400cd0058001e14140f00000000129455170000000000000000d2078b003901380133014201ffff000060191102020000000840000c00000000000000003801ffff0000000000000000000000001a07181a0718d207ba0b0004800004000000000001000b000b00050007000600050006000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
  // Tests/PKHeX.Core.Tests/Legality/Legal/Generation 4 GroundTile/Special Handling/477 - DUSKNOIR - 12DF9E28828D.pk4 (136 Byte)
  dusknoir: '8d82289e0000df12dd010000c8cd265a4a9e0000462e000200000000000000000000000000000000e400050145016d00140f140a000000004592990e0000000000000000000018002e013f013d0135013801390133013c01ffff00000000000c000000000000000037012b013e013e01ffff00000000000000000011071b00001800000d11090000',
};
const buf = h => Buffer.from(h, 'hex');
const full236 = b => { const o = Buffer.alloc(236); b.copy(o); return o; };

// ---------- JS-Referenz nach Decomp (pokeplatinum src/pokemon.c, src/math_util.c) ----------
const MUL = 0x41C64E6Dn, INC = 0x6073n, M32 = 0xFFFFFFFFn;
const nextSeed = s => (s * MUL + INC) & M32;
const BLOCK_POS = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,3,1,2],[0,2,3,1],[0,3,2,1],[1,0,2,3],[1,0,3,2],[2,0,1,3],[3,0,1,2],[2,0,3,1],[3,0,2,1],[1,2,0,3],[1,3,0,2],[2,1,0,3],[3,1,0,2],[2,3,0,1],[3,2,0,1],[1,2,3,0],[1,3,2,0],[2,1,3,0],[3,1,2,0],[2,3,1,0],[3,2,1,0]];
function checksumOf(plain){ let s = 0; for (let i = 8; i < 0x88; i += 2) s = (s + plain.readUInt16LE(i)) & 0xFFFF; return s; }
function xorRange(b, start, end, seed){ let s = BigInt(seed); for (let i = start; i < end; i += 2) { s = nextSeed(s); b.writeUInt16LE(b.readUInt16LE(i) ^ Number(s >> 16n), i); } }
// plain (A,B,C,D-Reihenfolge, 236 Byte) -> RAM-Bytes wie im Spiel
function encryptMon(plain, { boxPlain = false } = {}){
  const b = Buffer.from(plain);
  const pid = b.readUInt32LE(0), chk = b.readUInt16LE(6);
  const pos = BLOCK_POS[((pid & 0x3E000) >>> 13) % 24];
  const out = Buffer.from(b);
  for (let blk = 0; blk < 4; blk++) plain.copy(out, 8 + pos[blk] * 32, 8 + blk * 32, 8 + blk * 32 + 32);
  if (boxPlain) out.writeUInt16LE(out.readUInt16LE(4) | 3, 4); // partyDecrypted | boxDecrypted
  else { xorRange(out, 8, 0x88, chk); xorRange(out, 0x88, 236, pid); }
  return out;
}
function withPid(plain, pid){ const b = Buffer.from(plain); b.writeUInt32LE(pid >>> 0, 0); return b; }

// ---------- Lua ----------
// Kein lua im PATH (z. B. Windows): SOULLINK_LUA=<Node-Skript, das sich wie `lua` verhält, z. B. ein wasmoon-Wrapper>
const LUA_SHIM = process.env.SOULLINK_LUA || '';
const luaSpawn = (bin, args, opts) => LUA_SHIM ? spawnSync(process.execPath, [LUA_SHIM, ...args], opts) : spawnSync(bin, args, opts);
const luaBin = LUA_SHIM ? 'lua (SOULLINK_LUA)' : ['lua5.4', 'lua', 'lua5.3', 'lua5.1', 'luajit'].find(b => { try { return spawnSync(b, ['-v']).status === 0; } catch (e) { return false; } });
function runLua(lines){
  const r = luaSpawn(luaBin, [path.join(here, 'ds-gen4-harness.lua'), ROOT + '/'], { input: lines.join('\n') + '\n', encoding: 'utf8' });
  if (r.status !== 0) throw new Error('lua: ' + r.stderr);
  return r.stdout.trim().split('\n');
}
const hex = n => (n >>> 0).toString(16);
const code = s => 'B 23ffe0c ' + Buffer.from(s, 'ascii').toString('hex');

console.log('[1] Echte PK4-Daten (PKHeX) gegen Decomp-Regeln');
for (const [name, h] of Object.entries(PK4)) {
  const b = buf(h);
  check(`${name}: Prüfsumme (Summe der Block-u16) = gespeicherte Prüfsumme`, checksumOf(b) === b.readUInt16LE(6), [checksumOf(b), b.readUInt16LE(6)]);
}
check('geodude: Art 74 (Block A 0x00)', buf(PK4.geodude).readUInt16LE(8) === 74);
check('dusknoir: Art 477', buf(PK4.dusknoir).readUInt16LE(8) === 477);
check('onix: Art 95, Level-Byte 0x8C = 1', buf(PK4.onix).readUInt16LE(8) === 95 && buf(PK4.onix)[0x8C] === 1);
const enc = encryptMon(full236(buf(PK4.geodude)));
check('Verschlüsselung ändert die Blöcke (Referenz arbeitet)', !enc.subarray(8, 0x88).equals(buf(PK4.geodude).subarray(8, 0x88)));

if (!luaBin) {
  skip++; console.log('  SKIP Lua-Teile: kein lua-Interpreter gefunden');
} else {
  console.log('[2] Lua-Grundfunktionen (' + luaBin + ')');
  const out = runLua(['LCRNG 0', 'LCRNG 1', 'LCRNG FFFFFFFF', 'LCRNG 2318D744', 'XOR 43690 21845', 'XOR 4294967295 1']);
  const ref = s => nextSeed(BigInt(s)).toString(16).toUpperCase().padStart(8, '0');
  check('LCRNG(0) = 0x00006073', out[0] === 'LCRNG 00006073', out[0]);
  check('LCRNG(1) = Referenz', out[1] === 'LCRNG ' + ref(1), out[1]);
  check('LCRNG(0xFFFFFFFF) = Referenz (Überlauf)', out[2] === 'LCRNG ' + ref(0xFFFFFFFF), out[2]);
  check('LCRNG(PID Geodude) = Referenz', out[3] === 'LCRNG ' + ref(0x2318D744), out[3]);
  check('XOR 0xAAAA ^ 0x5555 = 0xFFFF', out[4] === 'XOR 65535', out[4]);
  check('XOR 32 Bit', out[5] === 'XOR 4294967294', out[5]);

  console.log('[3] Entschlüsselung echter Daten');
  const A = 0x02300000;
  const cases = [
    ['geodude', full236(buf(PK4.geodude)), 74, 0x89f7a3a8, null],
    ['onix', buf(PK4.onix), 95, 0xf26c0002, 1],
    ['dusknoir', full236(buf(PK4.dusknoir)), 477, 0x5a26cdc8, null],
  ];
  const lines = [];
  cases.forEach(([, plain], i) => { lines.push('B ' + hex(A + i * 0x100) + ' ' + encryptMon(plain).toString('hex')); lines.push('DECODE ' + hex(A + i * 0x100)); });
  // gleiche Daten unverschlüsselt (Flags boxDecrypted/partyDecrypted gesetzt, wie bei Platin-Statics laut pokebot-nds)
  lines.push('B ' + hex(A + 0x400) + ' ' + encryptMon(buf(PK4.onix), { boxPlain: true }).toString('hex')); lines.push('DECODE ' + hex(A + 0x400));
  // kaputte Daten -> Prüfsummenfehler
  const bad = encryptMon(full236(buf(PK4.geodude))); bad[0x20] ^= 0xFF;
  lines.push('B ' + hex(A + 0x500) + ' ' + bad.toString('hex')); lines.push('DECODE ' + hex(A + 0x500));
  lines.push('DECODE ' + hex(A + 0x600)); // leer
  const o = runLua(lines);
  cases.forEach(([name, , sp, ot, lvl], i) => {
    const m = /species=(\d+) otId=(\d+) level=(\S+)/.exec(o[i]) || [];
    check(`${name}: Art ${sp}`, +m[1] === sp, o[i]);
    check(`${name}: OT-ID 0x${ot.toString(16)}`, +m[2] === ot, o[i]);
    if (lvl != null) check(`${name}: Level ${lvl} aus Party-Teil`, m[3] === String(lvl), o[i]);
  });
  check('unverschlüsselte Struktur (Flags) wird erkannt', /species=95 .*level=1 /.test(o[3]), o[3]);
  check('beschädigte Daten -> Prüfsummenfehler', o[4] === 'MON nil Prüfsumme', o[4]);
  check('leerer Slot -> nil', o[5] === 'MON nil leer', o[5]);

  console.log('[4] Alle 24 Blockreihenfolgen');
  const l24 = [];
  for (let k = 0; k < 32; k++) {
    const pid = (k << 13) | 0x5;
    l24.push('B ' + hex(A + k * 0x100) + ' ' + encryptMon(withPid(buf(PK4.onix), pid)).toString('hex'));
    l24.push('DECODE ' + hex(A + k * 0x100));
  }
  const o24 = runLua(l24);
  check('Reihenfolge-Index 0..31 (24..31 = 0..7): Art/OT/Level stimmen', o24.length === 32 && o24.every(s => /species=95 otId=4067164162 level=1 /.test(s)), o24.filter(s => !/species=95 otId=4067164162 level=1 /.test(s)).slice(0, 3));

  console.log('[5] Spielerkennung (Game-Code @ 0x023FFE0C)');
  const det = runLua(['ADAD', 'APAE', 'CPUD', 'CPUJ', 'IPKD', 'IPGS', 'IPKF', 'IPGK', 'BPRE', 'CPUX', 'ADAJ', 'IPKJ', 'CPUK'].flatMap(c => [code(c), 'DETECT']));
  check('Diamant DE: dp, Offset +0x140', det[0] === 'DETECT ADAD dp diamond DE 140', det[0]);
  check('Perl EN: dp, Offset 0', det[1] === 'DETECT APAE dp pearl EN 0', det[1]);
  check('Platin DE: Offset +0x1A0', det[2] === 'DETECT CPUD platinum platinum DE 1A0', det[2]);
  // Platin JP: pokebot anchorPtr −0xC00 = Real96 Spielstand-Zeiger JP (Pt_RNG_BizHawk.lua Z. 480-488) -> an
  check('Platin JP: an, Offset −0xC00 (pokebot + Real96)', det[3] === 'DETECT CPUJ platinum platinum JP ' + hex(-0xC00 >>> 0).toUpperCase(), det[3]);
  check('Diamant JP / HeartGold JP: weiter aus (nur je eine Quelle für den Kampf-Indikator)', det[10] === 'DETECT nil Sprache nicht belegt: ADAJ' && det[11] === 'DETECT nil Sprache nicht belegt: IPKJ', det.slice(10, 12));
  check('Platin KO: aus (kein Kampf-Indikator belegt)', det[12] === 'DETECT nil Sprache nicht belegt: CPUK', det[12]);
  check('HeartGold DE: Offset -0x20', det[4] === 'DETECT IPKD hgss heartgold DE ' + hex(-0x20 >>> 0).toUpperCase(), det[4]);
  check('SoulSilver ES: Offset +0x40 (≠ HeartGold ES)', det[5] === 'DETECT IPGS hgss soulsilver ES 40', det[5]);
  check('HeartGold FR: Offset +0x20', det[6] === 'DETECT IPKF hgss heartgold FR 20', det[6]);
  check('Koreanisch (K): nicht belegt -> abgelehnt', /^DETECT nil Sprache/.test(det[7]), det[7]);
  check('GBA-Code (FeuerRot) -> kein Gen-4-Spiel', /^DETECT nil kein Gen-4/.test(det[8]), det[8]);
  check('unbekannte Sprache -> abgelehnt', /^DETECT nil/.test(det[9]), det[9]);

  console.log('[6] Event-Automat (Platin DE, simulierter Speicher)');
  // Layout Platin (pokebot-nds lua/methods/pt.lua) + Sprach-Offset DE 0x1A0 (detect_game.lua)
  const OFF = 0x1A0, ANCHOR = 0x02280000, FOE = 0x022C0000;
  const anchorPtr = 0x021C0794 + OFF, indicator = 0x021D18F2 + OFF;
  const partyCount = ANCHOR + 0xB0, partyData = ANCHOR + 0xB4, trainerId = ANCHOR + 0x8C, mapHeader = ANCHOR + 0x1294;
  const foeAnchorAt = ANCHOR + 0x217A8, foeCount = FOE - 0x2D5C, foeData = FOE - 0x2D58;
  const geo = buf(PK4.geodude), dusk = buf(PK4.dusknoir), onix = buf(PK4.onix);
  const playerId = geo.readUInt32LE(0x0C);            // Geodude trägt die OT-ID "des Spielers" -> wild
  const monHex = p => encryptMon(p.length === 236 ? p : full236(p)).toString('hex');
  const S = [code('CPUD'), 'DETECT',
    'W32 ' + hex(anchorPtr) + ' ' + hex(ANCHOR), 'W32 ' + hex(foeAnchorAt) + ' ' + hex(FOE),
    'W32 ' + hex(trainerId) + ' ' + hex(playerId), 'W16 ' + hex(mapHeader) + ' ' + hex(342), // 342 = Route 201
    'W8 ' + hex(partyCount) + ' 1', 'B ' + hex(partyData) + ' ' + monHex(onix),
    'TRACKER', 'STATE', 'STEP',                                                        // Ausgangsstand
    // Wild-Kampf gegen Geodude auf Route 201
    'W8 ' + hex(indicator) + ' 41', 'W8 ' + hex(foeCount) + ' 1', 'B ' + hex(foeData) + ' ' + monHex(geo), 'STATE', 'STEP',
    'STEP',                                                                            // läuft weiter: nichts Neues
    // gefangen: Kampf endet, Geodude im Team
    'W8 ' + hex(indicator) + ' 0', 'W8 ' + hex(partyCount) + ' 2', 'B ' + hex(partyData + 236) + ' ' + monHex(geo), 'STEP',
    // Trainerkampf (Zwirrfinst mit fremder OT-ID) auf Route 202 -> kein Encounter
    'W16 ' + hex(mapHeader) + ' ' + hex(343), 'W8 ' + hex(indicator) + ' 97', 'B ' + hex(foeData) + ' ' + monHex(dusk), 'STEP',
    'W8 ' + hex(indicator) + ' 0', 'STEP',
    // zweiter Wild-Kampf auf Route 201 -> schon gemeldet
    'W16 ' + hex(mapHeader) + ' ' + hex(342), 'W8 ' + hex(indicator) + ' C0', 'B ' + hex(foeData) + ' ' + monHex(withPid(geo, 0x12345678)), 'STEP',
    'W8 ' + hex(indicator) + ' 0', 'STEP', 'STEP', 'STEP', 'STEP',                         // geflohen: kein caught
    // Geschenk ohne Kampf (Zwirrfinst erscheint im Team)
    'W8 ' + hex(partyCount) + ' 3', 'B ' + hex(partyData + 472) + ' ' + monHex(dusk), 'STEP',
    // Basiszeiger ungültig (Soft-Reset/Titelbild) -> keine Events, kein Absturz
    'W32 ' + hex(anchorPtr) + ' 0', 'STATE', 'STEP',
  ];
  const r = runLua(S);
  const steps = []; let curStep = [];
  r.forEach(l => { if (l === 'STEPPED') { steps.push(curStep); curStep = []; } else if (l.startsWith('EVENT')) curStep.push(l); });
  const states = r.filter(l => l.startsWith('STATE'));
  check('Erkennung CPUD', r[0] === 'DETECT CPUD platinum platinum DE 1A0', r[0]);
  check('Zustand: Map 342 = route-201, Team 1, kein Kampf', /ok=true mapId=342 party=1 inBattle=false .*route=route-201/.test(states[0]), states[0]);
  check('Ausgangsstand meldet nichts (Onix schon im Team)', steps[0].length === 0, steps[0]);
  check('Zustand im Kampf: 1 Gegner', /inBattle=true foes=1/.test(states[1]), states[1]);
  check('Wild-Kampf -> encounter Geodude (74) Lv? auf route-201 mit DE-Name', steps[1].length === 1 && /type=encounter species=74 .*mapId=342 routeKey=route-201 mapDe=Route 201 game=platinum lang=DE/.test(steps[1][0]), steps[1]);
  check('Event-Felder wie Gen 5: gen=4, dex, zoneId, location (en), gameCode, pid', steps[1].length === 1 && / gen=4 dex=74 zoneId=342 location=Route 201 code=CPUD pid=588830532$/.test(steps[1][0]), steps[1]);
  check('laufender Kampf: kein zweites Event', steps[2].length === 0, steps[2]);
  check('Kampfende + Geodude im Team -> caught', steps[3].length === 1 && /type=caught species=74 .*routeKey=route-201/.test(steps[3][0]), steps[3]);
  check('Trainerkampf (fremde OT-ID) -> kein encounter', steps[4].length === 0 && steps[5].length === 0, steps.slice(4, 6));
  // Dupes-Clause: weitere Kämpfe auf einem gemeldeten Ort kommen mit again=1 (der Tracker entscheidet, ob sie zählen)
  check('zweiter Wild-Kampf auf derselben Route -> encounter mit again=1', steps[6].length === 1 && /type=encounter species=74 .*again=1 /.test(steps[6][0]), steps[6]);
  check('erster Kampf trägt kein again', !/again=1/.test(steps[1][0] || ''), steps[1]);
  check('geflohen -> kein caught, kein static', steps.slice(7, 11).every(s => s.length === 0), steps.slice(7, 11));
  check('Geschenk ohne Kampf -> static Zwirrfinst (477)', steps[11].length === 1 && /type=static species=477 .*routeKey=route-201/.test(steps[11][0]), steps[11]);
  check('ungültiger Basiszeiger -> ok=false, keine Events', /ok=false/.test(states[2]) && steps[12].length === 0, [states[2], steps[12]]);

  console.log('[7] HGSS DE + Laden mitten im Kampf');
  const O2 = -0x20, AN2 = 0x02250000, FO2 = 0x02290000;
  const hg = { anchorPtr: 0x021D4158 + O2, ind: 0x021E76D2 + O2, pc: AN2 - 0x23F44, pd: AN2 - 0x23F40, tid: AN2 - 0x23F64, map: AN2 - 0x22DA4, fa: AN2 + 0x6930, fc: FO2 + 0xC14, fd: FO2 + 0xC18 };
  const H = [code('IPKD'), 'DETECT',
    'W32 ' + hex(hg.anchorPtr) + ' ' + hex(AN2), 'W32 ' + hex(hg.fa) + ' ' + hex(FO2), 'W32 ' + hex(hg.tid) + ' ' + hex(playerId),
    'W16 ' + hex(hg.map) + ' ' + hex(33), 'W8 ' + hex(hg.pc) + ' 1', 'B ' + hex(hg.pd) + ' ' + monHex(onix),
    'W8 ' + hex(hg.ind) + ' 41', 'W8 ' + hex(hg.fc) + ' 1', 'B ' + hex(hg.fd) + ' ' + monHex(geo),
    'TRACKER', 'STATE', 'STEP', 'STEP',                    // Script mitten im Kampf geladen -> ignorieren
    'W8 ' + hex(hg.ind) + ' 0', 'STEP',
    'W8 ' + hex(hg.ind) + ' 41', 'B ' + hex(hg.fd) + ' ' + monHex(withPid(geo, 0x0BADBEEF)), 'STEP',  // neuer Wild-Kampf
  ];
  const h = runLua(H);
  const hs = []; let hc = [];
  h.forEach(l => { if (l === 'STEPPED') { hs.push(hc); hc = []; } else if (l.startsWith('EVENT')) hc.push(l); });
  check('Erkennung IPKD, Offset -0x20', h[0] === 'DETECT IPKD hgss heartgold DE ' + hex(-0x20 >>> 0).toUpperCase(), h[0]);
  check('HGSS-Zustand: Map 33 = route-29, Kampf erkannt', /mapId=33 party=1 inBattle=true foes=1 .*route=route-29/.test(h[1]), h[1]);
  check('Kampf beim Laden des Scripts -> ignoriert', hs[0].length === 0 && hs[1].length === 0 && hs[2].length === 0, hs.slice(0, 3));
  check('nächster Wild-Kampf -> encounter auf route-29 (HGSS)', hs[3].length === 1 && /type=encounter species=74 .*mapId=33 routeKey=route-29 mapDe=Route 29 game=hgss lang=DE/.test(hs[3][0]), hs[3]);
}

if (luaBin) {
  console.log('[7b] mem-Schema wie gen5 ({u8,u16,u32}), Polling alle 15 Frames, Doppel-Wildkampf (DP EN)');
  const AN3 = 0x02260000, FO3 = 0x022A0000;
  const dp = { ap: 0x021C489C, ind: 0x021A1B2A, pc: AN3 + 0xE, pd: AN3 + 0x12, tid: AN3 - 0x12, map: AN3 + 0x11B2, fa: AN3 + 0x226FE, fc: FO3 - 0x2B74, fd: FO3 - 0x2B70 };
  const geo = buf(PK4.geodude), onix = buf(PK4.onix);
  const playerId = geo.readUInt32LE(0x0C);
  const monHex = p => encryptMon(p.length === 236 ? p : full236(p)).toString('hex');
  const D = [code('APAE'),
    'W32 ' + hex(dp.ap) + ' ' + hex(AN3), 'W32 ' + hex(dp.fa) + ' ' + hex(FO3), 'W32 ' + hex(dp.tid) + ' ' + hex(playerId),
    'W16 ' + hex(dp.map) + ' ' + hex(342), 'W8 ' + hex(dp.pc) + ' 1', 'B ' + hex(dp.pd) + ' ' + monHex(onix),
    'TRACKER5', 'STEP',                                                        // Frame 1: Erkennung + Ausgangsstand
    'W8 ' + hex(dp.ind) + ' 41', 'W8 ' + hex(dp.fc) + ' 2', 'B ' + hex(dp.fd) + ' ' + monHex(geo) + monHex(withPid(geo, 0x0A0B0C0D)),
  ];
  for (let i = 0; i < 15; i++) D.push('STEP');                                // Frames 2..16: Auswertung erst in Frame 16
  const d = runLua(D);
  const ds = []; let dc = [];
  d.forEach(l => { if (l === 'STEPPED') { ds.push(dc); dc = []; } else if (l.startsWith('EVENT')) dc.push(l); });
  check('DP (Perl EN), gen5-mem-Schema: Frames 2..15 ohne Auswertung', ds.slice(1, 15).every(x => x.length === 0), ds.slice(1, 15));
  // Gen 4: Doppel-Wildkampf nur mit Partner, die zwei wilden Mons liegen in getrennten Gegner-Parties
  // (pokeplatinum wild_encounters.c:730-737) -> Slot 2 desselben Blocks ist KEIN zweites Wild-Mon -> kein dex2
  check('Frame 16: encounter #74 ohne double/dex2 (Slot 2 der pokebot-Kette ist kein 2. Wild-Mon; DP-Partner-Doppel siehe [7d])', ds[15] && ds[15].length === 1 && /type=encounter species=74 .*routeKey=route-201 .*game=dp lang=EN double=nil/.test(ds[15][0]), ds[15]);

  console.log('[7c] Gegner über den zweifach belegten Zeiger (Real96/PokeAByte), Fang nach unterdrücktem Encounter, HGSS-Ball');
  // Platin EN: Anchor-Layout wie pokebot, Gegner NUR über [0x02101D2C] + 0x58E3C (Real96 Pt_RNG_BizHawk.lua Z. 457/1392)
  const AN = 0x02270000, PIDB = 0x02100000, FOEA = PIDB + 0x58E3C;
  const pt = { ap: 0x021C0794, ind: 0x021D18F2, pc: AN + 0xB0, pd: AN + 0xB4, tid: AN + 0x8C, map: AN + 0x1294, fp: 0x02101D2C };
  const pid2 = 0x0BEEF000, pid3 = 0x0CAFE000;
  const P = [code('CPUE'), 'DETECT',
    'W32 ' + hex(pt.ap) + ' ' + hex(AN), 'W32 ' + hex(pt.tid) + ' ' + hex(playerId), 'W16 ' + hex(pt.map) + ' ' + hex(342),
    'W8 ' + hex(pt.pc) + ' 1', 'B ' + hex(pt.pd) + ' ' + monHex(onix), 'W32 ' + hex(pt.fp) + ' ' + hex(PIDB),
    'B ' + hex(FOEA - 0x5B0) + ' ' + monHex(onix),                                                // Kampfkopie des Teams (Party davor)
    'TRACKER', 'STEP',
    'W8 ' + hex(pt.ind) + ' 41', 'B ' + hex(FOEA) + ' ' + monHex(geo), 'STEP', 'STATE',            // Wild-Kampf 1 -> encounter
    'W8 ' + hex(pt.ind) + ' 0', 'STEP', 'STEP', 'STEP', 'STEP',                                   // vorbei, nicht gefangen
    'W8 ' + hex(pt.ind) + ' 41', 'STEP',                                                          // neuer Kampf, alte Daten -> nichts
    'B ' + hex(FOEA) + ' ' + monHex(withPid(geo, pid2)), 'STEP',                                  // neuer Gegner, gleiche Route -> unterdrückt
    'W8 ' + hex(pt.ind) + ' 0', 'W8 ' + hex(pt.pc) + ' 2', 'B ' + hex(pt.pd + 236) + ' ' + monHex(withPid(geo, pid2)), 'STEP', 'STEP',
  ];
  const po = runLua(P);
  const ps = []; let pc = [];
  po.forEach(l => { if (l === 'STEPPED') { ps.push(pc); pc = []; } else if (l.startsWith('EVENT')) pc.push(l); });
  const stateLine = po.find(l => l.startsWith('STATE')) || '';
  check('Gegner über [0x02101D2C]+0x58E3C gelesen (pokebot-Kette leer) -> encounter #74 route-201', ps[1] && ps[1].length === 1 && /type=encounter species=74 .*routeKey=route-201/.test(ps[1][0]), ps);
  check('STATE zeigt 1 Gegner im Kampf', /inBattle=true foes=1/.test(stateLine), stateLine);
  check('neuer Kampf mit alten Gegnerdaten -> kein Event', ps[6] && ps[6].length === 0, ps[6]);
  check('weiterer Kampf (Ort schon gemeldet) -> encounter again=1, Fang -> caught again=1, kein static',
    ps[7] && ps[7].length === 1 && /type=encounter species=74 .*again=1 /.test(ps[7][0]) && ps[8] && ps[8].length === 1 && /type=caught species=74 .*again=1 /.test(ps[8][0])
    && !ps.slice(7).flat().some(l => /type=static/.test(l)), ps.slice(7));
  const pn = []; let pnc = [];
  runLua(P.map(x => x === 'TRACKER' ? 'TRACKER_NOREP' : x)).forEach(l => { if (l === 'STEPPED') { pn.push(pnc); pnc = []; } else if (l.startsWith('EVENT')) pnc.push(l); });
  check('repeats=false: Fang nach unterdrücktem Encounter -> weder caught noch static (alter Modus)', pn[1] && pn[1].length === 1 && pn.slice(7).every(x => x.length === 0), pn.slice(7));
  const ball = full236(buf(PK4.geodude)); ball[0x86] = 0x13; ball[0x83] = 0x04; ball.writeUInt16LE(checksumOf(ball), 6);
  const bo = runLua(['B ' + hex(0x02300000) + ' ' + encryptMon(ball).toString('hex'), 'DECODE ' + hex(0x02300000)]);
  check('HGSS-Ball an 0x86 hat Vorrang vor 0x83 (PKHeX PK4.cs Z. 273)', /ball=19/.test(bo[0]), bo[0]);
}

if (luaBin) {
  const geo = buf(PK4.geodude), onix = buf(PK4.onix), dusk = buf(PK4.dusknoir);
  const playerId = geo.readUInt32LE(0x0C);
  const monHex = p => encryptMon(p.length === 236 ? p : full236(p)).toString('hex');
  const boxHex = p => encryptMon(full236(p.subarray(0, 136))).subarray(0, 136).toString('hex');
  const steps = (lines) => { const out = []; let cur = []; lines.forEach(l => { if (l === 'STEPPED') { out.push(cur); cur = []; } else if (l.startsWith('EVENT')) cur.push(l); }); return out; };

  console.log('[7d] Doppel-Wildkampf mit Partner (Platin DE): zweites wildes Pokémon in Party ENEMY_2 = Gegner-Slot 1 + 0xB60');
  // Belegt: PokeAByte dynamic_opponent_2 = dynamic_opponent + 2·0x5B0, Ironmon ENEMY_PARTY_OFFSET 0xB60, MKDasher "Enemy 2" +0xB60
  const OFF = 0x1A0, AN = 0x02270000, PIDB = 0x02100000, S1 = PIDB + 0x58E3C;
  const pt = { ap: 0x021C0794 + OFF, ind: 0x021D18F2 + OFF, pc: AN + 0xB0, pd: AN + 0xB4, tid: AN + 0x8C, map: AN + 0x1294, fp: 0x02101ECC };
  const lead = monHex(onix);
  const geo2 = full236(withPid(geo, 0x1357A000)); geo2.writeUInt16LE(399, 8); geo2.writeUInt16LE(checksumOf(geo2), 6); // Bidiza, Spieler-OT
  const D = [code('CPUD'), 'DETECT',
    'W32 ' + hex(pt.ap) + ' ' + hex(AN), 'W32 ' + hex(pt.tid) + ' ' + hex(playerId), 'W16 ' + hex(pt.map) + ' ' + hex(342),
    'W8 ' + hex(pt.pc) + ' 1', 'B ' + hex(pt.pd) + ' ' + lead, 'W32 ' + hex(pt.fp) + ' ' + hex(PIDB),
    'TRACKER', 'STEP',
    // Kampf beginnt, Kampfkopie des Teams noch leer -> Daten noch nicht frisch (Ironmon-Prüfung)
    'W8 ' + hex(pt.ind) + ' 41', 'B ' + hex(S1) + ' ' + monHex(geo), 'B ' + hex(S1 + 0xB60) + ' ' + monHex(geo2), 'STATE', 'STEP',
    // Kampfkopie da -> encounter mit dex2
    'B ' + hex(S1 - 0x5B0) + ' ' + lead, 'STATE', 'STEP',
    // Kampfende: das ZWEITE wilde Pokémon wurde gefangen
    'W8 ' + hex(pt.ind) + ' 0', 'W8 ' + hex(pt.pc) + ' 2', 'B ' + hex(pt.pd + 236) + ' ' + monHex(geo2), 'STEP',
    // Trainer-Doppelkampf (fremde OT) auf Route 202: weder encounter noch dex2
    'W16 ' + hex(pt.map) + ' ' + hex(343), 'W8 ' + hex(pt.ind) + ' 97', 'B ' + hex(S1) + ' ' + monHex(dusk), 'B ' + hex(S1 + 0xB60) + ' ' + monHex(withPid(dusk, 0x2468A000)), 'STEP',
    'W8 ' + hex(pt.ind) + ' 0', 'STEP',
    // Einzel-Wildkampf auf Route 202: Party ENEMY_2 leer (Party_New setzt sie auf 0) -> kein dex2
    'W8 ' + hex(pt.ind) + ' 41', 'B ' + hex(S1) + ' ' + monHex(withPid(geo, 0x11112000)), 'B ' + hex(S1 + 0xB60) + ' ' + '00'.repeat(236), 'STEP',
  ];
  const d = runLua(D); const ds = steps(d); const dst = d.filter(l => l.startsWith('STATE'));
  check('Kampfkopie des Teams fehlt -> Gegnerdaten noch nicht frisch, kein Event', /fresh=false/.test(dst[0]) && ds[1].length === 0, [dst[0], ds[1]]);
  check('STATE: 2 Gegner, zweiter = #399 aus Party ENEMY_2', /foes=2 .*foe2=399 fresh=true src=r96/.test(dst[1]), dst[1]);
  check('encounter #74 mit double=true dex2=399', ds[2].length === 1 && /type=encounter species=74 .*double=true dex2=399 /.test(ds[2][0]), ds[2]);
  check('Fang des zweiten wilden Pokémon -> caught #399', ds[3].length === 1 && /type=caught species=399 .*routeKey=route-201/.test(ds[3][0]), ds[3]);
  check('Trainer-Doppelkampf (fremde OT) -> nichts', ds[4].length === 0 && ds[5].length === 0, ds.slice(4, 6));
  check('Einzel-Wildkampf: leere Party ENEMY_2 -> encounter ohne dex2', ds[6].length === 1 && /type=encounter species=74 .*double=nil dex2=nil /.test(ds[6][0]), ds[6]);

  console.log('[7e] Fang direkt in die PC-Box bei vollem Team, Geschenk in die Box, Box-Pokémon ins Team');
  // Platin EN: Box 1 Platz 1 = erstes Team-Pokémon + 0xCE90 (PKHeX SAV4Pt: Team 0xA0, Box-Block 0xCF2C + 4), Box à 0xFF0
  const AN2 = 0x02280000, PB2 = 0x02110000, S2 = PB2 + 0x58E3C;
  const p2 = { ap: 0x021C0794, ind: 0x021D18F2, pc: AN2 + 0xB0, pd: AN2 + 0xB4, tid: AN2 + 0x8C, map: AN2 + 0x1294, fp: 0x02101D2C };
  const BOX1 = p2.pd + 0xCE90, slot = (b, s) => BOX1 + (b - 1) * 0xFF0 + (s - 1) * 136;
  const team = [];
  for (let i = 0; i < 6; i++) team.push('B ' + hex(p2.pd + i * 236) + ' ' + monHex(withPid(onix, 0x0A000000 + i * 0x2000)));
  const E6 = [code('CPUE'), 'DETECT',
    'W32 ' + hex(p2.ap) + ' ' + hex(AN2), 'W32 ' + hex(p2.tid) + ' ' + hex(playerId), 'W16 ' + hex(p2.map) + ' ' + hex(342),
    'W8 ' + hex(p2.pc) + ' 6', ...team, 'W32 ' + hex(p2.fp) + ' ' + hex(PB2),
    'B ' + hex(slot(1, 1)) + ' ' + boxHex(dusk),                                         // schon vorher in Box 1
    'BOXES', 'TRACKER', 'STEP',
    // Wildkampf, Team voll
    'W8 ' + hex(p2.ind) + ' 41', 'B ' + hex(S2 - 0x5B0) + ' ' + monHex(withPid(onix, 0x0A000000)), 'B ' + hex(S2) + ' ' + monHex(geo), 'STEP',
    // gefangen -> Spiel legt es in Box 2 Platz 5 ab (battle_script.c:10748)
    'W8 ' + hex(p2.ind) + ' 0', 'B ' + hex(slot(2, 5)) + ' ' + boxHex(geo), 'STEP',
    'STEP', 'STEP', 'STEP', 'STEP',
    // Geschenk bei vollem Team (ohne Kampf) landet in Box 1 Platz 2 -> static inBox
    'B ' + hex(slot(1, 2)) + ' ' + boxHex(withPid(dusk, 0x0BBB0000)), 'STEP',
    // Zwirrfinst aus Box 1 Platz 1 ins Team (Team-Slot 6 ersetzt) -> kein static (PID aus der Box bekannt)
    'B ' + hex(slot(1, 1)) + ' ' + '00'.repeat(136), 'B ' + hex(p2.pd + 5 * 236) + ' ' + monHex(dusk), 'STEP',
  ];
  const e6 = runLua(E6); const es = steps(e6);
  const boxLines = e6.filter(l => l.startsWith('BOX'));
  check('BOXES: Box 1 Platz 1 bei Team + 0xCE90, Zwirrfinst #477 entschlüsselt (136-Byte-Box-Struktur)', boxLines.some(l => /box=1 slot=1 .*species=477/.test(l)) && boxLines.some(l => l === 'BOXES 1 first=' + hex(BOX1).toUpperCase()), boxLines);
  check('Box-Pokémon beim Start -> kein Event', es[0].length === 0, es[0]);
  check('Wildkampf mit vollem Team -> encounter', es[1].length === 1 && /type=encounter species=74/.test(es[1][0]), es[1]);
  check('Fang direkt in Box 2 Platz 5 -> caught #74 inBox=true box=2 slot=5', es[2].length === 1 && /type=caught species=74 .*inBox=true box=2 slot=5 /.test(es[2][0]), es[2]);
  check('danach nichts doppelt', es.slice(3, 7).every(x => x.length === 0), es.slice(3, 7));
  check('Geschenk direkt in die Box (Team voll) -> static #477 inBox=true box=1 slot=2', es[7].length === 1 && /type=static species=477 .*inBox=true box=1 slot=2 /.test(es[7][0]), es[7]);
  check('Pokémon aus der Box ins Team -> kein static', es[8].length === 0, es[8]);

  // HGSS: Box 1 Platz 1 = Team + 0xF668 (PKHeX SAV4HGSS: Team 0x98, Box-Block 0xF700), Box à 0x1000 (0xFF0 + 0x10 Lücke)
  const AN3 = 0x02250000, hpd = AN3 - 0x23F40;
  const H = [code('IPKE'), 'DETECT', 'W32 ' + hex(0x021D4158) + ' ' + hex(AN3),
    'B ' + hex(hpd + 0xF668 + 0x1000 + 29 * 136) + ' ' + boxHex(geo), 'BOXES'];
  const hb = runLua(H).filter(l => l.startsWith('BOX'));
  check('HGSS: Box 2 Platz 30 = Team + 0xF668 + 0x1000 + 29·136 (Box à 0x1000)', hb.some(l => /box=2 slot=30 .*species=74/.test(l)), hb);
  // DP: Box 1 Platz 1 = Team + 0xC06C (PKHeX SAV4DP: Team 0x98, Box-Block 0xC100 + 4)
  const AN4 = 0x02260000, dpd = AN4 + 0x12;
  const DPB = [code('ADAE'), 'DETECT', 'W32 ' + hex(0x021C489C) + ' ' + hex(AN4),
    'B ' + hex(dpd + 0xC06C + 0xFF0 * 17 + 136) + ' ' + boxHex(geo), 'BOXES'];
  const db = runLua(DPB).filter(l => l.startsWith('BOX'));
  check('DP: Box 18 Platz 2 = Team + 0xC06C + 17·0xFF0 + 136', db.some(l => /box=18 slot=2 .*species=74/.test(l)), db);

  // Kampf ohne wilden Gegner (z. B. Park der Freunde: Gegner-OT ≠ Spieler), danach neues Box-Pokémon -> kein static
  const PP = [code('CPUE'), 'W32 ' + hex(p2.ap) + ' ' + hex(AN2), 'W32 ' + hex(p2.tid) + ' ' + hex(playerId), 'W16 ' + hex(p2.map) + ' ' + hex(342),
    'W8 ' + hex(p2.pc) + ' 6', ...team, 'W32 ' + hex(p2.fp) + ' ' + hex(PB2), 'TRACKER', 'STEP',
    'W8 ' + hex(p2.ind) + ' 41', 'B ' + hex(S2 - 0x5B0) + ' ' + monHex(withPid(onix, 0x0A000000)), 'B ' + hex(S2) + ' ' + monHex(dusk), 'STEP',
    'W8 ' + hex(p2.ind) + ' 0', 'B ' + hex(slot(3, 1)) + ' ' + boxHex(dusk), 'STEP', 'STEP'];
  const pps = steps(runLua(PP));
  check('Nicht-Wildkampf + neues Box-Pokémon (Park der Freunde) -> kein static', pps.every(x => x.length === 0), pps);

  console.log('[7f] Platin JP (Offset −0xC00, Gegner-Zeiger JP 0x0210112C aus Real96)');
  const OJ = -0xC00, ANJ = 0x02290000, PBJ = 0x02120000, SJ = PBJ + 0x58E3C;
  const J = [code('CPUJ'), 'W32 ' + hex(0x021C0794 + OJ) + ' ' + hex(ANJ), 'W32 ' + hex(ANJ + 0x8C) + ' ' + hex(playerId), 'W16 ' + hex(ANJ + 0x1294) + ' ' + hex(342),
    'W8 ' + hex(ANJ + 0xB0) + ' 1', 'B ' + hex(ANJ + 0xB4) + ' ' + lead, 'W32 ' + hex(0x0210112C) + ' ' + hex(PBJ), 'TRACKER', 'STEP',
    'W8 ' + hex(0x021D18F2 + OJ) + ' 41', 'B ' + hex(SJ - 0x5B0) + ' ' + lead, 'B ' + hex(SJ) + ' ' + monHex(geo), 'STEP'];
  const js = steps(runLua(J));
  check('Platin JP: Wildkampf -> encounter #74 lang=JP', js[1] && js[1].length === 1 && /type=encounter species=74 .*lang=JP /.test(js[1][0]), js);
}

console.log('[8] Map-Tabellen gegen die Routen-DB (Feature 11)');
const { GEN4_MAP_NAMES: G } = require(path.join(ROOT, 'data/gen4-map-names.js'));
const html = fs.readFileSync(path.join(ROOT, 'soullink-tracker.html'), 'utf8');
const a = html.indexOf('const RDB_FRLG = ['), b = html.indexOf('// ---- Normalisierung & Matching ----', a);
const ctx = {}; vm.createContext(ctx); vm.runInContext(html.slice(a, b) + '\nthis.ROUTE_DB = ROUTE_DB;', ctx);
const DB = ctx.ROUTE_DB;
check('Anzahl Header: DP 559, Platin 593, HGSS 540', Object.keys(G.dp).length === 559 && Object.keys(G.platinum).length === 593 && Object.keys(G.hgss).length === 540);
for (const g of ['dp', 'platinum', 'hgss']) {
  const keys = new Set(DB[g].map(e => e.k));
  const rows = Object.values(G[g]);
  check(`${g}: jeder db=1-Eintrag hat einen gültigen ROUTE_DB-Schlüssel mit gleichem DE/EN-Namen`, rows.filter(r => r[4]).every(r => { const e = DB[g].find(x => x.k === r[0]); return e && e.de === r[1] && e.en === r[2]; }));
  const covered = new Set(rows.filter(r => r[4]).map(r => r[0]));
  const missing = [...keys].filter(k => !covered.has(k));
  check(`${g}: jeder Ort der Routen-DB hat mindestens eine Map-ID`, missing.length === 0, missing);
}
check('Platin 342 = Route 201 (Wild), 357 = Turm der Ruhenden', JSON.stringify(G.platinum[342]) === '["route-201","Route 201","Route 201",1,1]' && G.platinum[357][0] === 'lost-tower');
check('HGSS 33 = Route 29, 459 = Silberberg (Höhle -> mt-silver)', G.hgss[33][0] === 'route-29' && G.hgss[459][0] === 'mt-silver');
check('DP und Platin teilen die ersten 559 Header-Orte (außer 7 bekannten Innenräumen)', Object.keys(G.dp).filter(i => G.dp[i][0] !== G.platinum[i][0]).length <= 7);
if (luaBin) {
  const r = luaSpawn(luaBin, ['-e', `local t = dofile("${ROOT.split(path.sep).join('/')}/lua/gen4_maps.lua"); print(#t.dp + 1, #t.platinum + 1, #t.hgss + 1, t.platinum[342][1], t.hgss[33][2])`], { encoding: 'utf8' });
  check('lua/gen4_maps.lua lädt und stimmt mit der JS-Tabelle überein', r.stdout.trim() === '559\t593\t540\troute-201\tRoute 29', r.stdout + r.stderr);
}

console.log(`\n${pass} ok, ${fail} FAIL${skip ? ', ' + skip + ' SKIP' : ''}`);
process.exit(fail ? 1 : 0);
