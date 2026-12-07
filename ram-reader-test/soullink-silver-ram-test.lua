-- SoullinkTracker RAM Reader - Proof of Concept for Pokemon Gold / Silver / Crystal (GBC)
--
-- What this does: reads the player's party (all 6 slots) AND the full "owned" Pokedex
-- bitfield (species #1-256, works regardless of whether a Pokemon is on your team, in a
-- PC box, dead, or was released - once caught, this flag stays set) directly from mGBA's
-- emulated RAM, and prints both to the mGBA Lua console.
--
-- Gen 2 is simpler than Gen 3 (FireRed): species IDs are NOT encrypted, and the internal
-- species index matches the National Pokedex number 1:1 (unlike Gen 1, where the internal
-- order is completely scrambled). So for vanilla Gold/Silver/Crystal, the numbers this
-- script prints ARE the National Dex numbers, no translation table needed.
--
-- Still just step 1 - no network/Supabase connection yet.
--
-- How to use:
--   1. Open mGBA, load a Gold, Silver, or Crystal ROM.
--   2. Tools -> Scripting -> Load script... -> select this file.
--   3. Open Tools -> Scripting -> Script Viewer to see output.
--   4. Play normally - every ~1 second the console prints your party + full caught list.
--
-- RAM addresses verified against:
--   https://datacrystal.tcrf.net/wiki/Pok%C3%A9mon_Gold_and_Silver/RAM_map
--   https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_index_number_in_Generation_II
--
-- NOTE: these addresses come from a community RAM map for Gold/Silver and have not yet
-- been individually re-verified against a running Crystal ROM - if species numbers look
-- wrong on Crystal specifically, that's the first thing to double check.

local PARTY_COUNT_ADDR = 0xDA22
local PARTY_SPECIES_BASE = 0xDA23 -- 6 consecutive bytes, one species ID each, 0xFF marks end of list

local DEX_OWNED_BASE = 0xDBE4 -- 32 bytes, 1 bit per species, covers National Dex #1-256

local function scanParty()
	local count = emu:read8(PARTY_COUNT_ADDR)
	console:log(string.format("--- Party (%d Pokemon) ---", count))
	for i = 0, 5 do
		local species = emu:read8(PARTY_SPECIES_BASE + i)
		if species == 0xFF or species == 0x00 then
			break
		end
		console:log(string.format("  Slot %d: species #%d", i + 1, species))
	end
end

local function scanOwnedDex()
	local caught = {}
	for byteIndex = 0, 31 do
		local b = emu:read8(DEX_OWNED_BASE + byteIndex)
		for bit = 0, 7 do
			-- Bit 0 of byte 0 = species #1, bit 7 of byte 0 = species #8, etc.
			local isSet = (b % (2 ^ (bit + 1))) >= (2 ^ bit)
			if isSet then
				-- Verified against pret/pokecrystal's SmallFarFlagAction: flag for species N
				-- lives at byte N/8, bit N%8 - no +1 offset (bit 0 of byte 0 is simply unused).
				local speciesNum = byteIndex * 8 + bit
				if speciesNum > 0 then
					table.insert(caught, speciesNum)
				end
			end
		end
	end

	if #caught == 0 then
		console:log("--- Caught (Dex owned): none yet ---")
	else
		console:log(string.format("--- Caught (Dex owned): %d species ---", #caught))
		console:log("  " .. table.concat(caught, ", "))
	end
end

callbacks:add("frame", function()
	if emu:currentFrame() % 60 == 0 then
		scanParty()
		scanOwnedDex()
	end
end)

console:log("SoullinkTracker RAM reader loaded - scanning Gold/Silver/Crystal party + caught dex every ~1s.")
