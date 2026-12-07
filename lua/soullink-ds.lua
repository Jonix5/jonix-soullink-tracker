-- Soullink DS – Auto-Tracking für Nintendo-DS-Pokémon (Gen 4/5) in BizHawk (EmuHawk) mit melonDS-Core.
--
-- Laden: EmuHawk >= 2.9 → NDS-ROM laden → Tools → Lua Console → Script → Open Script… → diese Datei.
-- Der Ordner lua/ muss vollständig bleiben: gen4.lua, gen4_maps.lua, gen5.lua, ds_core.lua, ds_transport.lua.
--
-- Ablauf:
--   1. Game-Code aus dem ROM-Header lesen (z.B. CPUD = Platin deutsch) → gen4.lua oder gen5.lua laden
--   2. Adress-Modul: tracker = gen.newTracker(gen.bizhawkMemory(), {log = …}); pro Frame tracker:tick()
--      liefert Events {type="encounter"|"caught"|"static", gen, game, species=dex, level, routeKey, location, …}
--   3. jedes Event geht unverändert (+ src/code/sid/seq/t) an die Bridge http://127.0.0.1:7777 – per HTTP,
--      wenn EmuHawk mit --url_post gestartet wurde, sonst über eine Datei im TEMP-Ordner (ds_transport.lua)
--   4. alle ~5 s ein Heartbeat, damit der Tracker "Lua aktiv (BizHawk · CPUD)" zeigt

local DEBUG = false
local BRIDGE_URL = "http://127.0.0.1:7777/"
local HEARTBEAT_FRAMES = 300 -- ~5 s bei 60 fps
local DETECT_EVERY_FRAMES = 60
local SCRIPT_VERSION = "1.0.0"
-- Nur Gen 5: deutsche/andere Nicht-Englisch-ROMs mit den englischen Adressen PROBIEREN (nicht belegt; gen5.lua
-- schaltet sich ab, wenn das Team so nicht lesbar ist).
local ALLOW_UNVERIFIED_LANGUAGE = false

-- ---------------------------------------------------------------------------------------------
-- Ordner dieses Scripts (Module + Log-Datei liegen daneben)
local function scriptDir()
	local src = debug and debug.getinfo and debug.getinfo(1, "S").source or ""
	if src:sub(1, 1) == "@" then src = src:sub(2) end
	return src:match("^(.*)[/\\][^/\\]*$") or "."
end
local DIR = scriptDir()
local function loadLocal(name)
	local path = DIR .. "/" .. name
	local chunk, err = loadfile(path)
	if not chunk then error("Kann " .. path .. " nicht laden: " .. tostring(err)) end
	return chunk()
end
-- Entwickler/Tests: anderer Ordner für die Adress-Module bzw. anderes Log (globale Variablen VOR dem Laden setzen)
local MODULE_DIR = (type(rawget(_G, "SOULLINK_DS_MODULE_DIR")) == "string" and rawget(_G, "SOULLINK_DS_MODULE_DIR")) or DIR
local LOG_FILE = (type(rawget(_G, "SOULLINK_DS_LOG_FILE")) == "string" and rawget(_G, "SOULLINK_DS_LOG_FILE")) or (DIR .. "/soullink-ds-log.txt")

local core = loadLocal("ds_core.lua")
local transport = loadLocal("ds_transport.lua")

local function log(msg)
	print(msg)
	pcall(function()
		local f = io.open(LOG_FILE, "a")
		if f then f:write(os.date("%H:%M:%S") .. "  " .. msg .. "\n"); f:close() end
	end)
end
local function debugLog(msg) if DEBUG then log("[debug] " .. msg) end end

-- ---------------------------------------------------------------------------------------------
-- Umgebung prüfen
if type(memory) ~= "table" or type(emu) ~= "table" then
	error("Dieses Script läuft nur in BizHawk (EmuHawk). Für mGBA/GBA gibt es ram-reader-test/soullink-frlg-ram-test.lua.")
end
if emu.getsystemid and emu.getsystemid() ~= "NDS" then
	log("Kein DS-Spiel geladen (System: " .. tostring(emu.getsystemid()) .. "). Erst die NDS-ROM laden, dann das Script.")
	return
end

-- Game-Code direkt lesen (Domain "Main RAM", Offset = Adresse - 0x02000000)
local function readGameCode()
	local ok, v = pcall(memory.read_u32_le, core.GAMECODE_ADDR - core.MAIN_RAM_START, "Main RAM")
	if not ok then return nil end
	return core.codeFromU32(v)
end

-- ---------------------------------------------------------------------------------------------
-- Transport: HTTP nur, wenn EmuHawk mit --url_post gestartet wurde (sonst ist comm.http* abgeschaltet).
local httpPost = nil
if type(comm) == "table" and type(comm.httpGetPostUrl) == "function" and type(comm.httpPost) == "function" then
	local ok, url = pcall(comm.httpGetPostUrl)
	if ok and type(url) == "string" and #url > 0 then
		pcall(comm.httpSetTimeout, 300)
		httpPost = function(u, body) return comm.httpPost(u, body) end
	end
end
local function queueDir()
	for _, name in ipairs({ "TEMP", "TMP", "TMPDIR" }) do
		local ok, v = pcall(os.getenv, name)
		if ok and type(v) == "string" and #v > 0 then return v end
	end
	return DIR -- Rückfall: Script-Ordner (Bridge und Desktop-App lesen auch dort)
end

-- Lua 5.4 startet math.random schon mit zufälligem Seed (kein randomseed(os.time()) – sonst gleiche sid bei gleichzeitigem Start)
local tx = transport.new({
	toJSON = core.toJSON, url = BRIDGE_URL, httpPost = httpPost, dir = queueDir(),
	log = log, base = { src = "bizhawk" },
})
tx.reset()

-- ---------------------------------------------------------------------------------------------
-- Spiel erkennen → Adress-Modul laden → Tracker anlegen
local info, tracker = nil, nil

local function loadModule(i)
	local path = MODULE_DIR .. "/" .. i.module .. ".lua"
	local ok, mod = pcall(function() return assert(loadfile(path))() end)
	if not ok then return nil, "Adress-Modul " .. path .. " fehlt oder ist fehlerhaft: " .. tostring(mod) end
	local valid, errs = core.validateModule(mod, i.gen)
	if not valid then return nil, "Adress-Modul " .. i.module .. ".lua passt nicht zur Schnittstelle: " .. table.concat(errs, ", ") end
	return mod
end

local function detect()
	local code = readGameCode()
	if not code then return false end -- noch im Boot/Firmware-Menü
	local i, why = core.parseGameCode(code)
	if not i then
		log("Spiel nicht unterstützt: " .. tostring(why))
		info = { code = code, unsupported = true }
		return true
	end
	info = i
	tx.base.game = i.trackerGame
	tx.base.code = i.code
	local mod, err = loadModule(i)
	if not mod then
		log("!!! " .. err .. " – es wird nur der Heartbeat gesendet.")
		return true
	end
	local mem = (type(mod.bizhawkMemory) == "function") and mod.bizhawkMemory() or nil
	if not mem then
		log("!!! " .. i.module .. ".lua liefert kein BizHawk-Speicherobjekt – es wird nur der Heartbeat gesendet.")
		return true
	end
	tracker = mod.newTracker(mem, { log = log, allowUnverifiedLanguage = ALLOW_UNVERIFIED_LANGUAGE })
	log(string.format("Erkannt: Pokémon %s (%s, Sprache %s, Gen %d) – Modul %s.lua v%s", i.name, i.code, i.lang, i.gen,
		i.module, tostring(mod.VERSION or "?")))
	tx.alive("hello") -- sofort mit Spiel/Code melden
	return true
end

-- ---------------------------------------------------------------------------------------------
tx.alive("hello")
log(string.format("Soullink DS %s geladen – Transport: %s%s. Log: %s", SCRIPT_VERSION, tx.mode(),
	tx.dir and (" (Warteschlange " .. tostring(tx.queuePath()) .. ")") or "", LOG_FILE))
if not httpPost then
	log("(HTTP aus – das ist normal. Schneller geht es mit EmuHawk-Parameter --url_post=" .. BRIDGE_URL .. ", siehe Anleitung)")
end

local lastDetectTry = -100000
local lastErr = nil
while true do
	local frame = emu.framecount()

	if not info and frame - lastDetectTry >= DETECT_EVERY_FRAMES then
		lastDetectTry = frame
		local ok, err = pcall(detect)
		if not ok then log("(Spielerkennung fehlgeschlagen: " .. tostring(err) .. ")") end
	end

	if tracker then
		local ok, events = pcall(tracker.tick, tracker)
		if ok then
			lastErr = nil
			for _, ev in ipairs(events or {}) do
				local sent, via = tx.send(ev)
				log(string.format("-> %s #%s %s (%s)", tostring(ev.type), tostring(ev.dex or ev.species),
					sent and "gesendet" or "NICHT gesendet", via or "-"))
			end
		elseif tostring(events) ~= lastErr then
			lastErr = tostring(events)
			log("(Fehler im Adress-Modul: " .. lastErr .. ")") -- nur einmal pro Fehlertext, kein Spam
		end
	end

	if frame % HEARTBEAT_FRAMES == 0 then
		tx.alive("heartbeat")
		debugLog("Transport: http=" .. tx.stats.http .. " file=" .. tx.stats.file .. " failed=" .. tx.stats.failed)
	end

	emu.frameadvance()
end
