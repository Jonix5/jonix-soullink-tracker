-- =====================================================================================================
-- gen4.lua – Adress-Modul Gen 4 (Diamant, Perl, Platin, HeartGold, SoulSilver) für das DS-Auto-Tracking
-- des Jonix Soullink Trackers.
--
-- Liefert: Spielerkennung (Game-Code + Sprache), Adressauflösung über den dynamischen Basiszeiger,
-- Entschlüsselung der 236-Byte-Pokémon-Struktur, Lesen von Team / Gegner / Map / Kampfstatus und einen
-- kleinen Zustandsautomaten, der daraus Events für die Bridge baut (encounter / caught / static).
--
-- Emulator-unabhängig: Alle Lesezugriffe laufen über ein "mem"-Objekt mit ABSOLUTEN ARM9-Adressen
-- (0x02xxxxxx): {u8, u16, u32} wie lua/gen5.lua oder {read_u8, read_u16_le, read_u32_le} (gen4.wrapMemory).
-- gen4.bizhawkMemory() baut so ein Objekt für BizHawk (melonDS-Core, Domäne "Main RAM"). Für andere Emulatoren liefert das
-- Bridge-Grundgerüst (Branch feat/ds-autotrack-bridge) den Adapter.
--
-- Einbinden (gleich wie lua/gen5.lua):
--     local gen4 = dofile("lua/gen4.lua")
--     local t = gen4.newTracker(gen4.bizhawkMemory(), { log = print })
--     while true do for _, ev in ipairs(t:tick()) do sendToBridge(ev) end emu.frameadvance() end
--
-- Lua 5.1 (DeSmuME/ältere BizHawk) und Lua 5.4 (BizHawk >= 2.9) – keine nativen Bit-Operatoren im Quelltext.
--
-- Jede Adresse ist belegt; Kurzfassung:
--   [PB]  pokebot-nds (wyanido), Commit d73aee2:  lua/detect_game.lua  (Sprach-Offsets, Game-Code-Bytes)
--                                                 lua/methods/gen_iv.lua (DP), pt.lua (Platin), hgss.lua (HGSS)
--                                                 lua/helpers.lua (Kampf-Indikator-Werte, Team-/Gegner-Lesen)
--   [IM]  NDS-Ironmon-Tracker (Brian0255), Commit 05a0be0: GameConfigurator.lua (Game-Code @ 0x023FFE0C),
--         constants/GameInfo.lua (Game-Codes, 236 Byte)
--   [R96] Real96/PokeLua @ b76caf6: "Gen 4/BizHawk/DP_RNG_BizHawk.lua" / "Pt_RNG_BizHawk.lua" / "HGSS_RNG_BizHawk.lua"
--         (pidPointerAddr je Sprache, Gegner = [pidPointer] + 0x59D88 / 0x58E3C / 0x5C048, Slots à 0xEC Byte);
--         dieselben Offsets nennt PokeAByte als dynamic_opponent ([PAB]) -> zweifach belegt
--   [PKHX] PKHeX 09e7f18: PK4.cs Z. 273 (HGSS-Ball an 0x86); Saves/SAV4DP.cs / SAV4Pt.cs / SAV4HGSS.cs / SAV4Sinnoh.cs
--         (Lage Team + PC-Boxen im Spielstand)
--   [PAB] PokeAByte/mappers @ 1fcb611: STANDARD/gen4/pokemon_*.js (dynamic_player/_opponent/_opponent_2, Abstand
--         0x5B0 bzw. 0x5D0), pokemon_*.xml (Gegner-Trainer-ID u16)
--   [MK]  MKDasher, "Pokemon gen 4 lua script" (github.com/aarant/gen3tools, master, gen4_and_5_pokemon.lua
--         Z. 251-287): "Enemy 2" = Gegner + 0xB60 (DP und Platin)
--   [DEC] pret-Decomps: pokeplatinum c248fb3 / pokeheartgold 9d8b759 / pokediamond 5bc4b1a
--         (Pokémon-Struktur, Verschlüsselung, Blockreihenfolge, Party-Struktur, OT-ID wilder Pokémon,
--         Kampf-Parties, Spielstand-Layout im RAM, PC-Boxen)
-- =====================================================================================================

local M = {}
M.VERSION = "1.2.0"
M.GEN = 4

-- ---------------------------------------------------------------------------------------------------
-- Portable Hilfen
-- ---------------------------------------------------------------------------------------------------
local floor = math.floor
local TWO32 = 4294967296

-- XOR zweier nicht-negativer Ganzzahlen (< 2^32). Reihenfolge: nativer Operator (5.3+), bit32, bit, Arithmetik.
local bxor = (function()
  local loader = loadstring or load
  local ok, chunk = pcall(loader, "return function(a, b) return a ~ b end")
  if ok and chunk then
    local ok2, fn = pcall(chunk)
    if ok2 and type(fn) == "function" then
      return function(a, b) return fn(floor(a), floor(b)) end
    end
  end
  if bit32 and bit32.bxor then return bit32.bxor end
  if bit and bit.bxor then
    return function(a, b) local r = bit.bxor(a, b); if r < 0 then r = r + TWO32 end; return r end
  end
  return function(a, b)
    local r, p = 0, 1
    while a > 0 or b > 0 do
      local x, y = a % 2, b % 2
      if x ~= y then r = r + p end
      a, b, p = (a - x) / 2, (b - y) / 2, p * 2
    end
    return r
  end
end)()
M._bxor = bxor

-- Pokémon-LCRNG der Gen 4: seed = seed * 0x41C64E6D + 0x6073 (mod 2^32), Schlüssel = seed >> 16.
-- [DEC] pokeplatinum include/math_util.h:8-9 (LCRNG_MULTIPLIER 1103515245, LCRNG_INCREMENT 24691),
--       src/math_util.c:217-234 (EncodeData/DecodeData: halfWords[i] ^= LCRNG_NextFrom(&seed)).
-- Exakt ohne 64-Bit-Integer: Multiplikation in 16-Bit-Hälften (wie pokebot-nds lua/modules/pokemon.lua:40-42).
local function lcrng(seed)
  local lo = seed % 65536
  local hi = floor(seed / 65536)
  local mid = (0x41C6 * lo + 0x4E6D * hi) % 65536
  return (0x4E6D * lo + mid * 65536 + 0x6073) % TWO32
end
M._lcrng = lcrng

-- ---------------------------------------------------------------------------------------------------
-- Spiele, Sprachen, Adressen
-- ---------------------------------------------------------------------------------------------------

-- Game-Code (4 ASCII-Zeichen) aus dem Cartridge-Header, den das BIOS nach 0x027FFE00 kopiert; im 4-MB-Hauptspeicher
-- gespiegelt ab 0x023FFE00 (Offset 0x0C = Game-Code). [IM] GameConfigurator.lua:155 liest u32 @ Main-RAM 0x3FFE00+0x0C;
-- [PB] detect_game.lua:127 liest das 4. Zeichen (Sprache) @ 0x023FFE0F.
M.GAMECODE_ADDR = 0x023FFE0C

-- 3-stelliger Präfix -> Spiel. [IM] GameInfo.lua:3-12 (0x45414441 = "ADAE" Diamant, 0x45415041 = "APAE" Perl,
-- 0x45555043 = "CPUE" Platin, 0x454B5049 = "IPKE" HeartGold, 0x45475049 = "IPGE" SoulSilver).
M.GAMES = {
  ADA = { layout = "dp",       edition = "diamond",    tracker = "dp",       name = "Diamant" },
  APA = { layout = "dp",       edition = "pearl",      tracker = "dp",       name = "Perl" },
  CPU = { layout = "platinum", edition = "platinum",   tracker = "platinum", name = "Platin" },
  IPK = { layout = "hgss",     edition = "heartgold",  tracker = "hgss",     name = "HeartGold" },
  IPG = { layout = "hgss",     edition = "soulsilver", tracker = "hgss",     name = "SoulSilver" },
}

-- 4. Zeichen des Game-Codes -> Sprache. [PB] detect_game.lua:128-136 (0x44 "D" = DE, 0x45 "E" = EN, ...);
-- "K" (Koreanisch) nach [R96] (gameLanguageCode 0x4B). KO hat keinen LANG_OFFSET -> detect lehnt ab.
M.LANGS = { J = "JP", E = "EN", F = "FR", I = "IT", D = "DE", S = "ES", K = "KO" }

-- Verschiebung aller statischen Adressen gegenüber der englischen Fassung. [PB] detect_game.lua:10-65.
-- Platin JP (-0xC00) ist zweifach belegt: [R96] Pt_RNG_BizHawk.lua Z. 454-461/481-488 hat den Spielstand-Zeiger
-- (trainerIDsPointerAddr) EN 0x021C0794 / JP 0x021BFB94 = genau pokebots anchorPtr EN/JP (-0xC00), und liest dort
-- dieselben Felder wie pokebot (Trainer-ID +0x8C Z. 776, Map +0x1294 Z. 1244).
-- DP und HGSS JP bleiben AUS: [PB] nennt +0x1860 / -0x3B08 für SEINEN Zeiger (anchorPtr), [R96] verschiebt einen ANDEREN
-- Zeiger (Spielstand-Zeiger, siehe M.R96_SAVE_PTR) um +0x186C bzw. +0x19AC (DP, zwei ROM-Revisionen,
-- DP_RNG_BizHawk.lua Z. 473-479) bzw. -0xAC0 (HGSS) -> nicht vergleichbar, der Kampf-Indikator hängt nur an pokebot.
-- Werte nur für die Messung im Diagnose-Script: M.LANG_OFFSET_JP_UNSICHER.
M.LANG_OFFSET = {
  diamond    = { EN = 0x0, FR = 0x180, IT = 0xE0,  DE = 0x140, ES = 0x1A0 },
  pearl      = { EN = 0x0, FR = 0x180, IT = 0xE0,  DE = 0x140, ES = 0x1A0 },
  platinum   = { EN = 0x0, FR = 0x1E0, IT = 0x160, DE = 0x1A0, ES = 0x200, JP = -0xC00 },
  heartgold  = { EN = 0x0, FR = 0x20, IT = -0x60, DE = -0x20, ES = 0x20 },
  soulsilver = { EN = 0x0, FR = 0x20, IT = -0x60, DE = -0x20, ES = 0x40 },
}
M.LANG_OFFSET_JP_UNSICHER = { pb = { dp = 0x1860, hgss = -0x3B08 } }

-- Spielstand-Zeiger ([R96] trainerIDsPointerAddr): u32 an dieser Adresse = Beginn der SaveData-Struktur. Der Abstand zu
-- pokebots Anker ist je Spiel fest und über ZWEI Felder belegt (Trainer-ID und Map-ID):
--   DP:   [R96] TID +0x288 (DP Z. 771), Map +0x144C (Z. 1239); [PB] TID -0x12, Map +0x11B2      -> Anker = Spielstand + 0x29A
--   Pt:   [R96] TID +0x8C  (Pt Z. 776), Map +0x1294 (Z. 1244); [PB] TID +0x8C, Map +0x1294      -> Anker = Spielstand + 0
--   HGSS: [R96] TID +0x84 (HGSS Z. 734), Map +0x1244 (Z. 1238); [PB] TID -0x23F64, Map -0x22DA4 -> Anker = Spielstand + 0x23FE8
-- Gegenprobe: NDS-Ironmon-Tracker liest das erste Team-Pokémon bei Spielstand + 0x2AC / 0xB4 / 0xA8
-- (constants/MemoryAddresses.lua:125/95/31: playerBase) = [PB] Anker + 0x12 / 0xB4 / -0x23F40.
-- Benutzt nur zur Gegenprobe im Diagnose-Script (und für die JP/KO-Proben). Quellen der Zeiger: [R96] DP Z. 435-500,
-- Pt Z. 445-509, HGSS Z. 367-467.
M.R96_SAVE_PTR = {
  dp = { DE = 0x021C5B08, EN = 0x021C59C8, FR = 0x021C5B48, IT = 0x021C5AA8, ES = 0x021C5B68, JP = { 0x021C7234, 0x021C7374 }, KO = 0x021C2FC8 },
  platinum = { DE = 0x021C0934, EN = 0x021C0794, FR = 0x021C0974, IT = 0x021C08F4, ES = 0x021C0994, JP = 0x021BFB94, KO = 0x021C1694 },
  hgss = { DE = 0x021D2208, EN = 0x021D2228, FR = 0x021D2248, IT = 0x021D21C8, JP = 0x021D1768, KO = 0x021D2C28,
           ES = { heartgold = 0x021D2248, soulsilver = 0x021D2268 } },
}
M.SAVE_TO_ANCHOR = { dp = 0x29A, platinum = 0x0, hgss = 0x23FE8 }

-- Gegner-Team, bevorzugter Weg (zweifach belegt, [R96] + [PAB] dynamic_opponent): u32 an FOE_PTR[edition][lang],
-- + FOE_OFF[layout] = Gegner-Slot 1, weitere Slots im Abstand 0xEC (236). Die pokebot-Kette (foeAnchorOff/foeData,
-- nur [PB]) bleibt als Rückfall. Quellen der Zeiger: [R96] DP_RNG_BizHawk.lua Z. 438-494 (Diamant = Perl),
-- Pt_RNG_BizHawk.lua Z. 448-503, HGSS_RNG_BizHawk.lua Z. 371-457 (Spanisch: HG 0x0211188C, SS 0x021118AC);
-- Offsets DP Z. 1387 (0x59D88), Pt Z. 1392 (0x58E3C), HGSS Z. 1386 (0x5C048). Platin JP: Pt Z. 484 (0x0210112C).
-- DP/HGSS JP bewusst weggelassen (s. o.); KO ([R96] 0x2102C2C u. a., Gegner-Offset + 0x44 "koreanOffset") nicht benutzt.
local FOE_DP = { DE = 0x021070EC, EN = 0x02106FAC, FR = 0x0210712C, IT = 0x0210708C, ES = 0x0210714C }
M.FOE_PTR = {
  diamond = FOE_DP, pearl = FOE_DP,
  platinum = { DE = 0x02101ECC, EN = 0x02101D2C, FR = 0x02101F0C, IT = 0x02101E8C, ES = 0x02101F2C, JP = 0x0210112C },
  heartgold = { DE = 0x0211184C, EN = 0x0211186C, FR = 0x0211188C, IT = 0x0211180C, ES = 0x0211188C },
  soulsilver = { DE = 0x0211184C, EN = 0x0211186C, FR = 0x0211188C, IT = 0x0211180C, ES = 0x021118AC },
}
M.FOE_OFF = { dp = 0x59D88, platinum = 0x58E3C, hgss = 0x5C048 }

-- Die vier Kampf-Parties (Spieler, Gegner 1, Partner, Gegner 2 = BATTLER_PLAYER_1/ENEMY_1/PLAYER_2/ENEMY_2,
-- [DEC] pokeplatinum include/constants/battle.h:95-98) werden direkt hintereinander angelegt
-- ([DEC] pokeplatinum src/battle/battle_main.c:1071-1073: for (i < MAX_BATTLERS) parties[i] = Party_New(HEAP_ID_BATTLE);
-- Party_New = Heap_Alloc + Party_Init mit memset 0, src/party.c:22-46). Abstand je Party (Party + Heap-Kopf):
--   DP / Platin 0x5B0: [PAB] pokemon_platinum.js Z. 192-195/256-259 (0x5888C + 0x5B0·n), pokemon_diamond_pearl.js
--     Z. 193-196/257-260; NDS-Ironmon-Tracker playerBattleBase -> enemyBase 0x4B8AC -> 0x4BE5C (Pt) bzw.
--     0x4C7D8 -> 0x4CD88 (DP) (constants/MemoryAddresses.lua:96-98/126-127).
--   HGSS 0x5D0: [PAB] pokemon_heartgold_soulsilver.js Z. 189-192/246-249; Ironmon 0x4EA98 -> 0x4F068 (Z. 32-33).
--     (HGSS-Party ist 0x1E Byte größer: PartyExtra, [DEC] pokeheartgold include/pokemon_types_def.h:310-327.)
-- Zweites wildes Pokémon (Doppel-Wildkampf mit Partner, nur DP/Platin) = Party ENEMY_2 ([DEC] pokeplatinum
-- src/overlay006/wild_encounters.c:730-737: Slots 1 und 3) = Gegner-Slot 1 + 2 · 0x5B0 = +0xB60. Dreifach belegt:
-- [PAB] dynamic_opponent_2 (= opponent + 2·0x5B0), NDS-Ironmon-Tracker constants/GameInfo.lua:21/37/53
-- ENEMY_PARTY_OFFSET = 0xB60 (DP/Pt), [MK] "Enemy 2" = Gegner + 0xB60 (DP Z. 257, Pt Z. 283).
-- HGSS hat KEINE wilden Doppelkämpfe ([DEC] pokeheartgold src/field/encounter_check.c:252-255: "This never happens in
-- HGSS") -> dort wird die zweite Party nicht gelesen.
M.PARTY_STRIDE = { dp = 0x5B0, platinum = 0x5B0, hgss = 0x5D0 }
M.FOE2_OFF = { dp = 0xB60, platinum = 0xB60 } -- relativ zu Gegner-Slot 1

-- PC-Boxen: Der ganze Spielstand liegt im RAM (SaveData, Team = [DEC] SaveData_GetParty zeigt hinein); Blöcke liegen
-- hintereinander wie im Spielstand ([DEC] pokeplatinum src/savedata.c:827-870, pokediamond arm9/src/save.c:562-573,
-- pokeheartgold src/save.c:744-767 mit Ausrichtung auf 0x100). Offsets im Spielstand aus [PKHX]:
--   DP:   Team 0x98 (SAV4DP.cs:59), Box-Block 0xC100 (:36-37), Box-Daten +4 (:75)  -> Box 1 Platz 1 = Team + 0xC06C
--   Pt:   Team 0xA0 (SAV4Pt.cs:63), Box-Block 0xCF2C (:33-34), Box-Daten +4 (:83)  -> Box 1 Platz 1 = Team + 0xCE90
--   HGSS: Team 0x98 (SAV4HGSS.cs:74), Box-Block 0xF700 (:33-35), Box-Daten +0 (:84) -> Box 1 Platz 1 = Team + 0xF668
-- Boxen: 18 × 30 × 136 Byte; DP/Pt ohne Lücke (0xFF0 je Box, SAV4Sinnoh.cs:25-31, [DEC] pokediamond
-- include/pokemon_storage_system.h:13-20, pokeplatinum include/pc_boxes.h:18-24), HGSS je Box 0x1000
-- (SAV4HGSS.cs:113-119, [DEC] pokeheartgold include/pokemon_storage_system.h:12-26).
-- Gegenprobe Team-Lage: NDS-Ironmon-Tracker playerBase = SaveData + 0x2AC / 0xB4 / 0xA8 = Datenbeginn (+0x214 DP,
-- pokediamond include/save.h:68; +0x14 Pt, pokeplatinum include/savedata.h:49-55; +0x10 HGSS, pokeheartgold
-- include/save.h:62-66) + PKHeX-Team-Offset.
M.BOX = {
  dp = { first = 0xC06C, boxStride = 0xFF0 },
  platinum = { first = 0xCE90, boxStride = 0xFF0 },
  hgss = { first = 0xF668, boxStride = 0x1000 },
}
M.BOX_COUNT, M.BOX_SLOTS, M.BOX_MON_SIZE = 18, 30, 136

-- Nur für das Diagnose-Script (Messung, nicht für Events benutzt), relativ zu Gegner-Slot 1:
--   foeTrainerId (u16, 0 = wild; BattleSystem.trainerIDs[1], [DEC] pokeplatinum include/struct_defs/battle_system.h:71):
--     Platin -0xA5BE und HGSS -0xAFBE stimmen in [PAB] (pokemon_platinum.xml Z. 833: 0x4E87E vs. 0x58E3C;
--     pokemon_heartgold_soulsilver.xml Z. 721: 0x5108A vs. 0x5C048) und NDS-Ironmon-Tracker (enemyTrainerID vs. enemyBase:
--     0x4189E/0x4BE5C, 0x440AA/0x4F068) überein. DP widerspricht sich: Ironmon -0xA2FA, [PAB] -0xA30A ("TODO").
--   outcome ([PAB] battle.other.outcome_flags, nur Wert 1 = "Win" benutzt, Einzelquelle): Pt 0x54977, DP 0x5595F,
--     HGSS 0x571D3 ab [FOE_PTR] -> relativ zu Slot 1 wie unten.
M.DIAG = {
  foeTrainerId = { platinum = { -0xA5BE }, hgss = { -0xAFBE }, dp = { -0xA2FA, -0xA30A } },
  outcome = { platinum = 0x54977 - 0x58E3C, dp = 0x5595F - 0x59D88, hgss = 0x571D3 - 0x5C048 },
}

-- Adress-Layout je Spielgruppe (EN-Adressen; + LANG_OFFSET für andere Sprachen).
--   anchorPtr      statische Adresse, an der der dynamische Basiszeiger ("anchor") liegt
--   partyCount     anchor + x: u8 Anzahl Team-Pokémon (Party.currentCount)
--   partyData      anchor + x: erstes Team-Pokémon (6 x 236 Byte, verschlüsselt)
--   trainerId      anchor + x: u32 Trainer-ID (TID | SID << 16)
--   mapHeader      anchor + x: u16 aktuelle Map-Header-ID
--   foeAnchorOff   anchor + x: u32 Zeiger auf Kampfdaten ("foe_anchor"; nur im Kampf gültig)
--   foeCount/foeData  foe_anchor + x: u8 Anzahl Gegner-Pokémon / erstes Gegner-Pokémon (236 Byte, verschlüsselt)
--   battleIndicator   statische Adresse: u8, im Kampf 0x41 / 0x97 / 0xC0
-- Quellen: [PB] lua/methods/gen_iv.lua:8-50 (DP), lua/methods/pt.lua:8-37 (Platin), lua/methods/hgss.lua:8-41 (HGSS).
M.LAYOUT = {
  dp = {
    anchorPtr = 0x021C489C, partyCount = 0xE, partyData = 0x12, trainerId = -0x12, mapHeader = 0x11B2,
    foeAnchorOff = 0x226FE, foeCount = -0x2B74, foeData = -0x2B70, battleIndicator = 0x021A1B2A,
  },
  platinum = {
    anchorPtr = 0x021C0794, partyCount = 0xB0, partyData = 0xB4, trainerId = 0x8C, mapHeader = 0x1294,
    foeAnchorOff = 0x217A8, foeCount = -0x2D5C, foeData = -0x2D58, battleIndicator = 0x021D18F2,
  },
  hgss = {
    anchorPtr = 0x021D4158, partyCount = -0x23F44, partyData = -0x23F40, trainerId = -0x23F64, mapHeader = -0x22DA4,
    foeAnchorOff = 0x6930, foeCount = 0xC14, foeData = 0xC18, battleIndicator = 0x021E76D2,
  },
}

-- [PB] helpers.lua:53-55: Kampf läuft, wenn battle_indicator 0x41, 0x97 oder 0xC0 ist.
M.BATTLE_VALUES = { [0x41] = true, [0x97] = true, [0xC0] = true }

-- 236 Byte je Pokémon: 0x88 Box-Teil + 0x64 Party-Teil. [DEC] pokeplatinum include/struct_defs/pokemon.h:120-157,
-- [IM] GameInfo.lua ENCRYPTED_POKEMON_SIZE = 236, [PB] detect_game.lua:172.
M.MON_SIZE = 236
M.PARTY_MAX = 6
M.MAX_SPECIES = 493 -- [DEC] pokeheartgold include/constants/species.h:506-512 (494 = Ei, 495 = defektes Ei)

local RAM_LO, RAM_HI = 0x02000000, 0x02400000 -- 4 MB Hauptspeicher
local function validPtr(p) return p ~= nil and p >= RAM_LO and p < RAM_HI end

-- ---------------------------------------------------------------------------------------------------
-- Spielerkennung
-- ---------------------------------------------------------------------------------------------------
function M.readGameCode(mem)
  local s = ""
  for i = 0, 3 do
    local c = mem.read_u8(M.GAMECODE_ADDR + i)
    if c < 0x20 or c > 0x7E then return nil end
    s = s .. string.char(c)
  end
  return s
end

-- -> ctx {code, game (Präfix-Eintrag), layout (Tabelle), layoutId, edition, tracker, lang, offset} oder nil, Fehlertext
function M.detect(mem)
  local code = M.readGameCode(mem)
  if not code then return nil, "kein Game-Code lesbar" end
  local g = M.GAMES[code:sub(1, 3)]
  if not g then return nil, "kein Gen-4-Spiel: " .. code end
  local lang = M.LANGS[code:sub(4, 4)]
  local offs = M.LANG_OFFSET[g.edition]
  if not lang or offs[lang] == nil then return nil, "Sprache nicht belegt: " .. code end
  return {
    code = code, game = g, layoutId = g.layout, layout = M.LAYOUT[g.layout], edition = g.edition,
    tracker = g.tracker, name = g.name, lang = lang, offset = offs[lang],
  }
end

-- Dynamische Adressen auflösen (bei jedem Lesen neu – der Basiszeiger kann sich z. B. nach Soft-Reset ändern).
-- -> addrs {anchor, partyCount, partyData, trainerId, mapHeader, battleIndicator, foeAnchor?, foeCount?, foeData?} oder nil
-- ctx.anchorPtrAbs / ctx.anchorAdj (nur Diagnose-Script, Messung): Anker = u32 an anchorPtrAbs + anchorAdj statt
-- anchorPtr + Sprach-Offset; ohne ctx.offset gibt es dann keinen Kampf-Indikator.
function M.resolve(mem, ctx)
  local L = ctx.layout
  local ptrAddr = ctx.anchorPtrAbs or (ctx.offset and (L.anchorPtr + ctx.offset))
  if not ptrAddr then return nil end
  local anchor = mem.read_u32_le(ptrAddr)
  if ctx.anchorAdj and anchor ~= 0 then anchor = anchor + ctx.anchorAdj end
  if not validPtr(anchor) then return nil end
  local a = {
    anchor = anchor,
    partyCount = anchor + L.partyCount,
    partyData = anchor + L.partyData,
    trainerId = anchor + L.trainerId,
    mapHeader = anchor + L.mapHeader,
    battleIndicator = ctx.offset and (L.battleIndicator + ctx.offset) or nil,
  }
  local bx = M.BOX[ctx.layoutId]
  if bx and validPtr(a.partyData + bx.first) then a.boxData = a.partyData + bx.first end
  local fp = M.FOE_PTR[ctx.edition] and M.FOE_PTR[ctx.edition][ctx.lang]
  if fp then
    local base = mem.read_u32_le(fp)
    if validPtr(base) and validPtr(base + M.FOE_OFF[ctx.layoutId]) then
      a.foeDataAlt = base + M.FOE_OFF[ctx.layoutId]
      a.foeBase = base
      -- erstes Pokémon der Kampfkopie des eigenen Teams (Party BATTLER_PLAYER_1), eine Party davor (s. M.PARTY_STRIDE;
      -- Ironmon playerBattleBase/enemyBase zeigen ebenfalls je auf das erste Pokémon)
      a.playerBattleParty = a.foeDataAlt - M.PARTY_STRIDE[ctx.layoutId]
      if M.FOE2_OFF[ctx.layoutId] then a.foe2Data = a.foeDataAlt + M.FOE2_OFF[ctx.layoutId] end
    end
  end
  local fa = anchor + L.foeAnchorOff
  if validPtr(fa) then
    local foe = mem.read_u32_le(fa)
    if validPtr(foe) then
      a.foeAnchor = foe
      a.foeCount = foe + L.foeCount
      a.foeData = foe + L.foeData
    end
  end
  return a
end

-- ---------------------------------------------------------------------------------------------------
-- Pokémon-Struktur (236 Byte) entschlüsseln
-- ---------------------------------------------------------------------------------------------------
-- Blockreihenfolge: [DEC] pokeplatinum src/pokemon.c:4861-4920 (BoxPokemon_GetDataBlock):
--   idx = ((personality & 0x3E000) >> 13) (0..31; 24..31 wie 0..7), Eintrag = gespeicherte Position von A, B, C, D.
local BLOCK_POS = {
  [0] = {0,1,2,3}, {0,1,3,2}, {0,2,1,3}, {0,3,1,2}, {0,2,3,1}, {0,3,2,1},
  {1,0,2,3}, {1,0,3,2}, {2,0,1,3}, {3,0,1,2}, {2,0,3,1}, {3,0,2,1},
  {1,2,0,3}, {1,3,0,2}, {2,1,0,3}, {3,1,0,2}, {2,3,0,1}, {3,2,0,1},
  {1,2,3,0}, {1,3,2,0}, {2,1,3,0}, {3,1,2,0}, {2,3,1,0}, {3,2,1,0},
}
M.BLOCK_POS = BLOCK_POS

function M.shuffleIndex(pid) return floor(pid / 8192) % 32 % 24 end

-- words: Tabelle mit 118 u16-Werten (Index 0..117) = die 236 Byte wie im RAM.
-- -> mon oder nil, Grund.   mon = {pid, species, otId, tid, sid, level?, isEgg, checksum, heldItem, ball, metLevel}
-- Layout: [DEC] pokeplatinum include/struct_defs/pokemon.h
--   0x00 u32 personality, 0x04 u16 Flags (Bit0 partyDecrypted, Bit1 boxDecrypted, Bit2 checksumFailed), 0x06 u16 checksum,
--   0x08..0x87 Blöcke A-D (je 0x20), 0x88.. Party-Teil (0x8C u8 level).
--   Block A: 0x00 species, 0x02 heldItem, 0x04 u32 otID.  Block B: 0x10 u32 IV-Wort (Bit30 isEgg).
--   Block D: 0x1B pokeball, 0x1C metLevel(7 Bit).
-- Verschlüsselung: Blöcke mit seed = checksum, Party-Teil mit seed = personality ([DEC] src/pokemon.c:292-297, 317-330).
-- Prüfsumme: Summe der 64 entschlüsselten u16 der Blöcke ([DEC] src/pokemon.c:4827-4839).
function M.decodeWords(words, withParty)
  local pid = words[0] + words[1] * 65536
  local flags = words[2]
  local checksum = words[3]
  if pid == 0 and checksum == 0 then return nil, "leer" end
  local boxPlain = floor(flags / 2) % 2 == 1
  local partyPlain = flags % 2 == 1

  local blocks = {}
  local seed = checksum
  local sum = 0
  for i = 0, 63 do
    local w = words[4 + i]
    if not boxPlain then
      seed = lcrng(seed)
      w = bxor(w, floor(seed / 65536))
    end
    blocks[i] = w
    sum = (sum + w) % 65536
  end
  if sum ~= checksum then return nil, "Prüfsumme" end

  local pos = BLOCK_POS[M.shuffleIndex(pid)]
  local function blockWord(block, off) -- block 1..4 = A..D, off in Byte (gerade)
    return blocks[pos[block] * 16 + off / 2]
  end
  local function blockByte(block, off)
    local w = blockWord(block, off - off % 2)
    if off % 2 == 0 then return w % 256 end
    return floor(w / 256)
  end

  local mon = {}
  mon.pid = pid
  mon.checksum = checksum
  mon.species = blockWord(1, 0x00)
  mon.heldItem = blockWord(1, 0x02)
  mon.tid = blockWord(1, 0x04)
  mon.sid = blockWord(1, 0x06)
  mon.otId = mon.tid + mon.sid * 65536
  local ivWord = blockWord(2, 0x10) + blockWord(2, 0x12) * 65536
  mon.isEgg = floor(ivWord / 1073741824) % 2 == 1
  -- Ball: DP/Pt an 0x83 (Block D + 0x1B), HGSS zusätzlich an 0x86 (Block D + 0x1E, [PKHX] PK4.cs Z. 273);
  -- ist das HGSS-Feld gesetzt, gilt es (PKHeX Ball-Getter).
  local ballHGSS = blockByte(4, 0x1E)
  mon.ball = (ballHGSS ~= 0) and ballHGSS or blockByte(4, 0x1B)
  mon.metLevel = blockByte(4, 0x1C) % 128

  if withParty and words[68] ~= nil then
    local seed2 = pid
    local party = {}
    for i = 0, 49 do
      local w = words[68 + i]
      if not partyPlain then
        seed2 = lcrng(seed2)
        w = bxor(w, floor(seed2 / 65536))
      end
      party[i] = w
    end
    local lvl = party[2] % 256 -- 0x8C - 0x88 = 4 Byte = Wort 2, Low-Byte
    if lvl >= 1 and lvl <= 100 then mon.level = lvl end
    mon.hp = party[3]    -- 0x8E
    mon.maxHp = party[4] -- 0x90
  end
  if mon.species < 1 or mon.species > M.MAX_SPECIES + 2 then return nil, "Art" end
  return mon
end

function M.readWords(mem, addr, count)
  local words = {}
  for i = 0, count - 1 do words[i] = mem.read_u16_le(addr + i * 2) end
  return words
end

function M.readMon(mem, addr)
  return M.decodeWords(M.readWords(mem, addr, M.MON_SIZE / 2), true)
end

-- ---------------------------------------------------------------------------------------------------
-- Zustand lesen
-- ---------------------------------------------------------------------------------------------------
local MAPS -- lazy geladen
local function scriptDir()
  local info = debug and debug.getinfo and debug.getinfo(1, "S")
  local src = info and info.source or ""
  if src:sub(1, 1) == "@" then
    local p = src:sub(2):gsub("\\", "/")
    return p:match("^(.*/)") or ""
  end
  return ""
end
function M.maps()
  if MAPS == nil then
    local ok, t = pcall(dofile, scriptDir() .. "gen4_maps.lua")
    MAPS = ok and t or false
  end
  return MAPS or nil
end

-- -> {k, de, en, enc, db} oder nil
function M.mapInfo(ctx, mapId)
  local m = M.maps()
  local t = m and m[ctx.tracker]
  local e = t and t[mapId]
  if not e then return nil end
  return { k = e[1], de = e[2], en = e[3], enc = e[4], db = e[5] }
end

-- -> state {ok, mapId, map, trainerId, partyCount, party = {mon|false...}, inBattle, foeCount, foes}
function M.readState(mem, ctx)
  local a = M.resolve(mem, ctx)
  if not a then return { ok = false, why = "Basiszeiger" } end
  local st = { ok = true, addrs = a }
  st.mapId = mem.read_u16_le(a.mapHeader)
  st.map = M.mapInfo(ctx, st.mapId)
  st.trainerId = mem.read_u32_le(a.trainerId)
  st.partyCount = mem.read_u8(a.partyCount)
  if st.partyCount > M.PARTY_MAX then return { ok = false, why = "Teamgröße" } end
  st.party = {}
  for i = 1, st.partyCount do
    st.party[i] = M.readMon(mem, a.partyData + (i - 1) * M.MON_SIZE) or false
  end
  st.inBattle = a.battleIndicator ~= nil and M.BATTLE_VALUES[mem.read_u8(a.battleIndicator)] == true
  -- Gegner: zuerst der zweifach belegte Weg ([R96]/[PAB], Gegner-Slot 1), sonst die pokebot-Kette.
  -- Frische-Prüfung wie NDS-Ironmon-Tracker (BattleHandlerGen4.lua:93-101 _tryToFetchBattleData): Kampfdaten gelten erst,
  -- wenn die Kampfkopie des eigenen Teams (eine Party vor dem Gegner) mit derselben PID beginnt wie das Team.
  local alt
  if st.inBattle and a.foeDataAlt then
    local lead = st.party[1]
    local copyPid = mem.read_u32_le(a.playerBattleParty)
    st.battleCopyPid = copyPid
    if lead and copyPid ~= 0 and copyPid == lead.pid then
      alt = M.readMon(mem, a.foeDataAlt)
    else
      st.foeNotFresh = true
    end
  end
  if alt then
    st.foeCount = 1
    st.foes = { alt }
    st.foeSource = "r96"
    -- Doppel-Wildkampf (DP/Platin, mit Partner): zweites wildes Pokémon in Party ENEMY_2 (M.FOE2_OFF)
    if a.foe2Data then
      local m2 = M.readMon(mem, a.foe2Data)
      if m2 and m2.pid ~= alt.pid then
        st.foeCount = 2
        st.foes[2] = m2
        st.foe2 = m2
      end
    end
  elseif st.inBattle and a.foeCount then
    local n = mem.read_u8(a.foeCount)
    if n >= 1 and n <= M.PARTY_MAX then
      st.foeCount = n
      st.foes = {}
      for i = 1, n do st.foes[i] = M.readMon(mem, a.foeData + (i - 1) * M.MON_SIZE) or false end
      st.foeSource = "pb"
    end
  end
  return st
end

-- PC-Boxen (Lage: M.BOX). -> {[pid] = {box, slot, addr}} (nur belegte Plätze, PID ~= 0), oder nil ohne Box-Adresse.
-- Liest nur die PIDs (540 × u32); entschlüsselt wird erst bei einem Treffer (M.readBoxMon).
function M.readBoxPids(mem, ctx, a)
  if not (a and a.boxData) then return nil end
  local bx = M.BOX[ctx.layoutId]
  local out = {}
  for b = 0, M.BOX_COUNT - 1 do
    local base = a.boxData + b * bx.boxStride
    for s = 0, M.BOX_SLOTS - 1 do
      local addr = base + s * M.BOX_MON_SIZE
      local pid = mem.read_u32_le(addr)
      if pid ~= 0 then out[pid] = { box = b + 1, slot = s + 1, addr = addr } end
    end
  end
  return out
end

-- Box-Pokémon (136 Byte, ohne Party-Teil) -> mon oder nil, Grund
function M.readBoxMon(mem, addr)
  return M.decodeWords(M.readWords(mem, addr, M.BOX_MON_SIZE / 2), false)
end

-- Wild-Kampf: Das Spiel setzt bei JEDEM wilden Pokémon (Gras, Surfen, Angeln, Honigbaum, Skript-Legendäre,
-- Roamer) die OT-ID des Spielers; Trainer-Pokémon bekommen eine zufällige, nicht-shiny OT-ID.
-- [DEC] pokeplatinum src/overlay006/wild_encounters.c:1041 (OTID_SET, trainerID), :1413 (Roamer);
--       src/trainer_data.c:216-297 (OTID_NOT_SHINY); pokeheartgold src/field/encounter_check.c:817/848/873/1209,
--       src/trainer_data.c:334-419 (OT_ID_RANDOM_NO_SHINY).
-- Fang-Tutorial (Platin, Bidiza des Rivalen) nutzt OTID_NOT_SHINY (field_battle_data_transfer.c:169) -> kein Wild-Kampf.
-- DP (pokediamond, Overlay 6 noch Assembler): ov06_0223C854 ruft CreateMon(..., hasFixedPersonality=1, pid,
--   otIdType=1, fixedOtId=[params+0]) (arm9/overlays/06/asm/overlay_06.s:6726-6737; params = dieselben Feld-Parameter
--   wie Platins WildEncounters_FieldParams: +0xD Ei-Flag, +0xE Fähigkeit 0x38/0x1C = Charmebolzen/Synchro, Z. 6625-6630),
--   und ov06_0223D2DC schreibt PlayerProfile_GetTrainerID nach [params+0] (Z. 8033-8036). otIdType 1 = OT_ID_PRESET
--   (include/constants/pokemon.h:298) übernimmt fixedOtId unverändert (arm9/src/pokemon.c:275-282).
--   Trainer: arm9/src/trainer_data.c:304-343 (OT-Modus 2 = zufällig).
function M.isWildFoe(st, foe)
  return foe ~= nil and foe ~= false and st.trainerId ~= 0 and foe.otId == st.trainerId
end

-- ---------------------------------------------------------------------------------------------------
-- Speicher-Adapter
-- ---------------------------------------------------------------------------------------------------
-- Nimmt beide Namensschemata an, damit gen4 und gen5 (lua/gen5.lua, Branch feat/ds-autotrack-gen5) dasselbe
-- mem-Objekt benutzen können:  {u8, u16, u32}  (gen5)  oder  {read_u8, read_u16_le, read_u32_le}.
function M.wrapMemory(mem)
  if not mem then return nil end
  local r8 = mem.read_u8 or mem.u8
  local r16 = mem.read_u16_le or mem.u16
  local r32 = mem.read_u32_le or mem.u32
  if not (r8 and r16 and r32) then return nil end
  return { read_u8 = r8, read_u16_le = r16, read_u32_le = r32, u8 = r8, u16 = r16, u32 = r32 }
end

-- ---------------------------------------------------------------------------------------------------
-- Event-Automat – gleiche Schnittstelle wie lua/gen5.lua:
--   local t = gen4.newTracker(gen4.bizhawkMemory(), { log = print })
--   while true do for _, ev in ipairs(t:tick()) do sendToBridge(ev) end emu.frameadvance() end
-- t:tick() einmal pro Frame; ausgewertet wird alle opts.pollFrames Frames (Standard 15). t:step() = eine Auswertung.
-- opts.firstPerLocation (Standard true): pro routeKey zählt nur der erste Wild-Kampf je Sitzung (wie FRLG-/Gen-5-Script).
-- opts.repeats (Standard true): spätere Wild-Kämpfe auf einem schon gemeldeten Ort trotzdem senden, mit again = 1
--   (Dupes-Clause: war die erste Begegnung ein Dupe, zählt die nächste – das entscheidet der Tracker). false = still.
-- opts.catchWindowFrames (Standard 600) bzw. opts.catchWindow (in Auswertungen): so lange nach Kampfende auf das
--   gefangene Pokémon im Team warten.
-- opts.boxEvery (Standard 4): alle so viele Auswertungen außerhalb des Kampfes die PC-Boxen lesen (540 PIDs).
-- opts.log(text) optional.
--
-- Events (Tabelle, als JSON an die Bridge), Felder wie bei Gen 5:
--   type = "encounter" | "caught" | "static"
--   gen=4, game ("dp"|"platinum"|"hgss" = Tracker-Spiel-ID), edition, gameCode, lang,
--   species = dex = National-Dex (in Gen 4 = interner Index, 1..493), pid, level?,
--   zoneId = mapId = Map-Header-ID, location (en), locationDe, routeKey? (Feature 11),
--   double?, dex2?, level2? (Doppel-Wildkampf mit Partner, DP/Platin: zweiter wilder Gegner aus Party ENEMY_2)
--   inBox? (caught/static: Pokémon kam direkt in eine PC-Box, z. B. Fang bei vollem Team), box?, boxSlot?
--   again? = 1 (encounter/caught): weiterer Wild-Kampf auf einem in dieser Sitzung schon gemeldeten Ort
-- species ist hier NICHT der Gen-3-Index -> der Tracker darf nicht liveDexFromG3 anwenden (gen >= 4).
function M.newTracker(mem, opts)
  opts = opts or {}
  mem = M.wrapMemory(mem)
  local poll = opts.pollFrames or 15
  local T = {
    mem = mem,
    ctx = nil,
    frame = 0,
    firstPerLocation = opts.firstPerLocation ~= false and opts.firstPerRouteOnly ~= false,
    repeats = opts.repeats ~= false,
    catchWindow = opts.catchWindow or math.ceil((opts.catchWindowFrames or 600) / poll),
    log = opts.log or function() end,
    initialized = false,
    known = {},          -- PIDs, die schon im Team oder in einer Box waren (kein "static")
    boxEvery = opts.boxEvery or 4,
    boxBad = {},
    steps = 0,
    afterBattle = 0,     -- Auswertungen seit dem letzten Kampfende, bei dem nichts Wildes gefangen werden konnte
    reported = {},       -- routeKey/mapId -> true
    battle = nil,        -- {stale, foes, wild, tries, reported}
    lastFoePid = nil,    -- PID des Gegners im vorigen Kampf (alte Kampfdaten bleiben im RAM stehen)
    post = nil,          -- {pids, left, mapId, map}
  }

  local function base(kind, where, mon)
    local ctx = T.ctx
    local e = {
      type = kind, gen = 4, game = ctx.tracker, edition = ctx.edition, gameCode = ctx.code, lang = ctx.lang,
      species = mon.species, dex = mon.species, pid = mon.pid, level = mon.level,
      zoneId = where.mapId, mapId = where.mapId,
    }
    if where.map then
      e.routeKey = where.map.k
      e.location = where.map.en
      e.locationDe = where.map.de or where.map.en
    else
      e.location = "Map " .. tostring(where.mapId)
      e.locationDe = e.location
    end
    return e
  end

  local function partyPids(st)
    local s = {}
    for i = 1, st.partyCount do local m = st.party[i]; if m then s[m.pid] = m end end
    return s
  end

  function T:tick()
    self.frame = self.frame + 1
    if (self.frame - 1) % poll ~= 0 then return {} end
    return (self:step())
  end

  -- Box-Fänge / neue Box-Pokémon. Liefert nichts, wenn die Box-Adresse fehlt.
  local function checkBoxes(self, st, events)
    local boxes = M.readBoxPids(self.mem, self.ctx, st.addrs)
    if not boxes then return end
    local p = self.post
    local newOnes = {}
    for pid, where in pairs(boxes) do
      if not self.known[pid] and not self.boxBad[pid] then
        local m = M.readBoxMon(self.mem, where.addr)
        if not m then self.boxBad[pid] = true end -- Prüfsumme falsch: nicht jedes Mal neu entschlüsseln
        if m then -- nur gültige Prüfsumme + Art zählen
          self.known[pid] = true
          local foe = p and p.pids[pid]
          if foe then
            p.pids[pid] = nil
            if m.species ~= foe.species then
              self.log(string.format("[gen4] Box: PID des Gegners, aber Art #%d statt #%d – ignoriert", m.species, foe.species))
            elseif p.silent then
              self.log(string.format("[gen4] Fang #%d in Box %d erkannt, aber der Ort war schon gemeldet – kein 'caught'", m.species, where.box))
            else
              local ev = base("caught", p, m)
              ev.level = foe.level
              if p.again then ev.again = 1 end
              ev.inBox, ev.box, ev.boxSlot = true, where.box, where.slot
              events[#events + 1] = ev
              self.log(string.format("[gen4] Fang #%d direkt in Box %d (Team voll)", m.species, where.box))
            end
          else
            newOnes[#newOnes + 1] = { m = m, where = where }
          end
        end
      end
    end
    if #newOnes == 1 and not p and self.afterBattle <= 0 and not newOnes[1].m.isEgg then
      -- Geschenk bei vollem Team landet in der Box (z. B. Fossil, Ei-Geschenk ausgenommen)
      local n = newOnes[1]
      local ev = base("static", st, n.m)
      ev.inBox, ev.box, ev.boxSlot = true, n.where.box, n.where.slot
      events[#events + 1] = ev
      self.log(string.format("[gen4] Neues Pokémon #%d direkt in Box %d (ohne Kampf)", n.m.species, n.where.box))
    elseif #newOnes > 0 then
      self.log(string.format("[gen4] %d neue Box-Pokémon ohne Wild-Fang (Spielstand geladen / Park der Freunde / nach Kampf) – nicht gemeldet", #newOnes))
    end
  end

  function T:step()
    local events = {}
    if not self.ctx then
      local ctx, why = M.detect(self.mem)
      if not ctx then
        if why ~= self.lastWhy then self.log("[gen4] " .. tostring(why)); self.lastWhy = why end
        return events
      end
      self.ctx = ctx
      self.log(string.format("[gen4] %s erkannt (%s, %s)", ctx.code, ctx.name, ctx.lang))
    end
    local ctx = self.ctx
    local st = M.readState(self.mem, ctx)
    if not st.ok then return events, st end
    -- Unbekannte Map-ID (z. B. Titelbildschirm) = noch kein Spielstand geladen
    if M.maps() and not st.map then return events, st end

    if not self.initialized then
      for pid in pairs(partyPids(st)) do self.known[pid] = true end
      for pid in pairs(M.readBoxPids(self.mem, ctx, st.addrs) or {}) do self.known[pid] = true end
      self.initialized = true
      if st.inBattle then self.battle = { stale = true } end -- Kampf lief schon beim Laden: ignorieren
      return events, st
    end

    -- Kampf beginnt / läuft
    if st.inBattle then
      if not self.battle then self.battle = { tries = 0 }; self.post = nil end
      local b = self.battle
      -- zweiter wilder Gegner erst nach dem ersten lesbar: nachtragen (für die Fang-Erkennung)
      if b.foes and #b.foes == 1 and st.foe2 and st.foes[1] and st.foes[1].pid == b.foes[1].pid then
        b.foes[2] = st.foe2
      end
      if not b.stale and not b.foes then
        b.tries = b.tries + 1
        local f1 = st.foes and st.foes[1]
        if f1 and f1.pid == self.lastFoePid then f1 = nil end -- noch alte Daten des vorigen Kampfes
        if f1 then
          self.lastFoePid = f1.pid
          b.foes = st.foes
          b.wild = M.isWildFoe(st, f1)
          b.mapId = st.mapId
          b.map = st.map
          if not b.wild then
            self.log("[gen4] Trainerkampf (Gegner-OT ≠ Spieler-ID) – kein Encounter")
          elseif not f1.isEgg then
            local key = (st.map and st.map.k) or ("map-" .. st.mapId)
            local again = self.firstPerLocation and self.reported[key] or false
            if not again or self.repeats then
              self.reported[key] = true
              b.reported = true
              b.again = again
              local ev = base("encounter", st, f1)
              if again then ev.again = 1 end
              -- Doppel-Wildkampf mit Partner (DP/Pt): das zweite wilde Pokémon liegt in der eigenen Party ENEMY_2
              -- (M.FOE2_OFF). Gemeldet nur, wenn es ebenfalls die Spieler-OT trägt (= wild, siehe M.isWildFoe).
              local f2 = st.foe2
              if f2 and M.isWildFoe(st, f2) and not f2.isEgg then
                ev.double = true
                ev.dex2 = f2.species
                ev.level2 = f2.level
                self.log(string.format("[gen4] Doppel-Wildkampf: zweites Pokémon #%d Lv.%s", f2.species, tostring(f2.level)))
              end
              events[#events + 1] = ev
              self.log(string.format("[gen4] WILD #%d Lv.%s auf %s (Map %d)%s", f1.species, tostring(f1.level), key, st.mapId,
                again and " – weiterer Kampf (again)" or ""))
            else
              self.log("[gen4] Wild-Kampf auf " .. key .. " – Ort schon gemeldet")
            end
          end
        elseif b.tries > 60 then
          b.stale = true -- Gegnerdaten nie lesbar geworden
          self.log("[gen4] Gegnerdaten nicht lesbar – Kampf ignoriert")
        end
      end
      return events, st
    end

    -- Kampf zu Ende -> Fang prüfen (Team-PIDs gegen Gegner-PIDs)
    if self.battle then
      local b = self.battle
      self.battle = nil
      if not b.stale and b.wild and b.foes then
        local pids = {}
        for i = 1, #b.foes do local f = b.foes[i]; if f then pids[f.pid] = f end end
        -- silent: Encounter nicht gemeldet (Ort schon gemeldet) -> Fang erkennen (kein falsches "static"), aber kein "caught"
        self.post = { pids = pids, left = self.catchWindow, mapId = b.mapId, map = b.map, silent = not b.reported, again = b.again }
      else
        self.afterBattle = self.catchWindow -- z. B. Park der Freunde: Fänge landen in der Box, sind aber kein Wild-Fang
      end
    end
    self.steps = self.steps + 1

    local cur = partyPids(st)
    if self.post then
      local p = self.post
      for pid, m in pairs(cur) do
        if p.pids[pid] and not self.known[pid] then
          self.known[pid] = true
          if p.silent then
            self.log(string.format("[gen4] Fang #%d erkannt, aber der Ort war schon gemeldet – kein 'caught'", m.species))
          else
            local ev = base("caught", p, m)
            if p.again then ev.again = 1 end
            events[#events + 1] = ev
          end
          p.pids[pid] = nil
        end
      end
      -- Team voll -> Fang geht direkt in die Box ([DEC] pokeplatinum src/battle/battle_script.c:10748
      -- PCBoxes_TryStoreBoxMonInBox auf die Boxen des Spielstands)
      if next(p.pids) ~= nil and st.partyCount >= M.PARTY_MAX then checkBoxes(self, st, events) end
      p.left = p.left - 1
      if p.left <= 0 or next(p.pids) == nil then
        -- Wartezeit um, Gegner nicht gefunden: ein später auftauchendes Box-Pokémon nicht als Geschenk melden
        if next(p.pids) ~= nil then self.afterBattle = self.catchWindow end
        self.post = nil
      end
    elseif self.steps % self.boxEvery == 0 then
      checkBoxes(self, st, events)
    end
    if self.afterBattle > 0 then self.afterBattle = self.afterBattle - 1 end

    -- Neues Team-Mitglied ohne Kampf = Geschenk/Starter/Tausch/Fossil (oder aus der Box geholt!)
    local fresh = {}
    for pid, m in pairs(cur) do
      if not self.known[pid] and not (self.post and self.post.pids[pid]) then fresh[#fresh + 1] = m end
    end
    if #fresh == 1 and not self.post then
      local m = fresh[1]
      self.known[m.pid] = true
      if not m.isEgg then events[#events + 1] = base("static", st, m) end
    elseif #fresh > 1 then
      -- mehrere auf einmal (Spielstand neu geladen, Tausch-Menü …): neuer Ausgangsstand, nichts melden
      for _, m in ipairs(fresh) do self.known[m.pid] = true end
      self.log("[gen4] " .. #fresh .. " neue Team-Mitglieder auf einmal – als Ausgangsstand übernommen")
    end
    return events, st
  end

  return T
end

-- ---------------------------------------------------------------------------------------------------
-- Adapter BizHawk (melonDS-Core): Domäne "Main RAM" (4 MB ab 0x02000000), wie NDS-Ironmon-Tracker
-- GameConfigurator.lua:153-154 und lua/gen5.lua. Liefert beide Namensschemata (u8/u16/u32 und read_*).
-- ---------------------------------------------------------------------------------------------------
function M.bizhawkMemory()
  if not memory then return nil end
  local D = "Main RAM"
  local function off(a) return a - RAM_LO end
  local function ok(a, n) local o = off(a); return o >= 0 and o + n <= 0x400000 end
  return M.wrapMemory({
    u8 = function(a) if not ok(a, 1) then return 0 end return memory.read_u8(off(a), D) end,
    u16 = function(a) if not ok(a, 2) then return 0 end return memory.read_u16_le(off(a), D) end,
    u32 = function(a) if not ok(a, 4) then return 0 end return memory.read_u32_le(off(a), D) end,
  })
end

return M
