-- Test-Harness für lua/gen4.lua (wird von tools/tests/ds-gen4.mjs mit `lua` gestartet).
-- Liest Befehle zeilenweise von stdin, simuliert den DS-Speicher und gibt Ergebnisse zeilenweise aus.
--   B <addrHex> <hexbytes>   Bytes schreiben
--   W32 <addrHex> <valHex>   u32 schreiben (little endian)
--   W16 <addrHex> <valHex>   u16 schreiben
--   W8  <addrHex> <valHex>   u8 schreiben
--   DETECT                    -> "DETECT <code> <tracker> <edition> <lang> <offsetHex>" | "DETECT nil <grund>"
--   DECODE <addrHex>          -> "MON pid=.. species=.. otId=.. level=.. egg=.. ball=.." | "MON nil <grund>"
--   TRACKER                   neuen Event-Automaten anlegen (erkennt das Spiel beim ersten STEP selbst)
--   TRACKER5                  dito mit mem-Schema {u8,u16,u32} (wie lua/gen5.lua) und Standard-Polling
--   STEP                      tracker:tick() (pollFrames = 1) -> je Event "EVENT type=.. species=.. level=.. mapId=.. routeKey=.. mapDe=.."; dann "STEPPED"
--   STATE                     -> "STATE ok=.. mapId=.. party=.. inBattle=.. foes=.. trainerId=.."
--   BOXES                     -> je belegtem Box-Platz "BOX pid=.. box=.. slot=.. addr=.. species=..", dann "BOXES <n> first=<hex>"
--   LCRNG <seedHex>           -> "LCRNG <hex>"
--   XOR <a> <b>               -> "XOR <dez>"
local dir = arg and arg[1] or "./"
local gen4 = dofile(dir .. "lua/gen4.lua")

local ram = {}
local mem = {
  read_u8 = function(a) return ram[a] or 0 end,
  read_u16_le = function(a) return (ram[a] or 0) + (ram[a + 1] or 0) * 256 end,
  read_u32_le = function(a) return (ram[a] or 0) + (ram[a + 1] or 0) * 256 + (ram[a + 2] or 0) * 65536 + (ram[a + 3] or 0) * 16777216 end,
}
local function put(a, v, n) for i = 0, n - 1 do ram[a + i] = math.floor(v / (256 ^ i)) % 256 end end
local function hx(s) return tonumber(s, 16) end
local function fmt(v) if v == nil then return "nil" end; if type(v) == "number" then return string.format("%d", v) end; return tostring(v) end

local ctx, tracker
for line in io.lines() do
  local p = {}
  for w in line:gmatch("%S+") do p[#p + 1] = w end
  local c = p[1]
  if c == "B" then
    local a = hx(p[2]); local s = p[3]
    for i = 1, #s, 2 do ram[a + (i - 1) / 2] = tonumber(s:sub(i, i + 1), 16) end
  elseif c == "W32" then put(hx(p[2]), hx(p[3]), 4)
  elseif c == "W16" then put(hx(p[2]), hx(p[3]), 2)
  elseif c == "W8" then put(hx(p[2]), hx(p[3]), 1)
  elseif c == "DETECT" then
    local why
    ctx, why = gen4.detect(mem)
    if ctx then print(string.format("DETECT %s %s %s %s %X", ctx.code, ctx.tracker, ctx.edition, ctx.lang, ctx.offset % 4294967296))
    else print("DETECT nil " .. tostring(why)) end
  elseif c == "DECODE" then
    local m, why = gen4.readMon(mem, hx(p[2]))
    if m then print(string.format("MON pid=%s species=%s otId=%s level=%s egg=%s ball=%s", fmt(m.pid), fmt(m.species), fmt(m.otId), fmt(m.level), tostring(m.isEgg), fmt(m.ball)))
    else print("MON nil " .. tostring(why)) end
  elseif c == "TRACKER" then tracker = gen4.newTracker(mem, { pollFrames = 1, catchWindow = 3, boxEvery = 1 })
  elseif c == "TRACKER_NOREP" then -- wie TRACKER, aber spätere Kämpfe auf gemeldeten Orten still (repeats = false)
    tracker = gen4.newTracker(mem, { pollFrames = 1, catchWindow = 3, boxEvery = 1, repeats = false })
  elseif c == "TRACKER5" then -- mem-Schema wie lua/gen5.lua ({u8, u16, u32}), Standard-Polling (15 Frames)
    tracker = gen4.newTracker({ u8 = mem.read_u8, u16 = mem.read_u16_le, u32 = mem.read_u32_le }, { catchWindowFrames = 45 })
  elseif c == "STEP" then
    local evs = tracker:tick()
    for _, e in ipairs(evs) do
      print(string.format("EVENT type=%s species=%s level=%s mapId=%s routeKey=%s mapDe=%s game=%s lang=%s double=%s dex2=%s level2=%s inBox=%s box=%s slot=%s again=%s gen=%s dex=%s zoneId=%s location=%s code=%s pid=%s",
        e.type, fmt(e.species), fmt(e.level), fmt(e.mapId), fmt(e.routeKey), fmt(e.locationDe), e.game, e.lang, fmt(e.double),
        fmt(e.dex2), fmt(e.level2), fmt(e.inBox), fmt(e.box), fmt(e.boxSlot), fmt(e.again),
        fmt(e.gen), fmt(e.dex), fmt(e.zoneId), fmt(e.location), fmt(e.gameCode), fmt(e.pid)))
    end
    print("STEPPED")
  elseif c == "STATE" then
    local st = gen4.readState(mem, ctx)
    print(string.format("STATE ok=%s mapId=%s party=%s inBattle=%s foes=%s trainerId=%s route=%s foe2=%s fresh=%s src=%s",
      tostring(st.ok), fmt(st.mapId), fmt(st.partyCount), tostring(st.inBattle), fmt(st.foeCount), fmt(st.trainerId), st.map and st.map.k or "nil",
      st.foe2 and fmt(st.foe2.species) or "nil", tostring(not st.foeNotFresh), tostring(st.foeSource)))
  elseif c == "BOXES" then
    local a = gen4.resolve(mem, ctx)
    local b = gen4.readBoxPids(mem, ctx, a) or {}
    local n = 0
    for pid, w in pairs(b) do n = n + 1; local m = gen4.readBoxMon(mem, w.addr); print(string.format("BOX pid=%d box=%d slot=%d addr=%X species=%s", pid, w.box, w.slot, w.addr, m and fmt(m.species) or "nil")) end
    print("BOXES " .. n .. " first=" .. string.format("%X", a.boxData))
  elseif c == "LCRNG" then print(string.format("LCRNG %08X", gen4._lcrng(hx(p[2]))))
  elseif c == "XOR" then print("XOR " .. fmt(gen4._bxor(tonumber(p[2]), tonumber(p[3]))))
  end
end
