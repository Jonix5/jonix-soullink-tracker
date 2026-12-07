-- Startet lua/soullink-ds.lua in einer nachgebauten BizHawk-Umgebung (memory/emu/comm), ohne Emulator.
--   lua5.4 tools/tests/ds-bridge/fake-bizhawk.lua <szenario> <tempOrdner> [http|nohttp]
--   szenario "gen5":   Schwarz (IRBO), echtes lua/gen5.lua mit simuliertem RAM: Wildkampf Route 1 -> Fang -> Geschenk
--   szenario "gen4":   Platin (CPUD), echtes lua/gen4.lua, leeres RAM (kein Spielstand) -> nur Erkennung + Heartbeat
--   szenario "other":  fremdes Spiel (AMCE) -> "nicht unterstützt", nur Heartbeat
-- Genutzt von tools/tests/ds-bridge.mjs (Ende-zu-Ende: Lua -> Datei-Warteschlange/HTTP -> relay.js -> /events).

local here = (arg and arg[0] or ""):match("^(.*)[/\\][^/\\]*$") or "."
local repo = here .. "/../../.."
local scenario, tempDir, httpMode = arg[1] or "gen5", arg[2] or "/tmp", arg[3] or "nohttp"
local pkm = assert(loadfile(here .. "/pkm45.lua"))()

-- ---------- Fake-RAM (Main RAM, 4 MB, sparse) ----------
local RAM = {}
local SIZE = 0x400000
local function w(addr, size, v) for i = 0, size - 1 do RAM[addr - 0x02000000 + i] = (v >> (8 * i)) & 0xFF end end
local function wbytes(addr, t) for i = 1, #t do RAM[addr - 0x02000000 + i - 1] = t[i] end end
local function r8(o) return RAM[o] or 0 end
local function dom(d) assert(d == "Main RAM", "falsche Domain " .. tostring(d)) end

memory = {
	getmemorydomainsize = function(d) dom(d); return SIZE end,
	read_u8 = function(o, d) dom(d); return r8(o) end,
	read_u16_le = function(o, d) dom(d); return r8(o) | (r8(o + 1) << 8) end,
	read_u32_le = function(o, d) dom(d); return r8(o) | (r8(o + 1) << 8) | (r8(o + 2) << 16) | (r8(o + 3) << 24) end,
	read_bytes_as_array = function(o, len, d) dom(d); local t = {}; for i = 0, len - 1 do t[i + 1] = r8(o + i) end; return t end,
}

local frame = 0
local MAX_FRAMES = tonumber(os.getenv("FAKE_FRAMES") or "") or 700
local at = {}
emu = {
	getsystemid = function() return "NDS" end,
	framecount = function() return frame end,
	frameadvance = function()
		frame = frame + 1
		if at[frame] then at[frame]() end
		if frame >= MAX_FRAMES then error("__END__", 0) end
	end,
}
if httpMode == "http" then
	comm = {
		httpGetPostUrl = function() return "http://127.0.0.1:7777/" end,
		httpSetTimeout = function() end,
		httpPost = function(url, body)
			local f = io.open(tempDir .. "/http-posts.txt", "a"); f:write(url .. " " .. body .. "\n"); f:close()
			return '{"ok":true}'
		end,
	}
else
	-- wie EmuHawk ohne --url_post: HTTP-Objekt fehlt -> httpGetPostUrl liefert nil
	comm = { httpGetPostUrl = function() return nil end, httpPost = function() return nil end }
end
local realGetenv = os.getenv
os.getenv = function(name) if name == "TEMP" then return tempDir end return realGetenv(name) end
SOULLINK_DS_LOG_FILE = tempDir .. "/soullink-ds-log.txt"
print = function(...) local f = io.open(tempDir .. "/fake-console.txt", "a"); if f then f:write(table.concat({ ... }, "\t") .. "\n"); f:close() end end

local function code32(s) return s:byte(1) | (s:byte(2) << 8) | (s:byte(3) << 16) | (s:byte(4) << 24) end
local function mon220(o)
	local t = {}
	for i = 1, 220 do t[i] = 0 end
	local function put(off, size, v) for i = 0, size - 1 do t[off + i + 1] = (v >> (8 * i)) & 0xFF end end
	put(0, 4, o.pid); put(0x08, 2, o.species); put(0x0C, 2, 12345); put(0x0E, 2, 54321)
	put(0x80, 2, o.met or 0); put(0x84, 1, o.level or 5)
	put(0x8C, 1, o.level or 5); put(0x8E, 2, 20); put(0x90, 2, 20)
	return pkm.encryptRaw(t)
end

if scenario == "gen5" then
	-- Adressen Schwarz (EN) aus lua/gen5.lua (PROFILES.BLACK_EN) – das Modul selbst ist die Quelle
	local gen5 = assert(loadfile(repo .. "/lua/gen5.lua"))()
	local A = gen5.PROFILES.BLACK_EN.addr
	w(0x023FFE0C, 4, code32("IRBO"))
	w(A.partyCount, 1, 1)
	wbytes(A.party, mon220({ pid = 0x0A0B0C0D, species = 495, level = 5 }))       -- Serpifeu
	w(A.zoneChild, 2, 317); w(A.zoneParent, 2, 317)                              -- Route 1
	w(A.battleStatus, 2, 0x2800)
	at[100] = function()                                                         -- wilder Kampf: Kleinstein? -> Nagelotz #504
		w(A.battleStatus, 2, 0x2100)
		w(A.playerBattleParty, 4, 0x0A0B0C0D)
		w(A.enemyTrainerId, 2, 0); w(A.doubleTripleFlag, 1, 0)
		wbytes(A.enemyParty, mon220({ pid = 0x11223344, species = 504, level = 3 }))
	end
	at[260] = function()                                                         -- Kampf vorbei, gefangen
		w(A.battleStatus, 2, 0x2800)
		w(A.partyCount, 1, 2)
		wbytes(A.party + 220, mon220({ pid = 0x11223344, species = 504, level = 3 }))
	end
	at[450] = function()                                                         -- Geschenk
		w(A.partyCount, 1, 3)
		wbytes(A.party + 440, mon220({ pid = 0x55667788, species = 511, level = 10 }))
	end
elseif scenario == "gen4" then
	w(0x023FFE0C, 4, code32("CPUD"))
else
	w(0x023FFE0C, 4, code32("AMCE"))
end

local ok, err = pcall(dofile, repo .. "/lua/soullink-ds.lua")
if not ok and err ~= "__END__" then
	io.stderr:write("FEHLER: " .. tostring(err) .. "\n")
	os.exit(1)
end
io.stdout:write(string.format("frames=%d\n", frame))
os.exit(0)
