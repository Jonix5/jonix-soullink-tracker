// FRLG-Map-Namen für den Jonix Soullink Tracker (Pokémon Feuerrot / Blattgrün).
//
// Quelle: pokefirered-Dekompilierung (github.com/pret/pokefirered), Dateien
//   data/maps/map_groups.json      -> Reihenfolge der Gruppen = Map-Bank, Reihenfolge innerhalb = Map-Nummer
//   src/data/wild_encounters.json  -> welche Maps eine Wild-Encounter-Tabelle haben (Gras/Höhle, Surfen, Zertrümmerer, Angeln)
// abgerufen am 2026-09-12 (master). Deutsche Ortsnamen: offizielle Namen aus Feuerrot/Blattgrün (PokéWiki/Bulbapedia).
//
// Schlüssel: "<mapBank>-<mapNumber>" als Dezimalzahlen, z.B. "3-19" = Route 1, "3-0" = Alabastia, "1-0" = Vertania-Wald.
// Im Spiel (SaveBlock1, Zeiger an 0x03005008) liegt die Bank (mapGroup) an Offset +4 und die Map-Nummer (mapNum) an
// Offset +5 (pokefirered include/global.h: struct SaveBlock1 { Coords16 pos; WarpData location; ... },
// struct WarpData { s8 mapGroup; s8 mapNum; s8 warpId; s16 x, y; }). Gleiche Reihenfolge wie in den bekannten
// Warp-Cheats (82031DBC xxxx: erstes Byte Bank, zweites Byte Nummer).
//
// ACHTUNG zum Lua-Script ram-reader-test/soullink-frlg-ram-test.lua (Stand 2026-09-12): dort ist
//   CURRENT_MAP_NUMBER_OFFSET = 0x04 und CURRENT_MAP_BANK_OFFSET = 0x05 – also genau VERTAUSCHT.
// Sein "map %d-%d" loggt deshalb "<mapNum>-<mapGroup>", z.B. "19-3" für Route 1 (echt: 3-19), "0-1" für den
// Vertania-Wald (echt: 1-0). Entweder die beiden Offsets im Lua tauschen (empfohlen) oder in der Bridge den Key als
// mapNumber + "-" + mapBank bilden, solange das Lua noch nicht korrigiert ist. Diese Tabelle verwendet die
// korrekte Reihenfolge Bank-Nummer.
//
// Wert: { de, en, kind, encounters }
//   kind:       "route" | "city" | "cave" | "building" | "water" | "other"
//   encounters: true, wenn auf der Map Wild-Kämpfe möglich sind (Wild-Tabelle in pokefirered; zusätzlich true für
//               Maps mit fest platzierten Wild-Kämpfen ohne Tabelle: Glutberg-Gipfel/Lavados, Nabelfels
//               Gipfel+Basis/Ho-Oh+Lugia, Entstehungsinsel/Deoxys, Tri-Eiland-Pfad/Dummisel).
//   Innenräume tragen den Namen des übergeordneten Orts + Zusatz in Klammern.
// Vanilla-JS ohne Module – per <script src="data/frlg-map-names.js"> einbinden. UTF-8.
// Verwendung: FRLG_MAP_NAMES["3-19"].de -> "Route 1"
const FRLG_MAP_NAMES = {
  // --- Bank 0: gMapGroup_Link ---
  "0-0": { de: "Kampf-Kolosseum (2 Spieler)", en: "Battle Colosseum (2P)", kind: "other", encounters: false }, // BattleColosseum_2P
  "0-1": { de: "Tauschzentrum", en: "Trade Center", kind: "other", encounters: false }, // TradeCenter
  "0-2": { de: "Rekord-Ecke", en: "Record Corner", kind: "other", encounters: false }, // RecordCorner
  "0-3": { de: "Kampf-Kolosseum (4 Spieler)", en: "Battle Colosseum (4P)", kind: "other", encounters: false }, // BattleColosseum_4P
  "0-4": { de: "Unionsraum", en: "Union Room", kind: "other", encounters: false }, // UnionRoom
  // --- Bank 1: gMapGroup_Dungeons ---
  "1-0": { de: "Vertania-Wald", en: "Viridian Forest", kind: "other", encounters: true }, // ViridianForest
  "1-1": { de: "Mondberg (1F)", en: "Mt. Moon 1F", kind: "cave", encounters: true }, // MtMoon_1F
  "1-2": { de: "Mondberg (B1F)", en: "Mt. Moon B1F", kind: "cave", encounters: true }, // MtMoon_B1F
  "1-3": { de: "Mondberg (B2F)", en: "Mt. Moon B2F", kind: "cave", encounters: true }, // MtMoon_B2F
  "1-4": { de: "Orania City (Hafen / M.S. Anne)", en: "Vermilion City (Harbor / S.S. Anne)", kind: "water", encounters: true }, // SSAnne_Exterior
  "1-5": { de: "M.S. Anne (Korridor 1F)", en: "S.S. Anne 1F Corridor", kind: "building", encounters: false }, // SSAnne_1F_Corridor
  "1-6": { de: "M.S. Anne (Korridor 2F)", en: "S.S. Anne 2F Corridor", kind: "building", encounters: false }, // SSAnne_2F_Corridor
  "1-7": { de: "M.S. Anne (Korridor 3F)", en: "S.S. Anne 3F Corridor", kind: "building", encounters: false }, // SSAnne_3F_Corridor
  "1-8": { de: "M.S. Anne (Korridor B1F)", en: "S.S. Anne B1F Corridor", kind: "building", encounters: false }, // SSAnne_B1F_Corridor
  "1-9": { de: "M.S. Anne (Deck)", en: "S.S. Anne Deck", kind: "building", encounters: false }, // SSAnne_Deck
  "1-10": { de: "M.S. Anne (Küche)", en: "S.S. Anne Kitchen", kind: "building", encounters: false }, // SSAnne_Kitchen
  "1-11": { de: "M.S. Anne (Kapitänskajüte)", en: "S.S. Anne Captain's Office", kind: "building", encounters: false }, // SSAnne_CaptainsOffice
  "1-12": { de: "M.S. Anne (1F Raum 1)", en: "S.S. Anne 1F Room 1", kind: "building", encounters: false }, // SSAnne_1F_Room1
  "1-13": { de: "M.S. Anne (1F Raum 2)", en: "S.S. Anne 1F Room 2", kind: "building", encounters: false }, // SSAnne_1F_Room2
  "1-14": { de: "M.S. Anne (1F Raum 3)", en: "S.S. Anne 1F Room 3", kind: "building", encounters: false }, // SSAnne_1F_Room3
  "1-15": { de: "M.S. Anne (1F Raum 4)", en: "S.S. Anne 1F Room 4", kind: "building", encounters: false }, // SSAnne_1F_Room4
  "1-16": { de: "M.S. Anne (1F Raum 5)", en: "S.S. Anne 1F Room 5", kind: "building", encounters: false }, // SSAnne_1F_Room5
  "1-17": { de: "M.S. Anne (1F Raum 7)", en: "S.S. Anne 1F Room 7", kind: "building", encounters: false }, // SSAnne_1F_Room7
  "1-18": { de: "M.S. Anne (2F Raum 1)", en: "S.S. Anne 2F Room 1", kind: "building", encounters: false }, // SSAnne_2F_Room1
  "1-19": { de: "M.S. Anne (2F Raum 2)", en: "S.S. Anne 2F Room 2", kind: "building", encounters: false }, // SSAnne_2F_Room2
  "1-20": { de: "M.S. Anne (2F Raum 3)", en: "S.S. Anne 2F Room 3", kind: "building", encounters: false }, // SSAnne_2F_Room3
  "1-21": { de: "M.S. Anne (2F Raum 4)", en: "S.S. Anne 2F Room 4", kind: "building", encounters: false }, // SSAnne_2F_Room4
  "1-22": { de: "M.S. Anne (2F Raum 5)", en: "S.S. Anne 2F Room 5", kind: "building", encounters: false }, // SSAnne_2F_Room5
  "1-23": { de: "M.S. Anne (2F Raum 6)", en: "S.S. Anne 2F Room 6", kind: "building", encounters: false }, // SSAnne_2F_Room6
  "1-24": { de: "M.S. Anne (B1F Raum 1)", en: "S.S. Anne B1F Room 1", kind: "building", encounters: false }, // SSAnne_B1F_Room1
  "1-25": { de: "M.S. Anne (B1F Raum 2)", en: "S.S. Anne B1F Room 2", kind: "building", encounters: false }, // SSAnne_B1F_Room2
  "1-26": { de: "M.S. Anne (B1F Raum 3)", en: "S.S. Anne B1F Room 3", kind: "building", encounters: false }, // SSAnne_B1F_Room3
  "1-27": { de: "M.S. Anne (B1F Raum 4)", en: "S.S. Anne B1F Room 4", kind: "building", encounters: false }, // SSAnne_B1F_Room4
  "1-28": { de: "M.S. Anne (B1F Raum 5)", en: "S.S. Anne B1F Room 5", kind: "building", encounters: false }, // SSAnne_B1F_Room5
  "1-29": { de: "M.S. Anne (1F Raum 6)", en: "S.S. Anne 1F Room 6", kind: "building", encounters: false }, // SSAnne_1F_Room6
  "1-30": { de: "Tunnelpfad (Nordeingang, Route 5)", en: "Underground Path (North Entrance, Route 5)", kind: "building", encounters: false }, // UndergroundPath_NorthEntrance
  "1-31": { de: "Tunnelpfad (Route 5–6)", en: "Underground Path (Routes 5–6)", kind: "building", encounters: false }, // UndergroundPath_NorthSouthTunnel
  "1-32": { de: "Tunnelpfad (Südeingang, Route 6)", en: "Underground Path (South Entrance, Route 6)", kind: "building", encounters: false }, // UndergroundPath_SouthEntrance
  "1-33": { de: "Tunnelpfad (Westeingang, Route 7)", en: "Underground Path (West Entrance, Route 7)", kind: "building", encounters: false }, // UndergroundPath_WestEntrance
  "1-34": { de: "Tunnelpfad (Route 7–8)", en: "Underground Path (Routes 7–8)", kind: "building", encounters: false }, // UndergroundPath_EastWestTunnel
  "1-35": { de: "Tunnelpfad (Osteingang, Route 8)", en: "Underground Path (East Entrance, Route 8)", kind: "building", encounters: false }, // UndergroundPath_EastEntrance
  "1-36": { de: "Digdas Höhle (Nordeingang, Route 2)", en: "Diglett's Cave (North Entrance, Route 2)", kind: "building", encounters: false }, // DiglettsCave_NorthEntrance
  "1-37": { de: "Digdas Höhle", en: "Diglett's Cave", kind: "cave", encounters: true }, // DiglettsCave_B1F
  "1-38": { de: "Digdas Höhle (Südeingang, Route 11)", en: "Diglett's Cave (South Entrance, Route 11)", kind: "building", encounters: false }, // DiglettsCave_SouthEntrance
  "1-39": { de: "Siegesstraße (1F)", en: "Victory Road 1F", kind: "cave", encounters: true }, // VictoryRoad_1F
  "1-40": { de: "Siegesstraße (2F)", en: "Victory Road 2F", kind: "cave", encounters: true }, // VictoryRoad_2F
  "1-41": { de: "Siegesstraße (3F)", en: "Victory Road 3F", kind: "cave", encounters: true }, // VictoryRoad_3F
  "1-42": { de: "Rocket-Versteck (B1F)", en: "Rocket Hideout B1F", kind: "building", encounters: false }, // RocketHideout_B1F
  "1-43": { de: "Rocket-Versteck (B2F)", en: "Rocket Hideout B2F", kind: "building", encounters: false }, // RocketHideout_B2F
  "1-44": { de: "Rocket-Versteck (B3F)", en: "Rocket Hideout B3F", kind: "building", encounters: false }, // RocketHideout_B3F
  "1-45": { de: "Rocket-Versteck (B4F)", en: "Rocket Hideout B4F", kind: "building", encounters: false }, // RocketHideout_B4F
  "1-46": { de: "Rocket-Versteck (Aufzug)", en: "Rocket Hideout Elevator", kind: "building", encounters: false }, // RocketHideout_Elevator
  "1-47": { de: "Silph Co. (1F)", en: "Silph Co. 1F", kind: "building", encounters: false }, // SilphCo_1F
  "1-48": { de: "Silph Co. (2F)", en: "Silph Co. 2F", kind: "building", encounters: false }, // SilphCo_2F
  "1-49": { de: "Silph Co. (3F)", en: "Silph Co. 3F", kind: "building", encounters: false }, // SilphCo_3F
  "1-50": { de: "Silph Co. (4F)", en: "Silph Co. 4F", kind: "building", encounters: false }, // SilphCo_4F
  "1-51": { de: "Silph Co. (5F)", en: "Silph Co. 5F", kind: "building", encounters: false }, // SilphCo_5F
  "1-52": { de: "Silph Co. (6F)", en: "Silph Co. 6F", kind: "building", encounters: false }, // SilphCo_6F
  "1-53": { de: "Silph Co. (7F)", en: "Silph Co. 7F", kind: "building", encounters: false }, // SilphCo_7F
  "1-54": { de: "Silph Co. (8F)", en: "Silph Co. 8F", kind: "building", encounters: false }, // SilphCo_8F
  "1-55": { de: "Silph Co. (9F)", en: "Silph Co. 9F", kind: "building", encounters: false }, // SilphCo_9F
  "1-56": { de: "Silph Co. (10F)", en: "Silph Co. 10F", kind: "building", encounters: false }, // SilphCo_10F
  "1-57": { de: "Silph Co. (11F)", en: "Silph Co. 11F", kind: "building", encounters: false }, // SilphCo_11F
  "1-58": { de: "Silph Co. (Aufzug)", en: "Silph Co. Elevator", kind: "building", encounters: false }, // SilphCo_Elevator
  "1-59": { de: "Pokémon-Villa (1F)", en: "Pokémon Mansion 1F", kind: "building", encounters: true }, // PokemonMansion_1F
  "1-60": { de: "Pokémon-Villa (2F)", en: "Pokémon Mansion 2F", kind: "building", encounters: true }, // PokemonMansion_2F
  "1-61": { de: "Pokémon-Villa (3F)", en: "Pokémon Mansion 3F", kind: "building", encounters: true }, // PokemonMansion_3F
  "1-62": { de: "Pokémon-Villa (B1F)", en: "Pokémon Mansion B1F", kind: "building", encounters: true }, // PokemonMansion_B1F
  "1-63": { de: "Safari-Zone (Zentrum)", en: "Safari Zone Center", kind: "other", encounters: true }, // SafariZone_Center
  "1-64": { de: "Safari-Zone (Ost)", en: "Safari Zone East", kind: "other", encounters: true }, // SafariZone_East
  "1-65": { de: "Safari-Zone (Nord)", en: "Safari Zone North", kind: "other", encounters: true }, // SafariZone_North
  "1-66": { de: "Safari-Zone (West)", en: "Safari Zone West", kind: "other", encounters: true }, // SafariZone_West
  "1-67": { de: "Safari-Zone (Rasthaus Zentrum)", en: "Safari Zone Center Rest House", kind: "building", encounters: false }, // SafariZone_Center_RestHouse
  "1-68": { de: "Safari-Zone (Rasthaus Ost)", en: "Safari Zone East Rest House", kind: "building", encounters: false }, // SafariZone_East_RestHouse
  "1-69": { de: "Safari-Zone (Rasthaus Nord)", en: "Safari Zone North Rest House", kind: "building", encounters: false }, // SafariZone_North_RestHouse
  "1-70": { de: "Safari-Zone (Rasthaus West)", en: "Safari Zone West Rest House", kind: "building", encounters: false }, // SafariZone_West_RestHouse
  "1-71": { de: "Safari-Zone (Geheimhaus)", en: "Safari Zone Secret House", kind: "building", encounters: false }, // SafariZone_SecretHouse
  "1-72": { de: "Azuria-Höhle (1F)", en: "Cerulean Cave 1F", kind: "cave", encounters: true }, // CeruleanCave_1F
  "1-73": { de: "Azuria-Höhle (2F)", en: "Cerulean Cave 2F", kind: "cave", encounters: true }, // CeruleanCave_2F
  "1-74": { de: "Azuria-Höhle (B1F)", en: "Cerulean Cave B1F", kind: "cave", encounters: true }, // CeruleanCave_B1F
  "1-75": { de: "Pokémon-Liga (Raum von Lorelei)", en: "Pokémon League (Lorelei's Room)", kind: "building", encounters: false }, // PokemonLeague_LoreleisRoom
  "1-76": { de: "Pokémon-Liga (Raum von Bruno)", en: "Pokémon League (Bruno's Room)", kind: "building", encounters: false }, // PokemonLeague_BrunosRoom
  "1-77": { de: "Pokémon-Liga (Raum von Agathe)", en: "Pokémon League (Agatha's Room)", kind: "building", encounters: false }, // PokemonLeague_AgathasRoom
  "1-78": { de: "Pokémon-Liga (Raum von Siegfried)", en: "Pokémon League (Lance's Room)", kind: "building", encounters: false }, // PokemonLeague_LancesRoom
  "1-79": { de: "Pokémon-Liga (Raum des Champs)", en: "Pokémon League (Champion's Room)", kind: "building", encounters: false }, // PokemonLeague_ChampionsRoom
  "1-80": { de: "Pokémon-Liga (Ruhmeshalle)", en: "Pokémon League (Hall of Fame)", kind: "building", encounters: false }, // PokemonLeague_HallOfFame
  "1-81": { de: "Felstunnel (1F)", en: "Rock Tunnel 1F", kind: "cave", encounters: true }, // RockTunnel_1F
  "1-82": { de: "Felstunnel (B1F)", en: "Rock Tunnel B1F", kind: "cave", encounters: true }, // RockTunnel_B1F
  "1-83": { de: "Seeschauminseln (1F)", en: "Seafoam Islands 1F", kind: "cave", encounters: true }, // SeafoamIslands_1F
  "1-84": { de: "Seeschauminseln (B1F)", en: "Seafoam Islands B1F", kind: "cave", encounters: true }, // SeafoamIslands_B1F
  "1-85": { de: "Seeschauminseln (B2F)", en: "Seafoam Islands B2F", kind: "cave", encounters: true }, // SeafoamIslands_B2F
  "1-86": { de: "Seeschauminseln (B3F)", en: "Seafoam Islands B3F", kind: "cave", encounters: true }, // SeafoamIslands_B3F
  "1-87": { de: "Seeschauminseln (B4F)", en: "Seafoam Islands B4F", kind: "cave", encounters: true }, // SeafoamIslands_B4F
  "1-88": { de: "Pokémon-Turm (1F)", en: "Pokémon Tower 1F", kind: "building", encounters: false }, // PokemonTower_1F
  "1-89": { de: "Pokémon-Turm (2F)", en: "Pokémon Tower 2F", kind: "building", encounters: false }, // PokemonTower_2F
  "1-90": { de: "Pokémon-Turm (3F)", en: "Pokémon Tower 3F", kind: "building", encounters: true }, // PokemonTower_3F
  "1-91": { de: "Pokémon-Turm (4F)", en: "Pokémon Tower 4F", kind: "building", encounters: true }, // PokemonTower_4F
  "1-92": { de: "Pokémon-Turm (5F)", en: "Pokémon Tower 5F", kind: "building", encounters: true }, // PokemonTower_5F
  "1-93": { de: "Pokémon-Turm (6F)", en: "Pokémon Tower 6F", kind: "building", encounters: true }, // PokemonTower_6F
  "1-94": { de: "Pokémon-Turm (7F)", en: "Pokémon Tower 7F", kind: "building", encounters: true }, // PokemonTower_7F
  "1-95": { de: "Kraftwerk", en: "Power Plant", kind: "building", encounters: true }, // PowerPlant
  "1-96": { de: "Glutberg (Rubinpfad B4F)", en: "Mt. Ember Ruby Path B4F", kind: "cave", encounters: false }, // MtEmber_RubyPath_B4F
  "1-97": { de: "Glutberg (Außenbereich)", en: "Mt. Ember Exterior", kind: "other", encounters: true }, // MtEmber_Exterior
  "1-98": { de: "Glutberg (Gipfelpfad 1F)", en: "Mt. Ember Summit Path 1F", kind: "cave", encounters: true }, // MtEmber_SummitPath_1F
  "1-99": { de: "Glutberg (Gipfelpfad 2F)", en: "Mt. Ember Summit Path 2F", kind: "cave", encounters: true }, // MtEmber_SummitPath_2F
  "1-100": { de: "Glutberg (Gipfelpfad 3F)", en: "Mt. Ember Summit Path 3F", kind: "cave", encounters: true }, // MtEmber_SummitPath_3F
  "1-101": { de: "Glutberg (Gipfel)", en: "Mt. Ember Summit", kind: "other", encounters: true }, // MtEmber_Summit
  "1-102": { de: "Glutberg (Rubinpfad B5F)", en: "Mt. Ember Ruby Path B5F", kind: "cave", encounters: false }, // MtEmber_RubyPath_B5F
  "1-103": { de: "Glutberg (Rubinpfad 1F)", en: "Mt. Ember Ruby Path 1F", kind: "cave", encounters: true }, // MtEmber_RubyPath_1F
  "1-104": { de: "Glutberg (Rubinpfad B1F)", en: "Mt. Ember Ruby Path B1F", kind: "cave", encounters: true }, // MtEmber_RubyPath_B1F
  "1-105": { de: "Glutberg (Rubinpfad B2F)", en: "Mt. Ember Ruby Path B2F", kind: "cave", encounters: true }, // MtEmber_RubyPath_B2F
  "1-106": { de: "Glutberg (Rubinpfad B3F)", en: "Mt. Ember Ruby Path B3F", kind: "cave", encounters: true }, // MtEmber_RubyPath_B3F
  "1-107": { de: "Glutberg (Rubinpfad B1F, Treppe)", en: "Mt. Ember Ruby Path B1F Stairs", kind: "cave", encounters: true }, // MtEmber_RubyPath_B1F_Stairs
  "1-108": { de: "Glutberg (Rubinpfad B2F, Treppe)", en: "Mt. Ember Ruby Path B2F Stairs", kind: "cave", encounters: true }, // MtEmber_RubyPath_B2F_Stairs
  "1-109": { de: "Beerenforst", en: "Berry Forest", kind: "other", encounters: true }, // ThreeIsland_BerryForest
  "1-110": { de: "Eiskaskadenhöhle (Eingang)", en: "Icefall Cave Entrance", kind: "cave", encounters: true }, // FourIsland_IcefallCave_Entrance
  "1-111": { de: "Eiskaskadenhöhle (1F)", en: "Icefall Cave 1F", kind: "cave", encounters: true }, // FourIsland_IcefallCave_1F
  "1-112": { de: "Eiskaskadenhöhle (B1F)", en: "Icefall Cave B1F", kind: "cave", encounters: true }, // FourIsland_IcefallCave_B1F
  "1-113": { de: "Eiskaskadenhöhle (hinterer Teil)", en: "Icefall Cave Back", kind: "cave", encounters: true }, // FourIsland_IcefallCave_Back
  "1-114": { de: "Rocket-Lager", en: "Rocket Warehouse", kind: "building", encounters: false }, // FiveIsland_RocketWarehouse
  "1-115": { de: "Punktloch (1F)", en: "Dotted Hole 1F", kind: "cave", encounters: false }, // SixIsland_DottedHole_1F
  "1-116": { de: "Punktloch (B1F)", en: "Dotted Hole B1F", kind: "cave", encounters: false }, // SixIsland_DottedHole_B1F
  "1-117": { de: "Punktloch (B2F)", en: "Dotted Hole B2F", kind: "cave", encounters: false }, // SixIsland_DottedHole_B2F
  "1-118": { de: "Punktloch (B3F)", en: "Dotted Hole B3F", kind: "cave", encounters: false }, // SixIsland_DottedHole_B3F
  "1-119": { de: "Punktloch (B4F)", en: "Dotted Hole B4F", kind: "cave", encounters: false }, // SixIsland_DottedHole_B4F
  "1-120": { de: "Punktloch (Saphirraum)", en: "Dotted Hole Sapphire Room", kind: "cave", encounters: false }, // SixIsland_DottedHole_SapphireRoom
  "1-121": { de: "Musterbuschwald", en: "Pattern Bush", kind: "other", encounters: true }, // SixIsland_PatternBush
  "1-122": { de: "Wandelhöhle", en: "Altering Cave", kind: "cave", encounters: true }, // SixIsland_AlteringCave
  // --- Bank 2: gMapGroup_SpecialArea ---
  "2-0": { de: "Nabelfels (Außenbereich)", en: "Navel Rock Exterior", kind: "other", encounters: false }, // NavelRock_Exterior
  "2-1": { de: "Trainerturm (1F)", en: "Trainer Tower 1F", kind: "building", encounters: false }, // TrainerTower_1F
  "2-2": { de: "Trainerturm (2F)", en: "Trainer Tower 2F", kind: "building", encounters: false }, // TrainerTower_2F
  "2-3": { de: "Trainerturm (3F)", en: "Trainer Tower 3F", kind: "building", encounters: false }, // TrainerTower_3F
  "2-4": { de: "Trainerturm (4F)", en: "Trainer Tower 4F", kind: "building", encounters: false }, // TrainerTower_4F
  "2-5": { de: "Trainerturm (5F)", en: "Trainer Tower 5F", kind: "building", encounters: false }, // TrainerTower_5F
  "2-6": { de: "Trainerturm (6F)", en: "Trainer Tower 6F", kind: "building", encounters: false }, // TrainerTower_6F
  "2-7": { de: "Trainerturm (7F)", en: "Trainer Tower 7F", kind: "building", encounters: false }, // TrainerTower_7F
  "2-8": { de: "Trainerturm (8F)", en: "Trainer Tower 8F", kind: "building", encounters: false }, // TrainerTower_8F
  "2-9": { de: "Trainerturm (Dach)", en: "Trainer Tower Roof", kind: "building", encounters: false }, // TrainerTower_Roof
  "2-10": { de: "Trainerturm (Lobby)", en: "Trainer Tower Lobby", kind: "building", encounters: false }, // TrainerTower_Lobby
  "2-11": { de: "Trainerturm (Aufzug)", en: "Trainer Tower Elevator", kind: "building", encounters: false }, // TrainerTower_Elevator
  "2-12": { de: "Verlorene Höhle (Eingang)", en: "Lost Cave Entrance", kind: "cave", encounters: false }, // FiveIsland_LostCave_Entrance
  "2-13": { de: "Verlorene Höhle (Raum 1)", en: "Lost Cave Room 1", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room1
  "2-14": { de: "Verlorene Höhle (Raum 2)", en: "Lost Cave Room 2", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room2
  "2-15": { de: "Verlorene Höhle (Raum 3)", en: "Lost Cave Room 3", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room3
  "2-16": { de: "Verlorene Höhle (Raum 4)", en: "Lost Cave Room 4", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room4
  "2-17": { de: "Verlorene Höhle (Raum 5)", en: "Lost Cave Room 5", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room5
  "2-18": { de: "Verlorene Höhle (Raum 6)", en: "Lost Cave Room 6", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room6
  "2-19": { de: "Verlorene Höhle (Raum 7)", en: "Lost Cave Room 7", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room7
  "2-20": { de: "Verlorene Höhle (Raum 8)", en: "Lost Cave Room 8", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room8
  "2-21": { de: "Verlorene Höhle (Raum 9)", en: "Lost Cave Room 9", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room9
  "2-22": { de: "Verlorene Höhle (Raum 10)", en: "Lost Cave Room 10", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room10
  "2-23": { de: "Verlorene Höhle (Raum 11)", en: "Lost Cave Room 11", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room11
  "2-24": { de: "Verlorene Höhle (Raum 12)", en: "Lost Cave Room 12", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room12
  "2-25": { de: "Verlorene Höhle (Raum 13)", en: "Lost Cave Room 13", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room13
  "2-26": { de: "Verlorene Höhle (Raum 14)", en: "Lost Cave Room 14", kind: "cave", encounters: true }, // FiveIsland_LostCave_Room14
  "2-27": { de: "Tanibo-Ruinen (Einamon-Kammer)", en: "Tanoby Ruins (Monean Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_MoneanChamber
  "2-28": { de: "Tanibo-Ruinen (Pezwulp-Kammer)", en: "Tanoby Ruins (Liptoo Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_LiptooChamber
  "2-29": { de: "Tanibo-Ruinen (Dreiecke-Kammer)", en: "Tanoby Ruins (Weepth Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_WeepthChamber
  "2-30": { de: "Tanibo-Ruinen (Vierzisse-Kammer)", en: "Tanoby Ruins (Dilford Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_DilfordChamber
  "2-31": { de: "Tanibo-Ruinen (Fünibisku-Kammer)", en: "Tanoby Ruins (Scufib Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_ScufibChamber
  "2-32": { de: "Tanibo-Ruinen (Lilechs-Kammer)", en: "Tanoby Ruins (Rixy Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_RixyChamber
  "2-33": { de: "Tanibo-Ruinen (Sieborbia-Kammer)", en: "Tanoby Ruins (Viapois Chamber)", kind: "cave", encounters: true }, // SevenIsland_TanobyRuins_ViapoisChamber
  "2-34": { de: "Tri-Eiland-Pfad", en: "Three Isle Path", kind: "cave", encounters: true }, // ThreeIsland_DunsparceTunnel
  "2-35": { de: "Tanibo-Schlüssel", en: "Tanoby Key", kind: "cave", encounters: false }, // SevenIsland_SevaultCanyon_TanobyKey
  "2-36": { de: "Nabelfels (1F)", en: "Navel Rock 1F", kind: "cave", encounters: false }, // NavelRock_1F
  "2-37": { de: "Nabelfels (Gipfel)", en: "Navel Rock Summit", kind: "other", encounters: true }, // NavelRock_Summit
  "2-38": { de: "Nabelfels (Basis)", en: "Navel Rock Base", kind: "cave", encounters: true }, // NavelRock_Base
  "2-39": { de: "Nabelfels (Gipfelpfad 2F)", en: "Navel Rock Summit Path 2F", kind: "cave", encounters: false }, // NavelRock_SummitPath_2F
  "2-40": { de: "Nabelfels (Gipfelpfad 3F)", en: "Navel Rock Summit Path 3F", kind: "cave", encounters: false }, // NavelRock_SummitPath_3F
  "2-41": { de: "Nabelfels (Gipfelpfad 4F)", en: "Navel Rock Summit Path 4F", kind: "cave", encounters: false }, // NavelRock_SummitPath_4F
  "2-42": { de: "Nabelfels (Gipfelpfad 5F)", en: "Navel Rock Summit Path 5F", kind: "cave", encounters: false }, // NavelRock_SummitPath_5F
  "2-43": { de: "Nabelfels (Basispfad B1F)", en: "Navel Rock Base Path B1F", kind: "cave", encounters: false }, // NavelRock_BasePath_B1F
  "2-44": { de: "Nabelfels (Basispfad B2F)", en: "Navel Rock Base Path B2F", kind: "cave", encounters: false }, // NavelRock_BasePath_B2F
  "2-45": { de: "Nabelfels (Basispfad B3F)", en: "Navel Rock Base Path B3F", kind: "cave", encounters: false }, // NavelRock_BasePath_B3F
  "2-46": { de: "Nabelfels (Basispfad B4F)", en: "Navel Rock Base Path B4F", kind: "cave", encounters: false }, // NavelRock_BasePath_B4F
  "2-47": { de: "Nabelfels (Basispfad B5F)", en: "Navel Rock Base Path B5F", kind: "cave", encounters: false }, // NavelRock_BasePath_B5F
  "2-48": { de: "Nabelfels (Basispfad B6F)", en: "Navel Rock Base Path B6F", kind: "cave", encounters: false }, // NavelRock_BasePath_B6F
  "2-49": { de: "Nabelfels (Basispfad B7F)", en: "Navel Rock Base Path B7F", kind: "cave", encounters: false }, // NavelRock_BasePath_B7F
  "2-50": { de: "Nabelfels (Basispfad B8F)", en: "Navel Rock Base Path B8F", kind: "cave", encounters: false }, // NavelRock_BasePath_B8F
  "2-51": { de: "Nabelfels (Basispfad B9F)", en: "Navel Rock Base Path B9F", kind: "cave", encounters: false }, // NavelRock_BasePath_B9F
  "2-52": { de: "Nabelfels (Basispfad B10F)", en: "Navel Rock Base Path B10F", kind: "cave", encounters: false }, // NavelRock_BasePath_B10F
  "2-53": { de: "Nabelfels (Basispfad B11F)", en: "Navel Rock Base Path B11F", kind: "cave", encounters: false }, // NavelRock_BasePath_B11F
  "2-54": { de: "Nabelfels (B1F)", en: "Navel Rock B1F", kind: "cave", encounters: false }, // NavelRock_B1F
  "2-55": { de: "Nabelfels (Gabelung)", en: "Navel Rock Fork", kind: "cave", encounters: false }, // NavelRock_Fork
  "2-56": { de: "Entstehungsinsel", en: "Birth Island", kind: "other", encounters: true }, // BirthIsland_Exterior
  "2-57": { de: "Gluttherme", en: "Ember Spa", kind: "building", encounters: false }, // OneIsland_KindleRoad_EmberSpa
  "2-58": { de: "Entstehungsinsel (Hafen)", en: "Birth Island Harbor", kind: "building", encounters: false }, // BirthIsland_Harbor
  "2-59": { de: "Nabelfels (Hafen)", en: "Navel Rock Harbor", kind: "building", encounters: false }, // NavelRock_Harbor
  // --- Bank 3: gMapGroup_TownsAndRoutes ---
  "3-0": { de: "Alabastia", en: "Pallet Town", kind: "city", encounters: true }, // PalletTown
  "3-1": { de: "Vertania City", en: "Viridian City", kind: "city", encounters: true }, // ViridianCity
  "3-2": { de: "Marmoria City", en: "Pewter City", kind: "city", encounters: false }, // PewterCity
  "3-3": { de: "Azuria City", en: "Cerulean City", kind: "city", encounters: true }, // CeruleanCity
  "3-4": { de: "Lavandia", en: "Lavender Town", kind: "city", encounters: false }, // LavenderTown
  "3-5": { de: "Orania City", en: "Vermilion City", kind: "city", encounters: true }, // VermilionCity
  "3-6": { de: "Prismania City", en: "Celadon City", kind: "city", encounters: true }, // CeladonCity
  "3-7": { de: "Fuchsania City", en: "Fuchsia City", kind: "city", encounters: true }, // FuchsiaCity
  "3-8": { de: "Zinnoberinsel", en: "Cinnabar Island", kind: "city", encounters: true }, // CinnabarIsland
  "3-9": { de: "Indigo Plateau", en: "Indigo Plateau", kind: "other", encounters: false }, // IndigoPlateau_Exterior
  "3-10": { de: "Saffronia City", en: "Saffron City", kind: "city", encounters: false }, // SaffronCity
  "3-11": { de: "Saffronia City (Verbindungs-Map)", en: "Saffron City (Connection)", kind: "other", encounters: false }, // SaffronCity_Connection
  "3-12": { de: "Eiland Eins", en: "One Island", kind: "city", encounters: true }, // OneIsland
  "3-13": { de: "Eiland Zwei", en: "Two Island", kind: "city", encounters: false }, // TwoIsland
  "3-14": { de: "Eiland Drei", en: "Three Island", kind: "city", encounters: false }, // ThreeIsland
  "3-15": { de: "Eiland Vier", en: "Four Island", kind: "city", encounters: true }, // FourIsland
  "3-16": { de: "Eiland Fünf", en: "Five Island", kind: "city", encounters: true }, // FiveIsland
  "3-17": { de: "Eiland Sieben", en: "Seven Island", kind: "city", encounters: false }, // SevenIsland
  "3-18": { de: "Eiland Sechs", en: "Six Island", kind: "city", encounters: false }, // SixIsland
  "3-19": { de: "Route 1", en: "Route 1", kind: "route", encounters: true }, // Route1
  "3-20": { de: "Route 2", en: "Route 2", kind: "route", encounters: true }, // Route2
  "3-21": { de: "Route 3", en: "Route 3", kind: "route", encounters: true }, // Route3
  "3-22": { de: "Route 4", en: "Route 4", kind: "route", encounters: true }, // Route4
  "3-23": { de: "Route 5", en: "Route 5", kind: "route", encounters: true }, // Route5
  "3-24": { de: "Route 6", en: "Route 6", kind: "route", encounters: true }, // Route6
  "3-25": { de: "Route 7", en: "Route 7", kind: "route", encounters: true }, // Route7
  "3-26": { de: "Route 8", en: "Route 8", kind: "route", encounters: true }, // Route8
  "3-27": { de: "Route 9", en: "Route 9", kind: "route", encounters: true }, // Route9
  "3-28": { de: "Route 10", en: "Route 10", kind: "route", encounters: true }, // Route10
  "3-29": { de: "Route 11", en: "Route 11", kind: "route", encounters: true }, // Route11
  "3-30": { de: "Route 12", en: "Route 12", kind: "route", encounters: true }, // Route12
  "3-31": { de: "Route 13", en: "Route 13", kind: "route", encounters: true }, // Route13
  "3-32": { de: "Route 14", en: "Route 14", kind: "route", encounters: true }, // Route14
  "3-33": { de: "Route 15", en: "Route 15", kind: "route", encounters: true }, // Route15
  "3-34": { de: "Route 16", en: "Route 16", kind: "route", encounters: true }, // Route16
  "3-35": { de: "Route 17", en: "Route 17", kind: "route", encounters: true }, // Route17
  "3-36": { de: "Route 18", en: "Route 18", kind: "route", encounters: true }, // Route18
  "3-37": { de: "Route 19", en: "Route 19", kind: "water", encounters: true }, // Route19
  "3-38": { de: "Route 20", en: "Route 20", kind: "water", encounters: true }, // Route20
  "3-39": { de: "Route 21 (Nord)", en: "Route 21 (North)", kind: "water", encounters: true }, // Route21_North
  "3-40": { de: "Route 21 (Süd)", en: "Route 21 (South)", kind: "water", encounters: true }, // Route21_South
  "3-41": { de: "Route 22", en: "Route 22", kind: "route", encounters: true }, // Route22
  "3-42": { de: "Route 23", en: "Route 23", kind: "route", encounters: true }, // Route23
  "3-43": { de: "Route 24", en: "Route 24", kind: "route", encounters: true }, // Route24
  "3-44": { de: "Route 25", en: "Route 25", kind: "route", encounters: true }, // Route25
  "3-45": { de: "Glühweg", en: "Kindle Road", kind: "route", encounters: true }, // OneIsland_KindleRoad
  "3-46": { de: "Schatzgestade", en: "Treasure Beach", kind: "route", encounters: true }, // OneIsland_TreasureBeach
  "3-47": { de: "Kap Kante", en: "Cape Brink", kind: "route", encounters: true }, // TwoIsland_CapeBrink
  "3-48": { de: "Bundbrücke", en: "Bond Bridge", kind: "route", encounters: true }, // ThreeIsland_BondBridge
  "3-49": { de: "Tri-Eiland-Hafen", en: "Three Isle Port", kind: "other", encounters: true }, // ThreeIsland_Port
  "3-50": { de: "(unbenutzt) Sevii-Prototyp 6", en: "(unused) Sevii Isle prototype 6", kind: "other", encounters: false }, // Prototype_SeviiIsle_6
  "3-51": { de: "(unbenutzt) Sevii-Prototyp 7", en: "(unused) Sevii Isle prototype 7", kind: "other", encounters: false }, // Prototype_SeviiIsle_7
  "3-52": { de: "(unbenutzt) Sevii-Prototyp 8", en: "(unused) Sevii Isle prototype 8", kind: "other", encounters: false }, // Prototype_SeviiIsle_8
  "3-53": { de: "(unbenutzt) Sevii-Prototyp 9", en: "(unused) Sevii Isle prototype 9", kind: "other", encounters: false }, // Prototype_SeviiIsle_9
  "3-54": { de: "Ferienparadies", en: "Resort Gorgeous", kind: "water", encounters: true }, // FiveIsland_ResortGorgeous
  "3-55": { de: "Wasserirrgarten", en: "Water Labyrinth", kind: "water", encounters: true }, // FiveIsland_WaterLabyrinth
  "3-56": { de: "Eiland 5-Weide", en: "Five Isle Meadow", kind: "route", encounters: true }, // FiveIsland_Meadow
  "3-57": { de: "Gedenksäule", en: "Memorial Pillar", kind: "route", encounters: true }, // FiveIsland_MemorialPillar
  "3-58": { de: "Fern-Eiland", en: "Outcast Island", kind: "water", encounters: true }, // SixIsland_OutcastIsland
  "3-59": { de: "Grüner Pfad", en: "Green Path", kind: "water", encounters: true }, // SixIsland_GreenPath
  "3-60": { de: "Wasserweg", en: "Water Path", kind: "route", encounters: true }, // SixIsland_WaterPath
  "3-61": { de: "Ruinental", en: "Ruin Valley", kind: "route", encounters: true }, // SixIsland_RuinValley
  "3-62": { de: "Trainerturm (Außenbereich)", en: "Trainer Tower (Exterior)", kind: "water", encounters: true }, // SevenIsland_TrainerTower
  "3-63": { de: "Schluchteingang", en: "Canyon Entrance", kind: "route", encounters: true }, // SevenIsland_SevaultCanyon_Entrance
  "3-64": { de: "7-Schatzschlucht", en: "Sevault Canyon", kind: "route", encounters: true }, // SevenIsland_SevaultCanyon
  "3-65": { de: "Tanibo-Ruinen", en: "Tanoby Ruins", kind: "water", encounters: true }, // SevenIsland_TanobyRuins
  // --- Bank 4: gMapGroup_IndoorPallet ---
  "4-0": { de: "Alabastia (Haus des Spielers 1F)", en: "Pallet Town (Player's House 1F)", kind: "building", encounters: false }, // PalletTown_PlayersHouse_1F
  "4-1": { de: "Alabastia (Haus des Spielers 2F)", en: "Pallet Town (Player's House 2F)", kind: "building", encounters: false }, // PalletTown_PlayersHouse_2F
  "4-2": { de: "Alabastia (Haus des Rivalen)", en: "Pallet Town (Rival's House)", kind: "building", encounters: false }, // PalletTown_RivalsHouse
  "4-3": { de: "Alabastia (Labor von Prof. Eich)", en: "Pallet Town (Professor Oak's Lab)", kind: "building", encounters: false }, // PalletTown_ProfessorOaksLab
  // --- Bank 5: gMapGroup_IndoorViridian ---
  "5-0": { de: "Vertania City (Haus)", en: "Viridian City (House)", kind: "building", encounters: false }, // ViridianCity_House
  "5-1": { de: "Vertania City (Arena)", en: "Viridian City (Gym)", kind: "building", encounters: false }, // ViridianCity_Gym
  "5-2": { de: "Vertania City (Trainerschule)", en: "Viridian City (Trainer's School)", kind: "building", encounters: false }, // ViridianCity_School
  "5-3": { de: "Vertania City (Markt)", en: "Viridian City (Poké Mart)", kind: "building", encounters: false }, // ViridianCity_Mart
  "5-4": { de: "Vertania City (Pokémon-Center)", en: "Viridian City (Pokémon Center)", kind: "building", encounters: false }, // ViridianCity_PokemonCenter_1F
  "5-5": { de: "Vertania City (Pokémon-Center 2F)", en: "Viridian City (Pokémon Center 2F)", kind: "building", encounters: false }, // ViridianCity_PokemonCenter_2F
  // --- Bank 6: gMapGroup_IndoorPewter ---
  "6-0": { de: "Marmoria City (Museum 1F)", en: "Pewter City (Museum 1F)", kind: "building", encounters: false }, // PewterCity_Museum_1F
  "6-1": { de: "Marmoria City (Museum 2F)", en: "Pewter City (Museum 2F)", kind: "building", encounters: false }, // PewterCity_Museum_2F
  "6-2": { de: "Marmoria City (Arena)", en: "Pewter City (Gym)", kind: "building", encounters: false }, // PewterCity_Gym
  "6-3": { de: "Marmoria City (Markt)", en: "Pewter City (Poké Mart)", kind: "building", encounters: false }, // PewterCity_Mart
  "6-4": { de: "Marmoria City (Haus 1)", en: "Pewter City (House 1)", kind: "building", encounters: false }, // PewterCity_House1
  "6-5": { de: "Marmoria City (Pokémon-Center)", en: "Pewter City (Pokémon Center)", kind: "building", encounters: false }, // PewterCity_PokemonCenter_1F
  "6-6": { de: "Marmoria City (Pokémon-Center 2F)", en: "Pewter City (Pokémon Center 2F)", kind: "building", encounters: false }, // PewterCity_PokemonCenter_2F
  "6-7": { de: "Marmoria City (Haus 2)", en: "Pewter City (House 2)", kind: "building", encounters: false }, // PewterCity_House2
  // --- Bank 7: gMapGroup_IndoorCerulean ---
  "7-0": { de: "Azuria City (Haus 1)", en: "Cerulean City (House 1)", kind: "building", encounters: false }, // CeruleanCity_House1
  "7-1": { de: "Azuria City (Haus 2)", en: "Cerulean City (House 2)", kind: "building", encounters: false }, // CeruleanCity_House2
  "7-2": { de: "Azuria City (Haus 3)", en: "Cerulean City (House 3)", kind: "building", encounters: false }, // CeruleanCity_House3
  "7-3": { de: "Azuria City (Pokémon-Center)", en: "Cerulean City (Pokémon Center)", kind: "building", encounters: false }, // CeruleanCity_PokemonCenter_1F
  "7-4": { de: "Azuria City (Pokémon-Center 2F)", en: "Cerulean City (Pokémon Center 2F)", kind: "building", encounters: false }, // CeruleanCity_PokemonCenter_2F
  "7-5": { de: "Azuria City (Arena)", en: "Cerulean City (Gym)", kind: "building", encounters: false }, // CeruleanCity_Gym
  "7-6": { de: "Azuria City (Fahrradladen)", en: "Cerulean City (Bike Shop)", kind: "building", encounters: false }, // CeruleanCity_BikeShop
  "7-7": { de: "Azuria City (Markt)", en: "Cerulean City (Poké Mart)", kind: "building", encounters: false }, // CeruleanCity_Mart
  "7-8": { de: "Azuria City (Haus 4)", en: "Cerulean City (House 4)", kind: "building", encounters: false }, // CeruleanCity_House4
  "7-9": { de: "Azuria City (Haus 5)", en: "Cerulean City (House 5)", kind: "building", encounters: false }, // CeruleanCity_House5
  // --- Bank 8: gMapGroup_IndoorLavender ---
  "8-0": { de: "Lavandia (Pokémon-Center)", en: "Lavender Town (Pokémon Center)", kind: "building", encounters: false }, // LavenderTown_PokemonCenter_1F
  "8-1": { de: "Lavandia (Pokémon-Center 2F)", en: "Lavender Town (Pokémon Center 2F)", kind: "building", encounters: false }, // LavenderTown_PokemonCenter_2F
  "8-2": { de: "Lavandia (Pokémon-Heim von Mr. Fuji)", en: "Lavender Town (Volunteer Pokémon House)", kind: "building", encounters: false }, // LavenderTown_VolunteerPokemonHouse
  "8-3": { de: "Lavandia (Haus 1)", en: "Lavender Town (House 1)", kind: "building", encounters: false }, // LavenderTown_House1
  "8-4": { de: "Lavandia (Haus 2)", en: "Lavender Town (House 2)", kind: "building", encounters: false }, // LavenderTown_House2
  "8-5": { de: "Lavandia (Markt)", en: "Lavender Town (Poké Mart)", kind: "building", encounters: false }, // LavenderTown_Mart
  // --- Bank 9: gMapGroup_IndoorVermilion ---
  "9-0": { de: "Orania City (Haus 1)", en: "Vermilion City (House 1)", kind: "building", encounters: false }, // VermilionCity_House1
  "9-1": { de: "Orania City (Pokémon-Center)", en: "Vermilion City (Pokémon Center)", kind: "building", encounters: false }, // VermilionCity_PokemonCenter_1F
  "9-2": { de: "Orania City (Pokémon-Center 2F)", en: "Vermilion City (Pokémon Center 2F)", kind: "building", encounters: false }, // VermilionCity_PokemonCenter_2F
  "9-3": { de: "Orania City (Pokémon-Fanclub)", en: "Vermilion City (Pokémon Fan Club)", kind: "building", encounters: false }, // VermilionCity_PokemonFanClub
  "9-4": { de: "Orania City (Haus 2)", en: "Vermilion City (House 2)", kind: "building", encounters: false }, // VermilionCity_House2
  "9-5": { de: "Orania City (Markt)", en: "Vermilion City (Poké Mart)", kind: "building", encounters: false }, // VermilionCity_Mart
  "9-6": { de: "Orania City (Arena)", en: "Vermilion City (Gym)", kind: "building", encounters: false }, // VermilionCity_Gym
  "9-7": { de: "Orania City (Haus 3)", en: "Vermilion City (House 3)", kind: "building", encounters: false }, // VermilionCity_House3
  // --- Bank 10: gMapGroup_IndoorCeladon ---
  "10-0": { de: "Prismania City (Kaufhaus 1F)", en: "Celadon City (Department Store 1F)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_1F
  "10-1": { de: "Prismania City (Kaufhaus 2F)", en: "Celadon City (Department Store 2F)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_2F
  "10-2": { de: "Prismania City (Kaufhaus 3F)", en: "Celadon City (Department Store 3F)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_3F
  "10-3": { de: "Prismania City (Kaufhaus 4F)", en: "Celadon City (Department Store 4F)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_4F
  "10-4": { de: "Prismania City (Kaufhaus 5F)", en: "Celadon City (Department Store 5F)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_5F
  "10-5": { de: "Prismania City (Kaufhaus Dach)", en: "Celadon City (Department Store Roof)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_Roof
  "10-6": { de: "Prismania City (Kaufhaus Aufzug)", en: "Celadon City (Department Store Elevator)", kind: "building", encounters: false }, // CeladonCity_DepartmentStore_Elevator
  "10-7": { de: "Prismania City (Wohnungen 1F)", en: "Celadon City (Condominiums 1F)", kind: "building", encounters: false }, // CeladonCity_Condominiums_1F
  "10-8": { de: "Prismania City (Wohnungen 2F)", en: "Celadon City (Condominiums 2F)", kind: "building", encounters: false }, // CeladonCity_Condominiums_2F
  "10-9": { de: "Prismania City (Wohnungen 3F)", en: "Celadon City (Condominiums 3F)", kind: "building", encounters: false }, // CeladonCity_Condominiums_3F
  "10-10": { de: "Prismania City (Wohnungen Dach)", en: "Celadon City (Condominiums Roof)", kind: "building", encounters: false }, // CeladonCity_Condominiums_Roof
  "10-11": { de: "Prismania City (Wohnungen Dachzimmer)", en: "Celadon City (Condominiums Roof Room)", kind: "building", encounters: false }, // CeladonCity_Condominiums_RoofRoom
  "10-12": { de: "Prismania City (Pokémon-Center)", en: "Celadon City (Pokémon Center)", kind: "building", encounters: false }, // CeladonCity_PokemonCenter_1F
  "10-13": { de: "Prismania City (Pokémon-Center 2F)", en: "Celadon City (Pokémon Center 2F)", kind: "building", encounters: false }, // CeladonCity_PokemonCenter_2F
  "10-14": { de: "Prismania City (Spielhalle)", en: "Celadon City (Game Corner)", kind: "building", encounters: false }, // CeladonCity_GameCorner
  "10-15": { de: "Prismania City (Spielhalle Preisraum)", en: "Celadon City (Game Corner Prize Room)", kind: "building", encounters: false }, // CeladonCity_GameCorner_PrizeRoom
  "10-16": { de: "Prismania City (Arena)", en: "Celadon City (Gym)", kind: "building", encounters: false }, // CeladonCity_Gym
  "10-17": { de: "Prismania City (Restaurant)", en: "Celadon City (Restaurant)", kind: "building", encounters: false }, // CeladonCity_Restaurant
  "10-18": { de: "Prismania City (Haus 1)", en: "Celadon City (House 1)", kind: "building", encounters: false }, // CeladonCity_House1
  "10-19": { de: "Prismania City (Hotel)", en: "Celadon City (Hotel)", kind: "building", encounters: false }, // CeladonCity_Hotel
  // --- Bank 11: gMapGroup_IndoorFuchsia ---
  "11-0": { de: "Fuchsania City (Safari-Zone Eingang)", en: "Fuchsia City (Safari Zone Entrance)", kind: "building", encounters: false }, // FuchsiaCity_SafariZone_Entrance
  "11-1": { de: "Fuchsania City (Markt)", en: "Fuchsia City (Poké Mart)", kind: "building", encounters: false }, // FuchsiaCity_Mart
  "11-2": { de: "Fuchsania City (Safari-Zone Büro)", en: "Fuchsia City (Safari Zone Office)", kind: "building", encounters: false }, // FuchsiaCity_SafariZone_Office
  "11-3": { de: "Fuchsania City (Arena)", en: "Fuchsia City (Gym)", kind: "building", encounters: false }, // FuchsiaCity_Gym
  "11-4": { de: "Fuchsania City (Haus 1)", en: "Fuchsia City (House 1)", kind: "building", encounters: false }, // FuchsiaCity_House1
  "11-5": { de: "Fuchsania City (Pokémon-Center)", en: "Fuchsia City (Pokémon Center)", kind: "building", encounters: false }, // FuchsiaCity_PokemonCenter_1F
  "11-6": { de: "Fuchsania City (Pokémon-Center 2F)", en: "Fuchsia City (Pokémon Center 2F)", kind: "building", encounters: false }, // FuchsiaCity_PokemonCenter_2F
  "11-7": { de: "Fuchsania City (Haus des Wärters)", en: "Fuchsia City (Warden's House)", kind: "building", encounters: false }, // FuchsiaCity_WardensHouse
  "11-8": { de: "Fuchsania City (Haus 2)", en: "Fuchsia City (House 2)", kind: "building", encounters: false }, // FuchsiaCity_House2
  "11-9": { de: "Fuchsania City (Haus 3)", en: "Fuchsia City (House 3)", kind: "building", encounters: false }, // FuchsiaCity_House3
  // --- Bank 12: gMapGroup_IndoorCinnabar ---
  "12-0": { de: "Zinnoberinsel (Arena)", en: "Cinnabar Island (Gym)", kind: "building", encounters: false }, // CinnabarIsland_Gym
  "12-1": { de: "Zinnoberinsel (Pokémon-Labor Eingang)", en: "Cinnabar Island (Pokémon Lab Entrance)", kind: "building", encounters: false }, // CinnabarIsland_PokemonLab_Entrance
  "12-2": { de: "Zinnoberinsel (Pokémon-Labor Aufenthaltsraum)", en: "Cinnabar Island (Pokémon Lab Lounge)", kind: "building", encounters: false }, // CinnabarIsland_PokemonLab_Lounge
  "12-3": { de: "Zinnoberinsel (Pokémon-Labor Forschungsraum)", en: "Cinnabar Island (Pokémon Lab Research Room)", kind: "building", encounters: false }, // CinnabarIsland_PokemonLab_ResearchRoom
  "12-4": { de: "Zinnoberinsel (Pokémon-Labor Experimentierraum)", en: "Cinnabar Island (Pokémon Lab Experiment Room)", kind: "building", encounters: false }, // CinnabarIsland_PokemonLab_ExperimentRoom
  "12-5": { de: "Zinnoberinsel (Pokémon-Center)", en: "Cinnabar Island (Pokémon Center)", kind: "building", encounters: false }, // CinnabarIsland_PokemonCenter_1F
  "12-6": { de: "Zinnoberinsel (Pokémon-Center 2F)", en: "Cinnabar Island (Pokémon Center 2F)", kind: "building", encounters: false }, // CinnabarIsland_PokemonCenter_2F
  "12-7": { de: "Zinnoberinsel (Markt)", en: "Cinnabar Island (Poké Mart)", kind: "building", encounters: false }, // CinnabarIsland_Mart
  // --- Bank 13: gMapGroup_IndoorIndigoPlateau ---
  "13-0": { de: "Indigo Plateau (Pokémon-Center)", en: "Indigo Plateau (Pokémon Center)", kind: "building", encounters: false }, // IndigoPlateau_PokemonCenter_1F
  "13-1": { de: "Indigo Plateau (Pokémon-Center 2F)", en: "Indigo Plateau (Pokémon Center 2F)", kind: "building", encounters: false }, // IndigoPlateau_PokemonCenter_2F
  // --- Bank 14: gMapGroup_IndoorSaffron ---
  "14-0": { de: "Saffronia City (Haus der Nachahmerin 1F)", en: "Saffron City (Copycat's House 1F)", kind: "building", encounters: false }, // SaffronCity_CopycatsHouse_1F
  "14-1": { de: "Saffronia City (Haus der Nachahmerin 2F)", en: "Saffron City (Copycat's House 2F)", kind: "building", encounters: false }, // SaffronCity_CopycatsHouse_2F
  "14-2": { de: "Saffronia City (Karate Dojo)", en: "Saffron City (Fighting Dojo)", kind: "building", encounters: false }, // SaffronCity_Dojo
  "14-3": { de: "Saffronia City (Arena)", en: "Saffron City (Gym)", kind: "building", encounters: false }, // SaffronCity_Gym
  "14-4": { de: "Saffronia City (Haus)", en: "Saffron City (House)", kind: "building", encounters: false }, // SaffronCity_House
  "14-5": { de: "Saffronia City (Markt)", en: "Saffron City (Poké Mart)", kind: "building", encounters: false }, // SaffronCity_Mart
  "14-6": { de: "Saffronia City (Pokémon-Center)", en: "Saffron City (Pokémon Center)", kind: "building", encounters: false }, // SaffronCity_PokemonCenter_1F
  "14-7": { de: "Saffronia City (Pokémon-Center 2F)", en: "Saffron City (Pokémon Center 2F)", kind: "building", encounters: false }, // SaffronCity_PokemonCenter_2F
  "14-8": { de: "Saffronia City (Haus von Mr. Psychic)", en: "Saffron City (Mr. Psychic's House)", kind: "building", encounters: false }, // SaffronCity_MrPsychicsHouse
  "14-9": { de: "Saffronia City (Pokémon-Trainer-Fanclub)", en: "Saffron City (Pokémon Trainer Fan Club)", kind: "building", encounters: false }, // SaffronCity_PokemonTrainerFanClub
  // --- Bank 15: gMapGroup_IndoorRoute2 ---
  "15-0": { de: "Route 2 (Vertania-Wald Südeingang)", en: "Route 2 (Viridian Forest South Entrance)", kind: "building", encounters: false }, // Route2_ViridianForest_SouthEntrance
  "15-1": { de: "Route 2 (Haus)", en: "Route 2 (House)", kind: "building", encounters: false }, // Route2_House
  "15-2": { de: "Route 2 (Pforte Ost)", en: "Route 2 (East Gate)", kind: "building", encounters: false }, // Route2_EastBuilding
  "15-3": { de: "Route 2 (Vertania-Wald Nordeingang)", en: "Route 2 (Viridian Forest North Entrance)", kind: "building", encounters: false }, // Route2_ViridianForest_NorthEntrance
  // --- Bank 16: gMapGroup_IndoorRoute4 ---
  "16-0": { de: "Route 4 (Pokémon-Center)", en: "Route 4 (Pokémon Center)", kind: "building", encounters: false }, // Route4_PokemonCenter_1F
  "16-1": { de: "Route 4 (Pokémon-Center 2F)", en: "Route 4 (Pokémon Center 2F)", kind: "building", encounters: false }, // Route4_PokemonCenter_2F
  // --- Bank 17: gMapGroup_IndoorRoute5 ---
  "17-0": { de: "Route 5 (Pokémon-Pension)", en: "Route 5 (Pokémon Day Care)", kind: "building", encounters: false }, // Route5_PokemonDayCare
  "17-1": { de: "Route 5 (Pforte Süd)", en: "Route 5 (South Gate)", kind: "building", encounters: false }, // Route5_SouthEntrance
  // --- Bank 18: gMapGroup_IndoorRoute6 ---
  "18-0": { de: "Route 6 (Pforte Nord)", en: "Route 6 (North Gate)", kind: "building", encounters: false }, // Route6_NorthEntrance
  "18-1": { de: "Route 6 (unbenutztes Haus)", en: "Route 6 (Unused House)", kind: "building", encounters: false }, // Route6_UnusedHouse
  // --- Bank 19: gMapGroup_IndoorRoute7 ---
  "19-0": { de: "Route 7 (Pforte Ost)", en: "Route 7 (East Gate)", kind: "building", encounters: false }, // Route7_EastEntrance
  // --- Bank 20: gMapGroup_IndoorRoute8 ---
  "20-0": { de: "Route 8 (Pforte West)", en: "Route 8 (West Gate)", kind: "building", encounters: false }, // Route8_WestEntrance
  // --- Bank 21: gMapGroup_IndoorRoute10 ---
  "21-0": { de: "Route 10 (Pokémon-Center)", en: "Route 10 (Pokémon Center)", kind: "building", encounters: false }, // Route10_PokemonCenter_1F
  "21-1": { de: "Route 10 (Pokémon-Center 2F)", en: "Route 10 (Pokémon Center 2F)", kind: "building", encounters: false }, // Route10_PokemonCenter_2F
  // --- Bank 22: gMapGroup_IndoorRoute11 ---
  "22-0": { de: "Route 11 (Pforte Ost 1F)", en: "Route 11 (East Gate 1F)", kind: "building", encounters: false }, // Route11_EastEntrance_1F
  "22-1": { de: "Route 11 (Pforte Ost 2F)", en: "Route 11 (East Gate 2F)", kind: "building", encounters: false }, // Route11_EastEntrance_2F
  // --- Bank 23: gMapGroup_IndoorRoute12 ---
  "23-0": { de: "Route 12 (Pforte Nord 1F)", en: "Route 12 (North Gate 1F)", kind: "building", encounters: false }, // Route12_NorthEntrance_1F
  "23-1": { de: "Route 12 (Pforte Nord 2F)", en: "Route 12 (North Gate 2F)", kind: "building", encounters: false }, // Route12_NorthEntrance_2F
  "23-2": { de: "Route 12 (Angler-Haus)", en: "Route 12 (Fishing House)", kind: "building", encounters: false }, // Route12_FishingHouse
  // --- Bank 24: gMapGroup_IndoorRoute15 ---
  "24-0": { de: "Route 15 (Pforte West 1F)", en: "Route 15 (West Gate 1F)", kind: "building", encounters: false }, // Route15_WestEntrance_1F
  "24-1": { de: "Route 15 (Pforte West 2F)", en: "Route 15 (West Gate 2F)", kind: "building", encounters: false }, // Route15_WestEntrance_2F
  // --- Bank 25: gMapGroup_IndoorRoute16 ---
  "25-0": { de: "Route 16 (Haus)", en: "Route 16 (House)", kind: "building", encounters: false }, // Route16_House
  "25-1": { de: "Route 16 (Pforte Nord 1F)", en: "Route 16 (North Gate 1F)", kind: "building", encounters: false }, // Route16_NorthEntrance_1F
  "25-2": { de: "Route 16 (Pforte Nord 2F)", en: "Route 16 (North Gate 2F)", kind: "building", encounters: false }, // Route16_NorthEntrance_2F
  // --- Bank 26: gMapGroup_IndoorRoute18 ---
  "26-0": { de: "Route 18 (Pforte Ost 1F)", en: "Route 18 (East Gate 1F)", kind: "building", encounters: false }, // Route18_EastEntrance_1F
  "26-1": { de: "Route 18 (Pforte Ost 2F)", en: "Route 18 (East Gate 2F)", kind: "building", encounters: false }, // Route18_EastEntrance_2F
  // --- Bank 27: gMapGroup_IndoorRoute19 ---
  "27-0": { de: "Route 19 (unbenutztes Haus)", en: "Route 19 (Unused House)", kind: "building", encounters: false }, // Route19_UnusedHouse
  // --- Bank 28: gMapGroup_IndoorRoute22 ---
  "28-0": { de: "Route 22 (Pforte Nord)", en: "Route 22 (North Gate)", kind: "building", encounters: false }, // Route22_NorthEntrance
  // --- Bank 29: gMapGroup_IndoorRoute23 ---
  "29-0": { de: "Route 23 (unbenutztes Haus)", en: "Route 23 (Unused House)", kind: "building", encounters: false }, // Route23_UnusedHouse
  // --- Bank 30: gMapGroup_IndoorRoute25 ---
  "30-0": { de: "Route 25 (Küstenhaus / Bills Haus)", en: "Route 25 (Sea Cottage)", kind: "building", encounters: false }, // Route25_SeaCottage
  // --- Bank 31: gMapGroup_IndoorSevenIsland ---
  "31-0": { de: "Eiland Sieben (Haus Raum 1)", en: "Seven Island (House Room 1)", kind: "building", encounters: false }, // SevenIsland_House_Room1
  "31-1": { de: "Eiland Sieben (Haus Raum 2)", en: "Seven Island (House Room 2)", kind: "building", encounters: false }, // SevenIsland_House_Room2
  "31-2": { de: "Eiland Sieben (Markt)", en: "Seven Island (Poké Mart)", kind: "building", encounters: false }, // SevenIsland_Mart
  "31-3": { de: "Eiland Sieben (Pokémon-Center)", en: "Seven Island (Pokémon Center)", kind: "building", encounters: false }, // SevenIsland_PokemonCenter_1F
  "31-4": { de: "Eiland Sieben (Pokémon-Center 2F)", en: "Seven Island (Pokémon Center 2F)", kind: "building", encounters: false }, // SevenIsland_PokemonCenter_2F
  "31-5": { de: "Eiland Sieben (unbenutztes Haus)", en: "Seven Island (Unused House)", kind: "building", encounters: false }, // SevenIsland_UnusedHouse
  "31-6": { de: "Eiland Sieben (Hafen)", en: "Seven Island (Harbor)", kind: "building", encounters: false }, // SevenIsland_Harbor
  // --- Bank 32: gMapGroup_IndoorOneIsland ---
  "32-0": { de: "Eiland Eins (Pokémon-Center)", en: "One Island (Pokémon Center)", kind: "building", encounters: false }, // OneIsland_PokemonCenter_1F
  "32-1": { de: "Eiland Eins (Pokémon-Center 2F)", en: "One Island (Pokémon Center 2F)", kind: "building", encounters: false }, // OneIsland_PokemonCenter_2F
  "32-2": { de: "Eiland Eins (Haus 1)", en: "One Island (House 1)", kind: "building", encounters: false }, // OneIsland_House1
  "32-3": { de: "Eiland Eins (Haus 2)", en: "One Island (House 2)", kind: "building", encounters: false }, // OneIsland_House2
  "32-4": { de: "Eiland Eins (Hafen)", en: "One Island (Harbor)", kind: "building", encounters: false }, // OneIsland_Harbor
  // --- Bank 33: gMapGroup_IndoorTwoIsland ---
  "33-0": { de: "Eiland Zwei (Spielhalle)", en: "Two Island (Joyful Game Corner)", kind: "building", encounters: false }, // TwoIsland_JoyfulGameCorner
  "33-1": { de: "Eiland Zwei (Haus)", en: "Two Island (House)", kind: "building", encounters: false }, // TwoIsland_House
  "33-2": { de: "Eiland Zwei (Pokémon-Center)", en: "Two Island (Pokémon Center)", kind: "building", encounters: false }, // TwoIsland_PokemonCenter_1F
  "33-3": { de: "Eiland Zwei (Pokémon-Center 2F)", en: "Two Island (Pokémon Center 2F)", kind: "building", encounters: false }, // TwoIsland_PokemonCenter_2F
  "33-4": { de: "Eiland Zwei (Hafen)", en: "Two Island (Harbor)", kind: "building", encounters: false }, // TwoIsland_Harbor
  // --- Bank 34: gMapGroup_IndoorThreeIsland ---
  "34-0": { de: "Eiland Drei (Haus 1)", en: "Three Island (House 1)", kind: "building", encounters: false }, // ThreeIsland_House1
  "34-1": { de: "Eiland Drei (Pokémon-Center)", en: "Three Island (Pokémon Center)", kind: "building", encounters: false }, // ThreeIsland_PokemonCenter_1F
  "34-2": { de: "Eiland Drei (Pokémon-Center 2F)", en: "Three Island (Pokémon Center 2F)", kind: "building", encounters: false }, // ThreeIsland_PokemonCenter_2F
  "34-3": { de: "Eiland Drei (Markt)", en: "Three Island (Poké Mart)", kind: "building", encounters: false }, // ThreeIsland_Mart
  "34-4": { de: "Eiland Drei (Haus 2)", en: "Three Island (House 2)", kind: "building", encounters: false }, // ThreeIsland_House2
  "34-5": { de: "Eiland Drei (Haus 3)", en: "Three Island (House 3)", kind: "building", encounters: false }, // ThreeIsland_House3
  "34-6": { de: "Eiland Drei (Haus 4)", en: "Three Island (House 4)", kind: "building", encounters: false }, // ThreeIsland_House4
  "34-7": { de: "Eiland Drei (Haus 5)", en: "Three Island (House 5)", kind: "building", encounters: false }, // ThreeIsland_House5
  // --- Bank 35: gMapGroup_IndoorFourIsland ---
  "35-0": { de: "Eiland Vier (Pokémon-Pension)", en: "Four Island (Pokémon Day Care)", kind: "building", encounters: false }, // FourIsland_PokemonDayCare
  "35-1": { de: "Eiland Vier (Pokémon-Center)", en: "Four Island (Pokémon Center)", kind: "building", encounters: false }, // FourIsland_PokemonCenter_1F
  "35-2": { de: "Eiland Vier (Pokémon-Center 2F)", en: "Four Island (Pokémon Center 2F)", kind: "building", encounters: false }, // FourIsland_PokemonCenter_2F
  "35-3": { de: "Eiland Vier (Haus 1)", en: "Four Island (House 1)", kind: "building", encounters: false }, // FourIsland_House1
  "35-4": { de: "Eiland Vier (Haus von Lorelei)", en: "Four Island (Lorelei's House)", kind: "building", encounters: false }, // FourIsland_LoreleisHouse
  "35-5": { de: "Eiland Vier (Hafen)", en: "Four Island (Harbor)", kind: "building", encounters: false }, // FourIsland_Harbor
  "35-6": { de: "Eiland Vier (Haus 2)", en: "Four Island (House 2)", kind: "building", encounters: false }, // FourIsland_House2
  "35-7": { de: "Eiland Vier (Markt)", en: "Four Island (Poké Mart)", kind: "building", encounters: false }, // FourIsland_Mart
  // --- Bank 36: gMapGroup_IndoorFiveIsland ---
  "36-0": { de: "Eiland Fünf (Pokémon-Center)", en: "Five Island (Pokémon Center)", kind: "building", encounters: false }, // FiveIsland_PokemonCenter_1F
  "36-1": { de: "Eiland Fünf (Pokémon-Center 2F)", en: "Five Island (Pokémon Center 2F)", kind: "building", encounters: false }, // FiveIsland_PokemonCenter_2F
  "36-2": { de: "Eiland Fünf (Hafen)", en: "Five Island (Harbor)", kind: "building", encounters: false }, // FiveIsland_Harbor
  "36-3": { de: "Eiland Fünf (Haus 1)", en: "Five Island (House 1)", kind: "building", encounters: false }, // FiveIsland_House1
  "36-4": { de: "Eiland Fünf (Haus 2)", en: "Five Island (House 2)", kind: "building", encounters: false }, // FiveIsland_House2
  // --- Bank 37: gMapGroup_IndoorSixIsland ---
  "37-0": { de: "Eiland Sechs (Pokémon-Center)", en: "Six Island (Pokémon Center)", kind: "building", encounters: false }, // SixIsland_PokemonCenter_1F
  "37-1": { de: "Eiland Sechs (Pokémon-Center 2F)", en: "Six Island (Pokémon Center 2F)", kind: "building", encounters: false }, // SixIsland_PokemonCenter_2F
  "37-2": { de: "Eiland Sechs (Hafen)", en: "Six Island (Harbor)", kind: "building", encounters: false }, // SixIsland_Harbor
  "37-3": { de: "Eiland Sechs (Haus)", en: "Six Island (House)", kind: "building", encounters: false }, // SixIsland_House
  "37-4": { de: "Eiland Sechs (Markt)", en: "Six Island (Poké Mart)", kind: "building", encounters: false }, // SixIsland_Mart
  // --- Bank 38: gMapGroup_IndoorThreeIslandRoute ---
  "38-0": { de: "Tri-Eiland-Hafen (Hafengebäude)", en: "Three Isle Port (Harbor)", kind: "building", encounters: false }, // ThreeIsland_Harbor
  // --- Bank 39: gMapGroup_IndoorFiveIslandRoute ---
  "39-0": { de: "Ferienparadies (Haus)", en: "Resort Gorgeous (House)", kind: "building", encounters: false }, // FiveIsland_ResortGorgeous_House
  // --- Bank 40: gMapGroup_IndoorTwoIslandRoute ---
  "40-0": { de: "Kap Kante (Haus)", en: "Cape Brink (House)", kind: "building", encounters: false }, // TwoIsland_CapeBrink_House
  // --- Bank 41: gMapGroup_IndoorSixIslandRoute ---
  "41-0": { de: "Wasserweg (Haus 1)", en: "Water Path (House 1)", kind: "building", encounters: false }, // SixIsland_WaterPath_House1
  "41-1": { de: "Wasserweg (Haus 2)", en: "Water Path (House 2)", kind: "building", encounters: false }, // SixIsland_WaterPath_House2
  // --- Bank 42: gMapGroup_IndoorSevenIslandRoute ---
  "42-0": { de: "7-Schatzschlucht (Haus)", en: "Sevault Canyon (House)", kind: "building", encounters: false }, // SevenIsland_SevaultCanyon_House
};

// Typische Story-Reihenfolge der Encounter-Orte (nur Maps mit encounters:true), von Alabastia/Route 1 über die
// Siegesstraße bis zu den Sevii-Inseln (erster Besuch nach Orden 7, Nachspiel nach der Liga) und den Event-Inseln.
// Mehrstöckige Gebiete stehen mit jeder Ebene einzeln drin, in Begehungsreihenfolge.
const FRLG_ROUTE_ORDER = [
  "3-0", // Alabastia
  "3-19", // Route 1
  "3-1", // Vertania City
  "3-41", // Route 22
  "3-20", // Route 2
  "1-0", // Vertania-Wald
  "3-21", // Route 3
  "1-1", // Mondberg (1F)
  "1-2", // Mondberg (B1F)
  "1-3", // Mondberg (B2F)
  "3-22", // Route 4
  "3-3", // Azuria City
  "3-43", // Route 24
  "3-44", // Route 25
  "3-23", // Route 5
  "3-24", // Route 6
  "3-5", // Orania City
  "1-4", // Orania City (Hafen / M.S. Anne)
  "3-29", // Route 11
  "1-37", // Digdas Höhle
  "3-27", // Route 9
  "3-28", // Route 10
  "1-81", // Felstunnel (1F)
  "1-82", // Felstunnel (B1F)
  "3-26", // Route 8
  "3-25", // Route 7
  "3-6", // Prismania City
  "1-90", // Pokémon-Turm (3F)
  "1-91", // Pokémon-Turm (4F)
  "1-92", // Pokémon-Turm (5F)
  "1-93", // Pokémon-Turm (6F)
  "1-94", // Pokémon-Turm (7F)
  "3-30", // Route 12
  "3-31", // Route 13
  "3-32", // Route 14
  "3-33", // Route 15
  "3-7", // Fuchsania City
  "1-63", // Safari-Zone (Zentrum)
  "1-64", // Safari-Zone (Ost)
  "1-65", // Safari-Zone (Nord)
  "1-66", // Safari-Zone (West)
  "3-34", // Route 16
  "3-35", // Route 17
  "3-36", // Route 18
  "3-37", // Route 19
  "3-38", // Route 20
  "1-83", // Seeschauminseln (1F)
  "1-84", // Seeschauminseln (B1F)
  "1-85", // Seeschauminseln (B2F)
  "1-86", // Seeschauminseln (B3F)
  "1-87", // Seeschauminseln (B4F)
  "3-8", // Zinnoberinsel
  "1-59", // Pokémon-Villa (1F)
  "1-60", // Pokémon-Villa (2F)
  "1-61", // Pokémon-Villa (3F)
  "1-62", // Pokémon-Villa (B1F)
  "3-39", // Route 21 (Nord)
  "3-40", // Route 21 (Süd)
  "1-95", // Kraftwerk
  "3-12", // Eiland Eins
  "3-45", // Glühweg
  "1-97", // Glutberg (Außenbereich)
  "1-98", // Glutberg (Gipfelpfad 1F)
  "1-99", // Glutberg (Gipfelpfad 2F)
  "1-100", // Glutberg (Gipfelpfad 3F)
  "1-101", // Glutberg (Gipfel)
  "3-46", // Schatzgestade
  "3-47", // Kap Kante
  "3-48", // Bundbrücke
  "1-109", // Beerenforst
  "3-49", // Tri-Eiland-Hafen
  "2-34", // Tri-Eiland-Pfad
  "3-42", // Route 23
  "1-39", // Siegesstraße (1F)
  "1-40", // Siegesstraße (2F)
  "1-41", // Siegesstraße (3F)
  "1-103", // Glutberg (Rubinpfad 1F)
  "1-104", // Glutberg (Rubinpfad B1F)
  "1-107", // Glutberg (Rubinpfad B1F, Treppe)
  "1-105", // Glutberg (Rubinpfad B2F)
  "1-108", // Glutberg (Rubinpfad B2F, Treppe)
  "1-106", // Glutberg (Rubinpfad B3F)
  "3-15", // Eiland Vier
  "1-110", // Eiskaskadenhöhle (Eingang)
  "1-111", // Eiskaskadenhöhle (1F)
  "1-112", // Eiskaskadenhöhle (B1F)
  "1-113", // Eiskaskadenhöhle (hinterer Teil)
  "3-16", // Eiland Fünf
  "3-56", // Eiland 5-Weide
  "3-57", // Gedenksäule
  "3-54", // Ferienparadies
  "3-55", // Wasserirrgarten
  "2-13", // Verlorene Höhle (Raum 1)
  "2-14", // Verlorene Höhle (Raum 2)
  "2-15", // Verlorene Höhle (Raum 3)
  "2-16", // Verlorene Höhle (Raum 4)
  "2-17", // Verlorene Höhle (Raum 5)
  "2-18", // Verlorene Höhle (Raum 6)
  "2-19", // Verlorene Höhle (Raum 7)
  "2-20", // Verlorene Höhle (Raum 8)
  "2-21", // Verlorene Höhle (Raum 9)
  "2-22", // Verlorene Höhle (Raum 10)
  "2-23", // Verlorene Höhle (Raum 11)
  "2-24", // Verlorene Höhle (Raum 12)
  "2-25", // Verlorene Höhle (Raum 13)
  "2-26", // Verlorene Höhle (Raum 14)
  "3-60", // Wasserweg
  "3-59", // Grüner Pfad
  "3-58", // Fern-Eiland
  "3-61", // Ruinental
  "1-121", // Musterbuschwald
  "1-122", // Wandelhöhle
  "3-62", // Trainerturm (Außenbereich)
  "3-63", // Schluchteingang
  "3-64", // 7-Schatzschlucht
  "3-65", // Tanibo-Ruinen
  "2-27", // Tanibo-Ruinen (Einamon-Kammer)
  "2-28", // Tanibo-Ruinen (Pezwulp-Kammer)
  "2-29", // Tanibo-Ruinen (Dreiecke-Kammer)
  "2-30", // Tanibo-Ruinen (Vierzisse-Kammer)
  "2-31", // Tanibo-Ruinen (Fünibisku-Kammer)
  "2-32", // Tanibo-Ruinen (Lilechs-Kammer)
  "2-33", // Tanibo-Ruinen (Sieborbia-Kammer)
  "1-72", // Azuria-Höhle (1F)
  "1-73", // Azuria-Höhle (2F)
  "1-74", // Azuria-Höhle (B1F)
  "2-37", // Nabelfels (Gipfel)
  "2-38", // Nabelfels (Basis)
  "2-56", // Entstehungsinsel
];
