-- Soullink DS – kleine Hilfen des Hauptskripts lua/soullink-ds.lua (ohne Emulator testbar):
-- Game-Code lesen/zuordnen (welches Adress-Modul: gen4.lua oder gen5.lua) und JSON für die Bridge.
--
-- Die eigentliche Spiellogik (Adressen, Entschlüsselung, Encounter/Fang/Geschenk) steckt in den
-- Adress-Modulen lua/gen4.lua und lua/gen5.lua.
-- Lua 5.4 (BizHawk >= 2.9).

local M = {}

M.MAIN_RAM_START = 0x02000000
M.MAIN_RAM_SIZE = 0x00400000 -- 4 MB (NDS); DSi-Modus wird nicht unterstützt
-- Kopie des ROM-Headers: 0x027FFE00 ist ein Spiegel von 0x023FFE00 (Main RAM Offset 0x3FFE00; so liest es auch
-- NDS-Ironmon-Tracker GameConfigurator.lua: CARTRIDGE_HEADER 0x3FFE00 + 0x0C in der Domain "Main RAM").
M.GAMECODE_ADDR = 0x023FFE0C -- 4 ASCII-Zeichen, z.B. "CPUD" = Platin (deutsch)

-- Die ersten drei Zeichen des Game-Codes -> Spiel, Generation (= Adress-Modul) und Tracker-Spiel-ID (GAMES im Tracker).
M.TITLES = {
	ADA = { gen = 4, name = "Diamant",    nameEn = "Diamond",    trackerGame = "dp" },
	APA = { gen = 4, name = "Perl",       nameEn = "Pearl",      trackerGame = "dp" },
	CPU = { gen = 4, name = "Platin",     nameEn = "Platinum",   trackerGame = "platinum" },
	IPK = { gen = 4, name = "HeartGold",  nameEn = "HeartGold",  trackerGame = "hgss" },
	IPG = { gen = 4, name = "SoulSilver", nameEn = "SoulSilver", trackerGame = "hgss" },
	IRB = { gen = 5, name = "Schwarz",    nameEn = "Black",      trackerGame = "bw" },
	IRA = { gen = 5, name = "Weiß",       nameEn = "White",      trackerGame = "bw" },
	IRE = { gen = 5, name = "Schwarz 2",  nameEn = "Black 2",    trackerGame = "b2w2" },
	IRD = { gen = 5, name = "Weiß 2",     nameEn = "White 2",    trackerGame = "b2w2" },
}
-- Viertes Zeichen: Region/Sprache. Gen 5 nutzt für Englisch "O", Gen 4 "E" (USA und Europa: gleicher Code, z. B. Diamond (E)
-- = ADAE laut Universal Pokemon Randomizer ZX, config/gen4_offsets.ini). "P" ist bei Gen 4/5 nicht belegt -> "?".
M.LANGS = { E = "en", O = "en", D = "de", F = "fr", I = "it", S = "es", J = "ja", K = "ko" }

-- u32 (little endian) -> 4 Zeichen. Ungültig (nicht A-Z/0-9) -> nil.
function M.codeFromU32(v)
	if type(v) ~= "number" then return nil end
	local s = ""
	for i = 0, 3 do
		local c = (v >> (8 * i)) & 0xFF
		if not ((c >= 0x41 and c <= 0x5A) or (c >= 0x30 and c <= 0x39)) then return nil end
		s = s .. string.char(c)
	end
	return s
end

-- Game-Code (z.B. "CPUD") -> Info oder nil, Grund.
--   {code, title, region, lang, gen, name, nameEn, trackerGame, module = "gen4"|"gen5"}
function M.parseGameCode(code)
	if type(code) ~= "string" or #code ~= 4 then return nil, "kein Game-Code" end
	local title, region = code:sub(1, 3), code:sub(4, 4)
	local t = M.TITLES[title]
	if not t then return nil, "kein unterstütztes Pokémon-Spiel (Game-Code " .. code .. ")" end
	return {
		code = code, title = title, region = region, lang = M.LANGS[region] or "?",
		gen = t.gen, name = t.name, nameEn = t.nameEn, trackerGame = t.trackerGame, module = "gen" .. t.gen,
	}
end

-- Adress-Modul prüfen: gleiche Schnittstelle.
function M.validateModule(mod, gen)
	local errs = {}
	if type(mod) ~= "table" then return false, { "Modul liefert keine Tabelle" } end
	if mod.GEN ~= gen then errs[#errs + 1] = "GEN ~= " .. tostring(gen) end
	if type(mod.newTracker) ~= "function" then errs[#errs + 1] = "newTracker(mem, opts) fehlt" end
	if type(mod.detect) ~= "function" then errs[#errs + 1] = "detect(mem) fehlt" end
	return #errs == 0, errs
end

-- ---------------------------------------------------------------------------------------------
-- JSON (flache Tabellen mit Zahlen, Strings, Booleans; Tabellen/Funktionen werden ausgelassen)
local function jsonString(s)
	s = tostring(s)
	s = s:gsub('[%c"\\]', function(c)
		if c == '"' then return '\\"' end
		if c == "\\" then return "\\\\" end
		if c == "\n" then return "\\n" end
		if c == "\r" then return "\\r" end
		if c == "\t" then return "\\t" end
		return string.format("\\u%04x", c:byte())
	end)
	return '"' .. s .. '"'
end
M.jsonString = jsonString

-- Feste Schlüssel-Reihenfolge vorn (lesbare Logs, stabile Tests), alle anderen alphabetisch dahinter.
local KEY_ORDER = { "type", "gen", "game", "species", "dex", "level", "src", "code", "sid", "seq", "t" }
function M.toJSON(tbl)
	local keys, seen = {}, {}
	for _, k in ipairs(KEY_ORDER) do if tbl[k] ~= nil then keys[#keys + 1] = k; seen[k] = true end end
	local rest = {}
	for k in pairs(tbl) do if not seen[k] and type(k) == "string" then rest[#rest + 1] = k end end
	table.sort(rest)
	for _, k in ipairs(rest) do keys[#keys + 1] = k end
	local parts = {}
	for _, k in ipairs(keys) do
		local v, s = tbl[k], nil
		local tv = type(v)
		if tv == "number" then
			if v ~= v or v == math.huge or v == -math.huge then s = "null"
			elseif math.type(v) == "integer" then s = tostring(v)
			elseif v == math.floor(v) and math.abs(v) < 2 ^ 53 then s = string.format("%d", v) -- 5.0 -> 5 (Lua-5.1-Arithmetik in gen4.lua)
			else s = string.format("%.14g", v) end
		elseif tv == "boolean" then s = tostring(v)
		elseif tv == "string" then s = jsonString(v)
		end
		if s then parts[#parts + 1] = jsonString(k) .. ":" .. s end
	end
	return "{" .. table.concat(parts, ",") .. "}"
end

return M
