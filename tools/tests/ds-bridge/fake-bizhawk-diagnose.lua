-- Startet lua/soullink-ds-diagnose.lua in einer nachgebauten BizHawk-Umgebung (memory/emu/gui/forms/input/event),
-- ohne Emulator. Der Speicher ist NUR lesbar: jeder Schreibversuch (memory.write*, writebyte …) wird gezählt.
--   lua5.4 tools/tests/ds-bridge/fake-bizhawk-diagnose.lua <szenario> <tempOrdner>
--   szenario "gen5de": Schwarz DE (IRBD). Trainer-ID an der belegten DE-Adresse; "wahre" (versteckte) Adressen battleStatus/doubleTripleFlag
--                      = EN − 0xC4, dazu Störwerte (Zähler, zufällig passende Werte). Ablauf: Oberwelt (Taste
--                      Ziffernblock 1) → Wildkampf → Fang bei vollem Team (Box) → Ortwechsel → Trainerkampf →
--                      Wildkampf → Trainerkampf → Doppelkampf → „Fertig“.
--   szenario "gen4dbl": Platin DE (CPUD): zwei Doppel-Wildkämpfe mit Partner (zweite Gegner-Party = Party ENEMY_2 =
--                      Gegner-Slot 1 + 2·0x5B0, wie gen4.lua), ein Trainerkampf, ein Wildkampf mit vollem Team und Fang
--                      direkt in die Box (Box 1 Platz 3 laut gen4.BOX).
--   szenario "gen4jp":  Platin JP (CPUJ): Anker bei der (jetzt belegten) Verschiebung −0xC00.
--   szenario "gen4ko":  Platin KO (CPUK): nur der Real96-Spielstand-Zeiger KO zeigt auf den Spielstand (Messung).
-- Ergebnis: <tempOrdner>/diag-log.txt (Log des Scripts), <tempOrdner>/fake-result.txt (Schreibversuche, gui.text …).
-- Genutzt von tools/tests/ds-diagnose.mjs.

local here = (arg and arg[0] or ""):match("^(.*)[/\\][^/\\]*$") or "."
local repo = here .. "/../../.."
local scenario, tempDir = arg[1] or "gen5de", arg[2] or "/tmp"
local pkm = assert(loadfile(here .. "/pkm45.lua"))()

-- ---------- Fake-RAM (Main RAM, 4 MB, sparse), nur lesbar ----------
local RAM = {}
local SIZE = 0x400000
local writes, commCalls, guiCalls, lastGui = 0, 0, 0, {}
local function w(addr, size, v) for i = 0, size - 1 do RAM[addr - 0x02000000 + i] = (v >> (8 * i)) & 0xFF end end
local function wbytes(addr, t) for i = 1, #t do RAM[addr - 0x02000000 + i - 1] = t[i] end end
local function r8(o) return RAM[o] or 0 end
local function dom(d) assert(d == "Main RAM", "falsche Domain " .. tostring(d)) end
local function forbidden() writes = writes + 1; error("Schreibzugriff auf den Emulator-Speicher!") end

memory = {
	getmemorydomainsize = function(d) dom(d); return SIZE end,
	read_u8 = function(o, d) dom(d); return r8(o) end,
	read_u16_le = function(o, d) dom(d); return r8(o) | (r8(o + 1) << 8) end,
	read_u32_le = function(o, d) dom(d); return r8(o) | (r8(o + 1) << 8) | (r8(o + 2) << 16) | (r8(o + 3) << 24) end,
	read_bytes_as_array = function(o, len, d) dom(d); local t = {}; for i = 0, len - 1 do t[i + 1] = RAM[o + i] or 0 end; return t end,
	write_u8 = forbidden, write_u16_le = forbidden, write_u32_le = forbidden, writebyte = forbidden,
	write_bytes_as_array = forbidden, write_bytes_as_dict = forbidden, write_s8 = forbidden,
}
mainmemory = setmetatable({}, { __index = function() return forbidden end })

local frame = 0
local MAX_FRAMES = 700
local at = {}         -- Frame -> Funktion (Spielgeschehen)
local keysAt = {}     -- Frame -> Tasten, die in diesem Frame gedrückt sind
local clicks = {}     -- Frame -> Knopf-Beschriftung (Anfang)
local buttons = {}
local exitFns = {}
emu = {
	getsystemid = function() return "NDS" end,
	framecount = function() return frame end,
	frameadvance = function()
		frame = frame + 1
		if at[frame] then at[frame]() end
		if clicks[frame] then
			local found = false
			for _, b in ipairs(buttons) do if b.caption:find(clicks[frame], 1, true) then b.fn(); found = true end end
			assert(found, "Knopf nicht gefunden: " .. clicks[frame])
		end
		if frame >= MAX_FRAMES then error("__END__", 0) end
	end,
}
gui = { text = function(x, y, s) guiCalls = guiCalls + 1; lastGui[#lastGui + 1] = s; if #lastGui > 40 then table.remove(lastGui, 1) end end }
forms = {
	newform = function() return 1 end,
	button = function(form, caption, fn) buttons[#buttons + 1] = { caption = caption, fn = fn }; return #buttons + 1 end,
	destroy = function() end,
}
input = { get = function() local k = {}; for _, n in ipairs(keysAt[frame] or {}) do k[n] = true end; return k end }
event = { onexit = function(fn) exitFns[#exitFns + 1] = fn end }
-- Das Diagnose-Script darf NICHT senden: jede comm-Funktion wird gezählt
comm = setmetatable({}, { __index = function() return function() commCalls = commCalls + 1 end end })
print = function(...) local f = io.open(tempDir .. "/fake-console.txt", "a"); if f then f:write(table.concat({ ... }, "\t") .. "\n"); f:close() end end
SOULLINK_DS_DIAG_LOG_FILE = tempDir .. "/diag-log.txt"

local function code32(s) return s:byte(1) | (s:byte(2) << 8) | (s:byte(3) << 16) | (s:byte(4) << 24) end
-- Party-Pokémon (220 = Gen 5, 236 = Gen 4) bzw. Box-Pokémon (136), verschlüsselt wie im Spiel
local function mon(o)
	local size = o.size or 220
	local t = {}
	for i = 1, size do t[i] = 0 end
	local function put(off, n, v) for i = 0, n - 1 do t[off + i + 1] = (v >> (8 * i)) & 0xFF end end
	put(0, 4, o.pid); put(0x08, 2, o.species); put(0x0C, 2, o.tid or 12345); put(0x0E, 2, o.sid or 54321)
	for i = 0x10, 0x37 do t[i + 1] = (o.pid >> ((i % 4) * 8)) & 0xFF end -- etwas „Rauschen“ in den Blöcken
	if size > 136 then put(0x8C, 1, o.level or 5); put(0x8E, 2, 20); put(0x90, 2, 20) end
	return pkm.encryptRaw(t)
end
local function keys(f, list) keysAt[f] = list end
local function hold(f, list) for i = f, f + 2 do keysAt[i] = list end end

if scenario == "gen5de" then
	MAX_FRAMES = 4400
	local gen5 = assert(loadfile(repo .. "/lua/gen5.lua"))()
	local A = gen5.PROFILES.BLACK_DE.addr
	local EN = gen5.PROFILES.BLACK_EN.addr
	-- Trainer-ID an der belegten DE-Adresse (EN - 0xC0, gen5.lua BW_BLACK_DE); battleStatus/doubleTripleFlag weiter
	-- „versteckt“ bei EN - 0xC4 (für DE nicht belegt, der Messmodus soll sie finden). Störer für die Trainer-ID: EN - 0xC4.
	local BS, TID, DTF = EN.battleStatus - 0xC4, A.enemyTrainerId, EN.doubleTripleFlag - 0xC4
	local BOX = A.box + 0x1000 + 3 * 136 -- Box 2, Platz 4 (belegte Box-Lage, gen5.lua M.SAVE)
	for s = 0, 5 do local i = 495 + s - 1; local a = A.dexCaught + (i >> 3); w(a, 1, (RAM[a - 0x02000000] or 0) | (1 << (i & 7))) end
	w(0x023FFE0C, 4, code32("IRBD"))
	w(A.partyCount, 1, 6)
	for s = 0, 5 do wbytes(A.party + s * 220, mon({ pid = 0x0A0B0C00 + s * 0x01010101, species = 495 + s, level = 10 + s })) end
	w(A.zoneChild, 2, 317)
	w(BS, 2, 0x2800); w(TID, 2, 0); w(DTF, 1, 0)
	w(EN.battleStatus - 0x20, 2, 5) -- konstant: kein Schalter
	local segVal = 0x10              -- Störer an EN+0: pro Abschnitt ein neuer Wert (unterscheidet zufällig, aber nicht 0x2100)
	local function newSeg() segVal = segVal + 1; w(EN.battleStatus, 2, segVal) end
	newSeg()
	-- Zähler (ändert sich jeden Frame) an EN − 0xC0
	local realAdvance = emu.frameadvance
	emu.frameadvance = function() w(EN.battleStatus - 0xC0, 2, frame & 0xFFFF); return realAdvance() end
	local function battle(o)
		w(A.battleIndicator, 1, 0x41); w(BS, 2, 0x2100); w(TID, 2, o.tid); w(DTF, 1, o.double and 1 or 0)
		w(EN.enemyTrainerId - 0xC4, 2, o.decoy)
		w(A.enemyCount, 1, #o.mons)
		for i, m in ipairs(o.mons) do wbytes(A.enemyParty + (i - 1) * 220, m) end
		newSeg()
	end
	local function over() w(A.battleIndicator, 1, 0); w(BS, 2, 0x2800); w(DTF, 1, 0); newSeg() end
	hold(150, { "NumberPad1" })                                                        -- Oberwelt per Ziffernblock
	at[400] = function() battle({ tid = 0, decoy = 0, mons = { mon({ pid = 0x11111111, species = 504, level = 3 }) } }) end
	clicks[420] = "Wildkampf"
	at[900] = function() over(); wbytes(BOX, mon({ pid = 0x11111111, species = 504, size = 136 })) end -- Fang, Team voll -> Box
	clicks[920] = "Oberwelt"
	at[1000] = function() w(A.zoneChild, 2, 389) end                                   -- Ortwechsel: Avenitia
	at[1300] = function() battle({ tid = 57, decoy = 7, mons = { mon({ pid = 0x22222222, species = 506, level = 6, tid = 999, sid = 888 }) } }) end
	clicks[1320] = "Trainerkampf"
	at[1800] = over
	clicks[1820] = "Oberwelt"
	at[2100] = function() battle({ tid = 0, decoy = 7, mons = { mon({ pid = 0x33333333, species = 519, level = 4 }) } }) end
	clicks[2120] = "Wildkampf"
	at[2600] = over
	clicks[2620] = "Oberwelt"
	at[2900] = function() battle({ tid = 102, decoy = 0, mons = { mon({ pid = 0x44444444, species = 509, level = 7, tid = 4242, sid = 1 }) } }) end
	clicks[2920] = "Trainerkampf"
	at[3400] = over
	clicks[3420] = "Oberwelt"
	at[3600] = function() battle({ tid = 0, decoy = 3, double = true, mons = { mon({ pid = 0x55555555, species = 531, level = 8 }), mon({ pid = 0x66666666, species = 532, level = 9 }) } }) end
	clicks[3620] = "Doppelkampf"
	at[4100] = over
	clicks[4120] = "Oberwelt"
	clicks[4300] = "Fertig"
elseif scenario == "gen4dbl" or scenario == "gen4jp" or scenario == "gen4ko" then
	local gen4 = assert(loadfile(repo .. "/lua/gen4.lua"))()
	local L = gen4.LAYOUT.platinum
	local codes = { gen4dbl = "CPUD", gen4jp = "CPUJ", gen4ko = "CPUK" }
	local ANCHOR = 0x02270000
	w(0x023FFE0C, 4, code32(codes[scenario]))
	if scenario == "gen4ko" then
		-- KO: kein pokebot-Offset; Real96-Spielstand-Zeiger KO (Pt_RNG_BizHawk.lua) zeigt auf den Spielstand = Anker (Pt: +0)
		w(gen4.R96_SAVE_PTR.platinum.KO, 4, ANCHOR - gen4.SAVE_TO_ANCHOR.platinum)
	else
		local off = gen4.LANG_OFFSET.platinum[scenario == "gen4jp" and "JP" or "DE"]
		w(L.anchorPtr + off, 4, ANCHOR)
		-- Real96-Spielstand-Zeiger derselben Sprache zeigt auf denselben Spielstand (Gegenprobe anchorR96)
		w(gen4.R96_SAVE_PTR.platinum[scenario == "gen4jp" and "JP" or "DE"], 4, ANCHOR - gen4.SAVE_TO_ANCHOR.platinum)
	end
	w(ANCHOR + L.partyCount, 1, 3)
	local function teamMon(s) return mon({ size = 236, pid = 0x01020300 + s * 0x01010101, species = 387 + s, level = 12 + s, tid = 11111, sid = 22222 }) end
	for s = 0, 2 do wbytes(ANCHOR + L.partyData + s * 236, teamMon(s)) end
	w(ANCHOR + L.trainerId, 4, 11111 | (22222 << 16))
	w(ANCHOR + L.mapHeader, 2, 342) -- Route 201
	if scenario ~= "gen4dbl" then
		MAX_FRAMES = 700
	else
		MAX_FRAMES = 3200
		local FOEBASE = 0x02300000
		w(gen4.FOE_PTR.platinum.DE, 4, FOEBASE)
		local SLOT1 = FOEBASE + gen4.FOE_OFF.platinum
		local STRIDE = gen4.PARTY_STRIDE.platinum
		local IND = L.battleIndicator + gen4.LANG_OFFSET.platinum.DE
		local function battle(mons, second, tid)
			w(IND, 1, 0x41)
			wbytes(SLOT1 - STRIDE, teamMon(0))                 -- Kampfkopie des Teams (Party BATTLER_PLAYER_1)
			wbytes(SLOT1, mons[1])
			-- Party ENEMY_2 = zwei Parties weiter (pokeplatinum battle_main.c:1071-1073, PokeAByte dynamic_opponent_2)
			if second then wbytes(SLOT1 + 2 * STRIDE, second) else local z = {}; for i = 1, 236 do z[i] = 0 end; wbytes(SLOT1 + 2 * STRIDE, z) end
			w(SLOT1 - 0xA5BE, 2, tid or 0)                       -- Gegner-Trainer-ID (BattleSystem.trainerIDs[1])
		end
		local function over() w(IND, 1, 0) end
		local P = { size = 236, tid = 11111, sid = 22222 }
		local function m(pid, sp, lv, ot, size) local o = { size = size or 236, pid = pid, species = sp, level = lv, tid = ot and ot[1] or P.tid, sid = ot and ot[2] or P.sid }; return mon(o) end
		at[300] = function() battle({ m(0x71717171, 396, 3) }, m(0x72727272, 399, 4)) end
		clicks[320] = "Doppelkampf"
		at[800] = over
		clicks[820] = "Oberwelt"
		at[1000] = function() battle({ m(0x73737373, 403, 5) }, m(0x74747474, 396, 2)) end
		clicks[1020] = "Doppelkampf"
		at[1500] = over
		clicks[1520] = "Oberwelt"
		at[1700] = function() battle({ m(0x75757575, 41, 8, { 777, 666 }) }, nil, 312) end
		clicks[1720] = "Trainerkampf"
		at[2200] = over
		clicks[2220] = "Oberwelt"
		-- Team voll, Wildkampf, Fang direkt in die Box (Box 1 Platz 3 laut gen4.BOX)
		at[2300] = function()
			w(ANCHOR + L.partyCount, 1, 6)
			for s = 3, 5 do wbytes(ANCHOR + L.partyData + s * 236, teamMon(s)) end
		end
		at[2400] = function() battle({ m(0x76767676, 399, 3) }) end
		clicks[2420] = "Wildkampf"
		at[2900] = function()
			over()
			wbytes(ANCHOR + L.partyData + gen4.BOX.platinum.first + 2 * 136, m(0x76767676, 399, 3, nil, 136))
		end
		clicks[2920] = "Oberwelt"
		clicks[3100] = "Fertig"
	end
end

local ok, err = pcall(dofile, repo .. "/lua/soullink-ds-diagnose.lua")
local ended = (not ok and err == "__END__")
if not ok and not ended then
	io.stderr:write("FEHLER: " .. tostring(err) .. "\n")
	os.exit(1)
end
-- „Script stoppen“ wie in BizHawk: onexit-Funktionen aufrufen
for _, fn in ipairs(exitFns) do fn() end
local f = io.open(tempDir .. "/fake-result.txt", "w")
f:write(string.format("frames=%d\nwrites=%d\ncomm=%d\ngui=%d\nbuttons=%d\n", frame, writes, commCalls, guiCalls, #buttons))
f:write("lastGui=" .. table.concat(lastGui, " || ") .. "\n")
f:close()
io.stdout:write(string.format("frames=%d writes=%d comm=%d\n", frame, writes, commCalls))
os.exit(0)
