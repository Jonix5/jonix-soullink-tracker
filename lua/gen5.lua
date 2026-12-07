-- gen5.lua – Adress-Modul Generation 5 (Pokémon Schwarz/Weiß, Schwarz 2/Weiß 2) für das DS-Auto-Tracking
-- des Jonix Soullink Trackers.
--
-- Liefert NUR Daten + Lese-Logik (kein Netzwerk). Das Grundgerüst (BizHawk-Script, Bridge-Versand) lädt das Modul mit
--     local gen5 = dofile("lua/gen5.lua")
--     local t = gen5.newTracker(gen5.bizhawkMemory(), { log = print })
--     while true do for _, ev in ipairs(t:tick()) do sendToBridge(ev) end emu.frameadvance() end
--
-- Grundsatz: NICHTS geraten. Jede Adresse steht mit Quelle (Repo + Commit + Datei/Zeile) dabei. Für Editionen/Sprachen
-- ohne belegte Adressen liefert detect() nil + Grund, und der Tracker bleibt stumm (siehe allowUnverifiedLanguage).
--
-- Lua 5.3+/5.4 (native Bit-Operatoren). BizHawk ab 2.9 bringt Lua 5.4 mit.
--
-- Quellen (abgerufen 2026-09-28):
--   [IRON] NDS-Ironmon-Tracker, github.com/Brian0255/NDS-Ironmon-Tracker @ 05a0be0d8e21ea1e976c11646582a782bda2edde
--          ironmon_tracker/constants/MemoryAddresses.lua  (Adressen, Zeilen 20-22, 176-310)
--          ironmon_tracker/constants/GameInfo.lua          (Game-Code-Schlüssel, Zeilen 3-13; 220-Byte-Struktur, Z. 105)
--          ironmon_tracker/GameConfigurator.lua            (Game-Code lesen Z. 153-155, Zeiger S2W2 Z. 186-192, 213-216)
--          ironmon_tracker/BattleHandlerBase.lua           (Kampfstatus 0x2100/0x2101 Z. 5-9, 375-390; Trainer-ID 0 = wild Z. 151-156, 316)
--          ironmon_tracker/BattleHandlerGen5.lua           (Daten bereit Z. 111-118, Doppel/Dreifach-Flag Z. 15-20, 121-123)
--          ironmon_tracker/PokemonDataReader.lua           (PK5-Entschlüsselung Z. 16-41, 90-92, 278-295)
--          ironmon_tracker/Program.lua                     (Zone: erst child-, dann parentMapHeader, Z. 590-599)
--   [PAB]  PokeAByte mappers, github.com/PokeAByte/mappers @ 1fcb6113a1d886439d45e7edd462f42570de809f
--          STANDARD/gen5/pokemon_black.js/.xml, pokemon_white.js, pokemon_black_2.js/.xml, pokemon_white_2.js/.xml
--          (unabhängige Gegenprobe der Party-/Gegner-/Trainer-Adressen, s. Doku)
--   [PKHX] PKHeX, github.com/kwsch/PKHeX @ 09e7f18fbb33635e35cf9ffcbfd3322403780f8e
--          PKHeX.Core/PKM/Util/PokeCrypto.cs (Decrypt45, BlockPosition, CryptArray), PKHeX.Core/PKM/PK5.cs (Feld-Offsets)
--   [UPR]  Universal Pokemon Randomizer ZX, github.com/Ajarmar/universal-pokemon-randomizer-zx (master)
--          src/com/dabomstew/pkrandom/config/gen5_offsets.ini (Game-Codes aller Sprachen)
--   [ENTR] entralinked, github.com/kuroppoi/entralinked (master) src/main/java/entralinked/GameVersion.java Z. 12-46
--   [PB]   pokebot-nds, github.com/wyanido/pokebot-nds @ d73aee2
--          lua/detect_game.lua Z. 66-110 (Sprach-Offsets Gen 5), lua/methods/gen_v.lua Z. 7-60 (BW-Adressen EN),
--          lua/methods/b2w2.lua Z. 7-60 (S2W2-Adressen EN), lua/helpers.lua Z. 50-58 (Kampf-Indikator 0x41/0x97/0xC0)
--   [R96]  Real96/PokeLua @ b76caf6  "Gen 5/BizHawk/BW_RNG_BizHawk.lua" Z. 428-445 (DE), Z. 520-535 (EN),
--          "Gen 5/BizHawk/B2W2_RNG_BizHawk.lua" Z. 384-399 (DE), Z. 464-479 (EN); Box-Formel BW Z. 1240, B2W2 Z. 982
--   [OBS]  agent0816/PokemonGen1to7OBSTracker @ 95d97526c783a59d8b606d08b2398e742b502c9e
--          backend/data/pointer_gen5.yml ("Pointer auf deutschen ROMs getestet"): Schwarz DE Z. 20-27, Schwarz 2 DE
--          Z. 52-59 (box_pointer, battleopponentpointer, battleopponentidpointer: 0 = wild); benutzt in
--          backend/classes/bizhawk.py Z. 900-958 (_read_encounter_data). Die Weiß-/Weiß-2-Einträge (Z. 36-46, 68-78) sind
--          widersprüchlich (Weiß = englische Adressen, W2 battlepointer im Team-Bereich) und werden NICHT benutzt.
--   [PKHX] zusätzlich: PKHeX.Core/Saves/SAV5.cs Z. 51-52, 79-80 (Box 0x400, Box = 30 x 136 Byte + 0x10, Team 0x18E00 + 8),
--          Saves/Access/SaveBlockAccessor5BW.cs Z. 14-40, 68 und SaveBlockAccessor5B2W2.cs Z. 38-41, 68 (Pokédex 0x21600
--          bzw. 0x21400), Saves/Substructures/PokeDex/Zukan5.cs Z. 89 (Gefangen-Bits ab +0x08, Bit = Art - 1)

local M = {}
M.VERSION = "1.2.0"
M.GEN = 5

-- ============================================================================================================
-- Game-Codes (NDS-Header, 4 ASCII-Zeichen). Quelle [UPR] + [ENTR]. Letztes Zeichen = Region/Sprache:
-- O = USA/englisch (auch EU-englisch), D = deutsch, F = französisch, I = italienisch, S = spanisch, J = japanisch, K = koreanisch.
-- profile = Schlüssel in M.PROFILES, nil = für diese Sprache sind KEINE RAM-Adressen belegt.
-- Belegt: Englisch (O) und Deutsch (D, siehe *_DE-Profile unten). FR/IT/ES/JA/KO: offen.
-- ============================================================================================================
local function codes(prefix, game, edition, enProfile, deProfile)
  local t = {}
  local langs = { O = "en", D = "de", F = "fr", I = "it", S = "es", J = "ja", K = "ko" }
  local byLang = { O = enProfile, D = deProfile }
  for suffix, lang in pairs(langs) do
    t[prefix .. suffix] = { game = game, edition = edition, lang = lang, profile = byLang[suffix],
      sameEditionProfile = enProfile }
  end
  return t
end
M.GAME_CODES = {}
for _, part in ipairs({
  codes("IRB", "bw", "black", "BLACK_EN", "BLACK_DE"),
  codes("IRA", "bw", "white", "WHITE_EN", "WHITE_DE"),
  codes("IRE", "b2w2", "black2", "BLACK2_EN", "BLACK2_DE"),
  codes("IRD", "b2w2", "white2", "WHITE2_EN", "WHITE2_DE"),
}) do
  for k, v in pairs(part) do M.GAME_CODES[k] = v end
end

-- Game-Code liegt im RAM-Abbild des Cartridge-Headers: Main RAM 0x3FFE00 + 0x0C ([IRON] MemoryAddresses.lua Z. 21,
-- GameConfigurator.lua Z. 155), als absolute ARM9-Adresse 0x023FFE0C.
M.HEADER_GAME_CODE = 0x023FFE0C

-- ============================================================================================================
-- Adressprofile. Alle Adressen ABSOLUT (ARM9-Bus, Main RAM beginnt bei 0x02000000). [IRON] gibt sie als Offsets in
-- die BizHawk-Domain "Main RAM" an (z. B. 0x2349B4) -> hier + 0x02000000.
--   partyCount        u8   Anzahl Team-Pokémon                        [IRON] totalMonsParty
--   party             6 x 220 Byte PK5 (verschlüsselt)                 [IRON] playerBase
--   playerBattleParty Kampfkopie des eigenen Teams (Bereitschaftsprobe) [IRON] playerBattleBase
--   enemyParty        Gegner-Team im Kampf, 220-Byte-PK5               [IRON] enemyBase
--   enemyTrainerId    u16, 0 = Wildkampf                               [IRON] enemyTrainerID
--   battleStatus      u16, 0x2100/0x2101 = im Kampf                    [IRON] battleStatus
--   zoneChild/Parent  u16 Zonen-ID (Map-Header-Index)                  [IRON] childMapHeader/parentMapHeader
--   doubleTripleFlag  u8 0 einzeln, 1 doppel, 2/3 dreifach/rotation    [IRON] doubleTripleFlag
-- ============================================================================================================
local BW_BLACK = { -- [IRON] MemoryAddresses.lua Z. 176-207 (Schlüssel BLACK = 0x4F425249 = "IRBO")
  partyCount        = 0x022349B0, -- Z. 195
  party             = 0x022349B4, -- Z. 180
  playerBattleParty = 0x0226A794, -- Z. 181
  enemyTrainerId    = 0x022697BE, -- Z. 182
  -- Gegner-Team: [IRON] Z. 183 nennt 0x0226B254; drei unabhängige Quellen nehmen 0x0226ACF4 ([PB] gen_v.lua Z. 45
  -- "current_foe", [R96] BW_RNG_BizHawk.lua Z. 533 enemyAddr, [PAB] pokemon_black.xml Z. 888) -> 0x0226ACF4.
  enemyParty        = 0x0226ACF4,
  battleStatus      = 0x021D0798, -- Z. 186
  zoneChild         = 0x022592B2, -- Z. 178
  zoneParent        = 0x022592B4, -- Z. 179
  doubleTripleFlag  = 0x022A62F8, -- Z. 204
  -- Spielstand-Kopie im RAM (siehe M.SAVE unten): Basis = party - 0x18E08 = 0x0221BBAC
  box               = 0x0221BFAC, -- [R96] BW Z. 523 boxAddr; = Basis + 0x400 ([PKHX] SAV5.cs Z. 51)
  dexCaught         = 0x0223D1B4, -- [PB] gen_v.lua Z. 186 dex "caught"; = Basis + 0x21600 + 0x08 ([PKHX] Zukan5)
}
-- Weiß = Schwarz + 0x20 für jede Adresse ([IRON] MemoryAddresses.lua Z. 209-240; [PAB] pokemon_white.js Z. 130
-- white_version_offset = 0x20).
local function shifted(t, d) local r = {} for k, v in pairs(t) do r[k] = v + d end return r end

M.PROFILES = {
  BLACK_EN = { id = "BLACK_EN", game = "bw", mode = "fixed", addr = BW_BLACK },
  WHITE_EN = { id = "WHITE_EN", game = "bw", mode = "fixed", addr = shifted(BW_BLACK, 0x20) },
  -- S2/W2: Zeiger an 0x02000024 (Main RAM 0x24, [IRON] MAIN_POINTER Z. 243/278), Ziel & 0xFFFFFF = Main-RAM-Offset
  -- ([IRON] GameConfigurator.lua Z. 186-192). Offsets identisch für S2 und W2 ([IRON] Z. 244-271 und 279-306).
  BLACK2_EN = { id = "BLACK2_EN", game = "b2w2", mode = "pointer", pointer = 0x02000024,
    offsets = {
      partyCount        = 0x19724, -- Z. 260
      party             = 0x19728, -- Z. 248
      playerBattleParty = 0x53610, -- Z. 249
      enemyTrainerId    = 0x5262E, -- Z. 247
      enemyParty        = 0x53B70, -- Z. 250
      zoneParent        = 0x41B44, -- Z. 245
      zoneChild         = 0x41B5C, -- Z. 246
      doubleTripleFlag  = 0x900A0, -- Z. 269
      box               = 0x00D20, -- Basis = party - 0x18E08 = Zeiger + 0x920; + 0x400 (s. M.SAVE)
      dexCaught         = 0x21D28, -- Zeiger + 0x920 + 0x21400 + 0x08 (s. M.SAVE)
    },
    fixed = { battleStatus = 0x021B5138 } }, -- Z. 273
  WHITE2_EN = { id = "WHITE2_EN", game = "b2w2", mode = "pointer", pointer = 0x02000024,
    offsets = {
      partyCount        = 0x19724, -- Z. 295
      party             = 0x19728, -- Z. 283
      playerBattleParty = 0x53610, -- Z. 284
      enemyTrainerId    = 0x5262E, -- Z. 282
      enemyParty        = 0x53B70, -- Z. 285
      zoneParent        = 0x41B44, -- Z. 280
      zoneChild         = 0x41B5C, -- Z. 281
      doubleTripleFlag  = 0x900A0, -- Z. 304
      box               = 0x00D20,
      dexCaught         = 0x21D28,
    },
    fixed = { battleStatus = 0x021B5178 } }, -- Z. 308
}

-- ------------------------------------------------------------------------------------------------------------
-- Deutsche ROMs (IRBD, IRAD, IRED, IRDD). Zwei Quellen stimmen überein: [PB] detect_game.lua Z. 66-110 verschiebt ALLE
-- pokebot-Adressen um DE = -0xC0 (Schwarz, Schwarz 2) bzw. -0xA0 (Weiß, Weiß 2; EN-Weiß = +0x20, EN-Weiß 2 = +0x40),
-- [R96] nennt die DE-Adressen direkt (Weiß = Schwarz + 0x20). Weiterhin NICHT belegt für DE: battleStatus,
-- doubleTripleFlag und die Kampfkopie des eigenen Teams ([IRON] kennt nur Englisch). Deshalb im DE-Modus ("indicator"):
--   * Kampf läuft: [PB] battle_indicator (u8 0x41/0x97/0xC0, helpers.lua Z. 53-55) + DE-Offset
--   * Daten bereit: Gegner-Anzahl (u8, 4 Byte vor dem ersten Gegner; [PB] foe_count, [PAB] team_count = Gegner - 4)
--     >= 1 und Gegner-Mon mit gültiger Prüfsumme, dessen PID nicht die des vorigen Kampfes ist
--   * Wild oder Trainer: enemyTrainerId (u16, 0 = wild wie [IRON] BattleHandlerBase.lua Z. 151-156). DE-Adresse
--     dreifach belegt, siehe Kommentare unten ([OBS] DE getestet, [R96]-Gegner - Strukturabstand [PAB]/[IRON], [PB] -0xC0).
--     Wert 1..TRAINER_MAX -> Trainer; 0 -> wild; alles andere (Müll, Adresse passt nicht) -> unsicher -> Rückfrage
--     (unsureWild = 1 / confirm = 1, Ort wird nicht gesperrt) wie bisher.
--   * Doppel-Wildkampf: Gegner-Anzahl = 2 bei Trainer-ID 0 ([PB] helpers.lua Z. 66-86 liest foe_count Gegner
--     hintereinander; [PAB] pokemon_black.xml Z. 870-873 <wild> mit zwei Plätzen) - doubleTripleFlag wird nicht gebraucht.
local BW_BLACK_DE = {
  partyCount      = 0x022348F0, -- [R96] BW Z. 434; [PB] 0x022349B0 - 0xC0
  party           = 0x022348F4, -- [R96] BW Z. 435; [PB] 0x022349B4 - 0xC0
  trainerIds      = 0x02234F00, -- [R96] BW Z. 436; [PB] trainer_id 0x02234FC0 - 0xC0 (nur Diagnose)
  zoneChild       = 0x0224F84C, -- [R96] BW Z. 438 playerMapIndexAddr; [PB] map_header 0x0224F90C - 0xC0
  zoneParent      = 0x0224F84C, --   (eine Adresse; Zonen-Index wie [PB] data/maps/gen_v.lua, 317 = Route 1)
  enemyCount      = 0x0226AC30, -- [PB] foe_count 0x0226ACF0 - 0xC0
  enemyParty      = 0x0226AC34, -- [R96] BW Z. 443 enemyAddr; [PB] current_foe 0x0226ACF4 - 0xC0
  battleIndicator = 0x0226AC26, -- [PB] battle_indicator 0x0226ACE6 - 0xC0
  -- Trainer-ID: [OBS] pointer_gen5.yml Z. 27 (Schwarz DE) 0x022696FE; = [R96] enemyAddr DE 0x0226AC34 - 0x1536
  -- (Abstand EN Gegner 0x0226ACF4 [PB]/[R96]/[PAB] - Trainer-ID 0x022697BE [IRON] Z. 182 = [PAB] xml Z. 886);
  -- = [PB] DE-Verschiebung -0xC0 (alle [R96]-DE-Adressen 0x2269780..0x226ACF4 liegen ebenfalls genau -0xC0 neben EN).
  enemyTrainerId  = 0x022696FE,
  box             = 0x0221BEEC, -- [R96] BW Z. 433 boxAddr = [OBS] Z. 22 box_pointer; = Basis 0x0221BAEC + 0x400
  dexCaught       = 0x0223D0F4, -- [PB] dex caught 0x0223D1B4 - 0xC0 (gen_v.lua Z. 186 + detect_game.lua Z. 73)
}
-- Schwarz 2 / Weiß 2 DE: Team zweifach belegt ([R96] B2W2 Z. 390-391 = [PB] b2w2.lua party 0x0221E3EC - 0xC0).
-- Gegner: zwei Kampf-Blöcke (Abstand 0x560, [PAB] pokemon_white_2.js "0x2257DA0 + 0x560 * n + 0x14"): [R96] Z. 397
-- 0x02258774 = [OBS] Z. 58 battleopponentpointer = [IRON]-Block (Zeiger + 0x53B70) - 0xC0 -> enemyParty (dreifach belegt);
-- [PB] current_foe 0x02258D94 - 0xC0 = 0x02258CD4 (nächster Block) -> enemyPartyAlt. Kein Widerspruch, zwei Blöcke;
-- gelesen wird zuerst enemyParty, gezählt wird mit der Anzahl 4 Byte davor ([PAB] team_count).
local B2W2_BLACK_DE = {
  partyCount      = 0x0221E328, -- [R96] B2W2 Z. 390; [PB] 0x0221E3E8 - 0xC0
  party           = 0x0221E32C, -- [R96] B2W2 Z. 391; [PB] 0x0221E3EC - 0xC0
  trainerIds      = 0x0221E938, -- [R96] B2W2 Z. 392; [PB] 0x0221E9F8 - 0xC0
  zoneChild       = 0x0223B384, -- [PB] b2w2.lua map_header 0x0223B444 - 0xC0
  zoneParent      = 0x0223B384,
  enemyCount      = 0x02258770, -- 4 Byte vor enemyParty ([PAB] pokemon_white_2.xml Z. 1058 team_count)
  enemyParty      = 0x02258774, -- [R96] B2W2 Z. 397 enemyAddr = [OBS] Z. 58
  enemyCountAlt   = 0x02258CD0, -- [PB] foe_count 0x02258D90 - 0xC0
  enemyPartyAlt   = 0x02258CD4, -- [PB] current_foe 0x02258D94 - 0xC0
  battleIndicator = 0x02258CC6, -- [PB] battle_indicator 0x02258D86 - 0xC0
  -- Trainer-ID: [OBS] Z. 59 (Schwarz 2 DE) 0x02257232 = enemyParty - 0x1542 ([PAB] pokemon_white_2.xml Z. 1054/1058:
  -- team_count = trainer + 0x1536 + 8, Gegner 4 Byte dahinter) = EN S2 0x022572F2 ([PAB] W2 0x2257332 - 0x40) - 0xC0 [PB].
  enemyTrainerId  = 0x02257232,
  box             = 0x02205924, -- [R96] B2W2 Z. 389 boxAddr = [OBS] Z. 54 box_pointer; = Basis 0x02205524 + 0x400
  dexCaught       = 0x0222692C, -- Basis 0x02205524 + 0x21400 + 0x08 ([PKHX]); abgeleitet, zur Laufzeit geprüft (M.SAVE)
}
M.PROFILES.BLACK_DE  = { id = "BLACK_DE",  game = "bw",   mode = "fixed", indicator = true, addr = BW_BLACK_DE }
-- Weiß DE = Schwarz DE + 0x20 ([R96] getGameAddrOffset("White", 0x20); [PB] -0xA0 statt -0xC0)
M.PROFILES.WHITE_DE  = { id = "WHITE_DE",  game = "bw",   mode = "fixed", indicator = true, addr = shifted(BW_BLACK_DE, 0x20) }
M.PROFILES.BLACK2_DE = { id = "BLACK2_DE", game = "b2w2", mode = "fixed", indicator = true, addr = B2W2_BLACK_DE }
-- Weiß 2 DE = Schwarz 2 DE + 0x20 ([R96] B2W2 getGameAddrOffset(0x20) für DE; [PB] W2 -0xA0 statt B2 -0xC0)
M.PROFILES.WHITE2_DE = { id = "WHITE2_DE", game = "b2w2", mode = "fixed", indicator = true, addr = shifted(B2W2_BLACK_DE, 0x20) }

-- [PB] helpers.lua Z. 53-55: Kampf läuft, wenn battle_indicator 0x41, 0x97 oder 0xC0 ist.
M.BATTLE_INDICATOR = { [0x41] = true, [0x97] = true, [0xC0] = true }

-- Höchste Trainer-ID je Spiel ([PAB] Referenzliste <trainers>: pokemon_black.xml Z. 1508-2125 Schlüssel 0-615,
-- pokemon_black_2.xml Z. 1716-2531 Schlüssel 0-813). Größere Werte an der Trainer-ID-Adresse = unplausibel -> Rückfrage.
M.TRAINER_MAX = { bw = 615, b2w2 = 813 }

-- ------------------------------------------------------------------------------------------------------------
-- Spielstand-Kopie im RAM. Gen 5 hält den Spielstand am Stück im RAM, mit denselben Abständen wie in der Sicherung
-- ([PKHX] SAV5.cs Z. 51-52, 79-80; SaveBlockAccessor5BW.cs / 5B2W2.cs). Basis = Team - 0x18E08 (Team-Block 0x18E00,
-- Mons ab +8, Anzahl bei +4 = party - 4 wie [IRON]/[PB]). Das Modell stimmt an VIER unabhängig belegten Stellen:
--   Team            Basis + 0x18E08                   (alle Quellen)
--   Trainer-ID      Basis + 0x19400 + 0x14            ([PKHX] PlayerData5.cs Z. 21) = [PB] trainer_id / [R96] trainerIDsAddr
--   Box 1, Platz 1  Basis + 0x400                     = [R96] boxAddr EN+DE, BW+B2W2, [OBS] box_pointer DE
--   Pokédex (BW)    Basis + 0x21600 + 0x08            = [PB] gen_v.lua Z. 186 "caught"
-- Box b (0-23), Platz s (0-29): box + b * 0x1000 + s * 136 ([PKHX] SAV5.cs Z. 79: 136 * 30 + 0x10 = 0x1000;
-- [R96] BW Z. 1240 / B2W2 Z. 982 dieselbe Formel; [OBS] box_stride 0x1000). Box-Mons: 136 Byte, verschlüsselt wie PK5.
-- Pokédex-Gefangen-Bits: Bit (Art - 1) ab dexCaught ([PKHX] Zukan5.cs Z. 89, 159-164). Für S2W2 nur über das Modell
-- (Block 0x21400) belegt -> der Tracker nutzt den Pokédex nur, wenn ALLE Team-Arten (ohne Eier) als gefangen markiert sind.
M.SAVE = { partyOffset = 0x18E08, boxOffset = 0x400, boxCount = 24, boxSlots = 30, boxStride = 0x1000,
  dexOffset = { bw = 0x21608, b2w2 = 0x21408 }, dexBytes = 82 } -- 649 Arten -> 82 Byte

M.BATTLE_STATUS_IN_BATTLE = { [0x2100] = true, [0x2101] = true } -- [IRON] BattleHandlerBase.lua Z. 5-9 (0x2800 = false)
M.PK5_SIZE = 220           -- [IRON] GameInfo.lua ENCRYPTED_POKEMON_SIZE; [PKHX] PokeCrypto.cs SIZE_5PARTY = 220
M.PK5_STORED = 136         -- [PKHX] SIZE_5STORED
M.BATTLE_SETTLE_FRAMES = 60 -- [IRON] BattleHandlerBase.lua Z. 344: Kampfdaten erst 60 Frames nach Kampfbeginn lesen

-- ============================================================================================================
-- Speicherzugriff. mem = { u8 = f(addr), u16 = f(addr), u32 = f(addr), bytes = f(addr, n) (optional) }, addr absolut.
-- ============================================================================================================
function M.bizhawkMemory()
  -- BizHawk-Domain "Main RAM" ([IRON] GameConfigurator.lua Z. 153-154), Offsets = absolut - 0x02000000.
  local D = "Main RAM"
  local function off(a) return a - 0x02000000 end
  local function inRange(a) local o = off(a) return o >= 0 and o <= 0x3FFFFF end -- [IRON] Memory.lua Z. 3-8
  local m = {}
  function m.u8(a) if not inRange(a) then return 0 end return memory.read_u8(off(a), D) end
  function m.u16(a) if not inRange(a + 1) then return 0 end return memory.read_u16_le(off(a), D) end
  function m.u32(a) if not inRange(a + 3) then return 0 end return memory.read_u32_le(off(a), D) end
  function m.bytes(a, n)
    if not inRange(a) or not inRange(a + n - 1) then return nil end
    if memory.read_bytes_as_array then
      local arr = memory.read_bytes_as_array(off(a), n, D) -- 1-basiert
      if arr and #arr == n then return arr end
    end
    local r = {}
    for i = 0, n - 1 do r[i + 1] = memory.read_u8(off(a) + i, D) end
    return r
  end
  return m
end

local function readBytes(mem, addr, n)
  if mem.bytes then
    local r = mem.bytes(addr, n)
    if r then return r end
  end
  local r = {}
  for i = 0, n - 1 do r[i + 1] = mem.u8(addr + i) end
  return r
end

local function u16le(b, off) return b[off + 1] | (b[off + 2] << 8) end
local function u32le(b, off) return b[off + 1] | (b[off + 2] << 8) | (b[off + 3] << 16) | (b[off + 4] << 24) end

function M.readGameCode(mem)
  local v = mem.u32(M.HEADER_GAME_CODE)
  local s = ""
  for i = 0, 3 do
    local c = (v >> (8 * i)) & 0xFF
    if c < 0x20 or c > 0x7E then return nil end
    s = s .. string.char(c)
  end
  return s
end

-- detect(mem, opts) -> info oder nil, grund
--   info = { code, game, edition, lang, profile, unverified }
--   opts.allowUnverifiedLanguage = true: für Nicht-Englisch das Profil der englischen Edition VERSUCHEN (nicht belegt!).
--   Der Tracker prüft das Profil dann zur Laufzeit streng (Team-Checksummen) und schaltet sich bei Misserfolg ab.
function M.detect(mem, opts)
  opts = opts or {}
  local code = M.readGameCode(mem)
  if not code then return nil, "kein Game-Code lesbar (ROM geladen?)" end
  local g = M.GAME_CODES[code]
  if not g then return nil, "kein Gen-5-Spiel (Game-Code " .. code .. ")" end
  local info = { code = code, game = g.game, edition = g.edition, lang = g.lang, unverified = false }
  if g.profile then
    info.profile = M.PROFILES[g.profile]
    return info
  end
  if opts.allowUnverifiedLanguage then
    info.profile = M.PROFILES[g.sameEditionProfile]
    info.unverified = true
    return info
  end
  return nil, "Game-Code " .. code .. " (" .. g.edition .. ", Sprache " .. g.lang
    .. "): RAM-Adressen nicht belegt - siehe docs/features/ds-autotrack-gen5.md"
end

-- Adressen auflösen (S2W2: Zeiger bei JEDEM Aufruf neu lesen, der Heap kann sich verschieben).
function M.resolve(profile, mem)
  if profile.mode == "fixed" then return profile.addr end
  local p = mem.u32(profile.pointer) & 0xFFFFFF -- [IRON] GameConfigurator.lua Z. 187-188
  if p == 0 then return nil end
  local base = 0x02000000 + p
  local a = {}
  for k, o in pairs(profile.offsets) do a[k] = base + o end
  for k, v in pairs(profile.fixed or {}) do a[k] = v end
  return a
end

-- ============================================================================================================
-- PK5 (220 Byte Party-Format). [PKHX] PokeCrypto.cs Decrypt45 / [IRON] PokemonDataReader.lua:
--   0x00 u32 PID, 0x06 u16 Checksumme, 0x08-0x87 vier 32-Byte-Blöcke, XOR mit LCRNG(seed = Checksumme),
--   Reihenfolge der Blöcke = Tabelle[((PID >> 13) & 31) % 24]; 0x88-0xDB Party-Werte, XOR mit LCRNG(seed = PID).
--   LCRNG: seed = seed * 0x41C64E6D + 0x6073, XOR-Wert = obere 16 Bit ([PKHX] CryptArray).
--   Checksumme = Summe aller u16 im entschlüsselten Bereich 0x08-0x87 (mod 0x10000).
-- ============================================================================================================
M.BLOCK_ORDER = { -- [IRON] PokemonDataReader.lua Z. 16-41 (= [PKHX] BlockPosition): Buchstabe an gespeicherter Position
  "ABCD", "ABDC", "ACBD", "ACDB", "ADBC", "ADCB", "BACD", "BADC", "BCAD", "BCDA", "BDAC", "BDCA",
  "CABD", "CADB", "CBAD", "CBDA", "CDAB", "CDBA", "DABC", "DACB", "DBAC", "DBCA", "DCAB", "DCBA",
}

local function crypt(b, from, to, seed) -- b 1-basiert, from/to 0-basierte Byte-Offsets (to exklusiv)
  for off = from, to - 1, 2 do
    seed = (seed * 0x41C64E6D + 0x6073) & 0xFFFFFFFF
    local x = seed >> 16
    b[off + 1] = b[off + 1] ~ (x & 0xFF)
    b[off + 2] = b[off + 2] ~ ((x >> 8) & 0xFF)
  end
end

-- Entschlüsselt eine Kopie (136 oder 220 Byte, Lua-Array 1-basiert) und bringt die Blöcke in die Reihenfolge ABCD.
function M.decryptPk5(enc)
  local n = #enc
  if n ~= M.PK5_SIZE and n ~= M.PK5_STORED then return nil end
  local b = {}
  for i = 1, n do b[i] = enc[i] end
  local pid = u32le(b, 0)
  local chk = u16le(b, 6)
  crypt(b, 0x08, 0x88, chk)
  if n > M.PK5_STORED then crypt(b, 0x88, n, pid) end
  local order = M.BLOCK_ORDER[(((pid >> 13) & 31) % 24) + 1]
  local out = {}
  for i = 1, 8 do out[i] = b[i] end
  for i = 0x89, n do out[i] = b[i] end
  for pos = 0, 3 do
    local letter = order:byte(pos + 1) - 65 -- 'A' = 0
    for j = 0, 31 do out[0x08 + letter * 32 + j + 1] = b[0x08 + pos * 32 + j + 1] end
  end
  return out
end

function M.checksum(dec)
  local s = 0
  for off = 0x08, 0x86, 2 do s = (s + u16le(dec, off)) & 0xFFFF end
  return s
end

-- Felder nach [PKHX] PK5.cs (Zeilennummern im Commit oben):
--   0x08 Species (Z. 66, = National-Dex, keine Umrechnung), 0x0A Item, 0x0C TID16 (Z. 69), 0x0E SID16 (Z. 70),
--   0x38 IV32, Bit 30 = Ei (Z. 144, 151), 0x40 Bit 3-7 Form (Z. 193), 0x5F Herkunftsspiel (Z. 214),
--   0x80 Met-Location = Ortsnamen-Index (Z. 263), 0x83 Ball (Z. 267), 0x84 Met-Level Bit 0-6 (Z. 268),
--   0x8C Level (Party-Wert, Z. 278), 0x8E aktuelle KP, 0x90 max. KP ([IRON] BATTLE_STAT_OFFSETS: 0x88+6/+8).
function M.parsePk5(dec)
  local mon = {
    pid = u32le(dec, 0x00),
    checksum = u16le(dec, 0x06),
    species = u16le(dec, 0x08),
    heldItem = u16le(dec, 0x0A),
    tid = u16le(dec, 0x0C),
    sid = u16le(dec, 0x0E),
    isEgg = ((u32le(dec, 0x38) >> 30) & 1) == 1,
    form = dec[0x40 + 1] >> 3,
    originGame = dec[0x5F + 1],
    metLocation = u16le(dec, 0x80),
    ball = dec[0x83 + 1],
    metLevel = dec[0x84 + 1] & 0x7F,
  }
  mon.checksumOk = (M.checksum(dec) == mon.checksum)
  if #dec >= M.PK5_SIZE then
    mon.level = dec[0x8C + 1]
    mon.hp = u16le(dec, 0x8E)
    mon.maxHp = u16le(dec, 0x90)
  end
  return mon
end

-- Liest + prüft ein Party-Mon. Rückgabe: mon (checksumOk=true, Art 1-649) | nil, grund
function M.readMon(mem, addr)
  local enc = readBytes(mem, addr, M.PK5_SIZE)
  local pid, chk = u32le(enc, 0), u16le(enc, 6)
  if pid == 0 and chk == 0 then return nil, "leer" end
  local mon = M.parsePk5(M.decryptPk5(enc))
  if not mon.checksumOk then return nil, "checksumme" end
  if mon.species < 1 or mon.species > 649 then return nil, "art" end
  if mon.level and (mon.level < 1 or mon.level > 100) then mon.level = nil end
  return mon
end

-- Box-Mon (136 Byte, ohne Party-Werte -> kein Level). Rückgabe wie readMon.
function M.readBoxMon(mem, addr)
  local enc = readBytes(mem, addr, M.PK5_STORED)
  local pid, chk = u32le(enc, 0), u16le(enc, 6)
  if pid == 0 and chk == 0 then return nil, "leer" end
  local mon = M.parsePk5(M.decryptPk5(enc))
  if not mon.checksumOk then return nil, "checksumme" end
  if mon.species < 1 or mon.species > 649 then return nil, "art" end
  return mon
end

-- Adresse von Box b (0-23), Platz s (0-29), siehe M.SAVE.
function M.boxSlotAddr(A, b, s)
  return A.box + b * M.SAVE.boxStride + s * M.PK5_STORED
end

-- PIDs aller belegten Box-Plätze (PID steht unverschlüsselt bei +0): {pid -> {box, slot, addr}}.
-- 720 u32-Lesezugriffe; ohne Box-Adresse nil.
function M.readBoxPids(mem, A)
  if not A.box then return nil end
  local set = {}
  for b = 0, M.SAVE.boxCount - 1 do
    for s = 0, M.SAVE.boxSlots - 1 do
      local a = M.boxSlotAddr(A, b, s)
      local pid = mem.u32(a)
      if pid ~= 0 then set[pid] = { box = b, slot = s, addr = a } end
    end
  end
  return set
end

-- Pokédex-Gefangen-Bits als Byte-Liste (0-basiert) bzw. Abfrage einer Art.
function M.readDexCaught(mem, A)
  if not A.dexCaught then return nil end
  local t = {}
  for i = 0, M.SAVE.dexBytes - 1 do t[i] = mem.u8(A.dexCaught + i) end
  return t
end
function M.dexHas(bytes, species)
  if not bytes or not species or species < 1 or species > 649 then return false end
  local i = species - 1
  return (((bytes[i >> 3] or 0) >> (i & 7)) & 1) == 1
end
-- Plausibel, wenn jede Team-Art (ohne Eier) als gefangen markiert ist (Fang, Tausch, Geschenk, Entwicklung und
-- Schlüpfen setzen das Bit). Sonst stimmt die Adresse nicht (oder der Spielstand lädt noch) -> Pokédex nicht benutzen.
function M.dexPlausible(bytes, party)
  if not bytes or not party or #party == 0 then return false end
  local any = false
  for _, m in ipairs(party) do
    if not m.isEgg then
      any = true
      if not M.dexHas(bytes, m.species) then return false end
    end
  end
  return any
end

-- Team lesen. Gültig nur, wenn Anzahl 1-6 und JEDES Mon eine korrekte Checksumme hat.
function M.readParty(mem, A)
  local n = mem.u8(A.partyCount)
  if n < 1 or n > 6 then return nil, "anzahl " .. n end
  local list = {}
  for i = 0, n - 1 do
    local mon, why = M.readMon(mem, A.party + i * M.PK5_SIZE)
    if not mon then return nil, "slot " .. (i + 1) .. ": " .. why end
    list[#list + 1] = mon
  end
  return list
end

-- Zonen-ID wie [IRON] Program.lua Z. 590-599: erst childMapHeader, wenn unbekannt parentMapHeader.
function M.readZone(mem, A, game)
  local child, parent = mem.u16(A.zoneChild), mem.u16(A.zoneParent)
  local Z = M.LOC.ZONES[game] or {}
  if Z[child] then return child, child, parent end
  if Z[parent] then return parent, child, parent end
  return child, child, parent
end

-- Ort auflösen (gleiche Logik wie gen5LocationInfo in data/gen5-locations.js).
function M.locationInfo(game, zoneId, placeId)
  local g = (game == "b2w2") and "b2w2" or "bw"
  local p = (placeId and M.LOC.PLACES[placeId]) and placeId or nil
  local raw
  if not p and zoneId and M.LOC.ZONES[g][zoneId] then
    p = M.LOC.ZONES[g][zoneId][1]
    raw = M.LOC.ZONES[g][zoneId][2]
  end
  if p and M.LOC.PLACES[p] then
    local n = M.LOC.PLACES[p]
    return { zoneId = zoneId, placeId = p, de = n[1], en = n[2], routeKey = M.LOC.ROUTE_KEYS[g][p], known = true }
  end
  local label = raw or ("Zone " .. tostring(zoneId or "?"))
  return { zoneId = zoneId, placeId = nil, de = label, en = label, routeKey = nil, known = false }
end

-- ============================================================================================================
-- Tracker: pro Frame t:tick() aufrufen, liefert eine (meist leere) Liste von Events.
--   {type="encounter", ...}  Wildkampf begonnen (erstes Gegner-Mon; bei Doppelkampf zusätzlich dex2/level2)
--   {type="caught", ...}     das wilde Mon ist nach dem Kampf im Team (PID-Vergleich)
--   {type="static", ...}     neues Mon im Team ohne erkannten Wildkampf (Geschenk/Starter/Tausch/Fossil) - unsicher
-- Gemeinsame Felder: gen=5, game ("bw"|"b2w2"), gameCode, lang, species (= National-Dex), dex, level?, zoneId,
--   placeId?, location (en), locationDe, routeKey?, pid, unverified (true bei allowUnverifiedLanguage),
--   again? = 1 (encounter/caught): weiterer Wildkampf auf einem in dieser Sitzung schon gemeldeten Ort.
-- opts: log(fn), firstPerLocation (Standard true, wie das FRLG-Script), settleFrames (60), catchWindowFrames (600),
--       partyCheckFrames (30), allowUnverifiedLanguage (false),
--       repeats (Standard true): spätere Wildkämpfe auf schon gemeldeten Orten mit again = 1 senden (Dupes-Clause:
--       war die erste Begegnung ein Dupe, zählt die nächste – das entscheidet der Tracker); false = still wie früher.
-- ============================================================================================================
function M.newTracker(mem, opts)
  opts = opts or {}
  local log = opts.log or function() end
  local t = {
    mem = mem, opts = opts, frame = 0, state = "init",
    info = nil, inBattle = false, battle = nil, pendingCatch = nil,
    knownPids = nil, reported = {}, lastPartyCheck = -1000, failedChecks = 0,
  }
  local settle = opts.settleFrames or M.BATTLE_SETTLE_FRAMES
  local catchWindow = opts.catchWindowFrames or 600
  local partyEvery = opts.partyCheckFrames or 30
  local firstPerLocation = opts.firstPerLocation ~= false
  local repeats = opts.repeats ~= false

  local function baseEvent(kind, mon, loc)
    local e = {
      type = kind, gen = 5, game = t.info.game, gameCode = t.info.code, lang = t.info.lang,
      species = mon.species, dex = mon.species, pid = mon.pid,
      zoneId = loc.zoneId, location = loc.en, locationDe = loc.de,
    }
    if mon.level then e.level = mon.level end
    if loc.placeId then e.placeId = loc.placeId end
    if loc.routeKey then e.routeKey = loc.routeKey end
    if t.info.unverified then e.unverified = true end
    return e
  end

  local function pidSet(list)
    local s = {}
    for _, m in ipairs(list) do s[m.pid] = m end
    return s
  end

  function t:tick()
    self.frame = self.frame + 1
    local out = {}

    if self.state == "init" then
      local info, why = M.detect(mem, opts)
      if not info then
        if why ~= self.lastWhy then log("[gen5] " .. why) self.lastWhy = why end
        return out
      end
      self.info = info
      self.state = "run"
      log(string.format("[gen5] %s erkannt (%s, %s)%s", info.code, info.edition, info.lang,
        info.unverified and " - UNBELEGTE Adressen, Probebetrieb" or ""))
    end
    if self.state ~= "run" then return out end

    local A = M.resolve(self.info.profile, mem)
    if not A then return out end
    local game = self.info.game
    local indicatorMode = self.info.profile.indicator == true
    local nowInBattle
    if indicatorMode then
      nowInBattle = M.BATTLE_INDICATOR[mem.u8(A.battleIndicator)] == true
    else
      nowInBattle = M.BATTLE_STATUS_IN_BATTLE[mem.u16(A.battleStatus)] == true
    end

    -- ---- Kampfbeginn / -ende ----
    if nowInBattle and not self.inBattle then
      local party = M.readParty(mem, A)
      self.battle = {
        startFrame = self.frame, done = false,
        stale = (self.knownPids == nil), -- Script mitten im Kampf geladen -> nichts melden
        partyCountBefore = party and #party or nil,
      }
    elseif not nowInBattle and self.inBattle then
      local b = self.battle
      if b and b.wild and not b.stale then
        -- silent: Encounter wurde nicht gemeldet (Ort schon gemeldet) -> ein Fang wird erkannt (kein falsches
        -- "static"), aber NICHT als "caught" gesendet: im Soullink zählt nur der erste Encounter je Ort.
        self.pendingCatch = { pids = b.wildPids, untilFrame = self.frame + catchWindow, loc = b.loc,
          partyFull = (b.partyCountBefore == 6), silent = not b.reported, levels = b.wildLevels, again = b.again }
      end
      self.battle = nil
    end
    self.inBattle = nowInBattle

    -- ---- im Kampf: nach settle Frames Gegner lesen ----
    -- Gemeinsame Auswertung eines Wildkampfs. sure = false: Wild/Trainer nicht sicher erkannt (nur DE-Rückfall) ->
    -- Event mit unsureWild/confirm, Ort wird nicht gesperrt.
    local function reportWild(b, mon, mon2, sure)
      local zone = M.readZone(mem, A, game)
      local loc = M.locationInfo(game, zone)
      b.wild, b.loc, b.wildPids = true, loc, { [mon.pid] = true }
      b.wildLevels = { [mon.pid] = mon.level }
      local ev = baseEvent("encounter", mon, loc)
      if mon2 then
        ev.double = true
        ev.dex2 = mon2.species
        ev.level2 = mon2.level
        b.wildPids[mon2.pid] = true
        b.wildLevels[mon2.pid] = mon2.level
      end
      if not sure then
        ev.unsureWild = 1
        ev.confirm = 1
        b.reported = true
        log(string.format("[gen5] Kampf #%d Lv.%s in %s (Zone %s) - wild oder Trainer nicht sicher erkannt, Rückfrage im Tracker",
          mon.species, tostring(mon.level), loc.de, tostring(zone)))
        out[#out + 1] = ev
        return
      end
      local key = loc.routeKey or ("zone-" .. tostring(zone))
      local again = firstPerLocation and self.reported[key] or false
      if again and not repeats then
        log(string.format("[gen5] Wildkampf in %s ignoriert - Ort schon gemeldet (#%d)", loc.de, mon.species))
      else
        self.reported[key] = true
        b.reported = true
        b.again = again
        if again then ev.again = 1 end
        log(string.format("[gen5] WILD ENCOUNTER #%d Lv.%s in %s (Zone %s)%s%s", mon.species,
          tostring(mon.level), loc.de, tostring(zone), mon2 and (" + #" .. mon2.species .. " (Doppel)") or "",
          again and " - weiterer Kampf (again)" or ""))
        out[#out + 1] = ev
      end
    end

    local b = self.battle
    if nowInBattle and b and not b.done and indicatorMode and self.frame - b.startFrame >= settle then
      -- DE-Modus: Daten bereit, sobald die Gegner-Anzahl 1-6 ist und ein Gegner-Mon mit gültiger Prüfsumme lesbar ist,
      -- das nicht das Mon des vorigen Kampfes ist (alte Kampfdaten bleiben im RAM stehen). Zwei Kampf-Blöcke (S2W2).
      local mon, at, n
      for _, c in ipairs({ { A.enemyCount, A.enemyParty }, { A.enemyCountAlt, A.enemyPartyAlt } }) do
        if c[2] and not mon then
          local cnt = mem.u8(c[1] or (c[2] - 4))
          if cnt >= 1 and cnt <= 6 then
            local m = M.readMon(mem, c[2])
            if m then mon, at, n = m, c[2], cnt end
          end
        end
      end
      if mon and mon.pid ~= self.lastEnemyPid then
        b.done = true
        self.lastEnemyPid = mon.pid
        -- Trainer-ID (belegt, s. BW_BLACK_DE/B2W2_BLACK_DE): 0 = wild, 1..TRAINER_MAX = Trainer, sonst unsicher
        local tid = A.enemyTrainerId and mem.u16(A.enemyTrainerId) or nil
        local maxT = M.TRAINER_MAX[game] or 0
        if b.stale then
          log("[gen5] Kampf lief schon beim Laden des Scripts - nicht gemeldet")
        elseif tid and tid >= 1 and tid <= maxT then
          log(string.format("[gen5] Trainerkampf (Trainer-ID %d) - kein Encounter", tid))
        elseif tid == 0 and n <= 2 then
          local mon2
          if n == 2 then
            mon2 = M.readMon(mem, at + M.PK5_SIZE)
            if not mon2 then log("[gen5] Doppel-Wildkampf: zweiter Gegner nicht lesbar") end
          end
          reportWild(b, mon, mon2, true)
        else
          log(string.format("[gen5] Trainer-ID %s / Gegner-Anzahl %d unplausibel", tostring(tid), n))
          reportWild(b, mon, nil, false)
        end
      elseif self.frame - b.startFrame > settle + 600 then
        b.done = true
        log("[gen5] Kampfdaten nach 10 s nicht lesbar - Kampf wird nicht ausgewertet")
      end
    elseif nowInBattle and b and not b.done and self.frame - b.startFrame >= settle then
      -- Daten bereit? [IRON] BattleHandlerGen5.lua Z. 111-118: erste PID der Kampfkopie == erste Team-PID, Gegner-PID ~= 0
      local pPid, bPid, ePid = mem.u32(A.party), mem.u32(A.playerBattleParty), mem.u32(A.enemyParty)
      -- ePid ~= lastEnemyPid: wie im DE-Pfad/gen4 - alte Kampfdaten des vorigen Kampfes stehen noch im RAM
      if bPid ~= 0 and ePid ~= 0 and bPid == pPid and ePid ~= self.lastEnemyPid then
        b.done = true
        self.lastEnemyPid = ePid
        local trainerId = mem.u16(A.enemyTrainerId)
        if trainerId ~= 0 then
          log(string.format("[gen5] Trainerkampf (Trainer-ID %d) - kein Encounter", trainerId))
        elseif b.stale then
          log("[gen5] Wildkampf lief schon beim Laden des Scripts - nicht gemeldet")
        else
          local mon, why = M.readMon(mem, A.enemyParty)
          if not mon then
            log("[gen5] Wildkampf, Gegner nicht lesbar (" .. tostring(why) .. ") - bitte von Hand eintragen")
          else
            -- Doppel-Wildkampf (Dunkelgras): [IRON] doubleTripleFlag 1 = Doppel
            local mon2
            if mem.u8(A.doubleTripleFlag) == 1 then mon2 = M.readMon(mem, A.enemyParty + M.PK5_SIZE) end
            reportWild(b, mon, mon2, true)
          end
        end
      elseif self.frame - b.startFrame > settle + 600 then
        b.done = true
        log("[gen5] Kampfdaten nach 10 s nicht bereit - Kampf wird nicht ausgewertet")
      end
    end

    -- ---- außerhalb des Kampfes: Team prüfen (Fang + Geschenke), Box und Pokédex mitlesen ----
    if not nowInBattle and self.frame - self.lastPartyCheck >= partyEvery then
      self.lastPartyCheck = self.frame
      local party = M.readParty(mem, A)
      local pc = self.pendingCatch
      local boxNow = M.readBoxPids(mem, A)
      local dexNow = M.readDexCaught(mem, A)
      local dexOk = party and M.dexPlausible(dexNow, party)
      if party then
        if self.knownPids == nil then
          self.knownPids = pidSet(party)
          log("[gen5] Ausgangsstand: " .. #party .. " Team-Pokémon")
          if self.info.unverified then log("[gen5] Probebetrieb: Team ließ sich mit dem englischen Profil lesen") end
          if dexNow and not dexOk then log("[gen5] Pokédex-Adresse nicht plausibel (Team-Arten nicht als gefangen markiert) - Pokédex-Schutz aus") end
        else
          local newMons = {}
          for _, m in ipairs(party) do
            if not self.knownPids[m.pid] then newMons[#newMons + 1] = m end
          end
          for _, m in ipairs(newMons) do
            self.knownPids[m.pid] = m
            local fromBox = self.boxBefore and self.boxBefore[m.pid]
            if pc and pc.pids[m.pid] and pc.silent then
              log(string.format("[gen5] Fang #%d erkannt, aber der Ort war schon gemeldet - kein 'caught'", m.species))
              self.pendingCatch = nil
              pc = nil
            elseif pc and pc.pids[m.pid] then
              -- Fang: Ort bevorzugt aus der Met-Location (belegtes PK5-Feld), sonst Zone vom Kampfbeginn
              local loc = M.locationInfo(game, pc.loc.zoneId, m.metLocation)
              if pc.loc.zoneId and loc.placeId and pc.loc.placeId ~= loc.placeId then
                log(string.format("[gen5] Hinweis: Zone %s -> Met-Location %d (%s); Zonen-Tabelle prüfen",
                  tostring(pc.loc.zoneId), loc.placeId, loc.de))
              end
              local ev = baseEvent("caught", m, loc)
              if pc.again then ev.again = 1 end
              log(string.format("[gen5] CAUGHT #%d in %s", m.species, loc.de))
              out[#out + 1] = ev
              self.pendingCatch = nil
              pc = nil
            elseif m.isEgg then
              log("[gen5] Ei im Team - nicht gemeldet")
            elseif #newMons > 1 then
              -- mehrere Neue auf einmal (Spielstand geladen / Box-Umbau) -> neuer Ausgangsstand, nichts melden
            elseif fromBox then
              -- Box-Tausch-Schutz: die PID lag beim letzten Check in der PC-Box (M.SAVE) -> kein Geschenk
              log(string.format("[gen5] #%d kam aus der Box (Box %d, Platz %d) - nicht gemeldet", m.species,
                fromBox.box + 1, fromBox.slot + 1))
            elseif self.dexBefore and M.dexHas(self.dexBefore, m.species) then
              -- Pokédex-Schutz wie im FRLG-Script: Art war schon als gefangen markiert -> sehr wahrscheinlich
              -- Pension/Box/Tausch eines schon getrackten Mons. Lieber ein fehlender Vorschlag als ein falscher.
              log(string.format("[gen5] #%d war schon im Pokédex als gefangen markiert (Box/Pension?) - nicht als 'static' gemeldet", m.species))
            else
              local loc = M.locationInfo(game, (M.readZone(mem, A, game)))
              local ev = baseEvent("static", m, loc)
              ev.metPlaceId = m.metLocation
              log(string.format("[gen5] neues Team-Mitglied #%d (Geschenk/Tausch?) - als 'static' gemeldet", m.species))
              out[#out + 1] = ev
            end
          end
          if #newMons > 1 then log("[gen5] " .. #newMons .. " neue Team-Pokémon auf einmal - neuer Ausgangsstand") end
        end
        self.failedChecks = 0
      else
        self.failedChecks = self.failedChecks + 1
        if self.info.unverified and self.knownPids == nil and self.failedChecks >= 20 then
          self.state = "off"
          log("[gen5] Probebetrieb beendet: Team nicht lesbar - Adressen dieser Sprachversion sind anders")
        end
      end
      -- Fang direkt in die Box (Team war voll): PID des Wildgegners in der Box suchen (Box-Lage belegt, s. M.SAVE)
      pc = self.pendingCatch
      if pc and pc.partyFull and boxNow then
        for pid in pairs(pc.pids) do
          local hit = boxNow[pid]
          local m = hit and M.readBoxMon(mem, hit.addr)
          if m and m.pid == pid then
            m.level = pc.levels and pc.levels[pid] or nil -- Box-Mons haben kein Level-Feld -> Level aus dem Kampf
            if self.knownPids then self.knownPids[pid] = m end
            if pc.silent then
              log(string.format("[gen5] Fang #%d in die Box erkannt, aber der Ort war schon gemeldet - kein 'caught'", m.species))
            else
              local loc = M.locationInfo(game, pc.loc.zoneId, m.metLocation)
              local ev = baseEvent("caught", m, loc)
              if pc.again then ev.again = 1 end
              ev.box = hit.box + 1
              ev.boxSlot = hit.slot + 1
              log(string.format("[gen5] CAUGHT #%d in %s - direkt in Box %d, Platz %d", m.species, loc.de, hit.box + 1, hit.slot + 1))
              out[#out + 1] = ev
            end
            self.pendingCatch = nil
            pc = nil
            break
          end
        end
      end
      if pc and self.frame > pc.untilFrame then
        if pc.partyFull and not boxNow then
          log("[gen5] Team war voll - ein Fang landet in der Box und ist NICHT erkennbar; bitte ggf. von Hand markieren")
        else
          log("[gen5] kein Fang erkannt (besiegt/geflohen)")
        end
        self.pendingCatch = nil
      end
      -- Stand für den nächsten Vergleich merken (nur ein lesbares Team macht Box/Pokédex vergleichbar)
      if party then
        self.boxBefore = boxNow
        self.dexBefore = dexOk and dexNow or nil
      end
    end
    return out
  end

  return t
end

-- ============================================================================================================
-- Ortsdaten – ERZEUGT aus data/gen5-locations.js durch  node tools/gen5-locations-lua.mjs  (nicht von Hand ändern).
-- @@GEN5-LOCATIONS-BEGIN
M.LOC = {}
M.LOC.PLACES = { -- Index = Ortsnamen-/Met-Location-Index, {de, en}
  [1] = {"Mysteriöser Ort", "Mystery Zone"},
  [2] = {"Entfernter Ort", "Faraway place"},
  [4] = {"Avenitia", "Nuvema Town"},
  [5] = {"Gavina", "Accumula Town"},
  [6] = {"Orion City", "Striaton City"},
  [7] = {"Septerna City", "Nacrene City"},
  [8] = {"Stratos City", "Castelia City"},
  [9] = {"Rayono City", "Nimbasa City"},
  [10] = {"Marea City", "Driftveil City"},
  [11] = {"Panaero City", "Mistralton City"},
  [12] = {"Nevaio City", "Icirrus City"},
  [13] = {"Twindrake City", "Opelucid City"},
  [14] = {"Route 1", "Route 1"},
  [15] = {"Route 2", "Route 2"},
  [16] = {"Route 3", "Route 3"},
  [17] = {"Route 4", "Route 4"},
  [18] = {"Route 5", "Route 5"},
  [19] = {"Route 6", "Route 6"},
  [20] = {"Route 7", "Route 7"},
  [21] = {"Route 8", "Route 8"},
  [22] = {"Route 9", "Route 9"},
  [23] = {"Route 10", "Route 10"},
  [24] = {"Route 11", "Route 11"},
  [25] = {"Route 12", "Route 12"},
  [26] = {"Route 13", "Route 13"},
  [27] = {"Route 14", "Route 14"},
  [28] = {"Route 15", "Route 15"},
  [29] = {"Route 16", "Route 16"},
  [30] = {"Route 17", "Route 17"},
  [31] = {"Route 18", "Route 18"},
  [32] = {"Traumbrache", "Dreamyard"},
  [33] = {"Ewigenwald", "Pinwheel Forest"},
  [34] = {"Wüstenresort", "Desert Resort"},
  [35] = {"Alter Palast", "Relic Castle"},
  [36] = {"PWT", "PWT"},
  [37] = {"Elektrolithhöhle", "Chargestone Cave"},
  [38] = {"Wendelberg", "Twist Mountain"},
  [39] = {"Drachenstiege", "Dragonspiral Tower"},
  [40] = {"Siegesstraße", "Victory Road"},
  [41] = {"Tessera", "Lacunosa Town"},
  [42] = {"Ondula", "Undella Town"},
  [43] = {"Ferrula", "Anville Town"},
  [44] = {"Pokémon Liga", "Pokémon League"},
  [45] = {"Schloss von N", "N's Castle"},
  [46] = {"MS Einall Royal", "Royal Unova"},
  [47] = {"Weichenstation", "Gear Station"},
  [48] = {"Kampfmetro", "Battle Subway"},
  [49] = {"Musiktheater", "Musical Theater"},
  [50] = {"Schwarze Stadt", "Black City"},
  [51] = {"Weißer Wald", "White Forest"},
  [52] = {"Turm der Einheit", "Unity Tower"},
  [53] = {"Grundwassersenke", "Wellspring Cave"},
  [54] = {"Panaero-Höhle", "Mistralton Cave"},
  [55] = {"Feld der Besinnung", "Rumination Field"},
  [56] = {"Turm des Himmels", "Celestial Tower"},
  [57] = {"Moor von Nevaio", "Moor of Icirrus"},
  [58] = {"Kaufhaus", "Shopping Mall"},
  [59] = {"Höhle der Schulung", "Challenger's Cave"},
  [60] = {"Porterlabor", "Poké Transfer Lab"},
  [61] = {"Riesengrotte", "Giant Chasm"},
  [62] = {"Freiheitsgarten", "Liberty Garden"},
  [63] = {"P2-Labor", "P2 Laboratory"},
  [64] = {"Himmelspfeilbrücke", "Skyarrow Bridge"},
  [65] = {"Marea-Zugbrücke", "Driftveil Drawbridge"},
  [66] = {"Zylinderbrücke", "Tubeline Bridge"},
  [67] = {"Dorfbrücke", "Village Bridge"},
  [68] = {"Wunderbrücke", "Marvelous Bridge"},
  [69] = {"Kontaktebene", "Entralink"},
  [70] = {"Schrein der Ernte", "Abundant Shrine"},
  [71] = {"Bucht von Ondula", "Undella Bay"},
  [72] = {"Hain der Täuschung", "Lostlorn Forest"},
  [73] = {"Kammer der Prüfung", "Trial Chamber"},
  [74] = {"Kammer der Weisung", "Guidance Chamber"},
  [75] = {"Kontaktebenenhain", "Entree Forest"},
  [76] = {"Rayono City", "Nimbasa City"},
  [77] = {"Marea City", "Driftveil City"},
  [78] = {"Panaero City", "Mistralton City"},
  [79] = {"Nevaio City", "Icirrus City"},
  [80] = {"Twindrake City", "Opelucid City"},
  [81] = {"Avenitia", "Nuvema Town"},
  [82] = {"Weißer Wald", "White Forest"},
  [83] = {"Schwarze Stadt", "Black City"},
  [84] = {"Tiefkühlcontainer", "Cold Storage"},
  [85] = {"Elektrolithhöhle", "Chargestone Cave"},
  [86] = {"Wendelberg", "Twist Mountain"},
  [87] = {"Drachenstiege", "Dragonspiral Tower"},
  [88] = {"Riesengrotte", "Giant Chasm"},
  [89] = {"Marea-Zugbrücke", "Driftveil Drawbridge"},
  [90] = {"Zylinderbrücke", "Tubeline Bridge"},
  [91] = {"Dorfbrücke", "Village Bridge"},
  [92] = {"Wunderbrücke", "Marvelous Bridge"},
  [93] = {"Route 5", "Route 5"},
  [94] = {"Route 6", "Route 6"},
  [95] = {"Route 7", "Route 7"},
  [96] = {"Route 8", "Route 8"},
  [97] = {"Route 9", "Route 9"},
  [98] = {"Route 11", "Route 11"},
  [99] = {"Route 12", "Route 12"},
  [100] = {"Route 13", "Route 13"},
  [101] = {"Route 14", "Route 14"},
  [102] = {"Route 15", "Route 15"},
  [103] = {"Route 16", "Route 16"},
  [104] = {"Tessera", "Lacunosa Town"},
  [105] = {"Ondula", "Undella Town"},
  [106] = {"Gavina-Tor", "Accumula Gate"},
  [107] = {"Ondula-Tor", "Undella Gate"},
  [108] = {"Septerna-Tor", "Nacrene Gate"},
  [109] = {"Stratos-Tor", "Castelia Gate"},
  [110] = {"Rayono-Tor", "Nimbasa Gate"},
  [111] = {"Twindrake-Tor", "Opelucid Gate"},
  [112] = {"Schwarztor", "Black Gate"},
  [113] = {"Weißtor", "White Gate"},
  [114] = {"Brückentor", "Bridge Gate"},
  [115] = {"Routentor", "Route Gate"},
  [116] = {"Unterwasserruine", "Abyssal Ruins"},
  [117] = {"Eventura City", "Aspertia City"},
  [118] = {"Vapydro City", "Virbank City"},
  [119] = {"Abidaya City", "Humilau City"},
  [120] = {"Pokéwood", "Pokéstar Studios"},
  [121] = {"Einklangspassage", "Join Avenue"},
  [122] = {"Dausing", "Floccesy Town"},
  [123] = {"Monsentiero", "Lentimas Town"},
  [124] = {"Route 19", "Route 19"},
  [125] = {"Route 20", "Route 20"},
  [126] = {"Route 21", "Route 21"},
  [127] = {"Route 22", "Route 22"},
  [128] = {"Route 23", "Route 23"},
  [129] = {"Stratos-Kanalisation", "Castelia Sewers"},
  [130] = {"Dausing-Hof", "Floccesy Ranch"},
  [131] = {"Vapydro-Werke", "Virbank Complex"},
  [132] = {"Janusberg", "Reversal Mountain"},
  [133] = {"Bizarro-Haus", "Strange House"},
  [134] = {"Siegesstraße", "Victory Road"},
  [135] = {"Plasma-Fregatte", "Plasma Frigate"},
  [136] = {"Alter Fluchtweg", "Relic Passage"},
  [137] = {"Turner-Pfad", "Clay Tunnel"},
  [139] = {"Weiße Baumhöhle", "White Treehollow"},
  [140] = {"Schwarzes Hochhaus", "Black Tower"},
  [141] = {"Strandgrotte", "Seaside Cave"},
  [142] = {"Beschwörungshöhle", "Cave of Being"},
  [143] = {"Versteckte Lichtung", "Hidden Grotto"},
  [144] = {"Unterseetunnel", "Marine Tube"},
  [145] = {"Vapydro-Tor", "Virbank Gate"},
  [146] = {"Eventura-Tor", "Aspertia Gate"},
  [147] = {"Naturschutzgebiet", "Nature Preserve"},
  [148] = {"Medaillenamt", "Medal Office"},
  [149] = {"Unterirdische Ruine", "Underground Ruins"},
  [150] = {"Steingipfelkammer", "Rock Peak Chamber"},
  [151] = {"Eisbergkammer", "Iceberg Chamber"},
  [152] = {"Eisenkammer", "Iron Chamber"},
  [153] = {"Schwurhain", "Pledge Grove"},
}
M.LOC.ZONES = { -- Zonen-ID -> {Ortsnamen-Index oder nil, Name laut Quelle}
  bw = {
    [0] = {50, "Black City"},
    [1] = {50, "Black City"},
    [2] = {50, "Black City"},
    [3] = {50, "Black City"},
    [4] = {50, "Black City"},
    [5] = {50, "Black City"},
    [6] = {6, "Striaton City"},
    [7] = {6, "Striaton City"},
    [8] = {6, "Striaton City"},
    [9] = {6, "Striaton City"},
    [10] = {6, "Striaton City"},
    [11] = {6, "Striaton City"},
    [12] = {6, "Striaton City"},
    [13] = {6, "Striaton City"},
    [14] = {6, "Striaton City"},
    [15] = {6, "Striaton City"},
    [16] = {7, "Nacrene City"},
    [17] = {7, "Nacrene City"},
    [18] = {7, "Nacrene City"},
    [19] = {7, "Nacrene City"},
    [20] = {7, "Nacrene City"},
    [21] = {7, "Nacrene City"},
    [22] = {7, "Nacrene City"},
    [23] = {7, "Nacrene City"},
    [24] = {7, "Nacrene City"},
    [25] = {7, "Nacrene City"},
    [26] = {7, "Nacrene City"},
    [27] = {108, "Nacrene Gate"},
    [28] = {8, "Castelia City"},
    [29] = {8, "Castelia City"},
    [30] = {8, "Castelia City"},
    [31] = {8, "Castelia City"},
    [32] = {8, "Castelia City"},
    [33] = {8, "Castelia City"},
    [34] = {8, "Castelia City"},
    [35] = {8, "Castelia City"},
    [36] = {8, "Castelia City"},
    [37] = {8, "Castelia City"},
    [38] = {8, "Castelia City"},
    [39] = {8, "Castelia City"},
    [40] = {8, "Castelia City"},
    [41] = {8, "Castelia City"},
    [42] = {8, "Castelia City"},
    [43] = {8, "Castelia City"},
    [44] = {8, "Castelia City"},
    [45] = {8, "Castelia City"},
    [46] = {8, "Castelia City"},
    [47] = {8, "Castelia City"},
    [48] = {8, "Castelia City"},
    [49] = {8, "Castelia City"},
    [50] = {8, "Castelia City"},
    [51] = {109, "Castelia Gate"},
    [52] = {46, "Royal Unova"},
    [53] = {8, "Castelia City"},
    [54] = {8, "Castelia City"},
    [55] = {8, "Castelia City"},
    [56] = {8, "Castelia City"},
    [57] = {8, "Castelia City"},
    [58] = {8, "Castelia City"},
    [59] = {8, "Castelia City"},
    [60] = {8, "Castelia City"},
    [61] = {8, "Castelia City"},
    [62] = {9, "Nimbasa City"},
    [63] = {9, "Nimbasa City"},
    [64] = {9, "Nimbasa City"},
    [65] = {9, "Nimbasa City"},
    [66] = {47, "Gear Station"},
    [67] = {47, "Gear Station"},
    [68] = {47, "Gear Station"},
    [69] = {47, "Gear Station"},
    [70] = {47, "Gear Station"},
    [71] = {47, "Gear Station"},
    [72] = {47, "Gear Station"},
    [73] = {47, "Gear Station"},
    [74] = {47, "Gear Station"},
    [75] = {48, "Battle Subway"},
    [76] = {48, "Battle Subway"},
    [77] = {49, "Musical Theater"},
    [78] = {49, "Musical Theater"},
    [79] = {9, "Nimbasa City"},
    [80] = {9, "Nimbasa City"},
    [81] = {9, "Nimbasa City"},
    [82] = {9, "Nimbasa City"},
    [83] = {9, "Nimbasa City"},
    [84] = {9, "Nimbasa City"},
    [85] = {9, "Nimbasa City"},
    [86] = {9, "Nimbasa City"},
    [87] = {9, "Nimbasa City"},
    [88] = {9, "Nimbasa City"},
    [89] = {9, "Nimbasa City"},
    [90] = {110, "Nimbasa Gate"},
    [91] = {110, "Nimbasa Gate"},
    [92] = {110, "Nimbasa Gate"},
    [93] = {9, "Nimbasa City"},
    [94] = {9, "Nimbasa City"},
    [95] = {9, "Nimbasa City"},
    [96] = {10, "Driftveil City"},
    [97] = {10, "Driftveil City"},
    [98] = {10, "Driftveil City"},
    [99] = {10, "Driftveil City"},
    [100] = {10, "Driftveil City"},
    [101] = {10, "Driftveil City"},
    [102] = {10, "Driftveil City"},
    [103] = {10, "Driftveil City"},
    [104] = {10, "Driftveil City"},
    [105] = {10, "Driftveil City"},
    [106] = {10, "Driftveil City"},
    [107] = {11, "Mistralton City"},
    [108] = {11, "Mistralton City"},
    [109] = {11, "Mistralton City"},
    [110] = {11, "Mistralton City"},
    [111] = {11, "Mistralton City"},
    [112] = {11, "Mistralton City"},
    [113] = {12, "Icirrus City"},
    [114] = {12, "Icirrus City"},
    [115] = {12, "Icirrus City"},
    [116] = {12, "Icirrus City"},
    [117] = {12, "Icirrus City"},
    [118] = {12, "Icirrus City"},
    [119] = {12, "Icirrus City"},
    [120] = {13, "Opelucid City"},
    [121] = {13, "Opelucid City"},
    [122] = {13, "Opelucid City"},
    [123] = {13, "Opelucid City"},
    [124] = {13, "Opelucid City"},
    [125] = {13, "Opelucid City"},
    [126] = {13, "Opelucid City"},
    [127] = {13, "Opelucid City"},
    [128] = {13, "Opelucid City"},
    [129] = {13, "Opelucid City"},
    [130] = {13, "Opelucid City"},
    [131] = {111, "Opelucid Gate"},
    [132] = {111, "Opelucid Gate"},
    [133] = {111, "Opelucid Gate"},
    [134] = {13, "Opelucid City"},
    [135] = {13, "Opelucid City"},
    [136] = {44, "Pokémon League"},
    [137] = {44, "Pokémon League"},
    [138] = {44, "Pokémon League"},
    [139] = {44, "Pokémon League"},
    [140] = {44, "Pokémon League"},
    [141] = {44, "Pokémon League"},
    [142] = {44, "Pokémon League"},
    [143] = {44, "Pokémon League"},
    [144] = {44, "Pokémon League"},
    [145] = {44, "Pokémon League"},
    [146] = {44, "Pokémon League"},
    [147] = {52, "Unity Tower"},
    [148] = {52, "Unity Tower"},
    [149] = {52, "Unity Tower"},
    [150] = {nil, "－－－－－－－－－－"},
    [151] = {nil, "－－－－－－－－－－"},
    [152] = {32, "Dreamyard"},
    [153] = {32, "Dreamyard"},
    [154] = {33, "Pinwheel Forest"},
    [155] = {33, "Pinwheel Forest"},
    [156] = {55, "Rumination Field"},
    [157] = {34, "Desert Resort"},
    [158] = {34, "Desert Resort"},
    [159] = {115, "Route Gate"},
    [160] = {35, "Relic Castle"},
    [161] = {35, "Relic Castle"},
    [162] = {35, "Relic Castle"},
    [163] = {35, "Relic Castle"},
    [164] = {35, "Relic Castle"},
    [165] = {35, "Relic Castle"},
    [166] = {35, "Relic Castle"},
    [167] = {35, "Relic Castle"},
    [168] = {35, "Relic Castle"},
    [169] = {35, "Relic Castle"},
    [170] = {35, "Relic Castle"},
    [171] = {35, "Relic Castle"},
    [172] = {35, "Relic Castle"},
    [173] = {35, "Relic Castle"},
    [174] = {35, "Relic Castle"},
    [175] = {35, "Relic Castle"},
    [176] = {35, "Relic Castle"},
    [177] = {35, "Relic Castle"},
    [178] = {35, "Relic Castle"},
    [179] = {35, "Relic Castle"},
    [180] = {35, "Relic Castle"},
    [181] = {35, "Relic Castle"},
    [182] = {35, "Relic Castle"},
    [183] = {35, "Relic Castle"},
    [184] = {35, "Relic Castle"},
    [185] = {35, "Relic Castle"},
    [186] = {35, "Relic Castle"},
    [187] = {35, "Relic Castle"},
    [188] = {35, "Relic Castle"},
    [189] = {35, "Relic Castle"},
    [190] = {35, "Relic Castle"},
    [191] = {84, "Cold Storage"},
    [192] = {84, "Cold Storage"},
    [193] = {84, "Cold Storage"},
    [194] = {37, "Chargestone Cave"},
    [195] = {37, "Chargestone Cave"},
    [196] = {37, "Chargestone Cave"},
    [197] = {37, "Chargestone Cave"},
    [198] = {38, "Twist Mountain"},
    [199] = {38, "Twist Mountain"},
    [200] = {38, "Twist Mountain"},
    [201] = {38, "Twist Mountain"},
    [202] = {38, "Twist Mountain"},
    [203] = {38, "Twist Mountain"},
    [204] = {38, "Twist Mountain"},
    [205] = {39, "Dragonspiral Tower"},
    [206] = {39, "Dragonspiral Tower"},
    [207] = {39, "Dragonspiral Tower"},
    [208] = {39, "Dragonspiral Tower"},
    [209] = {39, "Dragonspiral Tower"},
    [210] = {39, "Dragonspiral Tower"},
    [211] = {39, "Dragonspiral Tower"},
    [212] = {39, "Dragonspiral Tower"},
    [213] = {39, "Dragonspiral Tower"},
    [214] = {40, "Victory Road"},
    [215] = {40, "Victory Road"},
    [216] = {40, "Victory Road"},
    [217] = {40, "Victory Road"},
    [218] = {40, "Victory Road"},
    [219] = {40, "Victory Road"},
    [220] = {40, "Victory Road"},
    [221] = {40, "Victory Road"},
    [222] = {40, "Victory Road"},
    [223] = {40, "Victory Road"},
    [224] = {40, "Victory Road"},
    [225] = {40, "Victory Road"},
    [226] = {40, "Victory Road"},
    [227] = {40, "Victory Road"},
    [228] = {40, "Victory Road"},
    [229] = {73, "Trial Chamber"},
    [230] = {61, "Giant Chasm"},
    [231] = {61, "Giant Chasm"},
    [232] = {61, "Giant Chasm"},
    [233] = {61, "Giant Chasm"},
    [234] = {61, "Giant Chasm"},
    [235] = {62, "Liberty Garden"},
    [236] = {62, "Liberty Garden"},
    [237] = {62, "Liberty Garden"},
    [238] = {63, "P2 Laboratory"},
    [239] = {63, "P2 Laboratory"},
    [240] = {71, "Undella Bay"},
    [241] = {116, "Abyssal Ruins"},
    [242] = {116, "Abyssal Ruins"},
    [243] = {116, "Abyssal Ruins"},
    [244] = {116, "Abyssal Ruins"},
    [245] = {116, "Abyssal Ruins"},
    [246] = {116, "Abyssal Ruins"},
    [247] = {116, "Abyssal Ruins"},
    [248] = {116, "Abyssal Ruins"},
    [249] = {64, "Skyarrow Bridge"},
    [250] = {114, "Bridge Gate"},
    [251] = {114, "Bridge Gate"},
    [252] = {114, "Bridge Gate"},
    [253] = {65, "Driftveil Drawbridge"},
    [254] = {66, "Tubeline Bridge"},
    [255] = {67, "Village Bridge"},
    [256] = {67, "Village Bridge"},
    [257] = {67, "Village Bridge"},
    [258] = {67, "Village Bridge"},
    [259] = {67, "Village Bridge"},
    [260] = {67, "Village Bridge"},
    [261] = {67, "Village Bridge"},
    [262] = {67, "Village Bridge"},
    [263] = {68, "Marvelous Bridge"},
    [264] = {45, "N's Castle"},
    [265] = {45, "N's Castle"},
    [266] = {45, "N's Castle"},
    [267] = {45, "N's Castle"},
    [268] = {45, "N's Castle"},
    [269] = {45, "N's Castle"},
    [270] = {45, "N's Castle"},
    [271] = {45, "N's Castle"},
    [272] = {45, "N's Castle"},
    [273] = {45, "N's Castle"},
    [274] = {45, "N's Castle"},
    [275] = {45, "N's Castle"},
    [276] = {45, "N's Castle"},
    [277] = {45, "N's Castle"},
    [278] = {45, "N's Castle"},
    [279] = {nil, "Entralink / Entree Forest"},
    [280] = {75, "Entree Forest"},
    [281] = {75, "Entree Forest"},
    [282] = {75, "Entree Forest"},
    [283] = {75, "Entree Forest"},
    [284] = {75, "Entree Forest"},
    [285] = {75, "Entree Forest"},
    [286] = {75, "Entree Forest"},
    [287] = {75, "Entree Forest"},
    [288] = {75, "Entree Forest"},
    [289] = {9, "Nimbasa City"},
    [290] = {10, "Driftveil City"},
    [291] = {11, "Mistralton City"},
    [292] = {12, "Icirrus City"},
    [293] = {13, "Opelucid City"},
    [294] = {50, "Black City"},
    [295] = {51, "White Forest"},
    [296] = {84, "Cold Storage"},
    [297] = {37, "Chargestone Cave"},
    [298] = {38, "Twist Mountain"},
    [299] = {39, "Dragonspiral Tower"},
    [300] = {61, "Giant Chasm"},
    [301] = {65, "Driftveil Drawbridge"},
    [302] = {66, "Tubeline Bridge"},
    [303] = {68, "Marvelous Bridge"},
    [304] = {18, "Route 5"},
    [305] = {19, "Route 6"},
    [306] = {20, "Route 7"},
    [307] = {21, "Route 8"},
    [308] = {22, "Route 9"},
    [309] = {24, "Route 11"},
    [310] = {25, "Route 12"},
    [311] = {26, "Route 13"},
    [312] = {27, "Route 14"},
    [313] = {28, "Route 15"},
    [314] = {29, "Route 16"},
    [315] = {41, "Lacunosa Town"},
    [316] = {42, "Undella Town"},
    [317] = {14, "Route 1"},
    [318] = {115, "Route Gate"},
    [319] = {15, "Route 2"},
    [320] = {106, "Accumula Gate"},
    [321] = {16, "Route 3"},
    [322] = {16, "Route 3"},
    [323] = {16, "Route 3"},
    [324] = {53, "Wellspring Cave"},
    [325] = {53, "Wellspring Cave"},
    [326] = {17, "Route 4"},
    [327] = {17, "Route 4"},
    [328] = {17, "Route 4"},
    [329] = {18, "Route 5"},
    [330] = {18, "Route 5"},
    [331] = {19, "Route 6"},
    [332] = {19, "Route 6"},
    [333] = {54, "Mistralton Cave"},
    [334] = {54, "Mistralton Cave"},
    [335] = {74, "Guidance Chamber"},
    [336] = {19, "Route 6"},
    [337] = {20, "Route 7"},
    [338] = {56, "Celestial Tower"},
    [339] = {56, "Celestial Tower"},
    [340] = {56, "Celestial Tower"},
    [341] = {56, "Celestial Tower"},
    [342] = {56, "Celestial Tower"},
    [343] = {20, "Route 7"},
    [344] = {20, "Route 7"},
    [345] = {21, "Route 8"},
    [346] = {57, "Moor of Icirrus"},
    [347] = {114, "Bridge Gate"},
    [348] = {22, "Route 9"},
    [349] = {114, "Bridge Gate"},
    [350] = {58, "Shopping Mall"},
    [351] = {58, "Shopping Mall"},
    [352] = {59, "Challenger's Cave"},
    [353] = {59, "Challenger's Cave"},
    [354] = {59, "Challenger's Cave"},
    [355] = {23, "Route 10"},
    [356] = {23, "Route 10"},
    [357] = {23, "Route 10"},
    [358] = {23, "Route 10"},
    [359] = {23, "Route 10"},
    [360] = {23, "Route 10"},
    [361] = {23, "Route 10"},
    [362] = {23, "Route 10"},
    [363] = {23, "Route 10"},
    [364] = {23, "Route 10"},
    [365] = {24, "Route 11"},
    [366] = {114, "Bridge Gate"},
    [367] = {24, "Route 11"},
    [368] = {25, "Route 12"},
    [369] = {114, "Bridge Gate"},
    [370] = {26, "Route 13"},
    [371] = {26, "Route 13"},
    [372] = {107, "Undella Gate"},
    [373] = {26, "Route 13"},
    [374] = {27, "Route 14"},
    [375] = {112, "Black Gate"},
    [376] = {70, "Abundant Shrine"},
    [377] = {70, "Abundant Shrine"},
    [378] = {28, "Route 15"},
    [379] = {112, "Black Gate"},
    [380] = {114, "Bridge Gate"},
    [381] = {60, "Poké Transfer Lab"},
    [382] = {28, "Route 15"},
    [383] = {29, "Route 16"},
    [384] = {114, "Bridge Gate"},
    [385] = {72, "Lostlorn Forest"},
    [386] = {72, "Lostlorn Forest"},
    [387] = {31, "Route 18"},
    [388] = {31, "Route 18"},
    [389] = {4, "Nuvema Town"},
    [390] = {4, "Nuvema Town"},
    [391] = {4, "Nuvema Town"},
    [392] = {4, "Nuvema Town"},
    [393] = {4, "Nuvema Town"},
    [394] = {4, "Nuvema Town"},
    [395] = {4, "Nuvema Town"},
    [396] = {4, "Nuvema Town"},
    [397] = {5, "Accumula Town"},
    [398] = {5, "Accumula Town"},
    [399] = {5, "Accumula Town"},
    [400] = {5, "Accumula Town"},
    [401] = {5, "Accumula Town"},
    [402] = {5, "Accumula Town"},
    [403] = {5, "Accumula Town"},
    [404] = {5, "Accumula Town"},
    [405] = {5, "Accumula Town"},
    [406] = {41, "Lacunosa Town"},
    [407] = {41, "Lacunosa Town"},
    [408] = {41, "Lacunosa Town"},
    [409] = {41, "Lacunosa Town"},
    [410] = {41, "Lacunosa Town"},
    [411] = {41, "Lacunosa Town"},
    [412] = {42, "Undella Town"},
    [413] = {42, "Undella Town"},
    [414] = {42, "Undella Town"},
    [415] = {42, "Undella Town"},
    [416] = {42, "Undella Town"},
    [417] = {42, "Undella Town"},
    [418] = {43, "Anville Town"},
    [419] = {43, "Anville Town"},
    [420] = {43, "Anville Town"},
    [421] = {43, "Anville Town"},
    [422] = {nil, "－－－－－－－－－－"},
    [423] = {30, "Route 17"},
    [424] = {51, "White Forest"},
    [425] = {51, "White Forest"},
    [426] = {51, "White Forest"},
    [427] = {117, "Aspertia City"},
    [428] = {117, "Aspertia City"},
    [429] = {117, "Aspertia City"},
    [430] = {117, "Aspertia City"},
    [431] = {117, "Aspertia City"},
    [432] = {117, "Aspertia City"},
    [433] = {117, "Aspertia City"},
    [434] = {117, "Aspertia City"},
    [435] = {117, "Aspertia City"},
    [436] = {117, "Aspertia City"},
    [437] = {124, "Route 19"},
    [438] = {146, "Aspertia Gate"},
    [439] = {122, "Floccesy Town"},
    [440] = {122, "Floccesy Town"},
    [441] = {122, "Floccesy Town"},
    [442] = {122, "Floccesy Town"},
    [443] = {122, "Floccesy Town"},
    [444] = {130, "Floccesy Ranch"},
    [445] = {130, "Floccesy Ranch"},
    [446] = {125, "Route 20"},
    [447] = {145, "Virbank Gate"},
    [448] = {118, "Virbank City"},
    [449] = {118, "Virbank City"},
    [450] = {118, "Virbank City"},
    [451] = {118, "Virbank City"},
    [452] = {118, "Virbank City"},
    [453] = {145, "Virbank Gate"},
    [454] = {118, "Virbank City"},
    [455] = {118, "Virbank City"},
    [456] = {131, "Virbank Complex"},
    [457] = {131, "Virbank Complex"},
    [458] = {123, "Lentimas Town"},
    [459] = {123, "Lentimas Town"},
    [460] = {123, "Lentimas Town"},
    [461] = {132, "Reversal Mountain"},
    [462] = {133, "Strange House"},
    [463] = {126, "Route 21"},
    [464] = {144, "Marine Tube"},
    [465] = {119, "Humilau City"},
    [466] = {119, "Humilau City"},
    [467] = {119, "Humilau City"},
    [468] = {119, "Humilau City"},
    [469] = {119, "Humilau City"},
    [470] = {119, "Humilau City"},
    [471] = {114, "Bridge Gate"},
    [472] = {119, "Humilau City"},
    [473] = {119, "Humilau City"},
    [474] = {127, "Route 22"},
    [475] = {128, "Route 23"},
    [476] = {128, "Route 23"},
    [477] = {128, "Route 23"},
    [478] = {139, "White Treehollow"},
    [479] = {140, "Black Tower"},
    [480] = {139, "White Treehollow"},
    [481] = {140, "Black Tower"},
    [482] = {139, "White Treehollow"},
    [483] = {140, "Black Tower"},
    [484] = {140, "Black Tower"},
    [485] = {139, "White Treehollow"},
    [486] = {140, "Black Tower"},
    [487] = {139, "White Treehollow"},
    [488] = {8, "Castelia City"},
    [489] = {117, "Aspertia City"},
    [490] = {121, "Join Avenue"},
    [491] = {121, "Join Avenue"},
    [492] = {139, "White Treehollow"},
    [493] = {140, "Black Tower"},
    [494] = {8, "Castelia City"},
    [495] = {129, "Castelia Sewers"},
    [496] = {129, "Castelia Sewers"},
    [497] = {129, "Castelia Sewers"},
    [498] = {129, "Castelia Sewers"},
    [499] = {129, "Castelia Sewers"},
    [500] = {8, "Castelia City"},
    [501] = {8, "Castelia City"},
    [502] = {118, "Virbank City"},
    [503] = {136, "Relic Passage"},
    [504] = {136, "Relic Passage"},
    [505] = {136, "Relic Passage"},
    [506] = {137, "Clay Tunnel"},
    [507] = {137, "Clay Tunnel"},
    [508] = {137, "Clay Tunnel"},
    [509] = {38, "Twist Mountain"},
    [510] = {133, "Strange House"},
    [511] = {133, "Strange House"},
    [512] = {133, "Strange House"},
    [513] = {133, "Strange House"},
    [514] = {133, "Strange House"},
    [515] = {141, "Seaside Cave"},
    [516] = {141, "Seaside Cave"},
    [517] = {142, "Cave of Being"},
    [518] = {143, "Hidden Grotto"},
    [519] = {17, "Route 4"},
    [520] = {17, "Route 4"},
    [521] = {17, "Route 4"},
    [522] = {17, "Route 4"},
    [523] = {17, "Route 4"},
    [524] = {17, "Route 4"},
    [525] = {17, "Route 4"},
    [526] = {17, "Route 4"},
    [527] = {17, "Route 4"},
    [528] = {17, "Route 4"},
    [529] = {17, "Route 4"},
    [530] = {17, "Route 4"},
    [531] = {132, "Reversal Mountain"},
    [532] = {132, "Reversal Mountain"},
    [533] = {132, "Reversal Mountain"},
    [534] = {132, "Reversal Mountain"},
    [535] = {132, "Reversal Mountain"},
    [536] = {132, "Reversal Mountain"},
    [537] = {132, "Reversal Mountain"},
    [538] = {132, "Reversal Mountain"},
    [539] = {132, "Reversal Mountain"},
    [540] = {132, "Reversal Mountain"},
    [541] = {132, "Reversal Mountain"},
    [542] = {132, "Reversal Mountain"},
    [543] = {10, "Driftveil City"},
    [544] = {10, "Driftveil City"},
    [545] = {10, "Driftveil City"},
    [546] = {10, "Driftveil City"},
    [547] = {10, "Driftveil City"},
    [548] = {10, "Driftveil City"},
    [549] = {10, "Driftveil City"},
    [550] = {10, "Driftveil City"},
    [551] = {17, "Route 4"},
    [552] = {135, "Plasma Frigate"},
    [553] = {135, "Plasma Frigate"},
    [554] = {135, "Plasma Frigate"},
    [555] = {135, "Plasma Frigate"},
    [556] = {135, "Plasma Frigate"},
    [557] = {135, "Plasma Frigate"},
    [558] = {135, "Plasma Frigate"},
    [559] = {135, "Plasma Frigate"},
    [560] = {135, "Plasma Frigate"},
    [561] = {135, "Plasma Frigate"},
    [562] = {135, "Plasma Frigate"},
    [563] = {135, "Plasma Frigate"},
    [564] = {135, "Plasma Frigate"},
    [565] = {149, "Underground Ruins"},
    [566] = {120, "Pokéstar Studios"},
    [567] = {120, "Pokéstar Studios"},
    [568] = {120, "Pokéstar Studios"},
    [569] = {133, "Strange House"},
    [570] = {133, "Strange House"},
    [571] = {133, "Strange House"},
    [572] = {133, "Strange House"},
    [573] = {40, "Victory Road"},
    [574] = {120, "Pokéstar Studios"},
    [575] = {135, "Plasma Frigate"},
    [576] = {135, "Plasma Frigate"},
    [577] = {135, "Plasma Frigate"},
    [578] = {135, "Plasma Frigate"},
    [579] = {135, "Plasma Frigate"},
    [580] = {135, "Plasma Frigate"},
    [581] = {135, "Plasma Frigate"},
    [582] = {135, "Plasma Frigate"},
    [583] = {135, "Plasma Frigate"},
    [584] = {147, "Nature Preserve"},
    [585] = {9, "Nimbasa City"},
    [586] = {120, "Pokéstar Studios"},
    [587] = {40, "Victory Road"},
    [588] = {40, "Victory Road"},
    [589] = {40, "Victory Road"},
    [590] = {40, "Victory Road"},
    [591] = {40, "Victory Road"},
    [592] = {40, "Victory Road"},
    [593] = {40, "Victory Road"},
    [594] = {40, "Victory Road"},
    [595] = {40, "Victory Road"},
    [596] = {40, "Victory Road"},
    [597] = {6, "Striaton City"},
    [598] = {7, "Nacrene City"},
    [599] = {42, "Undella Town"},
    [600] = {122, "Floccesy Town"},
    [601] = {13, "Opelucid City"},
    [602] = {40, "Victory Road"},
    [603] = {10, "Driftveil City"},
    [604] = {61, "Giant Chasm"},
    [605] = {67, "Village Bridge"},
    [606] = {49, "Musical Theater"},
    [607] = {37, "Chargestone Cave"},
    [608] = {123, "Lentimas Town"},
    [609] = {149, "Underground Ruins"},
    [610] = {149, "Underground Ruins"},
    [611] = {150, "Rock Peak Chamber"},
    [612] = {151, "Iceberg Chamber"},
    [613] = {152, "Iron Chamber"},
    [614] = {153, "Pledge Grove"},
  },
  b2w2 = {
    [0] = {50, "Black City"},
    [1] = {50, "Black City"},
    [2] = {50, "Black City"},
    [3] = {50, "Black City"},
    [4] = {50, "Black City"},
    [5] = {50, "Black City"},
    [6] = {6, "Striaton City"},
    [7] = {6, "Striaton City"},
    [8] = {6, "Striaton City"},
    [9] = {6, "Striaton City"},
    [10] = {6, "Striaton City"},
    [11] = {6, "Striaton City"},
    [12] = {6, "Striaton City"},
    [13] = {6, "Striaton City"},
    [14] = {6, "Striaton City"},
    [15] = {6, "Striaton City"},
    [16] = {7, "Nacrene City"},
    [17] = {7, "Nacrene City"},
    [18] = {7, "Nacrene City"},
    [19] = {7, "Nacrene City"},
    [20] = {7, "Nacrene City"},
    [21] = {7, "Nacrene City"},
    [22] = {7, "Nacrene City"},
    [23] = {7, "Nacrene City"},
    [24] = {7, "Nacrene City"},
    [25] = {7, "Nacrene City"},
    [26] = {7, "Nacrene City"},
    [27] = {108, "Nacrene Gate"},
    [28] = {8, "Castelia City"},
    [29] = {8, "Castelia City"},
    [30] = {8, "Castelia City"},
    [31] = {8, "Castelia City"},
    [32] = {8, "Castelia City"},
    [33] = {8, "Castelia City"},
    [34] = {8, "Castelia City"},
    [35] = {8, "Castelia City"},
    [36] = {8, "Castelia City"},
    [37] = {8, "Castelia City"},
    [38] = {8, "Castelia City"},
    [39] = {8, "Castelia City"},
    [40] = {8, "Castelia City"},
    [41] = {8, "Castelia City"},
    [42] = {8, "Castelia City"},
    [43] = {8, "Castelia City"},
    [44] = {8, "Castelia City"},
    [45] = {8, "Castelia City"},
    [46] = {8, "Castelia City"},
    [47] = {8, "Castelia City"},
    [48] = {8, "Castelia City"},
    [49] = {8, "Castelia City"},
    [50] = {8, "Castelia City"},
    [51] = {109, "Castelia Gate"},
    [52] = {46, "Royal Unova"},
    [53] = {8, "Castelia City"},
    [54] = {8, "Castelia City"},
    [55] = {8, "Castelia City"},
    [56] = {8, "Castelia City"},
    [57] = {148, "Medal Office"},
    [58] = {8, "Castelia City"},
    [59] = {8, "Castelia City"},
    [60] = {8, "Castelia City"},
    [61] = {8, "Castelia City"},
    [62] = {9, "Nimbasa City"},
    [63] = {9, "Nimbasa City"},
    [64] = {9, "Nimbasa City"},
    [65] = {9, "Nimbasa City"},
    [66] = {47, "Gear Station"},
    [67] = {nil, "Gear Station / Nimbasa City's gym"},
    [68] = {47, "Gear Station"},
    [69] = {47, "Gear Station"},
    [70] = {47, "Gear Station"},
    [71] = {47, "Gear Station"},
    [72] = {47, "Gear Station"},
    [73] = {47, "Gear Station"},
    [74] = {47, "Gear Station"},
    [75] = {48, "Battle Subway"},
    [76] = {48, "Battle Subway"},
    [77] = {49, "Musical Theater"},
    [78] = {49, "Musical Theater"},
    [79] = {9, "Nimbasa City"},
    [80] = {9, "Nimbasa City"},
    [81] = {9, "Nimbasa City"},
    [82] = {9, "Nimbasa City"},
    [83] = {9, "Nimbasa City"},
    [84] = {9, "Nimbasa City"},
    [85] = {9, "Nimbasa City"},
    [86] = {9, "Nimbasa City"},
    [87] = {9, "Nimbasa City"},
    [88] = {9, "Nimbasa City"},
    [89] = {9, "Nimbasa City"},
    [90] = {110, "Nimbasa Gate"},
    [91] = {110, "Nimbasa Gate"},
    [92] = {110, "Nimbasa Gate"},
    [93] = {9, "Nimbasa City"},
    [94] = {9, "Nimbasa City"},
    [95] = {9, "Nimbasa City"},
    [96] = {10, "Driftveil City"},
    [97] = {10, "Driftveil City"},
    [98] = {10, "Driftveil City"},
    [99] = {10, "Driftveil City"},
    [100] = {10, "Driftveil City"},
    [101] = {10, "Driftveil City"},
    [102] = {10, "Driftveil City"},
    [103] = {10, "Driftveil City"},
    [104] = {10, "Driftveil City"},
    [105] = {10, "Driftveil City"},
    [106] = {10, "Driftveil City"},
    [107] = {11, "Mistralton City"},
    [108] = {11, "Mistralton City"},
    [109] = {11, "Mistralton City"},
    [110] = {11, "Mistralton City"},
    [111] = {11, "Mistralton City"},
    [112] = {11, "Mistralton City"},
    [113] = {12, "Icirrus City"},
    [114] = {12, "Icirrus City"},
    [115] = {12, "Icirrus City"},
    [116] = {12, "Icirrus City"},
    [117] = {12, "Icirrus City"},
    [118] = {12, "Icirrus City"},
    [119] = {12, "Icirrus City"},
    [120] = {13, "Opelucid City"},
    [121] = {nil, "Opelucid City / Mistralton City's gym"},
    [122] = {13, "Opelucid City"},
    [123] = {13, "Opelucid City"},
    [124] = {13, "Opelucid City"},
    [125] = {13, "Opelucid City"},
    [126] = {13, "Opelucid City"},
    [127] = {13, "Opelucid City"},
    [128] = {13, "Opelucid City"},
    [129] = {13, "Opelucid City"},
    [130] = {13, "Opelucid City"},
    [131] = {111, "Opelucid Gate"},
    [132] = {111, "Opelucid Gate"},
    [133] = {111, "Opelucid Gate"},
    [134] = {13, "Opelucid City"},
    [135] = {13, "Opelucid City"},
    [136] = {44, "Pokémon League"},
    [137] = {44, "Pokémon League"},
    [138] = {44, "Pokémon League"},
    [139] = {44, "Pokémon League"},
    [140] = {44, "Pokémon League"},
    [141] = {44, "Pokémon League"},
    [142] = {44, "Pokémon League"},
    [143] = {44, "Pokémon League"},
    [144] = {44, "Pokémon League"},
    [145] = {44, "Pokémon League"},
    [146] = {44, "Pokémon League"},
    [147] = {52, "Unity Tower"},
    [148] = {52, "Unity Tower"},
    [149] = {52, "Unity Tower"},
    [150] = {nil, "－－－－－－－－－－"},
    [151] = {nil, "－－－－－－－－－－"},
    [152] = {32, "Dreamyard"},
    [153] = {32, "Dreamyard"},
    [154] = {33, "Pinwheel Forest"},
    [155] = {33, "Pinwheel Forest"},
    [156] = {55, "Rumination Field"},
    [157] = {34, "Desert Resort"},
    [158] = {34, "Desert Resort"},
    [159] = {115, "Route Gate"},
    [160] = {35, "Relic Castle"},
    [161] = {35, "Relic Castle"},
    [162] = {35, "Relic Castle"},
    [163] = {35, "Relic Castle"},
    [164] = {35, "Relic Castle"},
    [165] = {nil, "Relic Castle / Aspertia City's gym"},
    [166] = {35, "Relic Castle"},
    [167] = {35, "Relic Castle"},
    [168] = {35, "Relic Castle"},
    [169] = {35, "Relic Castle"},
    [170] = {35, "Relic Castle"},
    [171] = {35, "Relic Castle"},
    [172] = {35, "Relic Castle"},
    [173] = {35, "Relic Castle"},
    [174] = {35, "Relic Castle"},
    [175] = {35, "Relic Castle"},
    [176] = {nil, "Relic Castle / Virbank City's gym"},
    [177] = {35, "Relic Castle"},
    [178] = {35, "Relic Castle"},
    [179] = {35, "Relic Castle"},
    [180] = {35, "Relic Castle"},
    [181] = {35, "Relic Castle"},
    [182] = {35, "Relic Castle"},
    [183] = {35, "Relic Castle"},
    [184] = {nil, "Relic Castle / Humilau City's gym"},
    [185] = {35, "Relic Castle"},
    [186] = {35, "Relic Castle"},
    [187] = {35, "Relic Castle"},
    [188] = {35, "Relic Castle"},
    [189] = {35, "Relic Castle"},
    [190] = {35, "Relic Castle"},
    [191] = {nil, "PWT / Cold Storage"},
    [192] = {36, "PWT"},
    [193] = {36, "PWT"},
    [194] = {37, "Chargestone Cave"},
    [195] = {37, "Chargestone Cave"},
    [196] = {37, "Chargestone Cave"},
    [197] = {37, "Chargestone Cave"},
    [198] = {38, "Twist Mountain"},
    [199] = {38, "Twist Mountain"},
    [200] = {38, "Twist Mountain"},
    [201] = {38, "Twist Mountain"},
    [202] = {38, "Twist Mountain"},
    [203] = {38, "Twist Mountain"},
    [204] = {38, "Twist Mountain"},
    [205] = {39, "Dragonspiral Tower"},
    [206] = {39, "Dragonspiral Tower"},
    [207] = {39, "Dragonspiral Tower"},
    [208] = {39, "Dragonspiral Tower"},
    [209] = {39, "Dragonspiral Tower"},
    [210] = {39, "Dragonspiral Tower"},
    [211] = {39, "Dragonspiral Tower"},
    [212] = {39, "Dragonspiral Tower"},
    [213] = {39, "Dragonspiral Tower"},
    [214] = {40, "Victory Road"},
    [215] = {40, "Victory Road"},
    [216] = {40, "Victory Road"},
    [217] = {40, "Victory Road"},
    [218] = {40, "Victory Road"},
    [219] = {40, "Victory Road"},
    [220] = {40, "Victory Road"},
    [221] = {40, "Victory Road"},
    [222] = {40, "Victory Road"},
    [223] = {40, "Victory Road"},
    [224] = {40, "Victory Road"},
    [225] = {40, "Victory Road"},
    [226] = {40, "Victory Road"},
    [227] = {40, "Victory Road"},
    [228] = {40, "Victory Road"},
    [229] = {73, "Trial Chamber"},
    [230] = {61, "Giant Chasm"},
    [231] = {61, "Giant Chasm"},
    [232] = {61, "Giant Chasm"},
    [233] = {61, "Giant Chasm"},
    [234] = {61, "Giant Chasm"},
    [235] = {62, "Liberty Garden"},
    [236] = {62, "Liberty Garden"},
    [237] = {62, "Liberty Garden"},
    [238] = {63, "P2 Laboratory"},
    [239] = {63, "P2 Laboratory"},
    [240] = {71, "Undella Bay"},
    [241] = {116, "Abyssal Ruins"},
    [242] = {116, "Abyssal Ruins"},
    [243] = {116, "Abyssal Ruins"},
    [244] = {116, "Abyssal Ruins"},
    [245] = {116, "Abyssal Ruins"},
    [246] = {116, "Abyssal Ruins"},
    [247] = {116, "Abyssal Ruins"},
    [248] = {116, "Abyssal Ruins"},
    [249] = {64, "Skyarrow Bridge"},
    [250] = {114, "Bridge Gate"},
    [251] = {114, "Bridge Gate"},
    [252] = {114, "Bridge Gate"},
    [253] = {65, "Driftveil Drawbridge"},
    [254] = {66, "Tubeline Bridge"},
    [255] = {67, "Village Bridge"},
    [256] = {67, "Village Bridge"},
    [257] = {67, "Village Bridge"},
    [258] = {67, "Village Bridge"},
    [259] = {67, "Village Bridge"},
    [260] = {67, "Village Bridge"},
    [261] = {67, "Village Bridge"},
    [262] = {67, "Village Bridge"},
    [263] = {68, "Marvelous Bridge"},
    [264] = {45, "N's Castle"},
    [265] = {45, "N's Castle"},
    [266] = {45, "N's Castle"},
    [267] = {45, "N's Castle"},
    [268] = {45, "N's Castle"},
    [269] = {45, "N's Castle"},
    [270] = {45, "N's Castle"},
    [271] = {45, "N's Castle"},
    [272] = {45, "N's Castle"},
    [273] = {45, "N's Castle"},
    [274] = {45, "N's Castle"},
    [275] = {45, "N's Castle"},
    [276] = {45, "N's Castle"},
    [277] = {45, "N's Castle"},
    [278] = {45, "N's Castle"},
    [279] = {nil, "Entralink / Entree Forest"},
    [280] = {75, "Entree Forest"},
    [281] = {75, "Entree Forest"},
    [282] = {75, "Entree Forest"},
    [283] = {75, "Entree Forest"},
    [284] = {75, "Entree Forest"},
    [285] = {75, "Entree Forest"},
    [286] = {75, "Entree Forest"},
    [287] = {75, "Entree Forest"},
    [288] = {75, "Entree Forest"},
    [289] = {9, "Nimbasa City"},
    [290] = {10, "Driftveil City"},
    [291] = {11, "Mistralton City"},
    [292] = {12, "Icirrus City"},
    [293] = {13, "Opelucid City"},
    [294] = {50, "Black City"},
    [295] = {51, "White Forest"},
    [296] = {84, "Cold Storage"},
    [297] = {37, "Chargestone Cave"},
    [298] = {38, "Twist Mountain"},
    [299] = {39, "Dragonspiral Tower"},
    [300] = {61, "Giant Chasm"},
    [301] = {65, "Driftveil Drawbridge"},
    [302] = {66, "Tubeline Bridge"},
    [303] = {68, "Marvelous Bridge"},
    [304] = {18, "Route 5"},
    [305] = {19, "Route 6"},
    [306] = {20, "Route 7"},
    [307] = {21, "Route 8"},
    [308] = {22, "Route 9"},
    [309] = {24, "Route 11"},
    [310] = {25, "Route 12"},
    [311] = {26, "Route 13"},
    [312] = {27, "Route 14"},
    [313] = {28, "Route 15"},
    [314] = {29, "Route 16"},
    [315] = {41, "Lacunosa Town"},
    [316] = {42, "Undella Town"},
    [317] = {14, "Route 1"},
    [318] = {115, "Route Gate"},
    [319] = {15, "Route 2"},
    [320] = {106, "Accumula Gate"},
    [321] = {16, "Route 3"},
    [322] = {16, "Route 3"},
    [323] = {16, "Route 3"},
    [324] = {53, "Wellspring Cave"},
    [325] = {53, "Wellspring Cave"},
    [326] = {17, "Route 4"},
    [327] = {17, "Route 4"},
    [328] = {17, "Route 4"},
    [329] = {18, "Route 5"},
    [330] = {18, "Route 5"},
    [331] = {19, "Route 6"},
    [332] = {19, "Route 6"},
    [333] = {54, "Mistralton Cave"},
    [334] = {54, "Mistralton Cave"},
    [335] = {74, "Guidance Chamber"},
    [336] = {19, "Route 6"},
    [337] = {20, "Route 7"},
    [338] = {56, "Celestial Tower"},
    [339] = {56, "Celestial Tower"},
    [340] = {56, "Celestial Tower"},
    [341] = {56, "Celestial Tower"},
    [342] = {56, "Celestial Tower"},
    [343] = {20, "Route 7"},
    [344] = {20, "Route 7"},
    [345] = {21, "Route 8"},
    [346] = {57, "Moor of Icirrus"},
    [347] = {114, "Bridge Gate"},
    [348] = {22, "Route 9"},
    [349] = {114, "Bridge Gate"},
    [350] = {58, "Shopping Mall"},
    [351] = {58, "Shopping Mall"},
    [352] = {59, "Challenger's Cave"},
    [353] = {59, "Challenger's Cave"},
    [354] = {59, "Challenger's Cave"},
    [355] = {23, "Route 10"},
    [356] = {23, "Route 10"},
    [357] = {23, "Route 10"},
    [358] = {23, "Route 10"},
    [359] = {23, "Route 10"},
    [360] = {23, "Route 10"},
    [361] = {23, "Route 10"},
    [362] = {23, "Route 10"},
    [363] = {23, "Route 10"},
    [364] = {23, "Route 10"},
    [365] = {24, "Route 11"},
    [366] = {114, "Bridge Gate"},
    [367] = {24, "Route 11"},
    [368] = {25, "Route 12"},
    [369] = {114, "Bridge Gate"},
    [370] = {26, "Route 13"},
    [371] = {26, "Route 13"},
    [372] = {107, "Undella Gate"},
    [373] = {26, "Route 13"},
    [374] = {27, "Route 14"},
    [375] = {112, "Black Gate"},
    [376] = {70, "Abundant Shrine"},
    [377] = {70, "Abundant Shrine"},
    [378] = {28, "Route 15"},
    [379] = {112, "Black Gate"},
    [380] = {114, "Bridge Gate"},
    [381] = {60, "Poké Transfer Lab"},
    [382] = {28, "Route 15"},
    [383] = {29, "Route 16"},
    [384] = {114, "Bridge Gate"},
    [385] = {72, "Lostlorn Forest"},
    [386] = {72, "Lostlorn Forest"},
    [387] = {31, "Route 18"},
    [388] = {31, "Route 18"},
    [389] = {4, "Nuvema Town"},
    [390] = {4, "Nuvema Town"},
    [391] = {4, "Nuvema Town"},
    [392] = {4, "Nuvema Town"},
    [393] = {4, "Nuvema Town"},
    [394] = {4, "Nuvema Town"},
    [395] = {4, "Nuvema Town"},
    [396] = {4, "Nuvema Town"},
    [397] = {5, "Accumula Town"},
    [398] = {5, "Accumula Town"},
    [399] = {5, "Accumula Town"},
    [400] = {5, "Accumula Town"},
    [401] = {5, "Accumula Town"},
    [402] = {5, "Accumula Town"},
    [403] = {5, "Accumula Town"},
    [404] = {5, "Accumula Town"},
    [405] = {5, "Accumula Town"},
    [406] = {41, "Lacunosa Town"},
    [407] = {41, "Lacunosa Town"},
    [408] = {41, "Lacunosa Town"},
    [409] = {41, "Lacunosa Town"},
    [410] = {41, "Lacunosa Town"},
    [411] = {41, "Lacunosa Town"},
    [412] = {42, "Undella Town"},
    [413] = {42, "Undella Town"},
    [414] = {114, "Bridge Gate"},
    [415] = {42, "Undella Town"},
    [416] = {42, "Undella Town"},
    [417] = {42, "Undella Town"},
    [418] = {43, "Anville Town"},
    [419] = {43, "Anville Town"},
    [420] = {43, "Anville Town"},
    [421] = {43, "Anville Town"},
    [422] = {nil, "－－－－－－－－－－"},
    [423] = {30, "Route 17"},
    [424] = {51, "White Forest"},
    [425] = {51, "White Forest"},
    [426] = {51, "White Forest"},
    [427] = {117, "Aspertia City"},
    [428] = {117, "Aspertia City"},
    [429] = {117, "Aspertia City"},
    [430] = {117, "Aspertia City"},
    [431] = {117, "Aspertia City"},
    [432] = {117, "Aspertia City"},
    [433] = {117, "Aspertia City"},
    [434] = {117, "Aspertia City"},
    [435] = {117, "Aspertia City"},
    [436] = {117, "Aspertia City"},
    [437] = {124, "Route 19"},
    [438] = {146, "Aspertia Gate"},
    [439] = {122, "Floccesy Town"},
    [440] = {122, "Floccesy Town"},
    [441] = {122, "Floccesy Town"},
    [442] = {122, "Floccesy Town"},
    [443] = {122, "Floccesy Town"},
    [444] = {130, "Floccesy Ranch"},
    [445] = {130, "Floccesy Ranch"},
    [446] = {125, "Route 20"},
    [447] = {145, "Virbank Gate"},
    [448] = {118, "Virbank City"},
    [449] = {118, "Virbank City"},
    [450] = {118, "Virbank City"},
    [451] = {118, "Virbank City"},
    [452] = {118, "Virbank City"},
    [453] = {145, "Virbank Gate"},
    [454] = {118, "Virbank City"},
    [455] = {118, "Virbank City"},
    [456] = {131, "Virbank Complex"},
    [457] = {131, "Virbank Complex"},
    [458] = {123, "Lentimas Town"},
    [459] = {123, "Lentimas Town"},
    [460] = {123, "Lentimas Town"},
    [461] = {132, "Reversal Mountain"},
    [462] = {133, "Strange House"},
    [463] = {126, "Route 21"},
    [464] = {144, "Marine Tube"},
    [465] = {119, "Humilau City"},
    [466] = {119, "Humilau City"},
    [467] = {119, "Humilau City"},
    [468] = {119, "Humilau City"},
    [469] = {119, "Humilau City"},
    [470] = {119, "Humilau City"},
    [471] = {114, "Bridge Gate"},
    [472] = {119, "Humilau City"},
    [473] = {119, "Humilau City"},
    [474] = {127, "Route 22"},
    [475] = {128, "Route 23"},
    [476] = {128, "Route 23"},
    [477] = {128, "Route 23"},
    [478] = {139, "White Treehollow"},
    [479] = {140, "Black Tower"},
    [480] = {139, "White Treehollow"},
    [481] = {140, "Black Tower"},
    [482] = {139, "White Treehollow"},
    [483] = {140, "Black Tower"},
    [484] = {140, "Black Tower"},
    [485] = {139, "White Treehollow"},
    [486] = {140, "Black Tower"},
    [487] = {139, "White Treehollow"},
    [488] = {8, "Castelia City"},
    [489] = {117, "Aspertia City"},
    [490] = {121, "Join Avenue"},
    [491] = {121, "Join Avenue"},
    [492] = {139, "White Treehollow"},
    [493] = {140, "Black Tower"},
    [494] = {8, "Castelia City"},
    [495] = {129, "Castelia Sewers"},
    [496] = {129, "Castelia Sewers"},
    [497] = {129, "Castelia Sewers"},
    [498] = {129, "Castelia Sewers"},
    [499] = {129, "Castelia Sewers"},
    [500] = {8, "Castelia City"},
    [501] = {8, "Castelia City"},
    [502] = {118, "Virbank City"},
    [503] = {136, "Relic Passage"},
    [504] = {136, "Relic Passage"},
    [505] = {136, "Relic Passage"},
    [506] = {137, "Clay Tunnel"},
    [507] = {137, "Clay Tunnel"},
    [508] = {137, "Clay Tunnel"},
    [509] = {38, "Twist Mountain"},
    [510] = {133, "Strange House"},
    [511] = {133, "Strange House"},
    [512] = {133, "Strange House"},
    [513] = {133, "Strange House"},
    [514] = {133, "Strange House"},
    [515] = {141, "Seaside Cave"},
    [516] = {141, "Seaside Cave"},
    [517] = {142, "Cave of Being"},
    [518] = {143, "Hidden Grotto"},
    [519] = {17, "Route 4"},
    [520] = {17, "Route 4"},
    [521] = {17, "Route 4"},
    [522] = {17, "Route 4"},
    [523] = {17, "Route 4"},
    [524] = {17, "Route 4"},
    [525] = {17, "Route 4"},
    [526] = {17, "Route 4"},
    [527] = {17, "Route 4"},
    [528] = {17, "Route 4"},
    [529] = {17, "Route 4"},
    [530] = {17, "Route 4"},
    [531] = {132, "Reversal Mountain"},
    [532] = {132, "Reversal Mountain"},
    [533] = {132, "Reversal Mountain"},
    [534] = {132, "Reversal Mountain"},
    [535] = {132, "Reversal Mountain"},
    [536] = {132, "Reversal Mountain"},
    [537] = {132, "Reversal Mountain"},
    [538] = {132, "Reversal Mountain"},
    [539] = {132, "Reversal Mountain"},
    [540] = {132, "Reversal Mountain"},
    [541] = {132, "Reversal Mountain"},
    [542] = {132, "Reversal Mountain"},
    [543] = {10, "Driftveil City"},
    [544] = {10, "Driftveil City"},
    [545] = {10, "Driftveil City"},
    [546] = {10, "Driftveil City"},
    [547] = {10, "Driftveil City"},
    [548] = {10, "Driftveil City"},
    [549] = {10, "Driftveil City"},
    [550] = {10, "Driftveil City"},
    [551] = {17, "Route 4"},
    [552] = {135, "Plasma Frigate"},
    [553] = {135, "Plasma Frigate"},
    [554] = {135, "Plasma Frigate"},
    [555] = {135, "Plasma Frigate"},
    [556] = {135, "Plasma Frigate"},
    [557] = {135, "Plasma Frigate"},
    [558] = {135, "Plasma Frigate"},
    [559] = {135, "Plasma Frigate"},
    [560] = {135, "Plasma Frigate"},
    [561] = {135, "Plasma Frigate"},
    [562] = {135, "Plasma Frigate"},
    [563] = {135, "Plasma Frigate"},
    [564] = {135, "Plasma Frigate"},
    [565] = {149, "Underground Ruins"},
    [566] = {120, "Pokéstar Studios"},
    [567] = {120, "Pokéstar Studios"},
    [568] = {120, "Pokéstar Studios"},
    [569] = {133, "Strange House"},
    [570] = {133, "Strange House"},
    [571] = {133, "Strange House"},
    [572] = {133, "Strange House"},
    [573] = {40, "Victory Road"},
    [574] = {120, "Pokéstar Studios"},
    [575] = {135, "Plasma Frigate"},
    [576] = {135, "Plasma Frigate"},
    [577] = {135, "Plasma Frigate"},
    [578] = {135, "Plasma Frigate"},
    [579] = {135, "Plasma Frigate"},
    [580] = {135, "Plasma Frigate"},
    [581] = {135, "Plasma Frigate"},
    [582] = {135, "Plasma Frigate"},
    [583] = {135, "Plasma Frigate"},
    [584] = {147, "Nature Preserve"},
    [585] = {9, "Nimbasa City"},
    [586] = {120, "Pokéstar Studios"},
    [587] = {40, "Victory Road"},
    [588] = {40, "Victory Road"},
    [589] = {40, "Victory Road"},
    [590] = {40, "Victory Road"},
    [591] = {40, "Victory Road"},
    [592] = {40, "Victory Road"},
    [593] = {40, "Victory Road"},
    [594] = {40, "Victory Road"},
    [595] = {40, "Victory Road"},
    [596] = {40, "Victory Road"},
    [597] = {6, "Striaton City"},
    [598] = {7, "Nacrene City"},
    [599] = {42, "Undella Town"},
    [600] = {122, "Floccesy Town"},
    [601] = {13, "Opelucid City"},
    [602] = {40, "Victory Road"},
    [603] = {10, "Driftveil City"},
    [604] = {61, "Giant Chasm"},
    [605] = {67, "Village Bridge"},
    [606] = {49, "Musical Theater"},
    [607] = {37, "Chargestone Cave"},
    [608] = {123, "Lentimas Town"},
    [609] = {149, "Underground Ruins"},
    [610] = {149, "Underground Ruins"},
    [611] = {150, "Rock Peak Chamber"},
    [612] = {151, "Iceberg Chamber"},
    [613] = {152, "Iron Chamber"},
    [614] = {153, "Pledge Grove"},
  },
}
M.LOC.ROUTE_KEYS = { -- Ortsnamen-Index -> routeKey der Routen-DB (Feature 11)
  bw = { [4] = "nuvema-town", [6] = "striaton-city", [7] = "nacrene-city", [8] = "castelia-city", [10] = "driftveil-city", [12] = "icirrus-city", [14] = "route-1", [15] = "route-2", [16] = "route-3", [17] = "route-4", [18] = "route-5", [19] = "route-6", [20] = "route-7", [21] = "route-8", [22] = "route-9", [23] = "route-10", [24] = "route-11", [25] = "route-12", [26] = "route-13", [27] = "route-14", [28] = "route-15", [29] = "route-16", [30] = "route-17", [31] = "route-18", [32] = "dreamyard", [33] = "pinwheel-forest", [34] = "desert-resort", [35] = "relic-castle", [37] = "chargestone-cave", [38] = "twist-mountain", [39] = "dragonspiral-tower", [40] = "victory-road", [42] = "undella-town", [53] = "wellspring-cave", [54] = "mistralton-cave", [56] = "celestial-tower", [57] = "moor-of-icirrus", [59] = "challengers-cave", [61] = "giant-chasm", [63] = "p2-laboratory", [65] = "driftveil-drawbridge", [67] = "village-bridge", [68] = "marvelous-bridge", [70] = "abundant-shrine", [71] = "undella-bay", [72] = "lostlorn-forest", [77] = "driftveil-city", [79] = "icirrus-city", [81] = "nuvema-town", [84] = "cold-storage", [85] = "chargestone-cave", [86] = "twist-mountain", [87] = "dragonspiral-tower", [88] = "giant-chasm", [89] = "driftveil-drawbridge", [91] = "village-bridge", [92] = "marvelous-bridge", [93] = "route-5", [94] = "route-6", [95] = "route-7", [96] = "route-8", [97] = "route-9", [98] = "route-11", [99] = "route-12", [100] = "route-13", [101] = "route-14", [102] = "route-15", [103] = "route-16", [105] = "undella-town", [134] = "victory-road" },
  b2w2 = { [5] = "accumula-town", [6] = "striaton-city", [7] = "nacrene-city", [8] = "castelia-city", [10] = "driftveil-city", [12] = "icirrus-city", [14] = "route-1", [15] = "route-2", [16] = "route-3", [17] = "route-4", [18] = "route-5", [19] = "route-6", [20] = "route-7", [21] = "route-8", [22] = "route-9", [24] = "route-11", [25] = "route-12", [26] = "route-13", [27] = "route-14", [28] = "route-15", [29] = "route-16", [30] = "route-17", [31] = "route-18", [32] = "dreamyard", [33] = "pinwheel-forest", [34] = "desert-resort", [35] = "relic-castle", [37] = "chargestone-cave", [38] = "twist-mountain", [39] = "dragonspiral-tower", [40] = "victory-road", [42] = "undella-town", [53] = "wellspring-cave", [54] = "mistralton-cave", [56] = "celestial-tower", [57] = "moor-of-icirrus", [61] = "giant-chasm", [63] = "p2-laboratory", [65] = "driftveil-drawbridge", [67] = "village-bridge", [68] = "marvelous-bridge", [70] = "abundant-shrine", [71] = "undella-bay", [72] = "lostlorn-forest", [77] = "driftveil-city", [79] = "icirrus-city", [85] = "chargestone-cave", [86] = "twist-mountain", [87] = "dragonspiral-tower", [88] = "giant-chasm", [89] = "driftveil-drawbridge", [91] = "village-bridge", [92] = "marvelous-bridge", [93] = "route-5", [94] = "route-6", [95] = "route-7", [96] = "route-8", [97] = "route-9", [98] = "route-11", [99] = "route-12", [100] = "route-13", [101] = "route-14", [102] = "route-15", [103] = "route-16", [105] = "undella-town", [117] = "aspertia-city", [118] = "virbank-city", [119] = "humilau-city", [122] = "floccesy-town", [124] = "route-19", [125] = "route-20", [126] = "route-21", [127] = "route-22", [128] = "route-23", [129] = "castelia-sewers", [130] = "floccesy-ranch", [131] = "virbank-complex", [132] = "reversal-mountain", [133] = "strange-house", [134] = "victory-road", [136] = "relic-passage", [137] = "clay-tunnel", [141] = "seaside-cave", [147] = "nature-sanctuary", [149] = "underground-ruins" },
}
-- @@GEN5-LOCATIONS-END
-- ============================================================================================================

return M
