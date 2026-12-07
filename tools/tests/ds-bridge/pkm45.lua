-- Soullink DS – Gen-4/5-Pokémon-Datenstruktur entschlüsseln (PKM, 136/220/236 Bytes).
--
-- Reines Lua 5.4 (BizHawk >= 2.9, lua5.4 für die Unit-Tests), keine Emulator-Abhängigkeit.
-- REFERENZ-Implementierung für Tests: lua/gen4.lua und lua/gen5.lua bringen ihre eigene Entschlüsselung mit
-- (gen4 portabel für Lua 5.1, gen5 mit nativen Bit-Operatoren). run-tests.lua prüft beide gegen dieses Modul,
-- fake-bizhawk.lua baut damit verschlüsselte Pokémon ins simulierte RAM.
--
-- Quellen (Aufbau und Algorithmus):
--   * Bulbapedia "Pokémon data structure (Generation IV)" / Project Pokémon "PKM Structure (Gen 4/5)"
--   * PKHeX.Core/PKM/Util/PokeCrypto.cs (Decrypt45, CryptArray, Shuffle, BlockPosition)
--   * NDS-Ironmon-Tracker ironmon_tracker/PokemonDataReader.lua (BLOCK_SHUFFLE_ORDER, gleiche Reihenfolge)
--
-- Aufbau eines Party-Eintrags (Gen 4: 236 Bytes, Gen 5: 220 Bytes; Box: 136 Bytes):
--   0x00 u32  PID (Persönlichkeitswert)                     – unverschlüsselt
--   0x04 u16  Flags (Bit 2 = "Bad Egg")                      – unverschlüsselt
--   0x06 u16  Prüfsumme = Summe der 64 u16-Wörter aus 0x08..0x87 (entschlüsselt), & 0xFFFF
--   0x08..0x87  4 Blöcke A/B/C/D à 32 Bytes, VERTAUSCHT und VERSCHLÜSSELT:
--               Reihenfolge sv = ((PID >> 13) & 31) % 24, Verschlüsselung LCRNG mit Startwert = Prüfsumme
--   0x88..     Kampfwerte (nur Party), VERSCHLÜSSELT mit LCRNG, Startwert = PID
-- LCRNG: seed = (seed * 0x41C64E6D + 0x6073) mod 2^32; jedes u16-Wort wird mit (seed >> 16) XOR-verknüpft,
-- der Seed wird VOR jedem Wort weitergeschaltet.
--
-- Wichtige Felder (Offsets im entschlüsselten, entwürfelten Datensatz):
--   0x08 u16 Art (National-Dex, Gen 4: 1–493, Gen 5: 1–649)   0x0A u16 Item
--   0x0C u16 OT-ID (TID)   0x0E u16 OT-SID   0x10 u32 EP   0x14 u8 Freundschaft   0x15 u8 Fähigkeit
--   0x38 u32 IVs; Bit 30 = Ei, Bit 31 = hat Spitznamen
--   0x40 u8  Bit 0 = schicksalhafte Begegnung, Bit 1 = weiblich, Bit 2 = geschlechtslos, Bits 3–7 = Form
--   0x41 u8  Wesen (nur Gen 5)
--   0x88 u32 Status   0x8C u8 Level   0x8E u16 KP aktuell   0x90 u16 KP max   (nur Party)

local M = {}

M.SIZE_BOX = 136
M.SIZE_PARTY_GEN4 = 236
M.SIZE_PARTY_GEN5 = 220
M.BLOCK_SIZE = 32

-- PKHeX BlockPosition: Zeile sv (0..23) – entschlüsselter Block i (A=0,B=1,C=2,D=3) steht im
-- gespeicherten Datensatz an Position BLOCK_POSITION[sv*4 + i + 1].
M.BLOCK_POSITION = {
	0, 1, 2, 3,  0, 1, 3, 2,  0, 2, 1, 3,  0, 3, 1, 2,
	0, 2, 3, 1,  0, 3, 2, 1,  1, 0, 2, 3,  1, 0, 3, 2,
	2, 0, 1, 3,  3, 0, 1, 2,  2, 0, 3, 1,  3, 0, 2, 1,
	1, 2, 0, 3,  1, 3, 0, 2,  2, 1, 0, 3,  3, 1, 0, 2,
	2, 3, 0, 1,  3, 2, 0, 1,  1, 2, 3, 0,  1, 3, 2, 0,
	2, 1, 3, 0,  3, 1, 2, 0,  2, 3, 1, 0,  3, 2, 1, 0,
}

-- Nächster LCRNG-Wert (32 Bit).
function M.lcrngNext(seed)
	return (seed * 0x41C64E6D + 0x6073) & 0xFFFFFFFF
end

-- Shuffle-Wert aus der PID.
function M.shuffleValue(pid)
	return ((pid >> 13) & 31) % 24
end

-- Byte-Zugriff mit 0-basierten Offsets auf eine 1-basierte Lua-Tabelle (wie memory.read_bytes_as_array).
local function u8(t, off) return t[off + 1] or 0 end
local function u16(t, off) return u8(t, off) | (u8(t, off + 1) << 8) end
local function u32(t, off) return u16(t, off) | (u16(t, off + 2) << 16) end
M.u8, M.u16, M.u32 = u8, u16, u32

-- XOR-Verschlüsselung (symmetrisch) auf [from, to) in 2-Byte-Schritten, in-place auf Kopie.
local function crypt(t, from, to, seed)
	local s = seed & 0xFFFFFFFF
	for off = from, to - 2, 2 do
		s = M.lcrngNext(s)
		local key = s >> 16
		local w = u16(t, off) ~ key
		t[off + 1] = w & 0xFF
		t[off + 2] = (w >> 8) & 0xFF
	end
end
M.crypt = crypt

local function copy(t, n)
	local c = {}
	for i = 1, n do c[i] = (t[i] or 0) & 0xFF end
	return c
end

-- Blöcke umsortieren: out-Block i := in-Block perm[i]
local function permute(t, row, inverse)
	local src = {}
	for i = 1, 128 do src[i] = t[8 + i] end
	for i = 0, 3 do
		local p = M.BLOCK_POSITION[row * 4 + i + 1]
		local from, to
		if inverse then from, to = i, p else from, to = p, i end
		for b = 0, 31 do
			t[8 + to * 32 + b + 1] = src[from * 32 + b + 1]
		end
	end
end

-- Prüfsumme über den (entschlüsselten) Bereich 0x08..0x87.
function M.checksum(t)
	local sum = 0
	for off = 0x08, 0x86, 2 do sum = sum + u16(t, off) end
	return sum & 0xFFFF
end

-- Entschlüsselt einen Datensatz (1-basierte Byte-Tabelle, Länge 136, 220 oder 236).
-- Rückgabe: neue Tabelle (entschlüsselt, Blöcke in Reihenfolge A B C D); das Original bleibt unverändert.
function M.decryptRaw(raw)
	local n = #raw
	if n ~= M.SIZE_BOX and n ~= M.SIZE_PARTY_GEN4 and n ~= M.SIZE_PARTY_GEN5 then
		return nil, "unerwartete Länge " .. tostring(n)
	end
	local t = copy(raw, n)
	local pid = u32(t, 0)
	crypt(t, 0x08, 0x88, u16(t, 0x06))
	if n > M.SIZE_BOX then crypt(t, 0x88, n, pid) end
	permute(t, M.shuffleValue(pid), false)
	return t
end

-- Gegenstück zum Testen / für Werkzeuge: Klartext -> gespeichertes Format.
-- Setzt die Prüfsumme (0x06) passend, wenn fixChecksum ~= false.
function M.encryptRaw(plain, fixChecksum)
	local n = #plain
	local t = copy(plain, n)
	if fixChecksum ~= false then
		local c = M.checksum(t)
		t[7] = c & 0xFF; t[8] = (c >> 8) & 0xFF
	end
	local pid = u32(t, 0)
	permute(t, M.shuffleValue(pid), true)
	crypt(t, 0x08, 0x88, u16(t, 0x06))
	if n > M.SIZE_BOX then crypt(t, 0x88, n, pid) end
	return t
end

-- Entschlüsseln + wichtigste Felder lesen.
-- Rückgabe: nil, "empty" für leere Slots (PID und Prüfsumme 0), nil, Fehler bei falscher Länge,
-- sonst eine Tabelle:
--   pid, checksum, checksumOk (bool), species (National-Dex), heldItem, otId, otSid, exp,
--   friendship, ability, isEgg (bool), isNicknamed (bool), fateful (bool), form (0..31),
--   nature (nur Gen 5, sonst nil), isParty (bool), level/status/curHp/maxHp (nur Party, sonst nil),
--   badEgg (bool), data (entschlüsselte 1-basierte Byte-Tabelle für weitere Felder).
function M.decode(raw)
	if type(raw) ~= "table" then return nil, "keine Daten" end
	local pid = u32(raw, 0)
	local chk = u16(raw, 0x06)
	if pid == 0 and chk == 0 then return nil, "empty" end
	local t, err = M.decryptRaw(raw)
	if not t then return nil, err end
	local n = #t
	local iv = u32(t, 0x38)
	local b40 = u8(t, 0x40)
	local r = {
		pid = pid,
		checksum = chk,
		checksumOk = M.checksum(t) == chk,
		badEgg = (u16(t, 0x04) & 0x4) ~= 0,
		species = u16(t, 0x08),
		heldItem = u16(t, 0x0A),
		otId = u16(t, 0x0C),
		otSid = u16(t, 0x0E),
		exp = u32(t, 0x10),
		friendship = u8(t, 0x14),
		ability = u8(t, 0x15),
		isEgg = (iv >> 30) & 1 == 1,
		isNicknamed = (iv >> 31) & 1 == 1,
		fateful = (b40 & 1) == 1,
		form = b40 >> 3,
		nature = (n == M.SIZE_PARTY_GEN5) and u8(t, 0x41) or nil,
		isParty = n > M.SIZE_BOX,
		data = t,
	}
	if r.isParty then
		r.status = u32(t, 0x88)
		r.level = u8(t, 0x8C)
		r.curHp = u16(t, 0x8E)
		r.maxHp = u16(t, 0x90)
	end
	return r
end

-- Plausibel für Tracking? (Prüfsumme ok, Art im Bereich, kein Ei/Bad Egg, Level 1–100 falls bekannt)
function M.isPlausible(mon, maxSpecies)
	if not mon or not mon.checksumOk or mon.badEgg or mon.isEgg then return false end
	if mon.species < 1 or mon.species > (maxSpecies or 649) then return false end
	if mon.level ~= nil and (mon.level < 1 or mon.level > 100) then return false end
	return true
end

return M
