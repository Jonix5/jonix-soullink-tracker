-- Soullink DS – DIAGNOSE für BizHawk (EmuHawk, melonDS-Core). Sendet KEINE Events und schreibt NICHTS in den
-- Emulator-Speicher. Es liest nur und zeigt/protokolliert, was die Adress-Module gen4.lua/gen5.lua sehen würden.
--
-- Laden: EmuHawk >= 2.9 → NDS-ROM laden → Tools → Lua Console → Script → Open Script… → diese Datei.
-- (Der Ordner muss vollständig bleiben: ds_core.lua, gen4.lua, gen4_maps.lua, gen5.lua liegen daneben.)
-- Auswertung: node tools/ds-analyze-log.mjs <Log-Datei>
--
-- Was es tut:
--   * erkennt Game-Code/Sprache/Edition, lädt das passende Profil (gen4.lua / gen5.lua)
--   * zeigt auf dem Bildschirm (gui.text): Spiel, Kampfstatus, Ort, Team, Gegner, Messmodus
--   * schreibt eine Log-Datei (eine JSON-Zeile je Eintrag) neben dieses Script:
--       soullink-ds-diagnose-JJJJMMTT-HHMMSS.txt
--     Inhalt: Rohwerte aller benutzten Adressen/Zeiger (alle 30 Frames, nur Änderungen), entschlüsseltes Team
--     (Art/Level/Prüfsumme), Gegner, Kampfstatus, Zone/Map-ID + Ortsname
--   * MESSMODUS für die offenen Punkte:
--       - Gen 5 (v. a. deutsche ROMs): Kandidaten-Adressen für battleStatus / enemyTrainerId / doubleTripleFlag
--         = englische Adresse + Verschiebungen −0x140 … +0x40 (darunter die bekannten −0xC0/−0xC4/−0xA0)
--       - Gen 5 andere Sprachen: Suche nach der Team-Adresse (EN + Verschiebung, Prüfsumme muss stimmen)
--       - Gen 4 DP/HGSS Japanisch + Koreanisch: welche Verschiebung (pokebot) bzw. welcher Real96-Spielstand-Zeiger
--         ein lesbares Team ergibt (Platin JP ist belegt und wird dabei gegengeprüft)
--       - Gen 4: Gegenprobe der belegten Lagen: zweite Gegner-Party (Slot 1 + 0xB60), PC-Boxen (Box-Treffer innerhalb
--         der gen4.lua-Box-Lage?), Kampfkopie des Teams (Frische-Prüfung), Real96-Spielstand-Zeiger = Anker
--       - Gen 4 Kandidaten: Gegner-Trainer-ID (u16, wild = 0; DP zwei widersprüchliche Lagen) und PokeAByte-
--         "outcome_flags" (Kampfausgang, Einzelquelle)
--       - Doppelkampf: Speicher-Scan nach allen gültigen Kampf-Pokémon (zweiter Gegner)
--       - Fang bei vollem Team: Suche der Gegner-PID im ganzen Speicher (Box-Adresse)
--     Der Spieler sagt dem Script per Knopf (Fenster „Soullink Messmodus“) oder Ziffernblock, was gerade passiert:
--       [1] Oberwelt  [2] Wildkampf  [3] Trainerkampf  [4] Doppelkampf  [5] Box-Fang suchen  [0] Fertig
--     „Fertig“ (oder Script stoppen) schreibt eine Zusammenfassung: welche Kandidaten-Adresse sich zwischen
--     Oberwelt / Wildkampf / Trainerkampf eindeutig unterschieden hat.
--
-- Lua 5.4 (BizHawk >= 2.9). Nur Lesezugriffe: memory.read_u8/u16_le/u32_le/read_bytes_as_array (Domain "Main RAM").

local SCRIPT_VERSION = "1.1.0"
local SAMPLE_FRAMES = 30          -- alle 0,5 s ein Messpunkt (60 fps)
local FULL_EVERY_FRAMES = 1800    -- alle 30 s alle Werte vollständig (sonst nur Änderungen)
local SETTLE_FRAMES = 90          -- nach einem Situationswechsel 1,5 s nicht werten (Übergänge)
local SCAN_DELAY_FRAMES = 180     -- Speicher-Scan 3 s nach „Wildkampf/Trainerkampf/Doppelkampf“
local PROBE_FRAMES = 300          -- Team-/Anker-Proben alle 5 s
local DETECT_EVERY_FRAMES = 60
local SCAN_CHUNK = 0x8000         -- Bytes je Frame beim Speicher-Scan (4 MB ≈ 128 Frames ≈ 2 s)
local SEARCH_CHUNK = 0x10000      -- Bytes je Frame bei der PID-Suche (4 MB ≈ 64 Frames ≈ 1 s)
local DELTA_MIN, DELTA_MAX = -0x140, 0x40
local MIN_SEG_SAMPLES = 4         -- so viele gewertete Messpunkte braucht ein Abschnitt
local TAIL_SAMPLES = 3            -- die letzten 1,5 s vor einem Situationswechsel nicht werten
local STABLE_FRACTION = 0.8       -- Hauptwert eines Abschnitts muss so oft vorkommen
local MAX_LOG_BYTES = 40 * 1024 * 1024
local OVERLAY = true

-- ---------------------------------------------------------------------------------------------
-- Ordner, Module, Log-Datei
local function scriptDir()
	local src = debug and debug.getinfo and debug.getinfo(1, "S").source or ""
	if src:sub(1, 1) == "@" then src = src:sub(2) end
	return src:match("^(.*)[/\\][^/\\]*$") or "."
end
local DIR = scriptDir()
local function g(name) local v = rawget(_G, name); if type(v) == "string" then return v end end
-- Entwickler/Tests: anderer Modul-Ordner bzw. feste Log-Datei (globale Variablen VOR dem Laden setzen)
local MODULE_DIR = g("SOULLINK_DS_MODULE_DIR") or DIR
local LOG_FILE = g("SOULLINK_DS_DIAG_LOG_FILE") or (DIR .. "/soullink-ds-diagnose-" .. os.date("%Y%m%d-%H%M%S") .. ".txt")

local function loadFrom(dir, name)
	local chunk, err = loadfile(dir .. "/" .. name)
	if not chunk then return nil, err end
	local ok, mod = pcall(chunk)
	if not ok then return nil, mod end
	return mod
end
local core = assert(loadFrom(DIR, "ds_core.lua") or loadFrom(MODULE_DIR, "ds_core.lua"), "ds_core.lua fehlt neben dem Script")

if type(memory) ~= "table" or type(emu) ~= "table" then
	error("Dieses Script läuft nur in BizHawk (EmuHawk).")
end

-- ---------------------------------------------------------------------------------------------
-- JSON (verschachtelt; Arrays über arr(), NULL = JSON null)
local NULL = setmetatable({}, { __name = "null" })
local ARR = {}
local function arr(t) return setmetatable(t or {}, ARR) end
local function enc(v)
	local tv = type(v)
	if v == nil or v == NULL then return "null" end
	if tv == "boolean" then return tostring(v) end
	if tv == "number" then
		if v ~= v or v == math.huge or v == -math.huge then return "null" end
		local i = math.tointeger(v)
		if i then return tostring(i) end
		return string.format("%.6g", v)
	end
	if tv == "string" then return core.jsonString(v) end
	if tv == "table" then
		local parts = {}
		if getmetatable(v) == ARR then
			for i = 1, #v do parts[i] = enc(v[i]) end
			return "[" .. table.concat(parts, ",") .. "]"
		end
		local keys = {}
		for k in pairs(v) do keys[#keys + 1] = tostring(k) end
		table.sort(keys)
		for _, k in ipairs(keys) do
			local val = v[k]; if val == nil then val = v[tonumber(k)] end
			parts[#parts + 1] = core.jsonString(k) .. ":" .. enc(val)
		end
		return "{" .. table.concat(parts, ",") .. "}"
	end
	return "null"
end

local logFh, logBytes, logFull = nil, 0, false
local function openLog()
	local ok, f = pcall(io.open, LOG_FILE, "w")
	if ok and f then logFh = f end
end
openLog()
local function out(rec)
	if not logFh or logFull then return end
	local line = enc(rec) .. "\n"
	logBytes = logBytes + #line
	if logBytes > MAX_LOG_BYTES then
		logFull = true
		logFh:write('{"k":"text","t":"Log-Datei voll - Aufzeichnung beendet"}\n')
		logFh:flush()
		return
	end
	logFh:write(line)
end
local function flush() if logFh then pcall(logFh.flush, logFh) end end
local function say(msg)
	print(msg)
	out({ k = "text", t = msg })
end

-- ---------------------------------------------------------------------------------------------
-- Speicher: NUR lesen (Domain "Main RAM" = 4 MB ab 0x02000000)
local D = "Main RAM"
local RAM0, RAMSIZE = 0x02000000, 0x400000
local function inRam(a, n) local o = a - RAM0; return o >= 0 and o + n <= RAMSIZE end
local R = {}
function R.u8(a) if not inRam(a, 1) then return 0 end return memory.read_u8(a - RAM0, D) end
function R.u16(a) if not inRam(a, 2) then return 0 end return memory.read_u16_le(a - RAM0, D) end
function R.u32(a) if not inRam(a, 4) then return 0 end return memory.read_u32_le(a - RAM0, D) end
function R.bytes(a, n) -- 1-basiert, fehlende Bytes = 0
	if n <= 0 then return {} end
	local lo, hi = math.max(a, RAM0), math.min(a + n, RAM0 + RAMSIZE)
	local t = {}
	if hi > lo and memory.read_bytes_as_array then
		local ok, got = pcall(memory.read_bytes_as_array, lo - RAM0, hi - lo, D)
		if ok and type(got) == "table" then
			for i = 1, hi - lo do t[lo - a + i] = got[i] or 0 end
		end
	end
	for i = 1, n do
		if t[i] == nil then
			local addr = a + i - 1
			t[i] = inRam(addr, 1) and memory.read_u8(addr - RAM0, D) or 0
		end
	end
	return t
end
local function validPtr(p) return type(p) == "number" and p >= RAM0 and p < RAM0 + RAMSIZE end
local function hex(v) if type(v) ~= "number" then return tostring(v) end return string.format("0x%X", math.tointeger(v) or 0) end
local function shex(v) if v < 0 then return "-" .. hex(-v) end return "+" .. hex(v) end

-- ---------------------------------------------------------------------------------------------
-- PKM (Gen 4 236 Byte, Gen 5 220 Byte, Box 136 Byte) aus einem Byte-Array entschlüsseln – eigene, schnelle
-- Fassung für die Scans (gleicher Algorithmus wie gen4.lua/gen5.lua: Blockreihenfolge ((PID>>13)&31)%24, LCRNG).
local BLOCK_POS = {
	[0] = {0,1,2,3}, {0,1,3,2}, {0,2,1,3}, {0,3,1,2}, {0,2,3,1}, {0,3,2,1},
	{1,0,2,3}, {1,0,3,2}, {2,0,1,3}, {3,0,1,2}, {2,0,3,1}, {3,0,2,1},
	{1,2,0,3}, {1,3,0,2}, {2,1,0,3}, {3,1,0,2}, {2,3,0,1}, {3,2,0,1},
	{1,2,3,0}, {1,3,2,0}, {2,1,3,0}, {3,1,2,0}, {2,3,1,0}, {3,2,1,0},
}
-- b: 1-basiertes Byte-Array, off: 0-basierter Start, size 136/220/236.
-- -> {pid, checksum, checksumOk, species, tid, sid, ot, isEgg, level?, hp?, maxHp?} oder nil (leer)
local function decodeMon(b, off, size)
	local function byte(i) return b[off + i + 1] or 0 end
	local pid = byte(0) | (byte(1) << 8) | (byte(2) << 16) | (byte(3) << 24)
	local flags = byte(4) | (byte(5) << 8)
	local chk = byte(6) | (byte(7) << 8)
	if pid == 0 and chk == 0 then return nil end
	local boxPlain, partyPlain = (flags & 2) ~= 0, (flags & 1) ~= 0
	local words, seed, sum = {}, chk, 0
	for i = 0, 63 do
		local w = byte(8 + 2 * i) | (byte(9 + 2 * i) << 8)
		if not boxPlain then
			seed = (seed * 0x41C64E6D + 0x6073) & 0xFFFFFFFF
			w = w ~ (seed >> 16)
		end
		words[i] = w
		sum = (sum + w) & 0xFFFF
	end
	local pos = BLOCK_POS[((pid >> 13) & 31) % 24]
	local a, bb = pos[1] * 16, pos[2] * 16
	local m = { pid = pid, checksum = chk, checksumOk = (sum == chk), species = words[a],
		tid = words[a + 2], sid = words[a + 3] }
	m.ot = m.tid | (m.sid << 16)
	m.isEgg = (((words[bb + 8] | (words[bb + 9] << 16)) >> 30) & 1) == 1
	if size > 136 then
		local s, pw = pid, {}
		for i = 0, 4 do
			local w = byte(0x88 + 2 * i) | (byte(0x89 + 2 * i) << 8)
			if not partyPlain then
				s = (s * 0x41C64E6D + 0x6073) & 0xFFFFFFFF
				w = w ~ (s >> 16)
			end
			pw[i] = w
		end
		m.level, m.hp, m.maxHp = pw[2] & 0xFF, pw[3], pw[4]
	end
	return m
end
local function plausible(m, maxSpecies, party)
	if not m or not m.checksumOk or m.species < 1 or m.species > maxSpecies then return false end
	if party then return m.level >= 1 and m.level <= 100 and m.maxHp >= 1 and m.maxHp <= 999 and m.hp <= m.maxHp end
	return true
end
local function monAt(addr, size, maxSpecies)
	local m = decodeMon(R.bytes(addr, size), 0, size)
	if not m then return { empty = true } end
	m.ok = plausible(m, maxSpecies, size > 136)
	return m
end
local function monShort(m)
	if not m then return "-" end
	if m.empty then return "leer" end
	if not m.checksumOk then return "Prüfsumme falsch" end
	return string.format("#%d L%s%s", m.species, tostring(m.level or "?"), m.ok and "" or " (?)")
end
local function monRec(m, extra)
	local r = extra or {}
	if not m or m.empty then r.empty = true; return r end
	r.pid, r.species, r.level, r.chk, r.ok, r.ot, r.egg = m.pid, m.species, m.level, m.checksumOk, m.ok == true, m.ot, m.isEgg or nil
	return r
end

-- ---------------------------------------------------------------------------------------------
-- Zustand
local frame = 0
local S = {
	info = nil,          -- core.parseGameCode
	mod = nil,           -- gen4/gen5-Modul
	gen = nil,
	ctx = nil,           -- gen4: ctx; gen5: detect-info
	maxSpecies = 649, monSize = 220,
	label = "oberwelt", labelAuto = true, seg = nil, segCount = 0,
	cands = {}, windows = {}, candById = {},
	lastVals = {}, lastRaw = {}, lastPartyStr = nil, lastEnemyStr = nil, lastZoneStr = nil, lastBattle = nil,
	lastAddrStr = nil,
	view = {}, stats = {}, segDom = {},
	recentFoes = {},     -- {pid, species} der letzten Gegner (für die Box-Suche)
	job = nil, jobQueue = {},
	hint = nil, summaryLines = nil, done = false, lastFull = -100000,
	g4probeBest = nil,
}

-- ---------------------------------------------------------------------------------------------
-- Messmodus: Kandidaten
-- Kandidat = {id, field, w (Byte), mode "abs"|"ptr", addr|off, delta, named, kind "win"|"used"|"pseudo"}
local NAMED_DELTAS = { [0] = "EN", [-0xC0] = "−0xC0 (pokebot DE)", [-0xC4] = "−0xC4", [-0xA0] = "−0xA0 (pokebot DE Weiß)",
	[-0xE0] = "−0xE0", [0x20] = "+0x20 (Weiß-Versatz)", [-0x80] = "−0x80", [-0x100] = "−0x100" }
local function addCand(c)
	c.id = #S.cands + 1
	S.cands[c.id] = c
	S.candById[c.id] = c
	return c
end
local function addWindow(field, w, mode, base, step, expect)
	local win = { field = field, w = w, mode = mode, base = base, lo = DELTA_MIN, hi = DELTA_MAX, expect = expect }
	S.windows[#S.windows + 1] = win
	for d = DELTA_MIN, DELTA_MAX, step do
		local c = { kind = "win", win = win, field = field, w = w, mode = mode, delta = d, named = NAMED_DELTAS[d], expect = expect }
		if mode == "abs" then c.addr = base + d else c.off = base + d end
		addCand(c)
	end
end

local function setupCandidatesGen5()
	local gen5 = S.mod
	local info = S.ctx
	local enKey = ({ black = "BLACK_EN", white = "WHITE_EN", black2 = "BLACK2_EN", white2 = "WHITE2_EN" })[info.edition]
	local EN = gen5.PROFILES[enKey]
	if not EN then return end
	S.enProfile = EN
	if EN.mode == "fixed" then
		addWindow("battleStatus", 2, "abs", EN.addr.battleStatus, 2, "battle")
		addWindow("enemyTrainerId", 2, "abs", EN.addr.enemyTrainerId, 2, "trainerId")
		addWindow("doubleTripleFlag", 1, "abs", EN.addr.doubleTripleFlag, 4, "double")
	else
		addWindow("battleStatus", 2, "abs", EN.fixed.battleStatus, 2, "battle")
		addWindow("enemyTrainerId", 2, "ptr", EN.offsets.enemyTrainerId, 2, "trainerId")
		addWindow("doubleTripleFlag", 1, "ptr", EN.offsets.doubleTripleFlag, 4, "double")
	end
	-- benutzte Adressen des geladenen Profils ebenfalls werten (bestätigt z. B. den DE-Kampfindikator)
	local P = info.profile
	if P.indicator then
		addCand({ kind = "used", field = "battleIndicator", w = 1, key = "battleIndicator", expect = "indicator" })
		addCand({ kind = "used", field = "enemyCount", w = 1, key = "enemyCount", expect = "count" })
		-- DE-Trainer-ID (belegt, gen5.lua BW_BLACK_DE/B2W2_BLACK_DE): wird hier im Spiel bestätigt (wild = 0)
		if P.addr and P.addr.enemyTrainerId then
			addCand({ kind = "used", field = "enemyTrainerId", w = 2, key = "enemyTrainerId", expect = "trainerId" })
		end
	else
		addCand({ kind = "used", field = "battleStatus", w = 2, key = "battleStatus", expect = "battle" })
		addCand({ kind = "used", field = "enemyTrainerId", w = 2, key = "enemyTrainerId", expect = "trainerId" })
		addCand({ kind = "used", field = "doubleTripleFlag", w = 1, key = "doubleTripleFlag", expect = "double" })
	end
	addCand({ kind = "pseudo", field = "otMatch", key = "otMatch", expect = "otMatch" })
end
local function setupCandidatesGen4()
	addCand({ kind = "used", field = "battleIndicator", w = 1, key = "battleIndicator", expect = "indicator" })
	addCand({ kind = "used", field = "foeCount", w = 1, key = "foeCount", expect = "count" })
	addCand({ kind = "pseudo", field = "otMatch", key = "otMatch", expect = "otMatch" })
	-- Gegner-Trainer-ID (u16, 0 = wild) relativ zu Gegner-Slot 1: gen4.DIAG.foeTrainerId (DP: zwei Kandidaten)
	local D4 = S.mod.DIAG
	for i, off in ipairs(D4 and D4.foeTrainerId[S.ctx.layoutId] or {}) do
		addCand({ kind = "used", field = "foeTrainerId", w = 2, key = "foeTrainerId" .. i, expect = "trainerId", delta = off, off = off })
	end
	if D4 and D4.outcome[S.ctx.layoutId] then
		addCand({ kind = "used", field = "outcome", w = 1, key = "outcome", expect = "outcome", delta = D4.outcome[S.ctx.layoutId], off = D4.outcome[S.ctx.layoutId] })
	end
end

local function ptrBase()
	local p = R.u32(0x02000024) & 0xFFFFFF -- gen5 S2W2: [IRON] MAIN_POINTER (wie gen5.resolve)
	if p == 0 then return nil end
	return RAM0 + p
end

-- ---------------------------------------------------------------------------------------------
-- Spiel erkennen
local function readGameCode()
	local ok, v = pcall(memory.read_u32_le, core.GAMECODE_ADDR - core.MAIN_RAM_START, D)
	if not ok then return nil end
	return core.codeFromU32(v)
end

local G4_PROBES -- gen4: Sprach-Verschiebungen zum Probieren (JP widersprüchlich)
local function detect()
	local code = readGameCode()
	if not code then return false end
	local i, why = core.parseGameCode(code)
	if not i then
		S.info = { code = code, unsupported = true }
		say("Spiel nicht unterstützt: " .. tostring(why))
		out({ k = "game", code = code, supported = false, why = tostring(why) })
		return true
	end
	S.info = i
	local mod, err = loadFrom(MODULE_DIR, i.module .. ".lua")
	if not mod then
		say("!!! " .. i.module .. ".lua fehlt/fehlerhaft: " .. tostring(err))
		out({ k = "game", code = code, supported = true, moduleError = tostring(err) })
		return true
	end
	S.mod, S.gen = mod, i.gen
	local rec = { k = "game", code = code, supported = true, gen = i.gen, name = i.name, lang = i.lang, region = i.region,
		trackerGame = i.trackerGame, module = i.module, moduleVersion = mod.VERSION, script = SCRIPT_VERSION }
	if i.gen == 5 then
		S.maxSpecies, S.monSize = 649, 220
		local info, why5 = mod.detect(R, {})
		if not info then
			info = mod.detect(R, { allowUnverifiedLanguage = true })
			rec.profileNote = "nicht belegt: " .. tostring(why5) .. " -> englisches Profil zur Probe"
		end
		if not info then say("gen5: " .. tostring(why5)); out(rec); return true end
		S.ctx = info
		rec.edition, rec.profile, rec.unverified, rec.profileMode = info.edition, info.profile.id, info.unverified, info.profile.mode
		rec.indicatorMode = info.profile.indicator == true
		setupCandidatesGen5()
	else
		S.maxSpecies, S.monSize = 493, 236
		local W = mod.wrapMemory(R)
		S.mem4 = W
		local ctx, why4 = mod.detect(W)
		local gg = mod.GAMES[code:sub(1, 3)]
		if not ctx and gg then
			-- z. B. Japanisch: Profil ohne Verschiebung bauen, Verschiebung kommt aus den Proben
			ctx = { code = code, game = gg, layoutId = gg.layout, layout = mod.LAYOUT[gg.layout], edition = gg.edition,
				tracker = gg.tracker, name = gg.name, lang = mod.LANGS[code:sub(4, 4)] or "?", offset = nil }
			rec.profileNote = "nicht belegt: " .. tostring(why4) .. " -> Verschiebung wird gemessen"
		end
		S.ctx = ctx
		if ctx then
			rec.edition, rec.layout, rec.langOffset = ctx.edition, ctx.layoutId, ctx.offset
			rec.foe2Off = mod.FOE2_OFF and mod.FOE2_OFF[ctx.layoutId] or nil
			rec.boxFirst = mod.BOX and mod.BOX[ctx.layoutId] and mod.BOX[ctx.layoutId].first or nil
			rec.profile = "gen4 " .. ctx.layoutId .. " " .. tostring(ctx.lang)
			-- Proben: alle bekannten Verschiebungen dieser Edition + pokebots JP-Wert (DP/HGSS) + Real96-Spielstand-Zeiger
			-- der eigenen Sprache (für JP/KO; Anker = [Zeiger] + gen4.SAVE_TO_ANCHOR)
			G4_PROBES = {}
			local seen = {}
			local function addP(name, off) if off and not seen[off] then seen[off] = true; G4_PROBES[#G4_PROBES + 1] = { name = name, off = off } end end
			for lang, off in pairs(mod.LANG_OFFSET[ctx.edition] or {}) do addP("belegt " .. lang, off) end
			local jp = mod.LANG_OFFSET_JP_UNSICHER or {}
			if jp.pb and jp.pb[ctx.layoutId] then addP("JP pokebot", jp.pb[ctx.layoutId]) end
			table.sort(G4_PROBES, function(a, b) return a.off < b.off end)
			local rp = mod.R96_SAVE_PTR and mod.R96_SAVE_PTR[ctx.layoutId] and mod.R96_SAVE_PTR[ctx.layoutId][ctx.lang]
			if type(rp) == "table" and rp[ctx.edition] then rp = rp[ctx.edition] end
			if type(rp) == "number" then rp = { rp } end
			local adj = mod.SAVE_TO_ANCHOR and mod.SAVE_TO_ANCHOR[ctx.layoutId]
			if type(rp) == "table" and adj then
				for k, ptr in ipairs(rp) do
					G4_PROBES[#G4_PROBES + 1] = { name = "Real96 Spielstand " .. tostring(ctx.lang) .. (#rp > 1 and (" #" .. k) or ""), ptr = ptr, adj = adj }
				end
			end
			setupCandidatesGen4()
		end
	end
	-- Kandidatenliste (in Blöcken, damit Zeilen kurz bleiben)
	out(rec)
	local block = arr()
	for _, c in ipairs(S.cands) do
		block[#block + 1] = { id = c.id, field = c.field, w = c.w, kind = c.kind, mode = c.mode, addr = c.addr, off = c.off,
			delta = c.delta, named = c.named, expect = c.expect }
		if #block >= 80 then out({ k = "cands", list = block }); block = arr() end
	end
	if #block > 0 then out({ k = "cands", list = block }) end
	say(string.format("Erkannt: Pokémon %s (%s, Sprache %s, Gen %d) – Profil %s – %d Mess-Kandidaten", i.name, code, i.lang, i.gen,
		tostring(rec.profile), #S.cands))
	return true
end

-- ---------------------------------------------------------------------------------------------
-- Gen-4-Anker-Proben (welche Sprach-Verschiebung ergibt ein lesbares Team?)
local function probeGen4(log)
	if not G4_PROBES then return end
	local L = S.ctx.layout
	local best
	for _, p in ipairs(G4_PROBES) do
		local anchor = R.u32(p.ptr or (L.anchorPtr + p.off))
		if p.adj and anchor ~= 0 then anchor = anchor + p.adj end
		local r = { k = "probe", what = "g4anchor", f = frame, name = p.name, off = p.off, ptr = p.ptr, adj = p.adj, anchor = anchor, ok = false }
		if validPtr(anchor) then
			local n = R.u8(anchor + L.partyCount)
			r.count = n
			if n >= 1 and n <= 6 then
				local okAll = true
				for s = 0, n - 1 do
					local m = monAt(anchor + L.partyData + s * 236, 236, 493)
					if not m.ok then okAll = false; break end
				end
				r.ok = okAll
			end
			r.mapId = R.u16(anchor + L.mapHeader)
			local mi = S.mod.mapInfo(S.ctx, r.mapId)
			r.mapKnown = mi ~= nil
			r.map = mi and (mi.de or mi.en) or nil
		end
		if r.ok and r.mapKnown and not best then best = p end
		if log then out(r) end
	end
	if best and S.ctx.offset == nil and not S.ctx.anchorPtrAbs then
		S.g4probeBest = best
		if best.off then
			S.ctx.offset = best.off
			say("Gen 4: Verschiebung " .. shex(best.off) .. " (" .. best.name .. ") ergibt ein lesbares Team – wird zur Anzeige benutzt")
		else
			S.ctx.anchorPtrAbs, S.ctx.anchorAdj = best.ptr, best.adj
			say("Gen 4: " .. best.name .. " (" .. hex(best.ptr) .. ") ergibt ein lesbares Team – wird zur Anzeige benutzt (ohne Kampf-Indikator)")
		end
		out({ k = "ctxOffset", f = frame, off = best.off, ptr = best.ptr, adj = best.adj, name = best.name })
	end
end

-- Gen-5-Team-Probe (nicht-englische ROMs): EN-Team-Adresse + Verschiebung, alle Prüfsummen müssen stimmen
local function probeGen5Party()
	local EN, info = S.enProfile, S.ctx
	if not EN or info.lang == "en" then return end
	local baseCount, baseParty
	if EN.mode == "fixed" then baseCount, baseParty = EN.addr.partyCount, EN.addr.party
	else
		local pb = ptrBase(); if not pb then return end
		baseCount, baseParty = pb + EN.offsets.partyCount, pb + EN.offsets.party
	end
	local hits = arr()
	for d = -0x200, 0x80, 4 do
		local n = R.u8(baseCount + d)
		if n >= 1 and n <= 6 then
			local okAll = true
			for s = 0, n - 1 do
				local m = monAt(baseParty + d + s * 220, 220, 649)
				if not m.ok then okAll = false; break end
			end
			if okAll then hits[#hits + 1] = { delta = d, addr = baseParty + d, count = n } end
		end
	end
	out({ k = "probe", what = "g5party", f = frame, mode = EN.mode, enParty = baseParty, hits = hits })
end

-- Gen-5-Spielstand-Kopie prüfen (gen5.lua M.SAVE): Box-Lage (Box 1 entschlüsseln, belegte Plätze aller 24 Boxen)
-- und Pokédex-Gefangen-Bits (jede Team-Art muss markiert sein). Bestätigt box/dexCaught im echten Spiel.
local function probeGen5Save()
	local gen5, info = S.mod, S.ctx
	if not gen5 or not info or not gen5.readBoxPids then return end
	local A = gen5.resolve(info.profile, R)
	if not A or not A.box then return end
	local r = { k = "probe", what = "g5save", f = frame, box = A.box, dex = A.dexCaught }
	local pids = gen5.readBoxPids(R, A) or {}
	local used, box1, box1ok = 0, 0, 0
	for _, h in pairs(pids) do
		used = used + 1
		if h.box == 0 then
			box1 = box1 + 1
			if gen5.readBoxMon(R, h.addr) then box1ok = box1ok + 1 end
		end
	end
	r.boxUsed, r.box1Used, r.box1Valid = used, box1, box1ok
	local party = gen5.readParty(R, A)
	local dex = gen5.readDexCaught(R, A)
	if dex then
		local bits = 0
		for i = 0, #dex do local b = dex[i] or 0; while b > 0 do bits = bits + (b & 1); b = b >> 1 end end
		r.dexBits = bits
		r.dexPlausible = party and gen5.dexPlausible(dex, party) or false
	end
	out(r)
end

-- ---------------------------------------------------------------------------------------------
-- Ansicht der Module + Rohwerte je Messpunkt
local WIDTH5 = { partyCount = 1, party = 4, playerBattleParty = 4, enemyTrainerId = 2, enemyParty = 4, battleStatus = 2,
	zoneChild = 2, zoneParent = 2, doubleTripleFlag = 1, trainerIds = 4, enemyCount = 1, enemyPartyAlt = 4, battleIndicator = 1,
	enemyCountAlt = 1, box = 4, dexCaught = 1 }
local function readW(a, w) if w == 1 then return R.u8(a) elseif w == 2 then return R.u16(a) end return R.u32(a) end

local function readParty(countAddr, partyAddr, size)
	local list, pids = arr(), {}
	local n = R.u8(countAddr)
	local nn = (n >= 1 and n <= 6) and n or 0
	for s = 0, nn - 1 do
		local m = monAt(partyAddr + s * size, size, S.maxSpecies)
		list[#list + 1] = monRec(m, { slot = s + 1, addr = partyAddr + s * size })
		if m.pid then pids[m.pid] = true end
		list[#list].short = monShort(m)
	end
	return n, list, pids
end

local function playerOt(list)
	local cnt, best, bestN = {}, nil, 0
	for _, m in ipairs(list) do
		if m.ok and m.ot then cnt[m.ot] = (cnt[m.ot] or 0) + 1; if cnt[m.ot] > bestN then best, bestN = m.ot, cnt[m.ot] end end
	end
	return best
end

local function viewGen5()
	local gen5, info = S.mod, S.ctx
	local P = info.profile
	local A = gen5.resolve(P, R)
	local v = { raw = {}, addr = {}, ok = A ~= nil }
	if P.mode == "pointer" or info.game == "b2w2" then v.raw.pointer = R.u32(0x02000024) end -- S2W2-Zeiger (auch DE: bleibt er konstant?)
	if not A then return v end
	for k, a in pairs(A) do v.addr[k] = a; v.raw[k] = readW(a, WIDTH5[k] or 4) end
	local n, list, pids = readParty(A.partyCount, A.party, 220)
	v.partyCount, v.party, v.partyPids = n, list, pids
	v.playerOt = playerOt(list)
	if P.indicator then
		v.battle = gen5.BATTLE_INDICATOR[v.raw.battleIndicator] == true
		v.battleWhy = "Indikator " .. hex(v.raw.battleIndicator)
	else
		v.battle = gen5.BATTLE_STATUS_IN_BATTLE[v.raw.battleStatus] == true
		v.battleWhy = "battleStatus " .. hex(v.raw.battleStatus)
	end
	local zone, child, parent = gen5.readZone(R, A, info.game)
	local loc = gen5.locationInfo(info.game, zone)
	v.zone = { zone = zone, child = child, parent = parent, name = loc.de, nameEn = loc.en, routeKey = loc.routeKey, known = loc.known }
	local e = arr()
	local function en(at, addr) local m = monAt(addr, 220, 649); local r = monRec(m, { at = at, addr = addr }); r.short = monShort(m); e[#e + 1] = r; return m end
	local m1 = en("enemyParty", A.enemyParty)
	en("enemyParty+1", A.enemyParty + 220)
	local mAlt
	if A.enemyPartyAlt then mAlt = en("enemyPartyAlt", A.enemyPartyAlt) end
	v.enemy = e
	local foe = (m1 and m1.ok) and m1 or ((mAlt and mAlt.ok) and mAlt or nil)
	if foe and not pids[foe.pid] then
		v.foe = foe
		if v.playerOt then v.otMatch = (foe.ot == v.playerOt) and 1 or 0 end
	end
	return v
end

local function viewGen4()
	local gen4, ctx = S.mod, S.ctx
	local v = { raw = {}, addr = {}, ok = false }
	if not ctx or (ctx.offset == nil and not ctx.anchorPtrAbs) then return v end
	local st = gen4.readState(S.mem4, ctx)
	local L = ctx.layout
	v.addr.anchorPtr = ctx.anchorPtrAbs or (L.anchorPtr + ctx.offset)
	v.raw.anchor = R.u32(v.addr.anchorPtr)
	if not st.ok then v.why = st.why; return v end
	v.ok = true
	local a = st.addrs
	for _, k in ipairs({ "partyCount", "partyData", "trainerId", "mapHeader", "battleIndicator", "foeAnchor", "foeCount", "foeData", "foeDataAlt",
		"foe2Data", "playerBattleParty", "boxData" }) do
		v.addr[k] = a[k]
	end
	v.raw.partyCount = R.u8(a.partyCount)
	v.raw.trainerId = R.u32(a.trainerId)
	v.raw.mapHeader = R.u16(a.mapHeader)
	v.raw.battleIndicator = a.battleIndicator and R.u8(a.battleIndicator) or nil
	-- Gegenprobe: Real96-Spielstand-Zeiger + SAVE_TO_ANCHOR = Anker? (1 = ja, 0 = nein)
	local rp = gen4.R96_SAVE_PTR and gen4.R96_SAVE_PTR[ctx.layoutId] and gen4.R96_SAVE_PTR[ctx.layoutId][ctx.lang]
	if type(rp) == "table" then rp = rp[ctx.edition] or rp[1] end
	if type(rp) == "number" then v.raw.anchorR96 = ((R.u32(rp) + gen4.SAVE_TO_ANCHOR[ctx.layoutId]) == a.anchor) and 1 or 0 end
	-- Kampfkopie des Teams (Frische-Prüfung), Gegner-Trainer-ID-Kandidaten, PokeAByte-Kampfausgang
	if a.foeDataAlt then
		v.raw.battleCopyPid = R.u32(a.playerBattleParty)
		for i, off in ipairs(gen4.DIAG and gen4.DIAG.foeTrainerId[ctx.layoutId] or {}) do v.raw["foeTrainerId" .. i] = R.u16(a.foeDataAlt + off) end
		local oo = gen4.DIAG and gen4.DIAG.outcome[ctx.layoutId]
		if oo then v.raw.outcome = R.u8(a.foeDataAlt + oo) end
	end
	-- PC-Boxen: Anzahl belegter Plätze mit gültiger Prüfsumme (alle 5 s, 540 PIDs)
	if a.boxData and frame % PROBE_FRAMES == 0 then
		local n, okN = 0, 0
		for _, w in pairs(gen4.readBoxPids(S.mem4, ctx, a) or {}) do
			n = n + 1
			if gen4.readBoxMon(S.mem4, w.addr) then okN = okN + 1 end
		end
		out({ k = "probe", what = "g4box", f = frame, boxData = a.boxData, used = n, valid = okN })
	end
	local fp = gen4.FOE_PTR[ctx.edition] and gen4.FOE_PTR[ctx.edition][ctx.lang]
	if fp then v.addr.foePtr = fp; v.raw.foePtr = R.u32(fp) end
	if a.foeAnchor then v.raw.foeAnchor = a.foeAnchor; v.raw.foeCount = R.u8(a.foeCount) end
	local n, list, pids = readParty(a.partyCount, a.partyData, 236)
	v.partyCount, v.party, v.partyPids = n, list, pids
	v.playerOt = st.trainerId
	v.battle = st.inBattle == true
	v.battleWhy = "Indikator " .. hex(v.raw.battleIndicator)
	v.zone = { zone = st.mapId, mapId = st.mapId, name = st.map and (st.map.de or st.map.en) or ("Map " .. tostring(st.mapId)),
		nameEn = st.map and st.map.en or nil, routeKey = st.map and st.map.k or nil, known = st.map ~= nil }
	local e = arr()
	local function en(at, addr) if not addr then return nil end local m = monAt(addr, 236, 493); local r = monRec(m, { at = at, addr = addr }); r.short = monShort(m); e[#e + 1] = r; return m end
	local mAlt = en("foeDataAlt (Real96)", a.foeDataAlt)
	en("foe2Data (Party ENEMY_2, +0xB60)", a.foe2Data)
	local mPb = en("foeData (pokebot)", a.foeData)
	en("foeData+1 (pokebot)", a.foeData and (a.foeData + 236) or nil)
	v.enemy = e
	v.foeSource = st.foeSource
	local foe = (mAlt and mAlt.ok) and mAlt or ((mPb and mPb.ok) and mPb or nil)
	if foe and not pids[foe.pid] then
		v.foe = foe
		v.otMatch = (foe.ot == st.trainerId and st.trainerId ~= 0) and 1 or 0
	end
	return v
end

-- Kandidatenwerte eines Messpunkts
local function candValues(v)
	local vals = {}
	local wcache = {}
	local pb = nil
	for _, c in ipairs(S.cands) do
		local val
		if c.kind == "win" then
			local win = c.win
			local wc = wcache[win]
			if wc == nil then
				local base = win.base
				if win.mode == "ptr" then pb = pb or ptrBase(); base = pb and (pb + win.base) or nil end
				if base then wc = { start = base + win.lo, bytes = R.bytes(base + win.lo, win.hi - win.lo + win.w) } else wc = false end
				wcache[win] = wc
			end
			if wc then
				local o = c.delta - win.lo
				local b = wc.bytes
				if c.w == 1 then val = b[o + 1]
				elseif c.w == 2 then val = b[o + 1] | (b[o + 2] << 8)
				else val = b[o + 1] | (b[o + 2] << 8) | (b[o + 3] << 16) | (b[o + 4] << 24) end
			end
		elseif c.kind == "used" then
			val = v.raw and v.raw[c.key]
		elseif c.kind == "pseudo" then
			val = v[c.key]
		end
		vals[c.id] = val
	end
	return vals
end

-- ---------------------------------------------------------------------------------------------
-- Situationen (Abschnitte) + Statistik
local LABELS = { oberwelt = "Oberwelt", wild = "Wildkampf", trainer = "Trainerkampf", doppel = "Doppelkampf" }
local function closeSegment()
	local seg = S.seg
	if not seg then return end
	out({ k = "segend", f = frame, seg = seg.n, L = seg.label, samples = seg.counted })
	if seg.counted < MIN_SEG_SAMPLES then return end
	for id, hist in pairs(seg.vals) do
		local best, bestN, total = nil, 0, 0
		for val, n in pairs(hist) do total = total + n; if n > bestN then best, bestN = val, n end end
		if total >= MIN_SEG_SAMPLES then
			local list = S.segDom[id]; if not list then list = {}; S.segDom[id] = list end
			list[#list + 1] = { label = seg.label, v = best, frac = bestN / total, n = total, seg = seg.n }
		end
	end
end
local function startJob(job)
	if S.job then S.jobQueue[#S.jobQueue + 1] = job else S.job = job; say(job.title .. " gestartet") end
end
local function newMonScan() return { kind = "monscan", title = "Speicher-Scan (alle Kampf-Pokémon)", pos = RAM0, seg = S.seg and S.seg.n, L = S.label, hits = arr() } end
local function newBoxSearch(reason)
	local targets, list = {}, arr()
	for _, f in ipairs(S.recentFoes) do
		if not targets[f.pid] then targets[f.pid] = f; list[#list + 1] = { pid = f.pid, species = f.species } end
	end
	if #list == 0 then say("Box-Suche: noch kein Gegner bekannt – erst einen Wildkampf machen"); return nil end
	return { kind = "pidsearch", title = "Box-Suche (Gegner-PID im Speicher)", pos = RAM0, targets = targets, list = list, hits = arr(), reason = reason }
end

local function setLabel(label, how)
	-- gleiche Situation nochmal gedrückt = neuer Abschnitt (z. B. nächster Kampf); nur "auto" hängt an
	if S.seg and label == S.label and how == "auto" then return end
	local prev = S.seg
	closeSegment()
	S.segCount = S.segCount + 1
	S.seg = { n = S.segCount, label = label, start = frame, counted = 0, vals = {}, tail = {}, scanAt = nil,
		partyCountAtStart = S.view and S.view.partyCount }
	S.label, S.labelAuto = label, (how == "auto")
	if label ~= "oberwelt" then S.seg.scanAt = frame + SCAN_DELAY_FRAMES end
	out({ k = "label", f = frame, seg = S.seg.n, L = label, how = how })
	if how == "knopf" or how == "taste" then say("Situation: " .. LABELS[label] .. " (Abschnitt " .. S.seg.n .. ")") end
	-- Fang bei vollem Team: nach Wild-/Doppelkampf mit 6 Team-Pokémon automatisch nach der Gegner-PID suchen
	if label == "oberwelt" and prev and (prev.label == "wild" or prev.label == "doppel") and prev.partyCountAtStart == 6 then
		local job = newBoxSearch("auto: Team war voll")
		if job then startJob(job) end
	end
end

-- Gewertet wird ein Abschnitt ohne die ersten SETTLE_FRAMES und ohne die letzten TAIL_SAMPLES Messpunkte (der Knopf
-- kommt meist etwas zu spät: der Kampf hat schon begonnen, während noch „Oberwelt“ eingestellt ist).
local function commitSample(seg, vals)
	seg.counted = seg.counted + 1
	for id, val in pairs(vals) do
		local h = seg.vals[id]; if not h then h = {}; seg.vals[id] = h end
		h[val] = (h[val] or 0) + 1
	end
end
local function recordStats(vals)
	local seg = S.seg
	if not seg or frame - seg.start < SETTLE_FRAMES then return false end
	-- automatische "Oberwelt" (noch kein Knopf gedrückt) nicht werten, wenn das Modul gerade einen Kampf sieht
	if S.labelAuto and S.view and S.view.battle == true then return false end
	local q = seg.tail
	q[#q + 1] = vals
	if #q > TAIL_SAMPLES then commitSample(seg, table.remove(q, 1)) end
	return true
end

-- ---------------------------------------------------------------------------------------------
-- Zusammenfassung: welche Kandidaten unterscheiden Oberwelt / Wildkampf / Trainerkampf (/ Doppelkampf)?
-- Hauptwerte aller Abschnitte einer Situation. Unruhige Abschnitte (Hauptwert < 80 %, z. B. Knopf zu spät gedrückt
-- oder ein Zähler) zählen nicht mit, werden aber gezählt (ign).
local function setOf(list, label)
	local s, n, ign = {}, 0, 0
	for _, d in ipairs(list) do
		if d.label == label then
			if d.frac >= STABLE_FRACTION then n = n + 1; s[d.v] = true else ign = ign + 1 end
		end
	end
	return s, n, ign <= n
end
local function disjoint(a, b) for k in pairs(a) do if b[k] then return false end end return true end
local function union(a, b) local r = {} for k in pairs(a) do r[k] = true end for k in pairs(b) do r[k] = true end return r end
local function keys(s) local r = arr() for k in pairs(s) do r[#r + 1] = k end table.sort(r) return r end
local function nonEmpty(s) return next(s) ~= nil end
local function subsetOf(s, allowed) for k in pairs(s) do if not allowed[k] then return false end end return true end

local function classify(c)
	local list = S.segDom[c.id]
	if not list then return nil end
	local ow, nOw, sOw = setOf(list, "oberwelt")
	local wi, nWi, sWi = setOf(list, "wild")
	local tr, nTr, sTr = setOf(list, "trainer")
	local db, nDb, sDb = setOf(list, "doppel")
	local r = { id = c.id, field = c.field, kind = c.kind, addr = c.addr, off = c.off, delta = c.delta, named = c.named,
		sets = { oberwelt = keys(ow), wild = keys(wi), trainer = keys(tr), doppel = keys(db) },
		n = { oberwelt = nOw, wild = nWi, trainer = nTr, doppel = nDb } }
	local battle = union(union(wi, tr), db)
	local stableB = sWi and sTr and sDb
	r.battleSwitch = nOw > 0 and nonEmpty(battle) and sOw and stableB and disjoint(ow, battle)
	r.wildTrainer = nWi > 0 and nTr > 0 and sWi and sTr and disjoint(wi, tr)
	r.doubleFlag = nDb > 0 and nWi > 0 and sWi and sDb and disjoint(wi, db)
	-- passt der Wert zur erwarteten Bedeutung?
	local e = c.expect
	if e == "battle" then r.semantic = r.battleSwitch and subsetOf(battle, { [0x2100] = true, [0x2101] = true })
	elseif e == "indicator" then r.semantic = r.battleSwitch and subsetOf(battle, { [0x41] = true, [0x97] = true, [0xC0] = true })
	elseif e == "trainerId" then r.semantic = r.wildTrainer and subsetOf(wi, { [0] = true }) and not tr[0]
	elseif e == "double" then r.semantic = r.doubleFlag and subsetOf(wi, { [0] = true }) and subsetOf(db, { [1] = true })
	elseif e == "otMatch" then r.semantic = r.wildTrainer and subsetOf(wi, { [1] = true }) and subsetOf(tr, { [0] = true })
	elseif e == "count" then r.semantic = r.battleSwitch
	end
	local need = (e == "trainerId" or e == "otMatch") and math.min(nWi, nTr) or (e == "double" and math.min(nWi, nDb) or math.min(nOw, nWi + nTr + nDb))
	local useful = r.battleSwitch or r.wildTrainer or r.doubleFlag
	if not useful then return r end
	if r.semantic and need >= 2 then r.conf = "hoch" elseif r.semantic or need >= 2 then r.conf = "mittel" else r.conf = "niedrig" end
	return r
end

local CONF_RANK = { hoch = 3, mittel = 2, niedrig = 1 }
local function describe(r)
	local where
	if r.kind == "win" then
		if r.addr then where = hex(r.addr) .. " (EN " .. shex(r.delta) .. ")" else where = "Zeiger+" .. hex(r.off) .. " (EN " .. shex(r.delta) .. ")" end
	else where = "benutzt" end
	local function fmt(l) local s = {} for _, v in ipairs(l) do s[#s + 1] = hex(v) end return "{" .. table.concat(s, ",") .. "}" end
	return string.format("%s %s: Oberwelt %s | Wild %s | Trainer %s | Doppel %s -> %s%s, Konfidenz %s", r.field, where,
		fmt(r.sets.oberwelt), fmt(r.sets.wild), fmt(r.sets.trainer), fmt(r.sets.doppel),
		table.concat((function() local t = {} if r.battleSwitch then t[#t + 1] = "Kampf an/aus" end if r.wildTrainer then t[#t + 1] = "Wild/Trainer" end if r.doubleFlag then t[#t + 1] = "Einzel/Doppel" end return t end)(), " + "),
		r.semantic and " (passt zur erwarteten Bedeutung)" or "", tostring(r.conf))
end

local function summarize(reason)
	closeSegment()
	S.seg = nil -- Abschnitt ist gewertet; der nächste Messpunkt beginnt einen neuen
	local byField, labelsSeen = {}, {}
	local segs = {}
	for _, list in pairs(S.segDom) do for _, d in ipairs(list) do segs[d.seg] = d.label end end
	for _, l in pairs(segs) do labelsSeen[l] = (labelsSeen[l] or 0) + 1 end
	for _, c in ipairs(S.cands) do
		local r = classify(c)
		if r and r.conf then
			local t = byField[c.field]; if not t then t = {}; byField[c.field] = t end
			t[#t + 1] = r
		end
	end
	local lines = {}
	lines[#lines + 1] = string.format("ZUSAMMENFASSUNG (%s): Abschnitte Oberwelt %d, Wild %d, Trainer %d, Doppel %d", reason,
		labelsSeen.oberwelt or 0, labelsSeen.wild or 0, labelsSeen.trainer or 0, labelsSeen.doppel or 0)
	if (labelsSeen.wild or 0) == 0 or (labelsSeen.trainer or 0) == 0 then
		lines[#lines + 1] = "Hinweis: für Wild/Trainer je mindestens einen Wild- UND einen Trainerkampf markieren (besser je zwei)"
	end
	local fieldsOut = {}
	local names = {}
	for f in pairs(byField) do names[#names + 1] = f end
	table.sort(names)
	for _, f in ipairs(names) do
		local t = byField[f]
		table.sort(t, function(a, b)
			if (a.semantic and 1 or 0) ~= (b.semantic and 1 or 0) then return a.semantic and true or false end
			if CONF_RANK[a.conf] ~= CONF_RANK[b.conf] then return CONF_RANK[a.conf] > CONF_RANK[b.conf] end
			if (a.named and 1 or 0) ~= (b.named and 1 or 0) then return a.named ~= nil end
			return math.abs(a.delta or 0) < math.abs(b.delta or 0)
		end)
		local top = arr()
		for i = 1, math.min(3, #t) do
			top[#top + 1] = { id = t[i].id, addr = t[i].addr, off = t[i].off, delta = t[i].delta, kind = t[i].kind, conf = t[i].conf,
				semantic = t[i].semantic == true, battleSwitch = t[i].battleSwitch, wildTrainer = t[i].wildTrainer, doubleFlag = t[i].doubleFlag,
				sets = t[i].sets }
			lines[#lines + 1] = "  " .. describe(t[i])
		end
		fieldsOut[f] = { count = #t, top = top }
	end
	if #names == 0 then lines[#lines + 1] = "  (noch keine Kandidaten-Adresse hat sich eindeutig unterschieden)" end
	out({ k = "summary", f = frame, reason = reason, labels = labelsSeen, fields = fieldsOut })
	for _, l in ipairs(lines) do say(l) end
	say("Log-Datei: " .. LOG_FILE .. " – bitte diese Datei schicken.")
	flush()
	S.summaryLines = lines
	S.done = true
end

-- ---------------------------------------------------------------------------------------------
-- Hintergrund-Jobs (ein Stück je Frame, damit der Emulator nicht hängt)
local function stepJob()
	local job = S.job
	if not job then return end
	if job.kind == "monscan" then
		local size = S.monSize
		local len = math.min(SCAN_CHUNK, RAM0 + RAMSIZE - job.pos)
		local b = R.bytes(job.pos, len + size)
		local pids = S.view and S.view.partyPids or {}
		for o = 0, len - 1, 4 do
			local f1, f2 = b[o + 5], b[o + 6]
			if f2 == 0 and (f1 & 0xF8) == 0 and (b[o + 1] ~= 0 or b[o + 2] ~= 0 or b[o + 3] ~= 0 or b[o + 4] ~= 0 or b[o + 7] ~= 0 or b[o + 8] ~= 0) then
				local m = decodeMon(b, o, size)
				if m and plausible(m, S.maxSpecies, true) and #job.hits < 200 then
					job.hits[#job.hits + 1] = { addr = job.pos + o, pid = m.pid, species = m.species, level = m.level, ot = m.ot,
						own = pids[m.pid] == true, otPlayer = (S.view and S.view.playerOt and m.ot == S.view.playerOt) or nil }
				end
			end
		end
		job.pos = job.pos + len
		job.pct = math.floor((job.pos - RAM0) * 100 / RAMSIZE)
		if job.pos >= RAM0 + RAMSIZE then
			out({ k = "scan", f = frame, seg = job.seg, L = job.L, size = size, hits = job.hits })
			local foes = 0
			for _, h in ipairs(job.hits) do
				if not h.own then
					foes = foes + 1
					if job.L == "wild" or job.L == "doppel" then
						local known = false
						for _, rf in ipairs(S.recentFoes) do if rf.pid == h.pid then known = true end end
						if not known then table.insert(S.recentFoes, 1, { pid = h.pid, species = h.species }) end
					end
				end
			end
			while #S.recentFoes > 8 do table.remove(S.recentFoes) end
			say(string.format("Speicher-Scan fertig: %d Kampf-Pokémon gefunden, davon %d nicht im eigenen Team", #job.hits, foes))
			S.job = nil
		end
	elseif job.kind == "pidsearch" then
		if not job.logged then out({ k = "boxsearch", f = frame, reason = job.reason, targets = job.list }); job.logged = true end
		local len = math.min(SEARCH_CHUNK, RAM0 + RAMSIZE - job.pos)
		local b = R.bytes(job.pos, len)
		local T = job.targets
		for o = 0, len - 4, 4 do
			local v = b[o + 1] | (b[o + 2] << 8) | (b[o + 3] << 16) | (b[o + 4] << 24)
			if T[v] and #job.hits < 64 then
				local addr = job.pos + o
				local m = monAt(addr, 136, S.maxSpecies)
				local h = { addr = addr, pid = v, species = m.species, chk = m.checksumOk == true, ok = m.ok == true }
				-- Gen 4: liegt der Treffer auf einem Platz der Box-Lage aus gen4.lua (M.BOX)?
				local bd = S.view and S.view.addr and S.view.addr.boxData
				if S.gen == 4 and bd and addr >= bd then
					local bx = S.mod.BOX[S.ctx.layoutId]
					local rel = addr - bd
					local b, r = rel // bx.boxStride, rel % bx.boxStride
					if b < 18 and r % 136 == 0 and r // 136 < 30 then h.box, h.slot = b + 1, r // 136 + 1 end
				end
				-- liegt der Treffer in der belegten Box-Lage von gen5.lua (M.SAVE)? -> Box/Platz mitloggen
				if S.gen == 5 and S.mod and S.ctx then
					local A = S.mod.resolve(S.ctx.profile, R)
					if A and A.box and addr >= A.box and addr < A.box + 24 * 0x1000 then
						local rel = addr - A.box
						local slot = (rel % 0x1000) // 136
						if (rel % 0x1000) % 136 == 0 and slot < 30 then h.inBox = { box = rel // 0x1000 + 1, slot = slot + 1 } end
					end
				end
				job.hits[#job.hits + 1] = h
				out({ k = "boxhit", f = frame, addr = addr, pid = v, species = m.species, chk = h.chk, ok = h.ok, box = h.box, slot = h.slot, inBox = h.inBox })
			end
		end
		job.pos = job.pos + len
		job.pct = math.floor((job.pos - RAM0) * 100 / RAMSIZE)
		if job.pos >= RAM0 + RAMSIZE then
			local valid = 0
			for _, h in ipairs(job.hits) do if h.ok then valid = valid + 1 end end
			out({ k = "boxdone", f = frame, hits = #job.hits, valid = valid })
			say(string.format("Box-Suche fertig: %d Treffer, %d mit gültiger Prüfsumme", #job.hits, valid))
			S.job = nil
		end
	end
	if not S.job and #S.jobQueue > 0 then S.job = table.remove(S.jobQueue, 1); say(S.job.title .. " gestartet") end
end

-- ---------------------------------------------------------------------------------------------
-- Eingabe: Fenster mit Knöpfen (BizHawk "forms") + Ziffernblock als Rückfall
local pending = {}
local function queue(action, src) pending[#pending + 1] = { a = action, src = src or "knopf" } end
local form
pcall(function()
	if type(forms) ~= "table" or type(forms.newform) ~= "function" then return end
	form = forms.newform(250, 290, "Soullink Messmodus")
	local y = 8
	local function btn(caption, action)
		forms.button(form, caption, function() queue(action) end, 10, y, 220, 30)
		y = y + 36
	end
	btn("1  Oberwelt", "oberwelt")
	btn("2  Wildkampf", "wild")
	btn("3  Trainerkampf", "trainer")
	btn("4  Doppelkampf", "doppel")
	btn("5  Box-Fang suchen", "box")
	btn("0  Fertig - Zusammenfassung", "fertig")
	if type(event) == "table" and type(event.onexit) == "function" then
		pcall(event.onexit, function() pcall(forms.destroy, form) end)
	end
end)
local KEYS = {
	oberwelt = { "NumberPad1", "NumPad1", "Keypad1" }, wild = { "NumberPad2", "NumPad2", "Keypad2" },
	trainer = { "NumberPad3", "NumPad3", "Keypad3" }, doppel = { "NumberPad4", "NumPad4", "Keypad4" },
	box = { "NumberPad5", "NumPad5", "Keypad5" }, fertig = { "NumberPad0", "NumPad0", "Keypad0" },
}
local keyDown = {}
local function pollKeys()
	if type(input) ~= "table" or type(input.get) ~= "function" then return end
	local ok, k = pcall(input.get)
	if not ok or type(k) ~= "table" then return end
	for action, names in pairs(KEYS) do
		local down = false
		for _, n in ipairs(names) do if k[n] then down = true end end
		if down and not keyDown[action] then queue(action, "taste") end
		keyDown[action] = down
	end
end
local function handleActions()
	while #pending > 0 do
		local p = table.remove(pending, 1)
		local a = p.a
		if LABELS[a] then setLabel(a, p.src)
		elseif a == "box" then local job = newBoxSearch(p.src); if job then startJob(job) end
		elseif a == "fertig" then summarize("Knopf Fertig")
		end
		S.done = (a == "fertig")
	end
end

-- ---------------------------------------------------------------------------------------------
-- Ein Messpunkt
local function diffTable(new, old)
	local d, any = {}, false
	for k, v in pairs(new) do if old[k] ~= v then d[k] = v; any = true end end
	for k in pairs(old) do if new[k] == nil then d[k] = NULL; any = true end end
	return d, any
end
local function strOf(list)
	local s = {}
	for _, m in ipairs(list or {}) do s[#s + 1] = tostring(m.addr) .. ":" .. tostring(m.pid) .. ":" .. tostring(m.species) .. ":" .. tostring(m.level) .. ":" .. tostring(m.chk) end
	return table.concat(s, "|")
end

local function sample()
	local v
	if S.gen == 5 and S.ctx then v = viewGen5() elseif S.gen == 4 and S.ctx then v = viewGen4() else return end
	S.view = v
	local full = frame - S.lastFull >= FULL_EVERY_FRAMES
	if full then S.lastFull = frame end
	-- Adressen (ändern sich bei S2W2/Gen 4 mit dem Zeiger)
	local addrStr = enc(v.addr)
	if addrStr ~= S.lastAddrStr or full then S.lastAddrStr = addrStr; out({ k = "addr", f = frame, a = v.addr }) end
	-- Rohwerte
	local d, any = diffTable(v.raw, S.lastRaw)
	if any or full then out({ k = "raw", f = frame, full = full or nil, v = full and v.raw or d }) end
	S.lastRaw = v.raw
	-- Team / Gegner / Ort / Kampf
	local ps = strOf(v.party)
	if ps ~= S.lastPartyStr or full then S.lastPartyStr = ps; out({ k = "party", f = frame, count = v.partyCount, list = v.party or arr() }) end
	local es = strOf(v.enemy)
	if es ~= S.lastEnemyStr or full then S.lastEnemyStr = es; out({ k = "enemy", f = frame, list = v.enemy or arr(), otPlayer = v.playerOt }) end
	if v.zone then
		local zs = enc(v.zone)
		if zs ~= S.lastZoneStr then S.lastZoneStr = zs; local r = { k = "zone", f = frame }; for kk, vv in pairs(v.zone) do r[kk] = vv end; out(r) end
	end
	if v.battle ~= S.lastBattle then S.lastBattle = v.battle; out({ k = "battle", f = frame, on = v.battle == true, why = v.battleWhy }) end
	-- gerade im Kampf: Gegner merken (für die Box-Suche)
	if v.foe and (S.label == "wild" or S.label == "doppel") then
		local known = false
		for _, rf in ipairs(S.recentFoes) do if rf.pid == v.foe.pid then known = true end end
		if not known then table.insert(S.recentFoes, 1, { pid = v.foe.pid, species = v.foe.species }); while #S.recentFoes > 8 do table.remove(S.recentFoes) end end
	end
	-- Messmodus
	if not S.seg then setLabel(S.label, S.labelAuto and "auto" or "weiter") end
	local vals = candValues(v)
	local counted = recordStats(vals)
	local cd, cany = diffTable(vals, S.lastVals)
	local newSeg = S.seg.logged ~= true
	S.seg.logged = true
	out({ k = "s", f = frame, L = S.label, seg = S.seg.n, st = (not counted) or nil, full = (full or newSeg) or nil,
		c = (full or newSeg) and vals or (cany and cd or nil) })
	S.lastVals = vals
	-- Hinweis, wenn Situation und Kampfstatus nicht zusammenpassen
	S.hint = nil
	if v.battle == true and S.label == "oberwelt" and frame - S.seg.start > 120 then
		S.hint = "Kampf erkannt – Knopf 'Wildkampf' / 'Trainerkampf' / 'Doppelkampf' drücken"
	elseif v.battle == false and S.label ~= "oberwelt" and frame - S.seg.start > 300 then
		S.hint = "Kein Kampf erkannt – nach dem Kampf 'Oberwelt' drücken"
	end
	-- Speicher-Scan im Kampf (einmal je Abschnitt)
	if S.seg.scanAt and frame >= S.seg.scanAt then S.seg.scanAt = nil; startJob(newMonScan()) end
	flush()
end

-- ---------------------------------------------------------------------------------------------
-- Bildschirm
local function overlay()
	if not OVERLAY or type(gui) ~= "table" or type(gui.text) ~= "function" then return end
	local lines = { "Soullink DS-Diagnose " .. SCRIPT_VERSION .. " - liest nur, sendet nichts" }
	local i = S.info
	if not i then lines[#lines + 1] = "Warte auf Spiel (ROM laden) ..."
	elseif i.unsupported then lines[#lines + 1] = "Kein unterstütztes Spiel: " .. tostring(i.code)
	else
		lines[#lines + 1] = string.format("%s %s (%s) Gen %d", i.name, i.code, i.lang, i.gen)
		local v = S.view or {}
		lines[#lines + 1] = "Situation: " .. (LABELS[S.label] or S.label):upper() .. (S.labelAuto and " (automatisch)" or "")
			.. (S.seg and string.format(" [%d] %ds", S.seg.n, math.floor((frame - S.seg.start) / 60)) or "")
		lines[#lines + 1] = "Kampf laut Modul: " .. (v.battle == nil and "?" or (v.battle and "JA" or "nein")) .. "  " .. tostring(v.battleWhy or "")
		if v.zone then lines[#lines + 1] = "Ort: " .. tostring(v.zone.name) .. " (Zone " .. tostring(v.zone.zone) .. ")" end
		local ps = {}
		for _, m in ipairs(v.party or {}) do ps[#ps + 1] = m.short end
		lines[#lines + 1] = "Team (" .. tostring(v.partyCount or "?") .. "): " .. table.concat(ps, ", ")
		if v.foe then
			lines[#lines + 1] = "Gegner: " .. monShort(v.foe) .. (v.otMatch == 1 and "  OT = Spieler" or (v.otMatch == 0 and "  OT fremd" or ""))
		end
		if S.job then lines[#lines + 1] = string.format("%s: %d%%", S.job.title, S.job.pct or 0) end
		if S.hint then lines[#lines + 1] = "!! " .. S.hint end
		if S.summaryLines then for n = 1, math.min(4, #S.summaryLines) do lines[#lines + 1] = S.summaryLines[n]:sub(1, 90) end end
		lines[#lines + 1] = "Knöpfe: Fenster 'Soullink Messmodus' oder Ziffernblock 1-5, 0 = Fertig"
	end
	for n, l in ipairs(lines) do pcall(gui.text, 2, 2 + (n - 1) * 14, l) end
end

-- ---------------------------------------------------------------------------------------------
-- Start
out({ k = "start", script = "soullink-ds-diagnose", v = SCRIPT_VERSION, lua = _VERSION, time = os.date("%Y-%m-%d %H:%M:%S"),
	system = emu.getsystemid and emu.getsystemid() or nil, sampleFrames = SAMPLE_FRAMES, settleFrames = SETTLE_FRAMES,
	deltaMin = DELTA_MIN, deltaMax = DELTA_MAX, log = LOG_FILE })
say("Soullink DS-Diagnose " .. SCRIPT_VERSION .. " geladen – sendet KEINE Events, liest nur. Log: " .. LOG_FILE)
if not logFh then print("!!! Log-Datei konnte nicht angelegt werden: " .. LOG_FILE) end
if emu.getsystemid and emu.getsystemid() ~= "NDS" then
	say("Kein DS-Spiel geladen (System: " .. tostring(emu.getsystemid()) .. "). Erst die NDS-ROM laden, dann das Script.")
	flush()
	return
end

local finished = false
local function finish(reason)
	if finished then return end
	finished = true
	if S.info and not S.info.unsupported and not S.done then pcall(summarize, reason) end
	out({ k = "end", f = frame })
	if logFh then pcall(logFh.close, logFh); logFh = nil end
end
if type(event) == "table" and type(event.onexit) == "function" then
	pcall(event.onexit, function() finish("Script beendet") end)
end
SOULLINK_DS_DIAG_FINISH = finish -- für Tests (nachgebautes BizHawk ruft das am Ende auf)

local lastDetectTry = -100000
while true do
	frame = emu.framecount()
	if not S.info and frame - lastDetectTry >= DETECT_EVERY_FRAMES then
		lastDetectTry = frame
		local ok, err = pcall(detect)
		if not ok then say("(Spielerkennung fehlgeschlagen: " .. tostring(err) .. ")") end
	end
	if S.info and not S.info.unsupported and S.mod then
		pollKeys()
		local okA, errA = pcall(handleActions)
		if not okA then say("(Fehler: " .. tostring(errA) .. ")") end
		if frame % PROBE_FRAMES == 0 then
			if S.gen == 4 then pcall(probeGen4, true) elseif S.gen == 5 then pcall(probeGen5Party); pcall(probeGen5Save) end
		end
		if S.gen == 4 and S.ctx and S.ctx.offset == nil and not S.ctx.anchorPtrAbs and frame % 60 == 0 then pcall(probeGen4, false) end
		if frame % SAMPLE_FRAMES == 0 then
			local ok, err = pcall(sample)
			if not ok and tostring(err) ~= S.lastErr then S.lastErr = tostring(err); say("(Fehler beim Messen: " .. S.lastErr .. ")") end
		end
		local okJ, errJ = pcall(stepJob)
		if not okJ then say("(Fehler im Scan: " .. tostring(errJ) .. ")"); S.job = nil end
	end
	overlay()
	emu.frameadvance()
end
