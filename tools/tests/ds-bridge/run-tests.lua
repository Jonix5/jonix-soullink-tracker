-- Unit-Tests DS-Transport (ohne Emulator):  lua5.4 tools/tests/ds-bridge/run-tests.lua
--   pkm45.lua (Referenz-Entschlüsselung) + Gegenprobe mit lua/gen4.lua und lua/gen5.lua, lua/ds_core.lua, lua/ds_transport.lua
-- Wird auch von tools/tests/ds-bridge.mjs aufgerufen, falls lua5.4 installiert ist.
-- Modus "vectors": gibt JSON-Testvektoren aus (Node vergleicht mit seiner eigenen Portierung, vectors.json).

local here = (arg and arg[0] or ""):match("^(.*)[/\\][^/\\]*$") or "."
local repo = here .. "/../../.."
local function loadFile(path) return assert(loadfile(path))() end
local core = loadFile(repo .. "/lua/ds_core.lua")
local transport = loadFile(repo .. "/lua/ds_transport.lua")
local pkm = loadFile(here .. "/pkm45.lua")

-- ---------------------------------------------------------------------------------------------
-- Hilfen
local function hex(t, from, to)
	local s = {}
	for i = from or 1, to or #t do s[#s + 1] = string.format("%02x", t[i]) end
	return table.concat(s)
end
local function put(t, off, size, v)
	for i = 0, size - 1 do t[off + i + 1] = (v >> (8 * i)) & 0xFF end
end
-- deterministischer Pseudozufall (unabhängig von math.random)
local rs = 12345
local function rnd(n) rs = (rs * 1103515245 + 12345) & 0x7FFFFFFF; return rs % n end

-- Klartext-Party-Mon bauen (Gen 4: 236 Bytes, Gen 5: 220 Bytes)
local function makePlain(o)
	local size = o.size or 236
	local t = {}
	for i = 1, size do t[i] = 0 end
	for i = 0x08 + 1, 0x88 do t[i] = rnd(256) end -- Rauschen in den Blöcken
	put(t, 0x00, 4, o.pid)
	put(t, 0x04, 2, 0)
	put(t, 0x08, 2, o.species)
	put(t, 0x0A, 2, o.item or 0)
	put(t, 0x0C, 2, o.tid or 0)
	put(t, 0x0E, 2, o.sid or 0)
	local iv = rnd(0x3FFFFFFF)
	if o.egg then iv = iv | (1 << 30) end
	put(t, 0x38, 4, iv)
	put(t, 0x40, 1, (o.form or 0) << 3)
	if size > 136 then
		for i = 0x88 + 1, size do t[i] = 0 end
		put(t, 0x8C, 1, o.level or 5)
		put(t, 0x8E, 2, o.hp or 20)
		put(t, 0x90, 2, o.maxHp or 20)
	end
	return t
end

local pass, fail = 0, 0
local function check(name, cond, extra)
	if cond then pass = pass + 1; print("  ok   " .. name)
	else fail = fail + 1; print("  FAIL " .. name .. (extra ~= nil and (" -> " .. tostring(extra)) or "")) end
end

-- ---------------------------------------------------------------------------------------------
if arg and arg[1] == "vectors" then
	-- Testvektoren für die Node-Portierung: pro Shuffle-Wert ein verschlüsselter Datensatz + Erwartung
	local out = {}
	for sv = 0, 23 do
		local pid = ((sv << 13) | rnd(0x1FFF)) + (rnd(0x7FFF) << 18)
		pid = pid & 0xFFFFFFFF
		if pkm.shuffleValue(pid) ~= sv then pid = (pid & ~(31 << 13)) | (sv << 13) end
		local size = (sv % 2 == 0) and 236 or 220
		local plain = makePlain({ pid = pid, species = 1 + rnd(649), level = 1 + rnd(100), tid = rnd(65536), sid = rnd(65536), size = size })
		local enc = pkm.encryptRaw(plain)
		local d = pkm.decode(enc)
		out[#out + 1] = string.format('{"enc":"%s","plain":"%s","pid":%d,"species":%d,"level":%d,"checksum":%d,"sv":%d}',
			hex(enc), hex(d.data), d.pid, d.species, d.level, d.checksum, pkm.shuffleValue(pid))
	end
	print("[" .. table.concat(out, ",") .. "]")
	os.exit(0)
end

print("[pkm45] LCRNG, Shuffle, Ver-/Entschlüsselung")
check("LCRNG(0) = 0x6073", pkm.lcrngNext(0) == 0x6073)
check("LCRNG(1) = 0x41C6AEE0", pkm.lcrngNext(1) == 0x41C6AEE0)
check("LCRNG bleibt 32 Bit", pkm.lcrngNext(0xFFFFFFFF) == ((0xFFFFFFFF * 0x41C64E6D + 0x6073) & 0xFFFFFFFF) and pkm.lcrngNext(0xFFFFFFFF) <= 0xFFFFFFFF)
check("shuffleValue: ((pid>>13)&31)%24", pkm.shuffleValue(0) == 0 and pkm.shuffleValue(23 << 13) == 23 and pkm.shuffleValue(24 << 13) == 0 and pkm.shuffleValue(31 << 13) == 7)

-- Unabhängige Gegenprobe der Block-Reihenfolge: NDS-Ironmon-Tracker BLOCK_SHUFFLE_ORDER (Buchstaben = gespeicherte Reihenfolge)
local IRONMON_ORDER = { "ABCD", "ABDC", "ACBD", "ACDB", "ADBC", "ADCB", "BACD", "BADC", "BCAD", "BCDA", "BDAC", "BDCA",
	"CABD", "CADB", "CBAD", "CBDA", "CDAB", "CDBA", "DABC", "DACB", "DBAC", "DBCA", "DCAB", "DCBA" }
local orderOk = true
for sv = 0, 23 do
	local pid = sv << 13
	local chk = 0x1234
	local stored = {}
	for i = 1, 136 do stored[i] = 0 end
	put(stored, 0, 4, pid); put(stored, 6, 2, chk)
	local letters = IRONMON_ORDER[sv + 1]
	for pos = 0, 3 do
		local block = letters:byte(pos + 1) - 65 -- A=0
		for b = 0, 31 do stored[9 + pos * 32 + b] = 0xA0 + block end
	end
	pkm.crypt(stored, 0x08, 0x88, chk) -- verschlüsseln (XOR ist symmetrisch)
	local dec = pkm.decryptRaw(stored)
	for blk = 0, 3 do
		for b = 0, 31 do if dec[9 + blk * 32 + b] ~= 0xA0 + blk then orderOk = false end end
	end
end
check("alle 24 Block-Reihenfolgen = NDS-Ironmon-Tabelle (PKHeX BlockPosition unabhängig bestätigt)", orderOk)

local roundOk, fieldsOk, count = true, true, 0
for i = 1, 200 do
	local pid = (rnd(0x10000) << 16) | rnd(0x10000)
	local size = (i % 3 == 0) and 220 or ((i % 3 == 1) and 236 or 136)
	local plain = makePlain({ pid = pid, species = 1 + rnd(493), level = 1 + rnd(100), tid = rnd(65536), sid = rnd(65536), size = size, item = rnd(500) })
	local enc = pkm.encryptRaw(plain)
	local dec = pkm.decryptRaw(enc)
	local want = pkm.encryptRaw(plain) -- setzt Prüfsumme; Vergleich ab Byte 0x08 gegen Klartext
	for b = 9, size do if dec[b] ~= plain[b] then roundOk = false end end
	local m = pkm.decode(enc)
	if not (m and m.checksumOk and m.pid == pid and m.species == (plain[9] | (plain[10] << 8)) and m.otId == (plain[13] | (plain[14] << 8))) then fieldsOk = false end
	if size > 136 and m.level ~= plain[0x8C + 1] then fieldsOk = false end
	if size == 136 and (m.level ~= nil or m.isParty) then fieldsOk = false end
	count = count + 1
	local _ = want
end
check("200 Zufalls-Mons (136/220/236 Bytes): encrypt -> decrypt = Klartext", roundOk)
check("decode: pid, Art, OT, Level (nur Party), Prüfsumme ok", fieldsOk)

local plain = makePlain({ pid = 0x12345678, species = 387, level = 5, tid = 11111, sid = 22222, egg = false, form = 0 })
local enc = pkm.encryptRaw(plain)
local m = pkm.decode(enc)
check("Chelast #387 Lv. 5: species/level/otId/otSid", m.species == 387 and m.level == 5 and m.otId == 11111 and m.otSid == 22222, m.species)
check("verschlüsselt sieht anders aus als Klartext", hex(enc, 9, 136) ~= hex(plain, 9, 136))
local bad = {}
for i = 1, #enc do bad[i] = enc[i] end
bad[50] = bad[50] ~ 0x01
check("ein gekipptes Bit -> checksumOk = false", pkm.decode(bad).checksumOk == false)
local empty = {}
for i = 1, 236 do empty[i] = 0 end
local em, why = pkm.decode(empty)
check("leerer Slot -> nil, 'empty'", em == nil and why == "empty")
check("falsche Länge -> nil + Fehler", pkm.decode({ 1, 2, 3, 4, 5, 6, 7, 8 }) == nil)
local egg = pkm.decode(pkm.encryptRaw(makePlain({ pid = 0xABCDEF01, species = 175, egg = true })))
check("Ei-Bit (IV Bit 30) erkannt, isPlausible = false", egg.isEgg == true and pkm.isPlausible(egg) == false)
check("isPlausible(Chelast) = true", pkm.isPlausible(m, 493) == true)
local g5 = pkm.decode(pkm.encryptRaw(makePlain({ pid = 0x0BADF00D, species = 495, size = 220, level = 5 })))
check("Gen 5 (220 Bytes): Serpifeu #495, nature-Feld vorhanden", g5.species == 495 and g5.level == 5 and g5.nature ~= nil and g5.isParty)

-- ---------------------------------------------------------------------------------------------
print("[gen4/gen5] Gegenprobe: Entschlüsselung der Adress-Module = Referenz pkm45.lua")
local gen4 = loadFile(repo .. "/lua/gen4.lua")
local gen5 = loadFile(repo .. "/lua/gen5.lua")
local function memOf(bytes, base)
	local m = {}
	function m.u8(a) return bytes[a - base + 1] or 0 end
	function m.u16(a) return m.u8(a) | (m.u8(a + 1) << 8) end
	function m.u32(a) return m.u16(a) | (m.u16(a + 2) << 16) end
	function m.bytes(a, n) local t = {}; for i = 0, n - 1 do t[i + 1] = m.u8(a + i) end; return t end
	return m
end
local same4, same5, total = 0, 0, 0
for i = 1, 48 do
	local pid = (rnd(0x10000) << 16) | rnd(0x10000)
	if i <= 24 then pid = (pid & ~(31 << 13)) | ((i - 1) << 13) end -- alle 24 Reihenfolgen sicher dabei
	local species, level = 1 + rnd(493), 1 + rnd(100)
	total = total + 1
	local e4 = pkm.encryptRaw(makePlain({ pid = pid, species = species, level = level, tid = 111, sid = 222, size = 236 }))
	local m4 = gen4.readMon(gen4.wrapMemory(memOf(e4, 0x02100000)), 0x02100000)
	local ref4 = pkm.decode(e4)
	if m4 and math.floor(m4.species) == ref4.species and math.floor(m4.level) == ref4.level and math.floor(m4.pid) == ref4.pid then same4 = same4 + 1 end
	local e5 = pkm.encryptRaw(makePlain({ pid = pid, species = species, level = level, size = 220 }))
	local m5 = gen5.readMon(memOf(e5, 0x02200000), 0x02200000)
	local ref5 = pkm.decode(e5)
	if m5 and m5.species == ref5.species and m5.level == ref5.level and m5.pid == ref5.pid then same5 = same5 + 1 end
end
check("gen4.readMon (236 Byte) = Referenz, " .. total .. " Mons inkl. aller 24 Blockreihenfolgen", same4 == total, same4)
check("gen5.readMon (220 Byte) = Referenz, " .. total .. " Mons inkl. aller 24 Blockreihenfolgen", same5 == total, same5)
check("gen4.lua / gen5.lua erfüllen die Modul-Schnittstelle (GEN, detect, newTracker, bizhawkMemory)",
	core.validateModule(gen4, 4) and core.validateModule(gen5, 5) and type(gen4.bizhawkMemory) == "function" and type(gen5.bizhawkMemory) == "function")
check("validateModule erkennt falsche Generation / fehlende Funktionen", core.validateModule(gen4, 5) == false and core.validateModule({ GEN = 4 }, 4) == false)

-- ---------------------------------------------------------------------------------------------
print("[ds_core] Game-Code, Modulwahl, JSON")
check("codeFromU32(0x45555043) = CPUE", core.codeFromU32(0x45555043) == "CPUE")
check("codeFromU32(0x4F425249) = IRBO", core.codeFromU32(0x4F425249) == "IRBO")
check("codeFromU32(0) / Müll -> nil", core.codeFromU32(0) == nil and core.codeFromU32(0x00FF4142) == nil)
check("Game-Code-Adresse 0x023FFE0C wie gen4.lua/gen5.lua", core.GAMECODE_ADDR == gen4.GAMECODE_ADDR and core.GAMECODE_ADDR == gen5.HEADER_GAME_CODE)
local ci = core.parseGameCode("CPUD")
check("CPUD -> Platin, deutsch, Gen 4, trackerGame platinum, Modul gen4",
	ci and ci.name == "Platin" and ci.lang == "de" and ci.gen == 4 and ci.trackerGame == "platinum" and ci.module == "gen4")
local bi = core.parseGameCode("IREO")
check("IREO -> Schwarz 2, englisch, Gen 5, b2w2, Modul gen5", bi and bi.nameEn == "Black 2" and bi.lang == "en" and bi.trackerGame == "b2w2" and bi.module == "gen5")
check("HGSS/DP/SW Zuordnung", core.parseGameCode("IPKE").trackerGame == "hgss" and core.parseGameCode("IPGD").trackerGame == "hgss"
	and core.parseGameCode("ADAE").trackerGame == "dp" and core.parseGameCode("APAD").trackerGame == "dp" and core.parseGameCode("IRAD").trackerGame == "bw")
local allMatch = true
for title, t in pairs(core.TITLES) do
	local mod = t.gen == 4 and gen4 or gen5
	if t.gen == 4 then
		local g = gen4.GAMES[title]
		if not g or g.tracker ~= t.trackerGame then allMatch = false end
	else
		local g = gen5.GAME_CODES[title .. "O"]
		if not g or g.game ~= t.trackerGame then allMatch = false end
	end
	local _ = mod
end
check("Titel-Tabelle stimmt mit gen4.GAMES / gen5.GAME_CODES überein (Spiel-ID je Titel)", allMatch)
check("fremdes Spiel (AMCE) -> nil + Grund", core.parseGameCode("AMCE") == nil and select(2, core.parseGameCode("AMCE")):find("kein unterst", 1, true))
local js = core.toJSON({ type = "encounter", gen = 4, species = 396.0, dex = 396, level = 3, location = 'Route "201"\\', flag = true, junk = { 1 } })
check("toJSON: Reihenfolge, 396.0 -> 396, Escaping, Tabellen ausgelassen", js == '{"type":"encounter","gen":4,"species":396,"dex":396,"level":3,"flag":true,"location":"Route \\"201\\"\\\\"}', js)
check("toJSON: Steuerzeichen als \\u, NaN -> null", core.toJSON({ location = "a\1b" }) == '{"location":"a\\u0001b"}' and core.toJSON({ level = 0 / 0 }) == '{"level":null}')

-- ---------------------------------------------------------------------------------------------
print("[transport] HTTP, Datei-Warteschlange, Rückfall")
local files = {}
local function fakeOpen(path, mode)
	if mode == "r" then
		if files[path] == nil then return nil end
		local content = files[path]
		return { seek = function() return #content end, close = function() end, read = function() return content end }
	end
	if mode == "w" then files[path] = "" end
	if files[path] == nil then files[path] = "" end
	return { write = function(_, s) files[path] = files[path] .. s end, close = function() end }
end
local clock = 1000
local posts, httpUp = {}, true
local tx = transport.new({
	toJSON = core.toJSON, url = "http://127.0.0.1:7777/", dir = "C:\\Temp", open = fakeOpen, now = function() return clock end,
	httpPost = function(url, body) if not httpUp then return nil end posts[#posts + 1] = { url, body }; return '{"ok":true,"id":1}' end,
	sid = "abc", base = { src = "bizhawk", game = "platinum", code = "CPUD" },
})
check("Pfade mit Windows-Trenner", tx.queuePath() == "C:\\Temp\\soullink-ds-queue.jsonl" and tx.alivePath() == "C:\\Temp\\soullink-ds-alive.json")
check("mode = http+file", tx.mode() == "http+file")
tx.reset()
check("reset leert die Warteschlange", files[tx.queuePath()] == "")
local ok1, via1, body1 = tx.send({ type = "encounter", gen = 4, game = "platinum", species = 396, dex = 396, level = 3, routeKey = "route-201" })
check("HTTP erreichbar -> via http", ok1 and via1 == "http" and #posts == 1)
check("Body: Event des Moduls unverändert + src, code, sid, seq, t", body1 == '{"type":"encounter","gen":4,"game":"platinum","species":396,"dex":396,"level":3,"src":"bizhawk","code":"CPUD","sid":"abc","seq":1,"t":1000,"routeKey":"route-201"}', body1)
httpUp = false
local ok2, via2 = tx.send({ type = "caught", dex = 396 })
check("HTTP weg -> Datei-Warteschlange", ok2 and via2 == "file" and files[tx.queuePath()]:find('"seq":2', 1, true) ~= nil)
httpUp = true
local _, via3 = tx.send({ type = "static", dex = 133 })
check("innerhalb der Wartezeit kein neuer HTTP-Versuch (kein Ruckeln)", via3 == "file" and #posts == 1)
clock = clock + transport.HTTP_RETRY_SECONDS
local _, via4 = tx.send({ type = "static", dex = 25 })
check("nach der Wartezeit wieder HTTP", via4 == "http" and #posts == 2)
local lines = 0
for _ in files[tx.queuePath()]:gmatch("[^\n]+") do lines = lines + 1 end
check("Datei enthält genau die 2 nicht per HTTP gesendeten Events", lines == 2)
local txf = transport.new({ toJSON = core.toJSON, dir = "/tmp/x", open = fakeOpen, now = function() return 5 end, sid = "s2", base = { src = "bizhawk" } })
check("ohne HTTP: mode file", txf.mode() == "file" and txf.hasHttp() == false)
txf.alive("hello")
check("alive -> Datei überschrieben (hello)", files["/tmp/x/soullink-ds-alive.json"] == '{"type":"hello","src":"bizhawk","sid":"s2","t":5}\n', files["/tmp/x/soullink-ds-alive.json"])
txf.alive("heartbeat")
check("heartbeat überschreibt (keine wachsende Datei)", files["/tmp/x/soullink-ds-alive.json"] == '{"type":"heartbeat","src":"bizhawk","sid":"s2","t":5}\n')
local txn = transport.new({ toJSON = core.toJSON, sid = "s3" })
check("weder HTTP noch Ordner -> send liefert false", txn.mode() == "none" and txn.send({ type = "encounter", dex = 1 }) == false)
check("makeSid: Base36", transport.makeSid(0, 35) == "z" and transport.makeSid(1, 0) == "rs")

print(string.format("\n%d ok, %d fail", pass, fail))
os.exit(fail == 0 and 0 or 1)
