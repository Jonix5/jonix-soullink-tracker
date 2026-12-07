// Test "legacy-rooms": Alte Räume mit Daten entfernter Features (Entrümpeln 2026-09-28) laden fehlerfrei.
// Altlasten: state.penalties (Strafen-Rad 16), state.posts (Pixel-Post 22), state.profiles (Avatare 02),
// state.integrations (Discord 13), death.epitaphs/candles/legacy/twF (06/21), Events roulette/candle/tw_candle,
// Archiv-Einträge mit avatars (07). Erwartet: Boot + alle Tabs ohne JS-Fehler, nichts davon wird angezeigt,
// nur die Webhook-URL wird entfernt, der Rest bleibt unangetastet im state (auch nach dem Speichern).
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/legacy-rooms.mjs soullink-tracker.html
import { makeDom } from './cockpit-extras.mjs';
let failed = 0, passed = 0;
function ok(cond, label, extra){ if(cond){ passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 300) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ago = min => new Date(Date.now() - min * 60000).toISOString();
const jsErrors = errs => errs.filter(e => !/Not implemented|scrollIntoView|Could not load img/.test(e));
const WEBHOOK = 'https://discord.com/api/webhooks/1234567890123456789/abcdefghijklmnopqrstuvwxyzABCDEFGHIJ012345';

const LEGACY = () => ({
  mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 3, levelCapIndex: 2, rev: 41,
  links: [
    { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '12' }, p2: { dex: 19, caught: true, level: '11' } },
    { id: 'l2', route: 'Route 2', p1: { dex: 10, caught: true, level: '8' }, p2: { dex: 13, caught: false, level: '' } },
  ],
  deadLinks: [
    { id: 'd1', route: 'Route 22', p1: { dex: 21, caught: true, level: '5' }, p2: { dex: 29, caught: true, level: '4' },
      death: { at: ago(600), by: 'p2', victim: 'both', cause: 'crit', killer: 'Rocko', levels: { p1: '5', p2: '4' }, epitaphs: { p1: 'Ruhe sanft', p2: 'Nie vergessen' }, candles: { p1: 4, p2: 2 }, twF: 17, fightIndex: 1 } },
    { id: 'd2', route: 'Route 3', p1: { dex: 27, caught: true, level: '7' }, p2: { dex: 23, caught: true, level: '7' }, death: { legacy: true, candles: { p1: 1, p2: 0 } } },
  ],
  team: ['l1', null, null, null, null, null], fights: null, cheats: [],
  penalties: [ { text: 'Kein Heilen', w: 1 }, { text: 'Nur Pokébälle', w: 2 } ],
  posts: [ { id: 'po1', ts: ago(90), by: 'p2', text: 'Hey!', sticker: 'fire' } ],
  profiles: { p1: { avatar: 25 }, p2: { avatar: 6 } },
  integrations: { discordWebhook: WEBHOOK, discordEvents: { death: true, catch: true }, discordCards: true },
  events: [
    { id: 'e1', ts: ago(700), try: 3, type: 'catch', by: 'p1', linkId: 'l1', route: 'Route 1', side: 'p1', dex: 16 },
    { id: 'e2', ts: ago(600), try: 3, type: 'death', by: 'p2', linkId: 'd1', route: 'Route 22', dex: { p1: 21, p2: 29 }, death: { cause: 'crit', epitaphs: { p1: 'Ruhe sanft' } } },
    { id: 'e3', ts: ago(590), try: 3, type: 'roulette', by: 'p2', seed: 7, result: 1, text: 'Nur Pokébälle', n: 2 },
    { id: 'e4', ts: ago(580), try: 3, type: 'candle', by: 'p1', linkId: 'd1', side: 'p1', n: 4 },
    { id: 'e5', ts: ago(570), try: 3, type: 'tw_candle', by: 'p1', linkId: 'd1', side: 'p1', n: 17 },
  ],
  archive: [
    { try: 1, startedAt: ago(9000), endedAt: ago(8000), reason: 'champion', won: true, note: '', game: 'frlg', fightIndex: 7, fightName: 'Champ', fightsTotal: 8,
      links: [ { id: 'a1', route: 'Route 1', p1: { dex: 6, caught: true, level: '60' }, p2: { dex: 9, caught: true, level: '60' } } ],
      deadLinks: [ { id: 'a2', route: 'Route 2', p1: { dex: 1 }, p2: { dex: 4 }, death: { cause: 'crit', epitaphs: { p1: 'x' }, candles: { p1: 1 } } } ],
      team: [ { id: 'a1', route: 'Route 1', p1: { dex: 6, caught: true, level: '60' }, p2: { dex: 9, caught: true, level: '60' } }, null, null, null, null, null ],
      stats: { deaths: 1, catches: 4, events: 20 }, players: ['Jonix', 'Maze'], avatars: [25, 6] },
  ],
  archiveSummary: { count: 0, deaths: 0, won: 0 },
});

try {
  console.log('[1] Alter Raum mit Altlasten: Boot, alle Tabs');
  const S = await makeDom({ TESTROOM: LEGACY() }, { ls: {
    soullinkWho_TESTROOM: 'p1', soullinkIdpAsked_TESTROOM: '1',
    // Geräte-Einstellungen entfernter Features, die noch im localStorage liegen
    soullinkScardView: 'cards', soullinkPrlOffer: '1', soullinkTwChannel: 'jonix', soullinkWbSeen_TESTROOM: JSON.stringify({ at: 1, ids: 'e1' }), soullinkGraveView: 'stones'
  } });
  const { doc, G, db } = S;
  ok(G('appReady') && G('currentTabId') === 'cockpit', 'gebootet, Cockpit offen');
  for (const tab of [...doc.querySelectorAll('.tabs .tab')]) { tab.click(); await sleep(15); }
  ok(jsErrors(S.errors).length === 0, 'alle Tabs ohne JS-Fehler', jsErrors(S.errors).slice(0, 3));
  ok(!doc.querySelector('.tab[data-tab="roulette"], #panel-roulette, #scDiscordSettings, #twSettings, #spec-linkCard, #wbPostBtn, .scard-bar, #qlpRoot, #aahHof'), 'keine UI entfernter Features im DOM');

  console.log('[2] Altdaten werden toleriert');
  ok(G('state.integrations') === undefined, 'Discord-Webhook (state.integrations) beim Laden entfernt');
  ok(G('JSON.stringify(state.penalties)') === JSON.stringify(LEGACY().penalties), 'state.penalties unverändert');
  ok(G('state.posts.length') === 1 && G('state.profiles.p1.avatar') === 25, 'state.posts/profiles unverändert');
  ok(G("state.deadLinks[0].death.candles.p1") === 4 && G("state.deadLinks[0].death.twF") === 17 && G("state.deadLinks[0].death.epitaphs.p2") === 'Nie vergessen', 'death-Altfelder unverändert');
  ok(G('state.archive[0].avatars.join()') === '25,6', 'Archiv-Avatare unverändert');
  ok(G('state.events.length') === 5, 'alte Events bleiben im Log');

  console.log('[3] ... und nirgends angezeigt');
  G("nav.showTab('moments')"); await sleep(30);
  const mt = doc.getElementById('mtTimeline').textContent;
  ok(!/roulette|candle|Kerze|Strafen|Ruhe sanft/i.test(mt) && !!doc.querySelector('#mtTimeline [data-ev-id="e2"]'), 'Momente: nur Kern-Events, kein Epitaph', mt.slice(0, 200));
  G("nav.showTab('cockpit')"); await sleep(30);
  ok(!/roulette|candle/i.test(doc.getElementById('ncMomentsBody').textContent), 'Cockpit "Letzte Momente" ohne Altlasten');
  ok(!doc.querySelector('#panel-cockpit img[src*="/25.png"], #pkmnBanner img, #idp-meChip img, #idp-partnerChip img'), 'keine Avatare (Banner, Chips, Cockpit)');
  G("nav.showTab('graveyard')"); await sleep(30);
  const grave = doc.getElementById('graveyardBody').textContent;
  ok(/Volltreffer/.test(grave) && /durch Rocko/.test(grave) && !/Ruhe sanft|Nie vergessen|17 F/.test(grave) && !doc.querySelector('.dc-candle'), 'Friedhof: Ursache/Killer, keine Epitaphe/Kerzen/F-Plakette', grave.slice(0, 200));
  ok(/Ursache unbekannt/.test(doc.querySelector('#graveyardBody .uc-grave[data-link-id="d2"]')?.textContent || ''), 'alter Kerzen-only-Eintrag: "Ursache unbekannt"');
  G("nav.showTab('attempts')"); await sleep(30);
  ok(doc.querySelectorAll('#aahSlots .aah-slot.aah-won').length === 1 && !doc.querySelector('#aahHead .aah-stat-nem'), 'Versuche: gewonnener Alt-Eintrag, keine Nemesis');
  doc.querySelector('#aahSlots .aah-slot.aah-won [data-aah-act="hof"]').click(); await sleep(40);
  ok(!!doc.querySelector('#jxModalRoot .aah-done') && !doc.querySelector('#jxModalRoot img[src*="/25.png"]'), '"Geschafft!" aus Alt-Eintrag ohne Avatar');
  G('aahCloseHof()'); await sleep(200);

  console.log('[4] Speichern & Backup');
  G("state.links[0].p1.level = '13'; scheduleSave();"); await sleep(700);
  const saved = db.rooms.TESTROOM;
  ok(saved && saved.links[0].p1.level === '13', 'Speichern klappt');
  ok(saved && saved.integrations === undefined && Array.isArray(saved.penalties) && saved.posts.length === 1, 'gespeichert: ohne Webhook, Altfelder sonst erhalten');
  doc.getElementById('exportBtn')?.click(); await sleep(20);
  const code = doc.getElementById('exportBox')?.value || '';
  ok(code.length > 20 && !G(`b64DecodeUnicode(${JSON.stringify(code)})`).includes('discord.com'), 'Backup-Code ohne Webhook-URL');
  ok(jsErrors(S.errors).length === 0, '[1-4] keine JS-Fehler', jsErrors(S.errors).slice(0, 3));
  S.window.close();

  console.log('[5] Nuzlocke-Altraum');
  const nz = LEGACY(); nz.mode = 'nuzlocke'; nz.players = ['Solo', ''];
  const N = await makeDom({ TESTROOM: nz }, {});
  for (const tab of [...N.doc.querySelectorAll('.tabs .tab')]) { tab.click(); await sleep(15); }
  ok(N.G('appReady') && jsErrors(N.errors).length === 0, 'Nuzlocke: alle Tabs ohne JS-Fehler', jsErrors(N.errors).slice(0, 3));
  N.window.close();

  console.log('[6] OBS-Overlay mit Altraum');
  const O = await makeDom({ TESTROOM: LEGACY() }, { query: '?overlay=1&room=TESTROOM' });
  await sleep(300);
  ok(jsErrors(O.errors).length === 0, 'Overlay: keine JS-Fehler', jsErrors(O.errors).slice(0, 3));
  ok(!O.doc.querySelector('#overlayRoot img[src*="/25.png"]'), 'Overlay: keine Avatare');
  O.window.close();
} catch (e) {
  failed++; console.log('  FAIL Ausnahme ' + (e.stack || e));
}
console.log(`LEGACY-ROOMS: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
