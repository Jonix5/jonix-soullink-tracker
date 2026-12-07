-- Soullink DS – Transport der Events vom Emulator-Lua zur lokalen Bridge (bridge/relay.js).
--
-- Warum zwei Wege? BizHawk-Lua hat keine freien Sockets (anders als mGBA). Es gibt nur:
--   * comm.httpPost(url, text)  – geht NUR, wenn EmuHawk mit "--url_post=<irgendwas>" gestartet wurde
--     (sonst ist das HTTP-Objekt null und BizHawk schreibt "HTTP was not initialized"). Der Text wird als
--     Formular "payload=<text>" (application/x-www-form-urlencoded) geschickt; die Bridge versteht das.
--   * io.open – Dateien schreiben geht in BizHawk immer, ohne Startparameter.
-- Deshalb: HTTP, wenn verfügbar (sofort, ohne Polling), sonst Datei-Warteschlange im TEMP-Ordner, die die
-- Bridge alle 0,5 s liest. Fällt HTTP aus (Bridge kurz weg), landet das Event in der Datei; die Bridge
-- entfernt Doppelte über (sid, seq).
--
-- Datei-Protokoll (Ordner = %TEMP%, sonst der Script-Ordner):
--   soullink-ds-queue.jsonl  eine JSON-Zeile pro Event, wird beim Script-Start geleert:
--                            {"type":"encounter","dex":396,...,"src":"bizhawk","sid":"k2x9a1","seq":3,"t":1790000000}
--   soullink-ds-alive.json   wird bei jedem Heartbeat (~5 s) überschrieben: {"type":"heartbeat",...,"t":...}
-- t = os.time() (Unix-Sekunden) – die Bridge ignoriert Zeilen, die älter als 30 min sind.

local T = {}

T.QUEUE_FILE = "soullink-ds-queue.jsonl"
T.ALIVE_FILE = "soullink-ds-alive.json"
T.DEFAULT_URL = "http://127.0.0.1:7777/"
T.HTTP_RETRY_SECONDS = 15
T.QUEUE_MAX_BYTES = 256 * 1024

local function joinPath(dir, name)
	if not dir or dir == "" then return name end
	local last = dir:sub(-1)
	if last == "/" or last == "\\" then return dir .. name end
	local sep = dir:find("\\", 1, true) and "\\" or "/"
	return dir .. sep .. name
end
T.joinPath = joinPath

-- Kurze Sitzungs-ID (Base36), damit die Bridge Events verschiedener Script-Läufe auseinanderhält.
function T.makeSid(nowSeconds, rnd)
	local n = (nowSeconds or 0) * 1000 + (rnd or 0)
	local chars, s = "0123456789abcdefghijklmnopqrstuvwxyz", ""
	n = math.floor(n)
	repeat
		local d = n % 36
		s = chars:sub(d + 1, d + 1) .. s
		n = n // 36
	until n == 0
	return s
end

-- o = {
--   toJSON   = function(tbl) -> string              (Pflicht, core.toJSON)
--   url      = "http://127.0.0.1:7777/"
--   httpPost = function(url, body) -> string|nil     (nil/fehlend = kein HTTP; BizHawk: comm.httpPost)
--   dir      = Ordner für die Datei-Warteschlange (nil = kein Dateiweg)
--   open     = io.open (austauschbar für Tests)
--   now      = os.time
--   log      = function(msg)
--   sid      = Sitzungs-ID
--   base     = Felder, die in JEDES Event kommen (src, game, code)
-- }
function T.new(o)
	local t = {
		url = o.url or T.DEFAULT_URL,
		dir = o.dir,
		sid = o.sid or T.makeSid(os.time(), math.random(0, 999)),
		seq = 0,
		httpDownUntil = nil,
		httpState = nil,     -- true = zuletzt erreichbar, false = nicht erreichbar, nil = unbekannt
		fileOk = nil,
		base = o.base or {},
		stats = { http = 0, file = 0, failed = 0 },
	}
	local toJSON, httpPost, open = o.toJSON, o.httpPost, o.open or io.open
	local now = o.now or os.time
	local log = o.log or function() end

	function t.hasHttp() return type(httpPost) == "function" end
	function t.queuePath() return t.dir and joinPath(t.dir, T.QUEUE_FILE) or nil end
	function t.alivePath() return t.dir and joinPath(t.dir, T.ALIVE_FILE) or nil end
	function t.mode()
		if t.hasHttp() then return t.dir and "http+file" or "http" end
		return t.dir and "file" or "none"
	end

	local function withBase(ev)
		local e = {}
		for k, v in pairs(t.base) do e[k] = v end
		for k, v in pairs(ev) do e[k] = v end
		e.sid = t.sid
		e.t = now()
		return e
	end

	local function tryHttp(body, quiet)
		if not t.hasHttp() then return false end
		local ts = now()
		if t.httpDownUntil and ts < t.httpDownUntil then return false end
		local ok, res = pcall(httpPost, t.url, body)
		local good = ok and type(res) == "string" and res:find('"ok":true', 1, true) ~= nil
		if good then
			if t.httpState == false then log("(Bridge per HTTP wieder erreichbar)") end
			t.httpState, t.httpDownUntil = true, nil
			return true
		end
		if t.httpState ~= false or not quiet then
			log("(Bridge per HTTP nicht erreichbar – läuft die Bridge bzw. die Desktop-App? Events gehen solange in die Datei-Warteschlange)")
		end
		t.httpState = false
		t.httpDownUntil = ts + T.HTTP_RETRY_SECONDS
		return false
	end

	local function writeFile(path, mode, text)
		if not path then return false end
		local ok, res = pcall(function()
			local f = open(path, mode)
			if not f then return false end
			f:write(text)
			f:close()
			return true
		end)
		local good = ok and res == true
		if good ~= t.fileOk then
			if good then log("(Datei-Warteschlange: " .. path .. ")")
			else log("(Datei-Warteschlange nicht beschreibbar: " .. tostring(path) .. ")") end
		end
		t.fileOk = good
		return good
	end

	-- Warteschlange leeren (Script-Start) – neue Sitzung, die Bridge erkennt die neue sid.
	function t.reset()
		local p = t.queuePath()
		if p then writeFile(p, "w", "") end
	end

	-- Event senden (encounter/caught/static). Rückgabe: true/false, Weg ("http"|"file"|nil)
	function t.send(ev, quiet)
		t.seq = t.seq + 1
		local e = withBase(ev)
		e.seq = t.seq
		local body = toJSON(e)
		if tryHttp(body, quiet) then t.stats.http = t.stats.http + 1; return true, "http", body end
		local p = t.queuePath()
		if p then
			-- Größenbremse: sehr lange Sitzungen ohne Bridge -> Datei neu beginnen (alte Zeilen wären eh veraltet)
			local okSize, size = pcall(function()
				local f = open(p, "r")
				if not f then return 0 end
				local s = f:seek("end")
				f:close()
				return s or 0
			end)
			local mode = (okSize and type(size) == "number" and size > T.QUEUE_MAX_BYTES) and "w" or "a"
			if writeFile(p, mode, body .. "\n") then t.stats.file = t.stats.file + 1; return true, "file", body end
		end
		t.stats.failed = t.stats.failed + 1
		return false, nil, body
	end

	-- Lebenszeichen ("hello" beim Start, "heartbeat" alle ~5 s): per HTTP, sonst Datei überschreiben.
	function t.alive(kind)
		local e = withBase({ type = kind or "heartbeat" })
		local body = toJSON(e)
		if tryHttp(body, true) then return true, "http" end
		if writeFile(t.alivePath(), "w", body .. "\n") then return true, "file" end
		return false
	end

	return t
end

return T
