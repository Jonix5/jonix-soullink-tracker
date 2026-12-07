// Test DS-Diagnose: lua/soullink-ds-diagnose.lua (im nachgebauten BizHawk, nur lesend) + tools/ds-analyze-log.mjs.
// Aufruf: node tools/tests/ds-diagnose.mjs [soullink-tracker.html]
//   Teil 1 (immer): statische Prüfung des Scripts (keine Schreib-/Sende-Funktionen), Desktop-App-Einbindung,
//                   Analyse-Skript mit synthetischen Logs (Gen 5 S2 DE über Zeiger, zwei Logs
//                   zusammengeführt, fremdes Spiel, kaputte Zeilen, Störwerte).
//   Teil 2 (nur mit lua5.4): Diagnose-Script im Fake-BizHawk (tools/tests/ds-bridge/fake-bizhawk-diagnose.lua):
//                   Schwarz DE (versteckte Adressen EN − 0xC4 + Störwerte), Platin DE Doppelkampf, Platin JP;
//                   Log-Inhalt, Lua-Zusammenfassung und Patch-Vorschlag der Analyse.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
setTimeout(() => { console.log('TIMEOUT: ds-diagnose test did not finish in 170s'); process.exit(2); }, 170000);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..', '..');
const A = await import(pathToFileURL(path.join(repo, 'tools', 'ds-analyze-log.mjs')).href);

let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 600) : '')); } }
const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8');

// ---------------------------------------------------------------------------------------------
console.log('[1] Diagnose-Script: nur lesen, nichts senden');
const lua = read('lua/soullink-ds-diagnose.lua');
const code = lua.split('\n').filter((l) => !/^\s*--/.test(l)).map((l) => l.replace(/--.*$/, '')).join('\n');
check('keine Schreibfunktionen (memory.write*, writebyte, mainmemory)', !/memory\.write|writebyte|mainmemory|\.write_u|write_bytes/.test(code));
check('kein Senden (comm., httpPost, ds_transport, Warteschlange)', !/\bcomm\.|httpPost|ds_transport|soullink-ds-queue|soullink-ds-alive/.test(code));
check('genau eine Datei wird geöffnet (die Log-Datei)', (code.match(/io\.open/g) || []).length === 1 && /io\.open, LOG_FILE, "w"/.test(code));
check('liest über Domain "Main RAM" (read_u8/u16/u32/read_bytes_as_array)', /"Main RAM"/.test(code) && /read_bytes_as_array/.test(code));
check('Overlay mit gui.text, Knöpfe mit forms, Ziffernblock, event.onexit', /gui\.text/.test(code) && /forms\.button/.test(code) && /NumberPad1/.test(code) && /event\.onexit/.test(code));
check('Kandidaten: bekannte Verschiebungen −0xC0/−0xC4/−0xA0 benannt, Fenster −0x140…+0x40', /\[-0xC0\]/.test(code) && /\[-0xC4\]/.test(code) && /\[-0xA0\]/.test(code) && /DELTA_MIN, DELTA_MAX = -0x140, 0x40/.test(code));
check('.gitignore: Diagnose-Logs nicht einchecken', /lua\/soullink-ds-diagnose-\*\.txt/.test(read('.gitignore')));

console.log('[2] Desktop-App: Tray/Einstellungen "DS-Diagnose-Skript zeigen", stage');
const main = read('desktop/main.js'), preload = read('desktop/preload.js'), texts = read('desktop/lib/texts.js'), stage = read('desktop/scripts/stage.js');
const selftest = read('desktop/lib/selftest.js'), html = read('soullink-tracker.html');
check('main.js: DS_DIAG_NAME, showItem("lua-ds-diag"), Tray-Eintrag, hasDsDiag, IPC dsDiagPath',
  /DS_DIAG_NAME = 'soullink-ds-diagnose\.lua'/.test(main) && /which === 'lua-ds-diag'/.test(main) && /trayShowLuaDsDiag/.test(main)
  && /hasDsDiag:/.test(main) && /desktop:dsDiagPath/.test(main));
check('preload.js: "lua-ds-diag" erlaubt, dsDiagPath', /which === 'lua-ds-diag'/.test(preload) && /dsDiagPath/.test(preload));
check('texts.js: Tray-Text DE + EN', (texts.match(/trayShowLuaDsDiag:/g) || []).length === 2);
check('stage.js: nimmt soullink-ds-diagnose.lua mit (und prüft es)', /soullink-ds-diagnose\.lua/.test(stage) && /copyDir\(path\.join\(ROOT, 'lua'\)/.test(stage));
check('selftest.js: Diagnose-Skript im DS-Ordner', /dsDiagPath/.test(selftest));
check('Tracker: Knopf jdShowLuaDsDiag + i18n DE/EN', /id="jdShowLuaDsDiag"/.test(html) && (html.match(/jdShowLuaDsDiag:"/g) || []).length === 2 && /showItem\('lua-ds-diag'\)/.test(html));
// stage wirklich ausführen (in einen Temp-Ordner geht nicht – stage.js schreibt nach desktop/app-web, das ist gitignored)
const st = spawnSync(process.execPath, [path.join(repo, 'desktop', 'scripts', 'stage.js')], { encoding: 'utf8' });
check('stage.js läuft, app-web/lua enthält das Diagnose-Skript, keine Warnung', st.status === 0 && fs.existsSync(path.join(repo, 'desktop', 'app-web', 'lua', 'soullink-ds-diagnose.lua')) && !/DS-Lua-Dateien fehlen/.test(st.stdout + st.stderr), (st.stdout + st.stderr).slice(-300));


// ---------------------------------------------------------------------------------------------
console.log('[4] Analyse mit synthetischen Logs');
// Baut ein Log wie das Lua-Script: Kandidaten, Abschnitte (Knopf), Messpunkte (je 30 Frames, erste 3 = st)
function synth({ code = 'IRED', edition = 'black2', lang = 'de', gen = 5, profile = 'BLACK2_DE', segs, cands, enemy, garbage = false }) {
  const L = [];
  const push = (o) => L.push(JSON.stringify(o));
  push({ k: 'start', script: 'soullink-ds-diagnose', v: '1.0.0' });
  push({ k: 'game', code, supported: true, gen, name: 'Schwarz 2', lang, edition, profile, indicatorMode: true, profileMode: 'fixed' });
  push({ k: 'cands', list: cands });
  if (garbage) L.push('das ist keine JSON-Zeile');
  let f = 0, segN = 0;
  push({ k: 'party', f, count: 2, list: [{ slot: 1, pid: 1, species: 495, level: 5, ok: true }, { slot: 2, pid: 2, species: 501, level: 5, ok: true }] });
  for (const s of segs) {
    segN++;
    push({ k: 'label', f, seg: segN, L: s.L, how: 'knopf' });
    if (enemy && s.L !== 'oberwelt') push({ k: 'enemy', f, list: enemy(segN) });
    for (let i = 0; i < s.n; i++) {
      const vals = {};
      for (const c of cands) { const v = s.v(c, i, segN); if (v !== undefined) vals[c.id] = v; }
      push({ k: 's', f, L: s.L, seg: segN, st: i < 3 || undefined, full: true, c: vals });
      f += 30;
    }
  }
  return L.join('\n') + '\n';
}
const B2 = { bs: 0x021B5138, tidOff: 0x5262E };
const cands = [
  { id: 1, kind: 'win', field: 'enemyTrainerId', w: 2, mode: 'ptr', off: B2.tidOff - 0xC0, delta: -0xC0, named: '−0xC0', expect: 'trainerId' },
  { id: 2, kind: 'win', field: 'battleStatus', w: 2, mode: 'abs', addr: B2.bs - 0xC0, delta: -0xC0, named: '−0xC0', expect: 'battle' },
  { id: 3, kind: 'win', field: 'battleStatus', w: 2, mode: 'abs', addr: B2.bs, delta: 0, named: 'EN', expect: 'battle' },       // Zähler
  { id: 4, kind: 'win', field: 'enemyTrainerId', w: 2, mode: 'ptr', off: B2.tidOff, delta: 0, named: 'EN', expect: 'trainerId' }, // immer 0
  { id: 5, kind: 'pseudo', field: 'otMatch', expect: 'otMatch' },
];
let counter = 0;
const val = (L, trainerIdx) => (c, i, seg) => {
  if (c.id === 1) return L === 'trainer' ? 100 + seg : (L === 'oberwelt' ? 100 + seg - 1 : 0); // Oberwelt: letzter Wert bleibt stehen
  if (c.id === 2) return L === 'oberwelt' ? 0x2800 : 0x2101;
  if (c.id === 3) return (counter++) & 0xFFFF;
  if (c.id === 4) return 0;
  if (c.id === 5) return L === 'oberwelt' ? undefined : (L === 'trainer' ? 0 : 1);
};
const seq = ['oberwelt', 'wild', 'oberwelt', 'trainer', 'oberwelt', 'wild', 'oberwelt', 'trainer', 'oberwelt'];
const enemyFn = (seg) => [{ at: 'enemyParty', addr: 0x02258CD4, ok: false, chk: false }, { at: 'enemyPartyAlt', addr: 0x02258774, ok: true, chk: true, pid: 9000 + seg, species: 504 }];
const text1 = synth({ segs: seq.map((L) => ({ L, n: 20, v: val(L) })), cands, enemy: enemyFn, garbage: true });
const r1 = A.analyze([A.parseLog(text1, 'b2de.txt')]);
const pTid = r1.patches.find((p) => p.key === 'enemyTrainerId');
const pBs = r1.patches.find((p) => p.key === 'battleStatus');
check('S2 DE: enemyTrainerId als Zeiger-Offset (EN −0xC0), Konfidenz hoch', pTid && pTid.ptr === true && pTid.value === B2.tidOff - 0xC0 && pTid.conf === 'hoch' && pTid.table === 'B2W2_BLACK_DE', pTid);
check('S2 DE: battleStatus fest 0x021B5078, 0x2101 im Kampf passt zur Bedeutung', pBs && pBs.value === B2.bs - 0xC0 && pBs.conf === 'hoch', pBs);
check('Zähler (EN +0) und konstante 0 (EN-Offset) werden NICHT vorgeschlagen', !r1.patches.some((p) => p.value === B2.bs || p.value === B2.tidOff));
check('Befund: einheitliche Verschiebung −0xC0', r1.findings.some((f) => f.topic === 'verschiebung' && /-0xC0/.test(f.text)));
check('Befund: DE-Modus kann Wild/Trainer unterscheiden (unsureWild entfällt)', r1.findings.some((f) => f.topic === 'wild-trainer'));
check('Gegner-Widerspruch aufgelöst: enemyPartyAlt (Real96) gültig, enemyParty entfernen', r1.patches.some((p) => p.key === 'enemyParty' && p.value === null) && r1.findings.some((f) => /nur enemyPartyAlt \(Real96\)/.test(f.text)));
check('OT-Regel trennt Wild/Trainer (hoch)', r1.findings.some((f) => f.topic === 'otMatch' && f.conf === 'hoch' && /trennt Wild\/Trainer/.test(f.text)));
check('kaputte Zeile -> Hinweis, keine Ausnahme', r1.warnings.some((w) => /unlesbare Zeile/.test(w)));
check('Abschnitte gezählt (Oberwelt 5, Wild 2, Trainer 2)', r1.segments.oberwelt === 5 && r1.segments.wild === 2 && r1.segments.trainer === 2, r1.segments);
const rep1 = A.formatReport(r1, ['b2de.txt']);
check('Bericht: PATCH-VORSCHLAG mit Tabelle und Konfidenz', /PATCH-VORSCHLAG:/.test(rep1) && /@@ B2W2_BLACK_DE/.test(rep1) && /offsets\.enemyTrainerId = 0x5256E, -- \[DIAG\] Konfidenz hoch/.test(rep1) && /-  enemyParty = …/.test(rep1) && /battleStatus = 0x021B5078/.test(rep1), rep1.slice(-700));

// zwei Logs: nur Wild in A, nur Trainer in B -> zusammen belegt (je 1 Abschnitt -> "mittel")
const segA = ['oberwelt', 'wild', 'oberwelt'], segB = ['oberwelt', 'trainer', 'oberwelt'];
const tA = synth({ segs: segA.map((L) => ({ L, n: 20, v: val(L) })), cands });
const tB = synth({ segs: segB.map((L) => ({ L, n: 20, v: val(L) })), cands });
const r2a = A.analyze([A.parseLog(tA, 'a.txt')]);
check('nur Wildkampf: keine Wild/Trainer-Aussage + Hinweis', !r2a.patches.some((p) => p.key === 'enemyTrainerId') && r2a.warnings.some((w) => /Wild- oder Trainerkampf/.test(w)));
const r2 = A.analyze([A.parseLog(tA, 'a.txt'), A.parseLog(tB, 'b.txt')]);
const p2 = r2.patches.find((p) => p.key === 'enemyTrainerId');
check('zwei Logs zusammengeführt: enemyTrainerId belegt (Konfidenz mittel)', p2 && p2.conf === 'mittel' && p2.value === B2.tidOff - 0xC0, p2);
const tOther = synth({ code: 'IRBO', edition: 'black', lang: 'en', profile: 'BLACK_EN', segs: segB.map((L) => ({ L, n: 20, v: val(L) })), cands });
const r3 = A.analyze([A.parseLog(tA, 'a.txt'), A.parseLog(tOther, 'o.txt')]);
check('fremdes Spiel im zweiten Log -> nicht zusammengeführt + Hinweis', r3.warnings.some((w) => /anderes Spiel \(IRBO\)/.test(w)) && !r3.patches.some((p) => p.key === 'enemyTrainerId'));
check('leeres Log -> kein Spiel, Hinweis', A.analyze([A.parseLog('', 'leer.txt')]).game === null);

// CLI
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-diag-test-'));
fs.writeFileSync(path.join(tmp, 'b2de.txt'), text1);
const cli = spawnSync(process.execPath, [path.join(repo, 'tools', 'ds-analyze-log.mjs'), path.join(tmp, 'b2de.txt')], { encoding: 'utf8' });
check('CLI: Bericht auf Deutsch, Exit 0', cli.status === 0 && /DS-Diagnose – Auswertung/.test(cli.stdout) && /PATCH-VORSCHLAG/.test(cli.stdout), cli.stderr);
const cliJ = spawnSync(process.execPath, [path.join(repo, 'tools', 'ds-analyze-log.mjs'), path.join(tmp, 'b2de.txt'), '--json'], { encoding: 'utf8' });
let js = null; try { js = JSON.parse(cliJ.stdout); } catch (e) {}
check('CLI --json: Patches als JSON', js && Array.isArray(js.patches) && js.patches.length >= 2);
const cliNo = spawnSync(process.execPath, [path.join(repo, 'tools', 'ds-analyze-log.mjs')], { encoding: 'utf8' });
check('CLI ohne Datei -> Aufruf-Hinweis, Exit 2', cliNo.status === 2 && /Aufruf/.test(cliNo.stderr));

// ---------------------------------------------------------------------------------------------
console.log('[5] Diagnose-Script im nachgebauten BizHawk');
const luaBin = ['lua5.4', 'lua54', 'lua'].find((b) => { try { const x = spawnSync(b, ['-v'], { encoding: 'utf8' }); return x.status === 0 && /Lua 5\.4/.test((x.stdout || '') + (x.stderr || '')); } catch (e) { return false; } });
if (!luaBin) {
  console.log('  --   lua5.4 nicht gefunden – Lua-Teil übersprungen');
} else {
  const syn = spawnSync(luaBin, ['-e', 'assert(loadfile(arg[1]))', '-', path.join(repo, 'lua', 'soullink-ds-diagnose.lua')], { encoding: 'utf8' });
  check('Syntax ok: lua/soullink-ds-diagnose.lua', syn.status === 0, syn.stderr);
  const fake = path.join(here, 'ds-bridge', 'fake-bizhawk-diagnose.lua');
  const runScenario = (sc) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soullink-diag-' + sc + '-'));
    const r = spawnSync(luaBin, [fake, sc, dir], { encoding: 'utf8', timeout: 120000 });
    const res = fs.existsSync(path.join(dir, 'fake-result.txt')) ? fs.readFileSync(path.join(dir, 'fake-result.txt'), 'utf8') : '';
    const logText = fs.existsSync(path.join(dir, 'diag-log.txt')) ? fs.readFileSync(path.join(dir, 'diag-log.txt'), 'utf8') : '';
    const recs = logText.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return { bad: l }; } });
    return { r, res, logText, recs, dir };
  };

  // --- Schwarz DE ---
  const g5 = runScenario('gen5de');
  check('Schwarz DE: läuft 4400 Frames ohne Fehler', g5.r.status === 0 && /frames=4400/.test(g5.res), (g5.r.stderr || '') + g5.r.stdout);
  check('KEIN Schreibzugriff auf den Speicher, KEIN comm-Aufruf', /writes=0\n/.test(g5.res) && /comm=0\n/.test(g5.res), g5.res);
  check('keine Dateien außer Log/Konsole im Ordner (keine Warteschlange)', fs.readdirSync(g5.dir).every((f) => ['diag-log.txt', 'fake-console.txt', 'fake-result.txt'].includes(f)), fs.readdirSync(g5.dir));
  check('Log: jede Zeile JSON', g5.recs.length > 100 && g5.recs.every((r) => !r.bad));
  const game = g5.recs.find((r) => r.k === 'game');
  check('Log: Game-Code IRBD, Sprache de, Profil BLACK_DE, Modul gen5', game && game.code === 'IRBD' && game.lang === 'de' && game.profile === 'BLACK_DE' && game.module === 'gen5', game);
  const cl = g5.recs.filter((r) => r.k === 'cands').flatMap((r) => r.list);
  check('Log: Kandidaten für battleStatus/enemyTrainerId/doubleTripleFlag inkl. EN −0xC4', ['battleStatus', 'enemyTrainerId', 'doubleTripleFlag'].every((f) => cl.some((c) => c.field === f && c.delta === -0xC4)), cl.length);
  const raw0 = g5.recs.find((r) => r.k === 'raw' && r.full);
  check('Log: Rohwerte der benutzten Adressen (Indikator, Gegner-Anzahl, Zone …)', raw0 && 'battleIndicator' in raw0.v && 'enemyCount' in raw0.v && 'zoneChild' in raw0.v && 'partyCount' in raw0.v, raw0);
  const party = g5.recs.find((r) => r.k === 'party');
  check('Log: Team entschlüsselt (6 Pokémon, Art/Level, Prüfsumme ok)', party && party.count === 6 && party.list.length === 6 && party.list.every((m) => m.ok && m.chk) && party.list[0].species === 495 && party.list[0].level === 10, party);
  const enemyRec = g5.recs.find((r) => r.k === 'enemy' && r.list.some((m) => m.species === 504 && m.ok));
  check('Log: Gegner entschlüsselt (#504 L3)', enemyRec && enemyRec.list.find((m) => m.species === 504).level === 3);
  const zones = g5.recs.filter((r) => r.k === 'zone');
  check('Log: Zone + Ortsname (Route 1 -> Avenitia)', zones.length >= 2 && zones[0].zone === 317 && zones[0].name === 'Route 1' && zones.some((z) => z.zone === 389 && z.name === 'Avenitia'), zones);
  check('Log: Kampfstatus an/aus', g5.recs.some((r) => r.k === 'battle' && r.on) && g5.recs.some((r) => r.k === 'battle' && !r.on));
  const labels = g5.recs.filter((r) => r.k === 'label');
  check('Log: Situationen per Ziffernblock (taste) und Knöpfen (knopf)', labels.some((l) => l.how === 'taste' && l.L === 'oberwelt') && ['wild', 'trainer', 'doppel'].every((L) => labels.some((l) => l.how === 'knopf' && l.L === L)));
  const scanD = g5.recs.find((r) => r.k === 'scan' && r.L === 'doppel');
  check('Speicher-Scan im Doppelkampf: beide Gegner (#531, #532) gefunden', scanD && [531, 532].every((s) => scanD.hits.some((h) => h.species === s && !h.own)), scanD && scanD.hits);
  const BOXADDR = 0x0221BEEC + 0x1000 + 3 * 136; // Schwarz DE Box 2, Platz 4 (gen5.lua BW_BLACK_DE.box)
  const box = g5.recs.filter((r) => r.k === 'boxhit' && r.ok && r.addr === BOXADDR);
  check('Fang bei vollem Team: automatische Box-Suche findet die PID in der belegten Box-Lage (Box 2, Platz 4)', box.length >= 1 && box[0].inBox && box[0].inBox.box === 2 && box[0].inBox.slot === 4 && g5.recs.some((r) => r.k === 'boxsearch' && /auto/.test(r.reason)), box);
  const sv = g5.recs.filter((r) => r.k === 'probe' && r.what === 'g5save');
  check('Spielstand-Probe (g5save): Box 0x0221BEEC, Pokédex 0x0223D0F4 plausibel', sv.length >= 3 && sv[0].box === 0x0221BEEC && sv[0].dex === 0x0223D0F4 && sv.every((p) => p.dexPlausible) && sv[sv.length - 1].boxUsed >= 1, sv.slice(-1));
  const rawDe = g5.recs.find((r) => r.k === 'raw' && r.full);
  check('Log: Rohwert der benutzten DE-Trainer-ID', rawDe && 'enemyTrainerId' in rawDe.v, rawDe && Object.keys(rawDe.v));
  check('Team-Probe (DE): Team bei EN −0xC0 gefunden', g5.recs.some((r) => r.k === 'probe' && r.what === 'g5party' && r.hits.some((h) => h.delta === -0xC0)));
  const sum = g5.recs.find((r) => r.k === 'summary');
  const top = (f) => sum && sum.fields[f] && sum.fields[f].top[0];
  check('Lua-Zusammenfassung: battleStatus = 0x021D06D4 (EN −0xC4), Kampf an/aus, hoch', top('battleStatus') && top('battleStatus').addr === 0x021D06D4 && top('battleStatus').battleSwitch && top('battleStatus').semantic && top('battleStatus').conf === 'hoch', top('battleStatus'));
  check('Lua-Zusammenfassung: enemyTrainerId = 0x022696FE (belegte DE-Adresse, EN −0xC0), Wild/Trainer, hoch', top('enemyTrainerId') && top('enemyTrainerId').addr === 0x022696FE && top('enemyTrainerId').wildTrainer && top('enemyTrainerId').conf === 'hoch', top('enemyTrainerId'));
  check('Lua-Zusammenfassung: doubleTripleFlag = 0x022A6234 (Einzel/Doppel)', top('doubleTripleFlag') && top('doubleTripleFlag').addr === 0x022A6234 && top('doubleTripleFlag').doubleFlag, top('doubleTripleFlag'));
  check('Lua-Zusammenfassung: benutzter DE-Indikator bestätigt', top('battleIndicator') && top('battleIndicator').kind === 'used' && top('battleIndicator').semantic);
  check('Störwert (Zähler EN −0xC0) nicht in der Zusammenfassung', !Object.values(sum ? sum.fields : {}).some((f) => f.top.some((t) => t.addr === 0x021D0798 - 0xC0)));
  check('Overlay (gui.text): Situation, Team, Zusammenfassung', /Situation: /.test(g5.res) && /Team \(6\)/.test(g5.res) && /ZUSAMMENFASSUNG/.test(g5.res) && /buttons=6/.test(g5.res));
  check('Log endet sauber ("end" nach onexit)', g5.recs[g5.recs.length - 1].k === 'end');
  const ra = A.analyze([A.parseLog(g5.logText, 'gen5de.txt')]);
  const pa = Object.fromEntries(ra.patches.map((p) => [p.key, p]));
  check('Analyse: Patch BW_BLACK_DE battleStatus 0x021D06D4 (hoch), doubleTripleFlag 0x022A6234; KEIN Patch für die belegte enemyTrainerId',
    pa.battleStatus?.value === 0x021D06D4 && pa.battleStatus.conf === 'hoch' && pa.battleStatus.table === 'BW_BLACK_DE'
    && !pa.enemyTrainerId && pa.doubleTripleFlag?.value === 0x022A6234, ra.patches);
  check('Analyse: belegte DE-Trainer-ID bestätigt (wild-trainer)', ra.findings.some((f) => f.topic === 'wild-trainer' && /bestätigt/.test(f.text)), ra.findings.filter((f) => f.topic === 'wild-trainer'));
  check('Analyse: Box-Pokémon in der belegten Box-Lage gefunden (bestätigt)', ra.findings.some((f) => f.topic === 'box' && /Box 2, Platz 4\): bestätigt/.test(f.text)), ra.findings.filter((f) => f.topic === 'box'));
  check('Analyse: Pokédex plausibel + Box-Lage', ra.findings.some((f) => f.topic === 'save' && /Pokédex bei 0x223D0F4/.test(f.text)) && !ra.warnings.some((w) => /Pokédex-Adresse nie plausibel/.test(w)), ra.findings.filter((f) => f.topic === 'save'));
  check('Analyse: Doppelkampf zweiter Gegner = +0xDC (wie gen5.lua), keine Warnung', ra.findings.some((f) => f.topic === 'doppel' && /\+0xDC/.test(f.text)) && !ra.warnings.some((w) => /Doppelkampf/.test(w)));
  check('Analyse: Ortwechsel Route 1 → Avenitia', ra.findings.some((f) => f.topic === 'orte' && /Route 1 \(317\).*Avenitia \(389\)/.test(f.text)));

  // --- Platin DE, Doppelkampf mit Partner ---
  const g4 = runScenario('gen4dbl');
  check('Platin DE: läuft ohne Fehler, keine Schreibzugriffe', g4.r.status === 0 && /frames=3200/.test(g4.res) && /writes=0\n/.test(g4.res), (g4.r.stderr || '') + g4.r.stdout);
  const g4game = g4.recs.find((r) => r.k === 'game');
  check('Log: CPUD, Gen 4, Verschiebung +0x1A0', g4game && g4game.code === 'CPUD' && g4game.gen === 4 && g4game.langOffset === 0x1A0, g4game);
  check('Log: Map 342 = Route 201', g4.recs.some((r) => r.k === 'zone' && r.zone === 342 && r.name === 'Route 201'));
  check('Log: Anker-Probe "belegt DE" ok', g4.recs.some((r) => r.k === 'probe' && r.what === 'g4anchor' && r.name === 'belegt DE' && r.ok));
  const rb = A.analyze([A.parseLog(g4.logText, 'gen4dbl.txt')]);
  check('Log: game.foe2Off = 0xB60, boxFirst = 0xCE90 (aus gen4.lua)', g4game && g4game.foe2Off === 0xB60 && g4game.boxFirst === 0xCE90, g4game);
  check('Log: Gegner-Liste enthält Party ENEMY_2 mit #399 (erster Doppelkampf)', g4.recs.some((r) => r.k === 'enemy' && (r.list || []).some((m) => /ENEMY_2/.test(m.at) && m.species === 399 && m.ok)));
  check('Log: Real96-Spielstand-Zeiger = Anker (anchorR96 = 1), Kampfkopie-PID geloggt', g4.recs.some((r) => r.k === 'raw' && r.v && r.v.anchorR96 === 1) && g4.recs.some((r) => r.k === 'raw' && r.v && r.v.battleCopyPid === 0x01020300));
  check('Log: Box-Probe mit gen4-Box-Lage', g4.recs.some((r) => r.k === 'probe' && r.what === 'g4box' && typeof r.boxData === 'number'));
  check('Log: Box-Suche traf Box 1 Platz 3 der gen4-Box-Lage', g4.recs.some((r) => r.k === 'boxhit' && r.ok && r.box === 1 && r.slot === 3 && r.pid === 0x76767676));
  check('Analyse: zweite Gegner-Party +0xB60 bestätigt (kein Patch nötig)', rb.findings.some((f) => f.topic === 'doppel' && /Slot 1 \+0xB60, gen4.FOE2_OFF\) bestätigt/.test(f.text)) && !rb.patches.some((p) => p.table === 'FOE2_OFF (neu)'), [rb.findings.filter((f) => f.topic === 'doppel'), rb.patches]);
  check('Analyse: Box-Lage aus gen4.lua bestätigt', rb.findings.some((f) => f.topic === 'box' && /Box-Lage aus gen4.lua bestätigt: Gegner #399 .*Box 1 Platz 3/.test(f.text)), rb.findings.filter((f) => f.topic === 'box'));
  check('Analyse: Gegner-Trainer-ID (Platin −0xA5BE) trennt Wild/Trainer', rb.findings.some((f) => f.topic === 'foeTrainerId' && /-0xA5BE\): .*bestätigt/.test(f.text)), rb.findings.filter((f) => /foeTrainer|outcome/.test(f.topic)));
  check('Analyse: belegte Sprach-Verschiebung bestätigt', rb.findings.some((f) => /Belegte Sprach-Verschiebung \+0x1A0 bestätigt/.test(f.text)));

  // --- Platin JP (jetzt belegt: pokebot −0xC00 = Real96-Spielstand-Zeiger JP) ---
  const jp = runScenario('gen4jp');
  const jpgame = jp.recs.find((r) => r.k === 'game');
  check('Platin JP: läuft, Profil direkt mit Verschiebung −0xC00 (kein Messen nötig)', jp.r.status === 0 && jpgame && jpgame.langOffset === -0xC00 && !jp.recs.some((r) => r.k === 'ctxOffset'), jpgame);
  const rj = A.analyze([A.parseLog(jp.logText, 'gen4jp.txt')]);
  check('Analyse: Platin JP – belegte Verschiebung −0xC00 bestätigt, Real96-Probe ebenfalls lesbar, kein Patch', rj.findings.some((f) => /Belegte Sprach-Verschiebung -0xC00 bestätigt/.test(f.text))
    && rj.findings.some((f) => /Spielstand-Zeiger 0x21BFB94/.test(f.text)) && !rj.patches.some((p) => /LANG_OFFSET/.test(p.table)), [rj.findings.filter((f) => f.topic === 'g4anchor'), rj.patches]);

  // --- Platin KO (nicht belegt: nur Real96-Spielstand-Zeiger, kein Kampf-Indikator) ---
  const ko = runScenario('gen4ko');
  check('Platin KO: läuft, Real96-Spielstand-Zeiger KO ergibt lesbares Team (Anzeige ohne Kampf-Indikator)', ko.r.status === 0 && ko.recs.some((r) => r.k === 'ctxOffset' && r.ptr === 0x021C1694 && /Real96/.test(r.name)), ko.recs.filter((r) => r.k === 'text').map((r) => r.t));
  const rk = A.analyze([A.parseLog(ko.logText, 'gen4ko.txt')]);
  const pk = rk.patches.find((p) => p.table === 'R96_SAVE_PTR.platinum');
  check('Analyse: KO-Vorschlag R96_SAVE_PTR.platinum KO = 0x21C1694 (Kampf-Indikator fehlt)', pk && pk.key === 'KO' && pk.value === 0x021C1694 && /Kampf-Indikator/.test(pk.note), rk.patches);
}

console.log((fail ? 'DS-DIAGNOSE TEST FAILED' : 'DS-DIAGNOSE TEST OK') + ': ' + pass + ' ok, ' + fail + ' fehlgeschlagen');
process.exit(fail ? 1 : 0);
