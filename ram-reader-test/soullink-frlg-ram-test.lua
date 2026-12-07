-- SoullinkTracker RAM Reader - Proof of Concept for Pokemon FireRed / LeafGreen (GBA)
--
-- What this does:
--   1. Reads the 6 player party slots and prints their species.
--   2. Reads the full "caught" Pokedex bitfield (species you've ever caught, whether
--      currently on your team, boxed, dead, or released).
--   3. Detects wild encounters AS THEY HAPPEN: the moment a wild battle starts, it reads
--      the opposing Pokemon's species and your current route, and logs it - regardless
--      of whether you go on to catch it, flee, or your team is already full (so the
--      catch overflows straight into the PC box). This matters for Soullink rules: the
--      first wild encounter on a route "counts" even if you don't catch it, so we can't
--      rely on reading your party/box after the fact - we have to catch the encounter
--      at battle-start time, before the outcome is decided.
--
--   4. Sends the same encounter/caught events to a local bridge program (bridge/bridge.js,
--      "Bridge v2") over a TCP socket. The bridge is a pure relay since 2026-09: it only
--      buffers the events; the tracker page (tab LIVE) fetches them from the bridge and asks
--      the player "Eintragen?". Make sure the bridge is running (bridge/start.bat) and that
--      BRIDGE_HOST/BRIDGE_PORT below match its printed address.
--   5. Sends a small {type="heartbeat"} every ~5 s so the tracker can show "Lua aktiv".
--
-- Events (JSON, POST /):
--   {type="encounter", species, mapBank, mapNumber, level?, flags, again?}   wild battle started
--   {type="caught",    species, mapBank, mapNumber, again?}                  that wild battle ended with a catch
--   again = 1: a later wild battle on a route already reported this session (see SEND_REPEATS)
--   {type="static",    species, mapBank, mapNumber}                  mon appeared in party without a detected wild battle (gift/starter/fossil/trade)
--                                                                     AND its species was not in the caught-Pokedex before (box/daycare swaps are ignored)
--   ACHTUNG: "species" ist der INTERNE Gen-3-Artindex (nicht die National-Dex-Nummer!). Für #1-251
--   ist beides gleich, ab Hoenn nicht (intern 277 = Treecko = National #252, 252-276 sind leere
--   Unown-Platzhalter). Die Umrechnung macht der Tracker (pokefirered include/constants/species.h).
--
-- How to use:
--   1. Start the bridge first: double-click bridge/start.bat (or `node bridge.js` in bridge/).
--   2. Open mGBA, load a FireRed or LeafGreen ROM, with an existing save that already
--      has at least one Pokemon (needed to read your own Trainer ID reliably).
--   3. Tools -> Scripting -> Load script... -> select this file.
--   4. Open Tools -> Scripting -> Script Viewer to see output (also still prints locally).
--   5. Play normally. Wild encounters print and get sent to the bridge ~0.5 s after a wild
--      battle starts. Set DEBUG = true below for the old party/dex/debug dump every ~5 s.
--
-- Version assumptions (IMPORTANT): all fixed addresses below are for the US/EU-English
-- FireRed/LeafGreen layout (SaveBlock pointers at 0x03005008/0x0300500C). The German
-- "Feuerrote" uses different SaveBlock pointers (0x03004F58/0x03004F5C per Ironmon-Tracker's
-- GameAddresses/Pokemon Feuerrote.json) - this script is NOT adapted for it yet.
--
-- RAM addresses and structure verified against:
--   - https://datacrystal.tcrf.net/wiki/Pok%C3%A9mon_3rd_Generation/Pok%C3%A9mon_FireRed_and_LeafGreen/RAM_map
--   - https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_data_structure_(Generation_III)
--   - https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_data_substructures_(Generation_III)
--   - Wild-vs-trainer detection technique (compare opponent's OT ID to your own) borrowed
--     conceptually from the open-source Ironmon-Tracker project (UTDZac/Ironmon-Tracker),
--     re-verified against the actual FireRed RAM addresses ourselves rather than copied.

-- Bridge connection (see bridge.js). Client connection pattern verified against the
-- working example at nikouu/mGBA-lua-Socket (SocketTest.lua) - socket.tcp() + :connect()
-- + :send() + :close(), not copied, just confirmed the method names are real.
local BRIDGE_HOST = "127.0.0.1"
local BRIDGE_PORT = 7777

-- DEBUG = true: alle ~5 s Party-/Dex-Übersicht in der Konsole und [debug]-Zeilen (Outcome-Byte,
-- Settle-Timer, Kampf-Flags) im Log. Standard aus, damit die wichtigen Zeilen (WILD ENCOUNTER,
-- CAUGHT) nicht im Spam untergehen.
local DEBUG = false

-- SEND_REPEATS = true: auch spätere Wildkämpfe auf einer in dieser Sitzung schon gemeldeten Route senden, mit
-- again = 1 (Dupes-Clause: war die erste Begegnung ein Dupe, zählt die nächste – das entscheidet der Tracker; Kämpfe
-- auf schon belegten Routen verwirft er still). false = wie früher nur der erste Kampf je Route.
local SEND_REPEATS = true

-- Log to both the mGBA console (which scrolls too fast to read live) AND a plain text
-- file next to this script, so you can open the file afterwards and see everything that
-- happened without needing to catch it in the moment.
-- Annahme: neuere mGBA-Versionen (0.10+) kennen script.dir (Ordner dieses Scripts). Fehlt es,
-- landet die Datei im Arbeitsordner von mGBA (pcall, damit ein fehlendes "script" nicht crasht).
local LOG_FILE_PATH = "soullink-log.txt"
pcall(function()
	if type(script) == "table" and type(script.dir) == "string" and #script.dir > 0 then
		LOG_FILE_PATH = script.dir .. "/soullink-log.txt"
	end
end)

local function log(msg)
	console:log(msg)
	local f = io.open(LOG_FILE_PATH, "a")
	if f then
		f:write(os.date("%H:%M:%S") .. "  " .. msg .. "\n")
		f:close()
	end
end

local function toJSON(tbl)
	local parts = {}
	for k, v in pairs(tbl) do
		local valStr
		if type(v) == "string" then
			valStr = '"' .. v .. '"'
		else
			valStr = tostring(v)
		end
		table.insert(parts, '"' .. k .. '":' .. valStr)
	end
	return "{" .. table.concat(parts, ",") .. "}"
end

local function debugLog(msg)
	if DEBUG then log("[debug] " .. msg) end
end

-- Merkt sich, ob die Bridge beim letzten Versuch erreichbar war: Der Heartbeat läuft alle ~5 s,
-- "nicht erreichbar" soll aber nur beim Wechsel einmal im Log stehen, nicht alle 5 s.
local bridgeReachable = nil

local function sendToBridge(event, quiet)
	local ok, err = pcall(function()
		local sock = socket.tcp()
		sock:add("error", function(errMsg)
			if not quiet then log("(bridge send error: " .. tostring(errMsg) .. ")") end
		end)

		if not sock:connect(BRIDGE_HOST, BRIDGE_PORT) then
			if bridgeReachable ~= false or not quiet then
				log("(bridge not reachable at " .. BRIDGE_HOST .. ":" .. BRIDGE_PORT .. " - is bridge/start.bat running?)")
			end
			bridgeReachable = false
			return
		end
		if bridgeReachable == false then log("(bridge reachable again)") end
		bridgeReachable = true

		local body = toJSON(event)
		local request = "POST / HTTP/1.1\r\n"
			.. "Host: " .. BRIDGE_HOST .. "\r\n"
			.. "Content-Type: application/json\r\n"
			.. "Content-Length: " .. #body .. "\r\n"
			.. "Connection: close\r\n\r\n"
			.. body

		sock:send(request)
		sock:close()
	end)

	if not ok and not quiet then
		log("(bridge send failed: " .. tostring(err) .. ")")
	end
end

local PARTY_BASE = {
	0x02024284, 0x020242E8, 0x0202434C, 0x020243B0, 0x02024414, 0x02024478,
}

local ENEMY_PARTY_BASE = {
	0x0202402C, 0x02024090, 0x020240F4, 0x02024158, 0x020241BC, 0x02024220,
}
-- We tried switching to gBattleMons (0x02024a80) as an unencrypted alternative after
-- finding the Mightyena/Slakoth decode bug below, but live testing showed it reads as
-- permanently empty (species=0) for this ROM/version - that address was wrong. Back to
-- the original, confirmed-live ENEMY_PARTY_BASE, now with checksum validation added to
-- readSlot() so we can actually detect a bad decode instead of guessing.

-- SaveBlock2 pointer: your own Trainer ID / Secret ID live at fixed offsets from here.
local SAVEBLOCK2_PTR_ADDR = 0x0300500C
local TRAINER_ID_OFFSET = 0x0A -- 2 bytes
local SECRET_ID_OFFSET = 0x0C  -- 2 bytes
local DEX_CAUGHT_OFFSET = 0x28 -- 52 bytes, 1 bit per species, National Dex order for Gen 3

-- SaveBlock1-ish pointer used for current map info.
local MAP_PTR_ADDR = 0x03005008
local CURRENT_MAP_NUMBER_OFFSET = 0x05 -- WarpData.mapNum (pokefirered include/global.h: SaveBlock1 { Coords16 pos; WarpData location; ... })
local CURRENT_MAP_BANK_OFFSET = 0x04   -- WarpData.mapGroup; vorher waren beide Offsets vertauscht (Log zeigte "19-3" statt "3-19" = Route 1)

-- gBattleOutcome: 0 = still in battle, 1 = won, 2 = lost, 4 = fled/ran, 7 = caught.
-- Werte: pokefirered include/constants/battle.h (B_OUTCOME_WON 1, B_OUTCOME_LOST 2, B_OUTCOME_DREW 3,
-- B_OUTCOME_RAN 4, B_OUTCOME_PLAYER_TELEPORTED 5, B_OUTCOME_MON_FLED 6, B_OUTCOME_CAUGHT 7,
-- B_OUTCOME_NO_SAFARI_BALLS 8, B_OUTCOME_FORFEITED 9, B_OUTCOME_MON_TELEPORTED 10).
-- KORREKTUR 2026-09-28: Hier stand 0x02024D26 – das ist gBattleOutcome von RUBIN/SAPHIR
-- (Ironmon-Tracker GameAddresses/Pokemon Ruby v1.0.json). Für FireRed v1.0 (und laut derselben Quelle
-- auch "Feuerrote") steht dort 0x02023E8A (GameAddresses/Pokemon FireRed v1.0.json, "gBattleOutcome").
-- Das erklärt das alte Log: das Outcome-Byte blieb bei allen ~800 [debug]-Zeilen 0, CAUGHT kam nie.
-- Nicht im Emulator getestet – bei DEBUG = true zeigt das Log, ob das Byte jetzt nach dem Kampf wechselt.
local BATTLE_OUTCOME_ADDR = 0x02023E8A
local BATTLE_OUTCOME_CAUGHT = 7

-- gBattleTypeFlags (u32): FireRed v1.0 0x02022B4C (Ironmon-Tracker GameAddresses/Pokemon FireRed v1.0.json,
-- identisch in "Pokemon Feuerrote.json"). Bits aus pokefirered include/constants/battle.h:
--   (1 << 0) BATTLE_TYPE_DOUBLE        (1 << 1) BATTLE_TYPE_LINK          (1 << 2) BATTLE_TYPE_IS_MASTER (außerhalb Link immer gesetzt)
--   (1 << 3) BATTLE_TYPE_TRAINER       (1 << 4) BATTLE_TYPE_FIRST_BATTLE  (1 << 5) BATTLE_TYPE_LINK_IN_BATTLE
--   (1 << 6) BATTLE_TYPE_MULTI         (1 << 7) BATTLE_TYPE_SAFARI        (1 << 8) BATTLE_TYPE_BATTLE_TOWER
--   (1 << 9) BATTLE_TYPE_OLD_MAN_TUTORIAL  (1 << 10) BATTLE_TYPE_ROAMER   (1 << 11) BATTLE_TYPE_EREADER_TRAINER
--   (1 << 13) BATTLE_TYPE_LEGENDARY / BATTLE_TYPE_GHOST_UNVEILED (zusammen mit GHOST)
--   (1 << 15) BATTLE_TYPE_GHOST        (1 << 16) BATTLE_TYPE_POKEDUDE     (1 << 17) BATTLE_TYPE_WILD_SCRIPTED
--   (1 << 18) BATTLE_TYPE_LEGENDARY_FRLG   (1 << 19) BATTLE_TYPE_TRAINER_TOWER
-- Hinweis: Bit 2 ist NICHT "wild", sondern IS_MASTER; ein eigenes "Wild"-Bit gibt es nicht – wild ist, was
-- kein Trainer-/Link-/Tutorial-Kampf ist. Belege aus pokefirered src/battle_setup.c:
--   DoStandardWildBattle:        gBattleTypeFlags = 0
--   StartScriptedWildBattle:     gBattleTypeFlags = BATTLE_TYPE_WILD_SCRIPTED        (zählt als Encounter)
--   StartLegendaryBattle:        gBattleTypeFlags = LEGENDARY | LEGENDARY_FRLG       (zählt als Encounter)
--   StartOldManTutorialBattle:   gBattleTypeFlags = BATTLE_TYPE_OLD_MAN_TUTORIAL     (kein Encounter)
--   StartTrainerBattle:          gBattleTypeFlags = BATTLE_TYPE_TRAINER (+ FIRST_BATTLE beim frühen Rivalenkampf)
-- src/battle_main.c: CB2_HandleStartBattle ergänzt IS_MASTER; am Kampfende wird nichts zurückgesetzt (die Flags
-- stehen bis zum nächsten Kampf). Die Flags werden jeweils VOR dem Kampfübergang gesetzt, beim Settle-Zeitpunkt
-- (~0,5 s nach dem neuen Gegner) sind sie also aktuell.
local BATTLE_TYPE_FLAGS_ADDR = 0x02022B4C
-- Diese Kämpfe sind KEINE Encounter im Soullink-Sinn:
--   LINK, TRAINER (Rivale im Labor, alle Trainer), BATTLE_TOWER, OLD_MAN_TUTORIAL (Fang-Demo des alten
--   Mannes in Vertania – dessen Wildbrand wäre sonst ein "Encounter"), EREADER_TRAINER, POKEDUDE
--   (Tutorial-Kämpfe), TRAINER_TOWER, GHOST (unerkannte Geister im Pokémon-Turm ohne Silph Scope und der
--   Tragosso-Geist – auch "enthüllt" (GHOST_UNVEILED) nicht fangbar, also kein Encounter).
local NON_ENCOUNTER_BITS = { 1, 3, 8, 9, 11, 15, 16, 19 }

-- Level des Gegners: Der Party-Datensatz ist 100 Byte groß (ENEMY_PARTY_BASE-Abstand 0x64); ab 0x50 folgen
-- die unverschlüsselten Kampfwerte, Level = 1 Byte an 0x54 (Bulbapedia "Pokémon data structure
-- (Generation III)", Abschnitt Party data). Das Spiel schreibt es beim Erzeugen des Pokémon selbst
-- (CalculateMonStats) – wir müssen also nichts aus der Exp ableiten. Gesendet wird es nur bei gültiger
-- Checksumme und Wert 1..100, sonst weggelassen.
local LEVEL_OFFSET = 0x54

local SUBSTRUCTURE_ORDER = {
	[0]  = {"G","A","E","M"}, [1]  = {"G","A","M","E"}, [2]  = {"G","E","A","M"}, [3]  = {"G","E","M","A"},
	[4]  = {"G","M","A","E"}, [5]  = {"G","M","E","A"}, [6]  = {"A","G","E","M"}, [7]  = {"A","G","M","E"},
	[8]  = {"A","E","G","M"}, [9]  = {"A","E","M","G"}, [10] = {"A","M","G","E"}, [11] = {"A","M","E","G"},
	[12] = {"E","G","A","M"}, [13] = {"E","G","M","A"}, [14] = {"E","A","G","M"}, [15] = {"E","A","M","G"},
	[16] = {"E","M","G","A"}, [17] = {"E","M","A","G"}, [18] = {"M","G","A","E"}, [19] = {"M","G","E","A"},
	[20] = {"M","A","G","E"}, [21] = {"M","A","E","G"}, [22] = {"M","E","G","A"}, [23] = {"M","E","A","G"},
}

local function xor32(a, b)
	local result = 0
	local bitval = 1
	for _ = 0, 31 do
		local abit = a % 2
		local bbit = b % 2
		if abit ~= bbit then
			result = result + bitval
		end
		a = (a - abit) / 2
		b = (b - bbit) / 2
		bitval = bitval * 2
	end
	return result
end

local function getBit(value, bitIndex)
	return (value % (2 ^ (bitIndex + 1))) >= (2 ^ bitIndex)
end

local function findGrowthIndex(order)
	for i, name in ipairs(order) do
		if name == "G" then
			return i - 1
		end
	end
end

-- Returns {species, otId, personality, checksumValid} for one party slot, or nil if
-- empty. checksumValid tells you whether to trust `species`: Gen 3 Pokemon store a
-- checksum (sum of all 24 u16 halves of the decrypted 48-byte Data block, mod 0x10000)
-- at offset 0x1C, computed BY THE GAME over the correctly-decrypted data. If our own
-- decrypted checksum doesn't match, our decode is wrong somewhere (this is how we
-- caught, and can now detect instead of silently trusting, the Mightyena/Slakoth bug).
local function readSlot(base)
	local personality = emu:read32(base + 0x00)
	local otId = emu:read32(base + 0x04)

	if personality == 0 then
		return nil
	end

	local key = xor32(personality, otId)

	-- Decrypt all 12 words (48 bytes) of the Data block, not just the one we need for
	-- species, so we can checksum the whole thing.
	local decryptedWords = {}
	local checksum = 0
	for i = 0, 11 do
		local encryptedWord = emu:read32(base + 0x20 + i * 4)
		local decryptedWord = xor32(encryptedWord, key)
		decryptedWords[i] = decryptedWord
		checksum = (checksum + (decryptedWord % 0x10000) + (decryptedWord - decryptedWord % 0x10000) / 0x10000) % 0x10000
	end

	local storedChecksum = emu:read16(base + 0x1C)
	local checksumValid = (checksum == storedChecksum)

	local growthIndex = findGrowthIndex(SUBSTRUCTURE_ORDER[personality % 24])
	local species = decryptedWords[growthIndex * 3] % 0x10000

	-- Level nur bei gültiger Checksumme und plausiblem Wert (siehe LEVEL_OFFSET), sonst nil = nicht senden
	local level = nil
	if checksumValid then
		local lv = emu:read8(base + LEVEL_OFFSET)
		if lv >= 1 and lv <= 100 then level = lv end
	end

	return { species = species, otId = otId, personality = personality, checksumValid = checksumValid, level = level }
end

-- Liefert isEncounter, flags. Nur die oben belegten Bits werden ausgewertet.
local function classifyBattle()
	local flags = emu:read32(BATTLE_TYPE_FLAGS_ADDR)
	for _, b in ipairs(NON_ENCOUNTER_BITS) do
		if getBit(flags, b) then return false, flags end
	end
	return true, flags
end

local function scanParty()
	console:log("--- Party scan (frame " .. emu:currentFrame() .. ") ---")
	for i, base in ipairs(PARTY_BASE) do
		local slot = readSlot(base)
		if slot then
			console:log(string.format("  Slot %d: species #%d", i, slot.species))
		else
			console:log(string.format("  Slot %d: empty", i))
		end
	end
end

local function getOwnTrainerFullId()
	local saveblock2 = emu:read32(SAVEBLOCK2_PTR_ADDR)
	local trainerId = emu:read16(saveblock2 + TRAINER_ID_OFFSET)
	local secretId = emu:read16(saveblock2 + SECRET_ID_OFFSET)
	return secretId * 0x10000 + trainerId
end

-- (vor die Static/Gift-Erkennung verschoben: Lua-"local function" muss vor der ersten Verwendung stehen,
-- checkForStaticGift schickt jetzt auch die Map mit)
local function getCurrentRoute()
	local mapPtr = emu:read32(MAP_PTR_ADDR)
	local mapNumber = emu:read8(mapPtr + CURRENT_MAP_NUMBER_OFFSET)
	local mapBank = emu:read8(mapPtr + CURRENT_MAP_BANK_OFFSET)
	return mapBank, mapNumber
end

-- Static/gift Pokemon detection: Pokemon that enter your party WITHOUT going through a
-- detected wild battle (starter choice, revived fossils, gift Pokemon, hatched eggs,
-- trades). We track which personalities are already "accounted for" - either your
-- starting team (recorded once at script load) or something already logged via the wild
-- battle flow (added there too, see checkForWildEncounter) - and treat any newly
-- appearing, not-yet-accounted-for personality in your party as a static/gift catch.
local accountedForPersonalities = {}
local hasInitializedKnownParty = false

-- Box-Tausch-Schutz (2026-09-28): Die Personality-Liste oben kennt nur das Team beim Laden des Scripts und
-- alles, was seitdem über einen Wildkampf kam. Holt man ein früher gefangenes Pokémon aus der PC-Box oder der
-- Pension, wäre es "unbekannt" und ginge als Geschenk an den Tracker. Deshalb zusätzlich das Caught-Dex-Bit
-- der Art prüfen: Ein echtes Geschenk/Tausch/Fossil setzt das Bit in DEMSELBEN Moment, in dem das Mon ins
-- Team kommt (Annahme nach pokefirered src/script_pokemon_util.c ScriptGiveMon: GiveMonToPlayer, danach
-- GetSetPokedexFlag(FLAG_SET_SEEN/FLAG_SET_CAUGHT); Tausch: src/trade.c; Schlüpfen: src/egg_hatch.c). War das
-- Bit beim letzten Check (<= ~5 s vorher) schon gesetzt, besaß man die Art bereits -> sehr wahrscheinlich
-- ein Box-/Pensions-Mon -> nur Log-Zeile, nichts an die Bridge.
-- Bewusst in Kauf genommen: Ein Geschenk einer Art, die man schon einmal gefangen hatte (z.B. zweites
-- Karpador), wird ebenfalls nicht gemeldet (steht im Log) – lieber ein fehlender Vorschlag als ein falscher.
-- Nicht im Emulator getestet. DEX_CAUGHT_OFFSET und die Bit-Reihenfolge sind aus scanCaughtDex übernommen (DEBUG-Ausgabe);
-- vor dem ersten echten Einsatz einmal mit DEBUG = true prüfen, ob die "Caught (Dex)"-Liste zum Spielstand passt.
local lastDexBytes = nil
local badDecodeTries = 0 -- wie oft ein neues Team-Mon hintereinander nicht sauber dekodiert werden konnte

-- Interner Gen-3-Artindex -> National-Dex, nur der Hoenn-Teil (1-251 sind identisch, 252-276 leere
-- Unown-Platzhalter). Erzeugt aus derselben Reihenfolge wie im Tracker (LIVE_G3_INTERNAL_FROM_277,
-- pokefirered include/constants/species.h) + den National-Nummern des Tracker-Datensatzes.
local HOENN_INTERNAL_TO_NATIONAL = {
	[277]=252, [278]=253, [279]=254, [280]=255, [281]=256, [282]=257, [283]=258, [284]=259, [285]=260, [286]=261, [287]=262, [288]=263,
	[289]=264, [290]=265, [291]=266, [292]=267, [293]=268, [294]=269, [295]=270, [296]=271, [297]=272, [298]=273, [299]=274, [300]=275,
	[301]=290, [302]=291, [303]=292, [304]=276, [305]=277, [306]=285, [307]=286, [308]=327, [309]=278, [310]=279, [311]=283, [312]=284,
	[313]=320, [314]=321, [315]=300, [316]=301, [317]=352, [318]=343, [319]=344, [320]=299, [321]=324, [322]=302, [323]=339, [324]=340,
	[325]=370, [326]=341, [327]=342, [328]=349, [329]=350, [330]=318, [331]=319, [332]=328, [333]=329, [334]=330, [335]=296, [336]=297,
	[337]=309, [338]=310, [339]=322, [340]=323, [341]=363, [342]=364, [343]=365, [344]=331, [345]=332, [346]=361, [347]=362, [348]=337,
	[349]=338, [350]=298, [351]=325, [352]=326, [353]=311, [354]=312, [355]=303, [356]=307, [357]=308, [358]=333, [359]=334, [360]=360,
	[361]=355, [362]=356, [363]=315, [364]=287, [365]=288, [366]=289, [367]=316, [368]=317, [369]=357, [370]=293, [371]=294, [372]=295,
	[373]=366, [374]=367, [375]=368, [376]=359, [377]=353, [378]=354, [379]=336, [380]=335, [381]=369, [382]=304, [383]=305, [384]=306,
	[385]=351, [386]=313, [387]=314, [388]=345, [389]=346, [390]=347, [391]=348, [392]=280, [393]=281, [394]=282, [395]=371, [396]=372,
	[397]=373, [398]=374, [399]=375, [400]=376, [401]=377, [402]=378, [403]=379, [404]=382, [405]=383, [406]=384, [407]=380, [408]=381,
	[409]=385, [410]=386, [411]=358,
}

local function speciesToNational(species)
	if species >= 1 and species <= 251 then return species end
	return HOENN_INTERNAL_TO_NATIONAL[species] -- nil = unbekannt
end

local function readCaughtDexBytes()
	local saveblock2 = emu:read32(SAVEBLOCK2_PTR_ADDR) -- Zeiger jedes Mal neu lesen: FRLG verschiebt die SaveBlocks
	local base = saveblock2 + DEX_CAUGHT_OFFSET
	local bytes = {}
	for i = 0, 51 do bytes[i] = emu:read8(base + i) end
	return bytes
end

local function dexBitSet(bytes, national)
	local idx = national - 1 -- Art #1 = Byte 0, Bit 0 (siehe scanCaughtDex)
	return getBit(bytes[math.floor(idx / 8)] or 0, idx % 8)
end

local function countDexBits(bytes)
	local n = 0
	for i = 0, 51 do
		for bit = 0, 7 do
			if getBit(bytes[i], bit) then n = n + 1 end
		end
	end
	return n
end

local function initializeKnownParty()
	for _, base in ipairs(PARTY_BASE) do
		local slot = readSlot(base)
		if slot then
			accountedForPersonalities[slot.personality] = true
		end
	end
	lastDexBytes = readCaughtDexBytes()
	hasInitializedKnownParty = true
	log("(static/gift detection: recorded your current team and Pokedex as the known baseline)")
end

local function checkForStaticGift()
	if not hasInitializedKnownParty then
		initializeKnownParty()
		return
	end

	local dexNow = readCaughtDexBytes()
	local newSlots = {}
	for i, base in ipairs(PARTY_BASE) do
		local slot = readSlot(base)
		if slot and not accountedForPersonalities[slot.personality] then
			table.insert(newSlots, { index = i, slot = slot })
		end
	end
	local gainedBits = countDexBits(dexNow) - countDexBits(lastDexBytes)

	-- Schlechte Dekodierung (Checksumme falsch, z.B. mitten im Schreiben gelesen): diesen Check auslassen und
	-- den alten Dex-Stand behalten, damit der nächste Versuch (~5 s später) noch gegen den Stand VOR dem
	-- Geschenk vergleicht. Nach 3 Fehlversuchen aufgeben (nur Log), sonst friert der Vergleichsstand ein.
	for _, n in ipairs(newSlots) do
		if not n.slot.checksumValid then
			badDecodeTries = badDecodeTries + 1
			if badDecodeTries < 3 then
				debugLog(string.format("new party member in slot %d not decodable yet (try %d) - retrying", n.index, badDecodeTries))
				return
			end
		end
	end
	badDecodeTries = 0

	-- Mehrere unbekannte Mons auf einmal bzw. mehrere neue Dex-Bits in ~5 s: Das ist kein Geschenk, sondern ein
	-- geladener Spielstand (Script am Titelbildschirm gestartet, dann "Weiter") -> neue Basis, nichts senden.
	-- Ein Geschenk bringt genau ein Mon und höchstens ein neues Bit.
	if #newSlots >= 2 or gainedBits > 1 then
		for _, n in ipairs(newSlots) do accountedForPersonalities[n.slot.personality] = true end
		if #newSlots > 0 then
			log(string.format("(static/gift detection: %d new party members / %d new Pokedex entries at once - looks like a loaded save, new baseline, nothing sent)", #newSlots, gainedBits))
		end
		lastDexBytes = dexNow
		return
	end

	for _, n in ipairs(newSlots) do
		local slot = n.slot
		accountedForPersonalities[slot.personality] = true
		local mapBank, mapNumber = getCurrentRoute()
		local national = speciesToNational(slot.species)
		if not slot.checksumValid then
			log(string.format("(new party member in slot %d could not be decoded reliably - not sent)", n.index))
		elseif national == nil then
			log(string.format("(new party member in slot %d has unknown species #%d - not sent)", n.index, slot.species))
		elseif dexBitSet(lastDexBytes, national) then
			log(string.format(
				"(slot %d: species #%d joined the team, but it was already registered as caught - most likely from the PC box/daycare, not sent as gift)",
				n.index, slot.species
			))
		else
			log(string.format(
				"*** STATIC/GIFT POKEMON *** slot %d: species #%d on map %d-%d (no wild battle was detected for this one)",
				n.index, slot.species, mapBank, mapNumber
			))
			-- Map mitschicken: der Tracker nennt den Link trotzdem "Geschenk: <Name>", die Map hilft beim Nachvollziehen
			sendToBridge({ type = "static", species = slot.species, mapBank = mapBank, mapNumber = mapNumber })
		end
	end
	lastDexBytes = dexNow
end

local function scanCaughtDex()
	local saveblock2 = emu:read32(SAVEBLOCK2_PTR_ADDR)
	local base = saveblock2 + DEX_CAUGHT_OFFSET
	local caught = {}
	for byteIndex = 0, 51 do
		local b = emu:read8(base + byteIndex)
		for bit = 0, 7 do
			if getBit(b, bit) then
				table.insert(caught, byteIndex * 8 + bit + 1) -- FRLG dex flags ARE 1-indexed from bit 0 (unlike GSC's SmallFarFlagAction) - species #1 = byte 0 bit 0
			end
		end
	end
	if #caught == 0 then
		console:log("--- Caught (Dex): none yet ---")
	else
		console:log(string.format("--- Caught (Dex): %d species ---", #caught))
		console:log("  " .. table.concat(caught, ", "))
	end
end

-- Wild-battle edge detection.
--
-- What testing revealed: the underlying battle-data memory NEVER resets to zero after a
-- battle (stale data lingers forever), so a plain "does opponent data exist" check stays
-- true forever after the first battle. We don't try to track "in battle" as a state at
-- all - instead we watch the opponent's personality value for CHANGES. A wild/trainer
-- Pokemon's personality is randomly rolled fresh for every single battle, so a change in
-- that value - to anything other than what we last processed - reliably means "a new
-- battle just started", regardless of whether the previous battle's data was ever cleared.
local lastProcessedPersonality = nil
local pendingEncounter = nil -- {species, mapBank, mapNumber, personality, armed} while awaiting an outcome

-- Startwert: Gegnerdaten, die beim Laden des Scripts schon im RAM stehen, stammen aus einem ALTEN Kampf.
-- Früher wurden sie sofort als neuer Encounter auf der aktuellen Map gemeldet (altes Log: "WILD ENCOUNTER
-- map 3-4" direkt nach "reader loaded" im Labor). Jetzt gelten sie als bereits verarbeitet.
-- Folge (bewusst): ein Kampf, der beim Laden des Scripts schon läuft, wird nicht erfasst.
do
	local stale = readSlot(ENEMY_PARTY_BASE[1])
	if stale then lastProcessedPersonality = stale.personality end
end

local loggedRoutesThisSession = {}
local function routeKey(mapBank, mapNumber)
	return mapBank .. "-" .. mapNumber
end

-- Settle delay: testing showed that reading the instant the personality value changes
-- can catch the struct mid-write, producing garbage. So instead of processing a new
-- personality immediately, we wait for it to hold steady for SETTLE_FRAMES frames in a
-- row before trusting it - and we ALSO now check the checksum before trusting the result.
local SETTLE_FRAMES = 30 -- ~0.5s at normal (1x) speed
local candidatePersonality = nil
local candidateFrame = nil

local function processSettledEncounter(enemySlot, personalityNow)
	lastProcessedPersonality = personalityNow

	local ownId = getOwnTrainerFullId()
	local otIsOwn = enemySlot.otId == ownId
	local flagsSayEncounter, flags = classifyBattle()
	-- Wild = Kampf-Flags sagen "kein Trainer/Link/Tutorial" UND der Gegner trägt die eigene OT-ID
	-- (Wildpokémon werden in pokefirered mit OT_ID_PLAYER_ID erzeugt). Beides muss passen: Stimmen die
	-- Flags nicht (z.B. falsche Adresse bei einer anderen ROM-Version und Trainer-Bit zufällig gesetzt),
	-- geht höchstens ein Encounter verloren (steht dann im Log) – es entsteht aber kein falscher.
	local isWild = flagsSayEncounter and otIsOwn
	local mapBank, mapNumber = getCurrentRoute()
	local key = routeKey(mapBank, mapNumber)
	debugLog(string.format("battle start: flags=0x%08X flagsSayEncounter=%s otIsOwn=%s map %d-%d",
		flags, tostring(flagsSayEncounter), tostring(otIsOwn), mapBank, mapNumber))

	if isWild then
		-- Jeder wilde Gegner, auch der zweite auf derselben Route, ist "kein Geschenk": fängt man ihn und landet
		-- er im Team, soll die Static/Gift-Erkennung ihn nicht zusätzlich melden.
		accountedForPersonalities[personalityNow] = true
	end

	if not enemySlot.checksumValid then
		log(string.format(
			"!!! CHECKSUM MISMATCH - decoded species #%d on map %d-%d is UNRELIABLE, not sending to bridge. Please enter this encounter manually.",
			enemySlot.species, mapBank, mapNumber
		))
		if isWild then loggedRoutesThisSession[key] = true end -- still avoid re-spamming this same bad read
		pendingEncounter = nil
		return
	end

	if isWild and loggedRoutesThisSession[key] and not SEND_REPEATS then
		log(string.format(
			"(wild encounter on map %d-%d ignored - already logged this session, species #%d)",
			mapBank, mapNumber, enemySlot.species
		))
		pendingEncounter = nil
	elseif isWild then
		local again = loggedRoutesThisSession[key] and true or false
		log(string.format(
			"*** WILD ENCOUNTER *** map %d-%d: species #%d%s%s",
			mapBank, mapNumber, enemySlot.species, enemySlot.level and (" Lv. " .. enemySlot.level) or "",
			again and " (again - route already reported this session)" or ""
		))
		-- armed: gBattleOutcome wird erst beim eigentlichen Kampfstart (BattleStartClearSetData, pokefirered
		-- src/battle_main.c) auf 0 gesetzt – zum Settle-Zeitpunkt kann dort noch das Ergebnis des VORIGEN Kampfes
		-- stehen (z.B. 7 = gefangen). Deshalb zählt ein Ergebnis erst, nachdem das Byte einmal 0 war.
		pendingEncounter = {
			species = enemySlot.species, mapBank = mapBank, mapNumber = mapNumber, personality = personalityNow,
			armed = emu:read8(BATTLE_OUTCOME_ADDR) == 0, again = again,
		}
		loggedRoutesThisSession[key] = true
		sendToBridge({
			type = "encounter", species = enemySlot.species, mapBank = mapBank, mapNumber = mapNumber,
			level = enemySlot.level, flags = flags, -- level = nil -> Feld fehlt im JSON
			again = again and 1 or nil,
		})
	elseif flagsSayEncounter and not otIsOwn then
		log(string.format(
			"(battle on map %d-%d looks wild by flags, but opponent OT-ID is not yours - not logging, please enter manually if it was a wild encounter)",
			mapBank, mapNumber
		))
		pendingEncounter = nil
	else
		log(string.format(
			"(trainer/tutorial battle started, map %d-%d, flags 0x%X, not logging as encounter)",
			mapBank, mapNumber, flags
		))
		pendingEncounter = nil
	end
end

local function checkForWildEncounter()
	local enemySlot1 = readSlot(ENEMY_PARTY_BASE[1])
	local personalityNow = enemySlot1 and enemySlot1.personality or nil

	if enemySlot1 ~= nil and personalityNow ~= lastProcessedPersonality then
		if personalityNow ~= candidatePersonality then
			-- First time seeing this particular new value - start the settle timer,
			-- don't act on it yet.
			candidatePersonality = personalityNow
			candidateFrame = emu:currentFrame()
		elseif emu:currentFrame() - candidateFrame >= SETTLE_FRAMES then
			-- Held steady long enough - do a fresh read now and treat THIS as the real,
			-- final battle data.
			candidatePersonality = nil
			candidateFrame = nil

			local settledSlot = readSlot(ENEMY_PARTY_BASE[1])
			if settledSlot ~= nil and settledSlot.personality == personalityNow then
				processSettledEncounter(settledSlot, personalityNow)
			end
			-- If it changed again during the wait (battle already over, or another new
			-- battle started), just skip - the next frame's change-detection picks it up.
		end
	end

	-- Separately (not tied to the personality change above), watch for an outcome to
	-- appear while we have a pending wild encounter waiting for its result. We check
	-- this every single frame so we don't miss a value that only holds briefly.
	if pendingEncounter then
		local outcome = emu:read8(BATTLE_OUTCOME_ADDR)
		if not pendingEncounter.armed then
			if outcome == 0 then pendingEncounter.armed = true end
		elseif outcome ~= 0 then
			if outcome == BATTLE_OUTCOME_CAUGHT then
				log(string.format(
					"*** CAUGHT *** map %d-%d: species #%d",
					pendingEncounter.mapBank, pendingEncounter.mapNumber, pendingEncounter.species
				))
				sendToBridge({ type = "caught", species = pendingEncounter.species, mapBank = pendingEncounter.mapBank, mapNumber = pendingEncounter.mapNumber,
					again = pendingEncounter.again and 1 or nil })
				-- So the static/gift check below doesn't ALSO flag this same catch as a
				-- "no battle detected" gift once it shows up in the party scan.
				accountedForPersonalities[pendingEncounter.personality] = true
			else
				local outcomeNames = { [1] = "won (not caught)", [2] = "blacked out", [3] = "draw", [4] = "fled/ran", [5] = "teleported", [6] = "wild mon fled", [8] = "out of Safari Balls", [10] = "wild mon teleported" }
				log(string.format(
					"--- Not caught (%s) --- map %d-%d: species #%d",
					outcomeNames[outcome] or ("outcome code " .. outcome),
					pendingEncounter.mapBank, pendingEncounter.mapNumber, pendingEncounter.species
				))
			end
			pendingEncounter = nil
		end
	end
end

callbacks:add("frame", function()
	-- Check every frame so we don't miss a battle transition or a briefly-held outcome value.
	checkForWildEncounter()

	-- Alle ~5 s (300 Frames bei 1x): Static/Gift-Prüfung + Heartbeat an die Bridge ("Lua aktiv" im Tracker).
	-- Party-/Dex-Übersicht und [debug]-Zeilen nur mit DEBUG = true.
	if emu:currentFrame() % 300 == 0 then
		checkForStaticGift()
		sendToBridge({ type = "heartbeat" }, true)

		if DEBUG then
			scanParty()
			scanCaughtDex()
			-- show whether we're waiting on an outcome, and what the outcome address
			-- currently reads, so we can see whether it ever leaves 0 while pending.
			if pendingEncounter then
				debugLog(string.format(
					"pending encounter: species #%d on map %d-%d, armed=%s, current outcome byte = %d",
					pendingEncounter.species, pendingEncounter.mapBank, pendingEncounter.mapNumber,
					tostring(pendingEncounter.armed), emu:read8(BATTLE_OUTCOME_ADDR)
				))
			else
				debugLog("no pending encounter, outcome byte = " .. emu:read8(BATTLE_OUTCOME_ADDR)
					.. string.format(", battle flags = 0x%08X", emu:read32(BATTLE_TYPE_FLAGS_ADDR)))
			end

			-- raw enemy party slot 1 state, to see the settle-timer's own state
			-- (candidate value + how many frames it's held) alongside the raw memory.
			local rawPersonality = emu:read32(ENEMY_PARTY_BASE[1])
			debugLog(string.format(
				"enemy slot 1 raw personality=0x%08X | lastProcessed=%s candidate=%s heldFor=%s frames",
				rawPersonality,
				lastProcessedPersonality and string.format("0x%08X", lastProcessedPersonality) or "nil",
				candidatePersonality and string.format("0x%08X", candidatePersonality) or "nil",
				candidateFrame and tostring(emu:currentFrame() - candidateFrame) or "n/a"
			))
		end
	end
end)

sendToBridge({ type = "hello" }, true)
log("SoullinkTracker RAM reader loaded - tracking wild encounters, catches and gifts (DEBUG=" .. tostring(DEBUG) .. ").")
