// Feature-Test 25 "badges": echte Orden-Grafiken je Region (Cockpit, Cap-Leiste, Overlay).
// Prüft: Zuordnung Kampf -> Orden für alle 18 Editionen (nur Arenen/Prüfungen, keine Rivalen/Top Vier), Robustheit
// gegen Umsortieren/Umbenennen, dass jede Datei existiert, klein ist und vom Desktop-Server ausgeliefert wird,
// sowie die Anzeige (Cap-Reihe, Cockpit, Overlay, Sprachwechsel, Cap-Buttons).
// Aufruf: node tools/tests/badges.mjs soullink-tracker.html   (jsdom aus tools/node_modules bzw. SOULLINK_HARNESS)
setTimeout(() => { console.log("TIMEOUT: test did not finish in 180s"); process.exit(2); }, 180000);
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const __here = path.dirname(fileURLToPath(import.meta.url));
const __harness = process.env.SOULLINK_HARNESS || path.join(__here, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(path.join(__harness, '/'))('jsdom')); }
catch (e) { ({ JSDOM, VirtualConsole } = createRequire(path.join(__here, '..', '/'))('jsdom')); }
const file = process.argv[2] || 'soullink-tracker.html';
const ROOT = path.dirname(path.resolve(file));
const html = fs.readFileSync(file, 'utf8');
let failed = 0, passed = 0;
function ok(cond, label, extra){ if(cond){ passed++; } else { failed++; console.log('  FAIL: ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const rooms = {
  ROOMAA: { mode: 'soullink', players: ['Jonix', 'Maze'], game: 'frlg', generations: [1,2,3], tryCount: 1, levelCapIndex: 4,
    links: [ { id: 'l1', route: 'Route 1', p1: { dex: 16, caught: true, level: '5' }, p2: { dex: 19, caught: true, level: '5' } } ],
    deadLinks: [], team: ['l1', null, null, null, null, null], fights: null, cheats: [], events: [], archive: [] }
};

const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => { errors.push('jsdomError: ' + (e.detail?.stack || e.message || String(e))); });
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
vc.on('warn', () => {}); vc.on('log', () => {});
const dom = new JSDOM(html, {
  url: 'http://localhost:8791/soullink-tracker.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.AudioContext = function(){ return { createOscillator(){ return { connect(){}, start(){}, stop(){}, frequency:{value:0, setValueAtTime(){}}, type:'' }; }, createGain(){ return { connect(){}, gain:{ value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){} } }; }, destination:{}, currentTime:0, state:'running', resume(){ return Promise.resolve(); } }; };
    window.webkitAudioContext = window.AudioContext;
    window.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
    window.scrollTo = () => {}; window.confirm = () => true; window.alert = () => {};
    window.requestAnimationFrame = cb => setTimeout(() => cb(0), 0);
    const table = () => {
      let code = null;
      const q = { eq(col, v){ if(col === 'id') code = v; return q; }, is(){ return q; },
        single: async () => rooms[code] ? ({ data: { state: JSON.parse(JSON.stringify(rooms[code])) }, error: null }) : ({ data: null, error: { code: 'PGRST116', message: 'no row' } }),
        select(){ return q; } };
      return {
        select(){ return q; },
        update(row){ const u = { eq(col, v){ if(col === 'id') rooms[v] = row.state; return u; }, is(){ return u; }, select: async () => ({ data: [{ id: 'x' }], error: null }) }; return u; },
        upsert: async (row) => { rooms[row.id] = row.state; return { error: null }; },
        insert: async () => ({ error: null }),
      };
    };
    window.supabase = { createClient: () => ({ from: () => table(), channel: () => ({ on(){ return this; }, subscribe(){ return this; }, send: async()=>'ok', track: async()=>{}, presenceState: ()=>({}) }), removeChannel(){} }) };
    window.localStorage.setItem('soullink_lang', 'de');
    window.localStorage.setItem('soullink_room', 'ROOMAA');
    window.localStorage.setItem('soullinkWho_ROOMAA', 'p1');
    window.localStorage.setItem('soullinkIdpAsked_ROOMAA', '1');
  }
});
const { window } = dom;
const doc = window.document;
const EXPOSE = '\n;window.__G = function(expr){ return eval(expr); };';
for (const s of [...doc.querySelectorAll('script:not([src])')]) { try { window.eval(s.textContent + EXPOSE); } catch (e) { errors.push('script eval: ' + (e.stack || e)); } }
const G = e => window.__G(e);
const J = e => JSON.parse(G('JSON.stringify(' + e + ')'));

try {
  // ---------- 1) Daten: jede Edition, jeder Arenakampf ----------
  const games = J('GAME_ORDER');
  ok(games.length === 18, '18 Editionen', games.length);
  // Alola: ein Z-Kristall je Prüfung/Großprüfung der Kampfliste.
  // S/M 11: Elima, Hala, Tracy, Kiawe, Maho, Mayla, Chrys, Lola, Yasu, Hapu'u (Terrium Z), Canyon von Poni (Dracium Z);
  // Matsurikas Prüfung ist in S/M Post-Game und nicht in der Liste (Sylphium Z gibt es dort ohne Kampf).
  // US/UM 12: dieselben plus Matsurikas Prüfung (Dorf des Seevolkes, Sylphium Z).
  const expectCount = { sm: 11, usum: 12 };
  const expectRegion = { rb:'kanto', yellow:'kanto', frlg:'kanto', gs:'johto', crystal:'johto', hgss:'johto', rs:'hoenn', emerald:'hoenn', oras:'hoenn',
    dp:'sinnoh', platinum:'sinnoh', bdsp:'sinnoh', bw:'unova', b2w2:'unova', xy:'kalos', sm:'alola', usum:'alola', swsh:'galar' };
  const allFiles = new Set();
  for (const g of games) {
    const r = J(`(function(){ const fights = GAMES['${g}'].fights; const raw = BDG_RAW['${g}'] || {};
      return { raw, fights: fights.map(f=>({name:f.name, nameEn:f.nameEn})),
        res: fights.map((f,i)=>{ const b = bdgForFight(i, '${g}', fights); return b ? b.file : null; }),
        list: bdgList('${g}', fights, 0).map(x=>x.badge.file) }; })()`);
    const n = expectCount[g] || 8;
    ok(r.list.length === n, g + ': ' + n + ' Orden', r.list.length);
    // Jeder Arenaleiter der Tabelle trifft genau einen Kampf der Standardliste (Position egal: die Index-Schlüssel
    // sind nur Hinweise, Datenkorrekturen dürfen die Reihenfolge ändern)
    for (const key of [...new Set(Object.values(r.raw))]) {
      const file = G(`BDG_LEADERS['${key}'][2]`);
      const hits = r.res.filter(x => x === file).length;
      ok(hits === 1, g + ' ' + key + ' trifft genau einen Kampf', hits);
    }
    // nur Arenen/Prüfungen/Kahuna-Kämpfe bekommen einen Orden
    r.fights.forEach((f, i) => {
      // US/UM: Hapus Großprüfung heißt "Hapu (Exeggutor Island)" (Klasse Island Kahuna, gibt Terrium Z)
      const isGym = /Gym|Trial|Kahuna/.test(f.nameEn || '') || (g === 'usum' && /^Hapu \(/.test(f.nameEn || ''));
      ok(!!r.res[i] === isGym, g + ' #' + i + ' ' + (isGym ? 'Arena mit Orden' : 'kein Orden') + ': ' + f.nameEn, r.res[i]);
    });
    ok(r.list.every(f => f.startsWith(expectRegion[g] + '/')), g + ': Orden aus Region ' + expectRegion[g], r.list);
    r.list.forEach(f => allFiles.add(f));
  }
  ok(G(`(function(){ const f = GAMES.hgss.fights; const i = f.findIndex(x=>/^Rival/.test(x.nameEn)); return i >= 0 && bdgForFight(i, 'hgss', f) === null; })()`), 'Rivale bekommt keinen Orden');
  ok(G(`(function(){ const f = GAMES.rb.fights; const i = f.findIndex(x=>/Elite Four/.test(x.nameEn)); return i >= 0 && bdgForFight(i, 'rb', f) === null; })()`), 'Top Vier bekommt keinen Orden');
  // Fehlende Pflichtkämpfe: Story-/Nebenkämpfe zählen nie als Arena – auch nicht,
  // wenn die Liste umsortiert ist (Namenssuche) oder der Kampf nur einen deutschen bzw. englischen Namen hat
  const MF = { dp: /^(Mars|Zyrus|Jupiter|Saturn)/, platinum: /^(Rivale \(Route 201|Mars|Jupiter|Zyrus|Saturn)/, hgss: /^(Atlas|Lambda)/, bw: /^(N |Bell)/, b2w2: /^G-Cis/,
    xy: /^(Tierno \(|Sannah \(Route 19|Trovato|Professor Platan)/, oras: /^Heiko \(Malvenfroh/, usum: /^Tracy\/Maho/ };
  for (const g of Object.keys(MF)) {
    const res = J(`(function(){ const f = GAMES['${g}'].fights; const re = ${MF[g]}; const rev = f.slice().reverse();
      return f.map((x,i)=>i).filter(i=>re.test(f[i].name)).map(i=>[f[i].name, bdgForFight(i,'${g}',f), bdgForFight(f.length-1-i,'${g}',rev),
        bdgForFight(0,'${g}',[{name:f[i].name}]), bdgForFight(0,'${g}',[{nameEn:f[i].nameEn}])]); })()`);
    ok(res.length > 0 && res.every(r => r[1] === null && r[2] === null && r[3] === null && r[4] === null), g + ': neue Pflichtkämpfe ohne Orden (' + res.length + ')', res.filter(r => r[1] || r[2] || r[3] || r[4]).map(r => r[0]));
  }
  ok(J(`bdgList('platinum', GAMES.platinum.fights, 0).map(x=>x.idx)`).join() === '2,4,6,8,10,13,16,21', 'Platin: Orden-Positionen nach dem Einfügen');
  ok(J(`bdgList('bw', GAMES.bw.fights, 0).map(x=>x.idx)`).join() === '4,7,8,12,14,17,19,21', 'SW: Orden-Positionen nach dem Einfügen');
  // Fehlende Pflichtkämpfe 2: BDG_RAW-Indexhinweise treffen ohne Namenssuche (S2W2 korrigiert: 2 Cheren, 6 Kamilla)
  for (const g of ['dp', 'platinum', 'hgss', 'bw', 'b2w2', 'xy']) {
    const bad = J(`Object.keys(BDG_RAW['${g}']).filter(i=>!bdgLeaderMatches(BDG_RAW['${g}'][i], GAMES['${g}'].fights[i]))`);
    ok(bad.length === 0, g + ': jeder BDG_RAW-Index zeigt auf den Arenakampf', bad);
  }
  ok(G(`(function(){ const f = GAMES.sm.fights; return f.map((x,i)=>i).filter(i=>/Elite/.test(f[i].nameEn)).every(i=>bdgForFight(i,'sm',f)===null); })()`), 'Alola: Hala/Olivia/Acerola als Top Vier ohne Z-Kristall');
  ok(G(`bdgForFight(11, 'emerald', GAMES.emerald.fights).de`) === 'Schauerorden' && G(`bdgForFight(16, 'emerald', GAMES.emerald.fights)`) === null, 'Smaragd: Juan = Schauerorden, Champion Wassili ohne Orden');
  ok(G(`bdgForFight(1, 'frlg', GAMES.frlg.fights).de`) === 'Felsorden' && G(`bdgForFight(1, 'frlg', GAMES.frlg.fights).en`) === 'Boulder Badge', 'Felsorden / Boulder Badge');

  // Robustheit: umgekehrte Reihenfolge -> gleiche Orden per Namenssuche; umbenannter Kampf -> kein Orden
  const rev = J(`(function(){ const f = GAMES.platinum.fights.slice().reverse(); return f.map((x,i)=>{ const b = bdgForFight(i,'platinum',f); return b ? b.file : null; }).filter(Boolean); })()`);
  ok(rev.length === 8 && rev[0] === 'sinnoh/beacon' && rev[7] === 'sinnoh/coal', 'umsortierte Kampfliste: Orden per Name gefunden', rev);
  ok(G(`bdgForFight(1, 'frlg', [{name:'x'},{name:'Eigener Kampf', nameEn:'Custom fight', levels:[5]}])`) === null, 'unbekannter Kampf -> kein Orden');
  ok(G(`bdgForFight(0, 'frlg', [{name:'Rocko (Arena Marmoria City)', nameEn:'Brock (Pewter City Gym)', levels:[14]}]).file`) === 'kanto/boulder', 'nur deutscher/englischer Name reicht (Suche statt Index)');
  ok(G(`bdgForFight(0, null, GAMES.frlg.fights)`) === null, 'ohne Spiel kein Orden');

  // ---------- 2) Dateien: vorhanden, PNG, klein, alle Leader-Dateien benutzt ----------
  const leaderFiles = new Set(J(`Object.keys(BDG_LEADERS).map(k=>BDG_LEADERS[k][2])`));
  let total = 0;
  for (const f of leaderFiles) {
    const p = path.join(ROOT, 'overlay-assets', 'badges', f + '.png');
    const exists = fs.existsSync(p);
    ok(exists, 'Datei vorhanden: ' + f);
    if (!exists) continue;
    const buf = fs.readFileSync(p); total += buf.length;
    ok(buf.slice(1, 4).toString() === 'PNG', 'PNG-Signatur: ' + f);
    ok(buf.length < 8192, 'klein (< 8 KB): ' + f, buf.length);
  }
  ok(total < 200 * 1024, 'alle Orden zusammen < 200 KB', total);
  ok([...allFiles].every(f => leaderFiles.has(f)), 'jede angezeigte Datei stammt aus BDG_LEADERS');
  ok(fs.existsSync(path.join(ROOT, 'overlay-assets', 'badges', 'SOURCES.md')), 'Quellen-Datei liegt bei den Grafiken');

  // ---------- 3) Desktop-App: stage kopiert overlay-assets/ rekursiv, Server liefert die Orden aus ----------
  const stage = fs.readFileSync(path.join(ROOT, 'desktop', 'scripts', 'stage.js'), 'utf8');
  ok(/copyDir\(path\.join\(ROOT, 'overlay-assets'\)/.test(stage) && /isDirectory\(\)\) n \+= copyDir/.test(stage), 'stage.js kopiert overlay-assets/ inkl. Unterordner');
  const { createStaticServer } = createRequire(import.meta.url)(path.join(ROOT, 'desktop', 'lib', 'server.js'));
  const srv = createStaticServer({ root: ROOT });
  const port = await srv.listen(0, '127.0.0.1');
  const get = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p, headers: { host: '127.0.0.1:' + port } }, r => { r.resume(); res(r); }).on('error', rej));
  const r1 = await get('/overlay-assets/badges/kanto/boulder.png');
  ok(r1.statusCode === 200 && r1.headers['content-type'] === 'image/png', 'Desktop-Server liefert Orden aus', r1.statusCode);
  const r2 = await get('/overlay-assets/badges/galar/rock-ice.png');
  ok(r2.statusCode === 200, 'Desktop-Server liefert Galar-Orden aus', r2.statusCode);
  await srv.close();

  // ---------- 4) Anzeige im Tracker ----------
  await sleep(100);
  const bs = doc.getElementById('bootScreen'); if (bs) bs.click();
  for (let i = 0; i < 60 && !G('appReady'); i++) await sleep(50);
  await sleep(150);
  ok(G('appReady') && G('state.game') === 'frlg', 'Raum gebootet (FRLG)');

  const row = () => doc.getElementById('bdgCapRow');
  ok(!!row() && row().parentNode === doc.getElementById('capBar'), 'Orden-Reihe in der Cap-Leiste');
  ok(row() && row().previousElementSibling && row().previousElementSibling.id === 'capBarTeams', 'Reihe direkt unter den Cap-Chips');
  ok(row().querySelectorAll('.bdg-slot img').length === 8, '8 Orden in der Cap-Reihe', row().querySelectorAll('.bdg-slot img').length);
  ok(row().querySelectorAll('.bdg-slot.bdg-earned').length === 2, 'Cap-Index 4: Felsorden + Quellorden erhalten', row().querySelectorAll('.bdg-slot.bdg-earned').length);
  ok(/ORDEN/.test(row().textContent) && /2\/8/.test(row().textContent), 'Label "ORDEN 2/8"', row().textContent);
  const first = row().querySelector('.bdg-slot');
  ok(/Felsorden/.test(first.title) && /Rocko/.test(first.title) && /erhalten/.test(first.title), 'Tooltip: Ordenname, Arenaleiter, Status', first.title);
  ok(first.querySelector('img').getAttribute('src') === 'overlay-assets/badges/kanto/boulder.png', 'relativer Bildpfad (funktioniert im Web und in der App)');
  ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(row().innerHTML), 'keine Emojis');

  // Cap-Buttons: nur renderCapBar, trotzdem aktualisiert (cap-Event)
  doc.getElementById('capBarNext').click(); await sleep(20);
  ok(G('state.levelCapIndex') === 5 && row().querySelectorAll('.bdg-slot.bdg-earned').length === 2, 'Cap 5 (Major Bob aktuell): weiter 2 Orden');
  doc.getElementById('capBarNext').click(); await sleep(20);
  ok(row().querySelectorAll('.bdg-slot.bdg-earned').length === 3, 'nach Major Bob: 3 Orden (Donnerorden)', row().querySelectorAll('.bdg-slot.bdg-earned').length);
  doc.getElementById('capBarPrev').click(); await sleep(20);
  ok(row().querySelectorAll('.bdg-slot.bdg-earned').length === 2, 'zurück: wieder 2 Orden');

  // Kampf-Editor (renderCaps): "anspringen", Kampf löschen/hinzufügen rufen nur renderCaps + renderCapBar (kein cap-Event)
  // Die Knöpfe werden bei jedem renderCaps neu gebaut -> je Schritt frisch aus #fightsListWrap holen
  const capRows = () => { G('renderCaps()'); return [...doc.querySelectorAll('#fightsListWrap .cheat-row')]; };
  const nF = G('state.fights.length');
  let rows = capRows();
  ok(rows.length === nF, 'Kampf-Editor: eine Zeile je Kampf', rows.length);
  rows[nF - 1].querySelector('button.btn').click(); await sleep(20);
  ok(G('state.levelCapIndex') === nF - 1 && row().querySelectorAll('.bdg-slot.bdg-earned').length === 8 && /8\/8/.test(row().textContent),
    '"anspringen" (letzter Kampf): Orden-Reihe sofort 8/8', row().textContent);
  capRows()[0].querySelector('button.btn').click(); await sleep(20);
  ok(G('state.levelCapIndex') === 0 && row().querySelectorAll('.bdg-slot.bdg-earned').length === 0 && /0\/8/.test(row().textContent), '"anspringen" (erster Kampf): 0/8', row().textContent);
  capRows()[4].querySelector('button.btn').click(); await sleep(20);
  ok(row().querySelectorAll('.bdg-slot.bdg-earned').length === 2, '"anspringen" (Cap 4): 2 Orden');
  // Rocko-Kampf (Index 1) über den Löschen-Knopf des Editors entfernen
  capRows()[1].querySelector('.del-btn').click(); await sleep(20);
  ok(G('state.fights.length') === nF - 1 && row().querySelectorAll('.bdg-slot').length === 7 && !/Felsorden/.test(row().innerHTML), 'Kampf gelöscht: Felsorden verschwindet ohne renderAll', row().querySelectorAll('.bdg-slot').length);
  doc.getElementById('capAddBtn').click(); await sleep(20);
  ok(G('state.fights.length') === nF && row().querySelectorAll('.bdg-slot').length === 7, 'Kampf hinzugefügt: Reihe neu gezeichnet');
  G("state.fights = JSON.parse(JSON.stringify(GAMES.frlg.fights)); state.levelCapIndex = 4; renderAll()"); await sleep(20);
  ok(row().querySelectorAll('.bdg-slot.bdg-earned').length === 2, 'Standardliste wiederhergestellt');

  // Cockpit (Paket A): Orden-Karte zeigt die Orden der Region; Kämpfe ohne Orden stehen unter „Danach“
  G('ncRenderCockpit(true)');
  const nc = doc.querySelectorAll('#ncBadgesBody .nc-badge');
  const fightsN = G('state.fights.length');
  ok(nc.length === 8, 'Cockpit: ein Feld pro Orden der Region', nc.length);
  ok(doc.querySelectorAll('#ncBadgesBody .nc-badge.bdg-nc img.bdg-img').length === 8, 'Cockpit: 8 Arenen mit Orden-Bild');
  ok(fightsN > 8 && doc.querySelectorAll('#ncBadgesBody .nc-fight').length === 3, 'Cockpit: die nächsten drei Kämpfe (auch Rivalen/Top Vier) unter Danach');
  const ncBrock = doc.querySelector('#ncBadgesBody .nc-badge[data-idx="1"]');
  ok(ncBrock.classList.contains('done') && ncBrock.classList.contains('bdg-nc') && /Felsorden/.test(ncBrock.title), 'Cockpit: Rocko erledigt, Titel mit Felsorden', ncBrock.title);

  // Overlay-Orden: echte Orden statt 8 Punkte
  const ovl = G('ovlBadgesHtml()');
  ok((ovl.match(/<img /g) || []).length === 8 && (ovl.match(/bdg-earned/g) || []).length === 2 && /kanto\/earth\.png/.test(ovl), 'Overlay: 8 Orden-Bilder, 2 erhalten', ovl.slice(0, 200));

  // Sprachwechsel
  G("applyLanguage('en')"); await sleep(20);
  ok(/BADGES/.test(row().textContent) && /Boulder Badge/.test(row().querySelector('.bdg-slot').title), 'Englisch: BADGES / Boulder Badge', row().querySelector('.bdg-slot').title);
  G("applyLanguage('de')"); await sleep(20);

  // Alola: Z-Kristalle; Galar: versionsexklusive Arenen; Spiel ohne Daten: Reihe verschwindet
  // Cap 6 = nach Elimas Prüfung (#3) und Hala (#5)
  G("state.game = 'sm'; state.fights = JSON.parse(JSON.stringify(GAMES.sm.fights)); state.levelCapIndex = 6; renderAll()"); await sleep(20);
  ok(/Z-KRISTALLE/.test(row().textContent) && /2\/11/.test(row().textContent) && row().querySelectorAll('.bdg-slot').length === 11 && row().querySelectorAll('.bdg-earned').length === 2, 'Alola: 11 Z-Kristalle, 2 erhalten', row().textContent);
  ok(/Normium Z/.test(row().querySelector('.bdg-slot').title) && /Elimas Prüfung/.test(row().querySelector('.bdg-slot').title), 'Alola: erster Kristall = Normium Z aus Elimas Prüfung', row().querySelector('.bdg-slot').title);
  const alolaSm = J(`bdgList('sm', GAMES.sm.fights, 0).map(x=>x.badge.de)`);
  ok(alolaSm.slice(-2).join() === 'Terrium Z,Dracium Z' && alolaSm.indexOf('Sylphium Z') < 0, 'S/M: Hapu\'u -> Terrium Z, Canyon von Poni -> Dracium Z, kein Sylphium Z', alolaSm);
  const alolaUsum = J(`bdgList('usum', GAMES.usum.fights, 0).map(x=>x.badge.de)`);
  ok(alolaUsum.slice(-3).join() === 'Dracium Z,Sylphium Z,Terrium Z', 'US/UM: Canyon -> Dracium Z, Matsurika -> Sylphium Z, Hapu\'u -> Terrium Z', alolaUsum);
  // nur deutsche Namen (eigene Liste): neue offizielle Namen werden erkannt
  const deOnly = J(`(function(){ const f = GAMES.usum.fights.map(x=>({name:x.name})); return bdgList('usum', f, 0).length; })()`);
  ok(deOnly === 12, 'US/UM nur deutsche Namen: 12 Z-Kristalle', deOnly);
  const deOnlyXy = J(`(function(){ const f = GAMES.xy.fights.map(x=>({name:x.name})); return bdgList('xy', f, 0).length; })()`);
  ok(deOnlyXy === 8, 'X/Y nur deutsche Namen (Lino, Connie, Amaro, Galantho): 8 Orden', deOnlyXy);
  const deOnlySwsh = J(`(function(){ const f = GAMES.swsh.fights.map(x=>({name:x.name})); return bdgList('swsh', f, 0).length; })()`);
  ok(deOnlySwsh === 8, 'S/S nur deutsche Namen (Yarro, Kate, Saida/Nio, Papella, Mac/Mel, Nezz, Roy): 8 Orden', deOnlySwsh);
  ok(row().querySelector('img').classList.contains('bdg-pixel'), 'Z-Kristall pixelig skaliert');
  G("state.game = 'swsh'; state.fights = JSON.parse(JSON.stringify(GAMES.swsh.fights)); state.levelCapIndex = 0; renderAll()"); await sleep(20);
  const galar = [...row().querySelectorAll('.bdg-slot')].map(s => s.title);
  ok(galar.length === 8 && /Kampf-Orden \/ Geister-Orden/.test(galar[3]) && /Gesteins-Orden \/ Eis-Orden/.test(galar[5]), 'Galar: 8 Orden, versionsexklusive Arenen doppelt benannt', galar);
  G("state.fights = [{name:'Eigener Kampf', nameEn:'Custom', levels:[10]}]; state.levelCapIndex = 0; renderAll()"); await sleep(20);
  ok(!row(), 'keine erkennbare Arena -> keine Orden-Reihe');
  ok(G('ovlBadgesHtml()').indexOf('<img') < 0 && (G('ovlBadgesHtml()').match(/ovl-fs-badge/g) || []).length === 8, 'Overlay fällt auf die 8 generischen Punkte zurück');

  const errs = errors.filter(e => !/Not implemented|scrollIntoView|Could not load img/.test(e));
  ok(errs.length === 0, 'keine JS-Fehler', errs.slice(0, 3));
} catch (e) {
  failed++; console.log('  FAIL: Ausnahme ' + (e.stack || e));
}
console.log(`badges: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
