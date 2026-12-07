// Feste Demo-Daten für die Website-Bilder (website/tools/make-screenshots.mjs).
// Erfundener FeuerRot/BlattGrün-Soullink "Jonix & Maze", Versuch 3, Cap bei Misty. KEINE echten Nutzerdaten.
// Alle Zeiten hängen an DEMO_NOW; das Skript friert die Uhr im Browser auf denselben Zeitpunkt ein,
// damit Timer, "vor 8 min" usw. bei jedem Lauf gleich aussehen.
export const DEMO_NOW = Date.parse('2026-09-20T19:30:00Z');
export const DEMO_ROOM = 'DEMO01';

const ago = m => new Date(DEMO_NOW - m * 60000).toISOString();
const M = (dex, level, nick, extra) => Object.assign({ dex, caught: true, level: String(level), nick: nick || '' }, extra || {});
const E = () => ({ dex: 0, caught: false, level: '' });

// Routennamen und freie Texte stehen im Raum so, wie die Spieler sie eintippen – für die englischen Bilder englisch.
const TXT = {
  de: {
    starter: 'Starter', forest: 'Vertania-Wald', moon: 'Mondberg', bridge: 'Route 24 (Nugget-Brücke)', gift: 'Azuria City (Geschenk)',
    tunnel: 'Digdas Höhle', rick: 'Käfersammler Rick', brock: 'Rocko – Onix', rocket: 'Team Rocket Rüpel (Nugget-Brücke)', rocketShort: 'Team Rocket Rüpel',
    rival: 'Rivale Blau', cheat: 'Sonderbonbon im Beutel', fight1: 'Rocko (Arena Marmoria City)', fight3: 'Misty (Arena Azuria City)',
    note1: 'Onix-Wipe, Glumanda-Starter war ein Fehler', note2: 'Misty hat alles weggespült',
    nick: ['Glut', 'Shelly', 'Flappy', 'Ratzfatz', 'Blitz', 'Raupi', 'Menki', 'Nina', 'Schnabel', 'Pummel', 'Fledi', 'Brocken', 'Zischel', 'Sandy',
      'Abra', 'Knolle', 'Knofi', 'Bibor', 'Evoli', 'Lappi', 'Mauzi', 'Taubsi', 'Quappo', 'Stachel', 'Wurm', 'Buddel', 'Muckel', 'Bisa', 'Feuerfuchs', 'Glumi', 'Pip', 'Rattfratz']
  },
  en: {
    starter: 'Starter', forest: 'Viridian Forest', moon: 'Mt. Moon', bridge: 'Route 24 (Nugget Bridge)', gift: 'Cerulean City (gift)',
    tunnel: "Diglett's Cave", rick: 'Bug Catcher Rick', brock: 'Brock – Onix', rocket: 'Team Rocket Grunt (Nugget Bridge)', rocketShort: 'Team Rocket Grunt',
    rival: 'Rival Blue', cheat: 'Rare Candy in the bag', fight1: 'Brock (Pewter City Gym)', fight3: 'Misty (Cerulean City Gym)',
    note1: 'Onix wipe, the Charmander starter was a mistake', note2: 'Misty washed everything away',
    nick: ['Ember', 'Shelly', 'Flappy', 'Zippy', 'Sparky', 'Wiggles', 'Punchy', 'Nina', 'Beaky', 'Puff', 'Flitter', 'Rocky', 'Hiss', 'Sandy',
      'Abra', 'Oddy', 'Sprout', 'Buzz', 'Eevee', 'Lappy', 'Coin', 'Pidge', 'Swirl', 'Stinger', 'Wormy', 'Digger', 'Champ', 'Bulby', 'Blaze', 'Charly', 'Pip', 'Ratty']
  }
};

export function demoState(lang = 'de') {
  const T = TXT[lang] || TXT.de; const n = T.nick;
  const L = (id, route, p1, p2) => ({ id, route, p1, p2 });
  const links = [
    L('l1', T.starter, M(5, 22, n[0]), M(7, 21, n[1])),               // Glutexo / Schiggy
    L('l2', 'Route 1', M(16, 18, n[2]), M(19, 17, n[3])),
    L('l3', T.forest, M(25, 20, n[4], { shiny: true }), M(10, 15, n[5])),
    L('l4', 'Route 22', M(56, 19, n[6]), M(29, 18, n[7])),
    L('l5', 'Route 3', M(21, 17, n[8]), M(39, 16, n[9])),
    L('l6', T.moon, M(41, 18, n[10]), M(74, 19, n[11])),
    L('l7', 'Route 4', M(23, 17, n[12]), M(27, 18, n[13])),
    L('l8', T.bridge, M(63, 16, n[14]), M(43, 17, n[15])),
    L('l9', 'Route 25', M(69, 16, n[16]), M(48, 17, n[17])),
    L('l10', T.gift, M(133, 20, n[18]), M(131, 20, n[19])),
    L('l11', 'Route 5', M(52, 15, n[20]), M(16, 15, n[21])),
    L('l12', 'Route 6', M(60, 16, n[22]), E())                         // offen: Maze fehlt noch
  ];
  const D = (id, route, p1, p2, death) => ({ id, route, p1, p2, death });
  const deadLinks = [
    D('d1', 'Route 2', M(13, 7, n[23]), M(10, 7, n[24]), { at: ago(260), by: 'p2', victim: 'p2', cause: 'crit', killer: T.rick, levels: { p1: '7', p2: '7' }, fightIndex: 1 }),
    D('d2', T.tunnel, M(50, 14, n[25]), M(66, 14, n[26]), { at: ago(140), by: 'p1', victim: 'p1', cause: 'misplay', killer: T.brock, levels: { p1: '14', p2: '14' }, fightIndex: 1 }),
    D('d3', 'Route 24', M(1, 16, n[27]), M(4, 16, n[28]), { at: ago(35), by: 'p2', victim: 'both', cause: 'trainer', killer: T.rocket, levels: { p1: '16', p2: '16' }, fightIndex: 2 })
  ];
  const ev = []; let k = 0;
  const push = (m, o) => ev.push(Object.assign({ id: 'e' + (++k), ts: ago(m), try: 3 }, o));
  push(400, { type: 'attempt_start', by: 'p1' });
  push(390, { type: 'catch', by: 'p1', linkId: 'l1', route: T.starter, side: 'p1', dex: 4 });
  push(388, { type: 'catch', by: 'p2', linkId: 'l1', route: T.starter, side: 'p2', dex: 7 });
  push(360, { type: 'catch', by: 'p1', linkId: 'l2', route: 'Route 1', side: 'p1', dex: 16 });
  push(355, { type: 'catch', by: 'p2', linkId: 'l2', route: 'Route 1', side: 'p2', dex: 19 });
  push(300, { type: 'shiny', by: 'p1', linkId: 'l3', side: 'p1', dex: 25 });
  push(299, { type: 'catch', by: 'p1', linkId: 'l3', route: T.forest, side: 'p1', dex: 25 });
  push(260, { type: 'death', by: 'p2', linkId: 'd1', route: 'Route 2', dex: { p1: 13, p2: 10 }, death: { cause: 'crit', killer: T.rick } });
  push(200, { type: 'cap', by: 'p1', index: 2, dir: 1 });
  push(140, { type: 'death', by: 'p1', linkId: 'd2', route: T.tunnel, dex: { p1: 50, p2: 66 }, death: { cause: 'misplay', killer: T.brock } });
  push(120, { type: 'catch', by: 'p2', linkId: 'l6', route: T.moon, side: 'p2', dex: 74 });
  push(90, { type: 'evolve', by: 'p1', linkId: 'l1', side: 'p1', from: 4, to: 5 });
  push(60, { type: 'catch', by: 'p1', linkId: 'l10', route: T.gift, side: 'p1', dex: 133 });
  push(35, { type: 'death', by: 'p2', linkId: 'd3', route: 'Route 24', dex: { p1: 1, p2: 4 }, death: { cause: 'trainer', killer: T.rocketShort } });
  push(20, { type: 'cap', by: 'p2', index: 3, dir: 1 });
  push(8, { type: 'catch', by: 'p1', linkId: 'l12', route: 'Route 6', side: 'p1', dex: 60 });
  const arch = (tr, fi, fname, deaths, catches, note, ended) => ({
    try: tr, reason: 'wipe', won: false, note, fightIndex: fi, fightName: fname, mode: 'soullink', endedAt: ago(ended),
    stats: { deaths, catches, events: deaths + catches + 6 },
    links: [L('a' + tr + '1', T.starter, M(1, 12, n[27]), M(4, 12, n[29]))],
    deadLinks: [D('a' + tr + 'd', 'Route 22', M(16, 9, n[30]), M(19, 9, n[31]), { at: ago(ended + 20), by: 'p1', victim: 'both', cause: 'crit', killer: T.rival, levels: { p1: '9', p2: '9' } })],
    team: []
  });
  return {
    mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1, 2, 3], tryCount: 3, levelCapIndex: 3, rev: 12,
    links, deadLinks, team: ['l1', 'l3', 'l6', 'l10', 'l4', 'l8'], fights: null,
    cheats: [{ label: T.cheat, code: '82025840 0044' }],
    archive: [arch(1, 1, T.fight1, 6, 5, T.note1, 3000), arch(2, 3, T.fight3, 8, 11, T.note2, 1400)],
    timer: { running: true, startedAt: ago(400), accMs: 0, try: 3, at: ago(400), by: 'p1', autoNew: true, autoStop: true },
    events: ev
  };
}

// Fake-Bridge (mGBA verbunden). Mit Ereignissen (nur für das LIVE-Bild): ein frischer Encounter auf Route 11
// (FRLG-Map 3-29, Gen-3-Index 96 = Traumato/Drowzee) plus zwei ältere Vorschläge; sonst ohne Ereignisse (kein Dialog).
export function demoBridge(withEvents) {
  const serverTime = DEMO_NOW;
  return {
    status: { ok: true, version: '2.0.0', luaConnected: true, luaSource: 'mgba', lastEventAt: serverTime - 4000, serverTime, lastId: 3 },
    events: !withEvents ? { bootId: 'demo-boot', lastId: 0, serverTime, events: [] } : { bootId: 'demo-boot', lastId: 3, serverTime, events: [
      { id: 1, type: 'caught', species: 60, mapBank: 3, mapNumber: 24, level: 16, ts: serverTime - 8 * 60000 },
      { id: 2, type: 'encounter', species: 21, mapBank: 3, mapNumber: 24, level: 14, ts: serverTime - 5 * 60000 },
      { id: 3, type: 'encounter', species: 96, mapBank: 3, mapNumber: 29, level: 13, ts: serverTime - 4000 }
    ] }
  };
}
