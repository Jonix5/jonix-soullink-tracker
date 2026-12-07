#!/usr/bin/env node
// Wertet Log-Dateien des BizHawk-Diagnose-Scripts lua/soullink-ds-diagnose.lua aus und schlägt belegte Adressen /
// Offsets für lua/gen4.lua und lua/gen5.lua vor (mit Konfidenz), als Patch-Vorschlag.
//
//   node tools/ds-analyze-log.mjs <log.txt> [weitere Logs desselben Spiels …] [--json]
//
// Mehrere Logs (z. B. ein Lauf mit Wildkampf, einer mit Trainerkampf) werden zusammengeführt, wenn der Game-Code
// gleich ist. Kandidaten werden über (Art, Feld, Adresse/Offset) zugeordnet, nicht über die laufende Nummer.
//
// Auswertung (gleiche Regeln wie die Zusammenfassung im Lua-Script, aber aus den Rohdaten neu gerechnet):
//   * Abschnitt = Zeit zwischen zwei Knopfdrücken (Oberwelt / Wildkampf / Trainerkampf / Doppelkampf).
//     Gewertet ohne die ersten 1,5 s („st“) und ohne die letzten 3 Messpunkte; mindestens 4 Messpunkte.
//   * Hauptwert je Abschnitt = häufigster Wert; nur Abschnitte mit Hauptwert >= 80 % zählen.
//   * Kampf an/aus: Hauptwerte Oberwelt ∩ Kampf = leer.  Wild/Trainer: Hauptwerte Wild ∩ Trainer = leer.
//     Einzel/Doppel: Wild ∩ Doppel = leer.
//   * Bedeutung passt (battleStatus ⊆ {0x2100,0x2101}, enemyTrainerId wild = 0 / Trainer ≠ 0, Flag Doppel = 1 …)
//     und >= 2 Abschnitte je Seite → Konfidenz „hoch“; eins von beiden → „mittel“; sonst „niedrig“.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STABLE_FRACTION = 0.8;
export const MIN_SEG_SAMPLES = 4;
export const TAIL_SAMPLES = 3;
const LABELS = { oberwelt: 'Oberwelt', wild: 'Wildkampf', trainer: 'Trainerkampf', doppel: 'Doppelkampf' };
const hex = (v) => (typeof v === 'number' ? (v < 0 ? '-0x' + (-v).toString(16).toUpperCase() : '0x' + v.toString(16).toUpperCase()) : String(v));
const shex = (v) => (v < 0 ? hex(v) : '+' + hex(v));
const CONF_RANK = { hoch: 3, mittel: 2, niedrig: 1 };

// ------------------------------------------------------------------------------------------------
// Einlesen
export function parseLog(text, name = 'log') {
  const recs = [];
  let bad = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try { recs.push(JSON.parse(t)); } catch (e) { bad++; }
  }
  const log = { name, recs, bad, start: null, game: null, cands: [], samples: [], labels: [], segEnds: [] };
  let state = {};
  for (const r of recs) {
    if (r.k === 'start') log.start = r;
    else if (r.k === 'game') log.game = r;
    else if (r.k === 'cands') log.cands.push(...(r.list || []));
    else if (r.k === 'label') log.labels.push(r);
    else if (r.k === 'segend') log.segEnds.push(r);
    else if (r.k === 's') {
      if (r.full) state = {};
      for (const [id, v] of Object.entries(r.c || {})) { if (v === null) delete state[id]; else state[id] = v; }
      log.samples.push({ f: r.f, L: r.L, seg: r.seg, st: !!r.st, vals: { ...state } });
    }
  }
  return log;
}
const candKey = (c) => [c.kind, c.field, c.mode || '', c.addr ?? '', c.off ?? ''].join(':');

// ------------------------------------------------------------------------------------------------
// Abschnitte + Hauptwerte
export function segmentDominants(log) {
  const bySeg = new Map();
  for (const s of log.samples) {
    if (!bySeg.has(s.seg)) bySeg.set(s.seg, { seg: s.seg, L: s.L, samples: [] });
    bySeg.get(s.seg).samples.push(s);
  }
  const out = []; // {candKey, label, v, frac, n, seg}
  const keyOf = new Map(log.cands.map((c) => [String(c.id), candKey(c)]));
  for (const seg of bySeg.values()) {
    const counted = seg.samples.filter((s) => !s.st).slice(0, -TAIL_SAMPLES);
    if (counted.length < MIN_SEG_SAMPLES) continue;
    const hist = new Map();
    for (const s of counted) {
      for (const [id, v] of Object.entries(s.vals)) {
        if (!hist.has(id)) hist.set(id, new Map());
        const h = hist.get(id);
        h.set(v, (h.get(v) || 0) + 1);
      }
    }
    for (const [id, h] of hist) {
      let best = null, bestN = 0, total = 0;
      for (const [v, n] of h) { total += n; if (n > bestN) { best = v; bestN = n; } }
      if (total < MIN_SEG_SAMPLES) continue;
      out.push({ key: keyOf.get(id) || 'id:' + id, label: seg.L, v: best, frac: bestN / total, n: total, seg: log.name + '#' + seg.seg });
    }
  }
  return out;
}

function setOf(list, label) {
  const s = new Set(); let n = 0, ign = 0;
  for (const d of list) if (d.label === label) { if (d.frac >= STABLE_FRACTION) { n++; s.add(d.v); } else ign++; }
  return { s, n, stable: ign <= n };
}
const disjoint = (a, b) => [...a].every((x) => !b.has(x));
const subset = (a, allowed) => [...a].every((x) => allowed.has(x));

export function classify(cand, list) {
  const ow = setOf(list, 'oberwelt'), wi = setOf(list, 'wild'), tr = setOf(list, 'trainer'), db = setOf(list, 'doppel');
  const battle = new Set([...wi.s, ...tr.s, ...db.s]);
  const r = {
    key: candKey(cand), field: cand.field, kind: cand.kind, mode: cand.mode, addr: cand.addr, off: cand.off, delta: cand.delta,
    named: cand.named, expect: cand.expect,
    sets: { oberwelt: [...ow.s].sort((a, b) => a - b), wild: [...wi.s].sort((a, b) => a - b), trainer: [...tr.s].sort((a, b) => a - b), doppel: [...db.s].sort((a, b) => a - b) },
    n: { oberwelt: ow.n, wild: wi.n, trainer: tr.n, doppel: db.n },
  };
  r.battleSwitch = ow.n > 0 && battle.size > 0 && ow.stable && wi.stable && tr.stable && db.stable && disjoint(ow.s, battle);
  r.wildTrainer = wi.n > 0 && tr.n > 0 && wi.stable && tr.stable && disjoint(wi.s, tr.s);
  r.doubleFlag = db.n > 0 && wi.n > 0 && wi.stable && db.stable && disjoint(wi.s, db.s);
  const e = cand.expect;
  if (e === 'battle') r.semantic = r.battleSwitch && subset(battle, new Set([0x2100, 0x2101]));
  else if (e === 'indicator') r.semantic = r.battleSwitch && subset(battle, new Set([0x41, 0x97, 0xC0]));
  else if (e === 'trainerId') r.semantic = r.wildTrainer && subset(wi.s, new Set([0])) && !tr.s.has(0);
  else if (e === 'double') r.semantic = r.doubleFlag && subset(wi.s, new Set([0])) && subset(db.s, new Set([1]));
  else if (e === 'otMatch') r.semantic = r.wildTrainer && subset(wi.s, new Set([1])) && subset(tr.s, new Set([0]));
  else if (e === 'count') r.semantic = r.battleSwitch;
  r.semantic = !!r.semantic;
  const need = (e === 'trainerId' || e === 'otMatch') ? Math.min(wi.n, tr.n) : e === 'double' ? Math.min(wi.n, db.n) : Math.min(ow.n, wi.n + tr.n + db.n);
  r.need = need;
  if (r.battleSwitch || r.wildTrainer || r.doubleFlag) r.conf = (r.semantic && need >= 2) ? 'hoch' : (r.semantic || need >= 2) ? 'mittel' : 'niedrig';
  return r;
}

function rank(a, b) {
  if (a.semantic !== b.semantic) return a.semantic ? -1 : 1;
  if (CONF_RANK[a.conf] !== CONF_RANK[b.conf]) return CONF_RANK[b.conf] - CONF_RANK[a.conf];
  if (!!a.named !== !!b.named) return a.named ? -1 : 1;
  return Math.abs(a.delta || 0) - Math.abs(b.delta || 0);
}

// ------------------------------------------------------------------------------------------------
// Auswertung
const GEN5_TABLE = {
  // edition -> Lua-Tabelle der DE-Profile (Weiß/Weiß 2 = Schwarz/Schwarz 2 + 0x20, siehe lua/gen5.lua)
  black: { de: 'BW_BLACK_DE', shift: 0 }, white: { de: 'BW_BLACK_DE', shift: 0x20 },
  black2: { de: 'B2W2_BLACK_DE', shift: 0 }, white2: { de: 'B2W2_BLACK_DE', shift: 0x20 },
};

export function analyze(logs) {
  const findings = [];   // {topic, text, conf}
  const patches = [];    // {file, table, key, value, conf, note}
  const warnings = [];
  const game = logs.find((l) => l.game && l.game.supported)?.game || logs[0]?.game || null;
  if (!game) return { game: null, findings, patches, warnings: ['Kein Spiel im Log erkannt (ROM geladen, bevor das Script gestartet wurde?)'], segments: {} };
  for (const l of logs) if (l.game && l.game.code !== game.code) warnings.push(`${l.name}: anderes Spiel (${l.game.code}) als ${game.code} – nicht zusammengeführt`);
  const use = logs.filter((l) => !l.game || l.game.code === game.code);
  for (const l of use) if (l.bad) warnings.push(`${l.name}: ${l.bad} unlesbare Zeile(n) übersprungen`);

  // Kandidaten zusammenführen
  const cands = new Map();
  for (const l of use) for (const c of l.cands) if (!cands.has(candKey(c))) cands.set(candKey(c), c);
  const doms = new Map();
  const segCount = { oberwelt: new Set(), wild: new Set(), trainer: new Set(), doppel: new Set() };
  for (const l of use) for (const d of segmentDominants(l)) {
    if (!doms.has(d.key)) doms.set(d.key, []);
    doms.get(d.key).push(d);
    segCount[d.label]?.add(d.seg);
  }
  const segments = Object.fromEntries(Object.entries(segCount).map(([k, v]) => [k, v.size]));
  if (!segments.wild || !segments.trainer) warnings.push('Für Wild/Trainer fehlt ein gewerteter Wild- oder Trainerkampf (je mindestens 30 s, Knopf drücken).');

  const results = [];
  for (const [key, c] of cands) {
    const list = doms.get(key);
    if (!list) continue;
    const r = classify(c, list);
    if (r.conf) results.push(r);
  }
  const byField = {};
  for (const r of results) (byField[r.field] ||= []).push(r);
  for (const f of Object.keys(byField)) byField[f].sort(rank);

  const lang = game.lang;
  const describeSets = (r) => ['oberwelt', 'wild', 'trainer', 'doppel'].filter((k) => r.n[k]).map((k) => `${LABELS[k]} {${r.sets[k].map(hex).join(',')}}`).join(' | ');

  // --- Gen 5: battleStatus / enemyTrainerId / doubleTripleFlag ---
  if (game.gen === 5) {
    const tbl = GEN5_TABLE[game.edition];
    for (const field of ['battleStatus', 'enemyTrainerId', 'doubleTripleFlag']) {
      const best = (byField[field] || []).filter((r) => r.kind === 'win' && r.semantic)[0];
      const used = (byField[field] || []).find((r) => r.kind === 'used');
      if (used) findings.push({ topic: field, conf: used.conf, text: `${field} (benutzte Adresse des Profils ${game.profile}): ${describeSets(used)} – ${used.semantic ? 'bestätigt' : 'Bedeutung passt NICHT'}` });
      if (!best) { findings.push({ topic: field, conf: 'keine', text: `${field}: keine Kandidaten-Adresse mit passender Bedeutung gefunden` }); continue; }
      const where = best.mode === 'ptr' ? `Zeiger + ${hex(best.off)}` : hex(best.addr);
      const others = (byField[field] || []).filter((r) => r !== best && r.kind === 'win' && r.semantic);
      findings.push({ topic: field, conf: best.conf, text: `${field}: ${where} (EN ${shex(best.delta)}${best.named ? ', ' + best.named : ''}) – ${describeSets(best)}${others.length ? ` (weitere passende: ${others.map((o) => o.mode === 'ptr' ? 'Zeiger+' + hex(o.off) : hex(o.addr)).join(', ')})` : ''}` });
      if (lang === 'en') {
        if (best.delta !== 0) warnings.push(`${field}: Englische ROM, aber die passende Adresse liegt bei EN ${shex(best.delta)} – Profil ${game.profile} prüfen!`);
        continue;
      }
      // benutzte (belegte) Profil-Adresse passt bereits -> kein Patch nötig
      if (used && used.semantic) continue;
      if (best.mode === 'ptr') {
        const ptrs = new Set();
        for (const l of use) for (const r of l.recs) if (r.k === 'raw' && r.v && typeof r.v.pointer === 'number') ptrs.add(r.v.pointer & 0xFFFFFF);
        const abs = ptrs.size === 1 ? 0x02000000 + [...ptrs][0] + best.off : null;
        if (abs != null) findings.push({ topic: field, conf: best.conf, text: `${field}: Zeiger war im Log konstant → feste Adresse ${hex(abs)}` });
        patches.push({ file: 'lua/gen5.lua', table: tbl ? tbl.de : game.profile, key: field, value: best.off, ptr: true, conf: best.conf,
          note: `Zeiger-relativ (Zeiger 0x02000024) – deutsches S2/W2-Profil ist bisher „fixed“: entweder als pointer-Profil mit offsets.${field} = ${hex(best.off)} oder, wenn der Zeiger im Log konstant war, als feste Adresse` });
      } else if (tbl && lang === 'de') {
        patches.push({ file: 'lua/gen5.lua', table: tbl.de, key: field, value: best.addr - tbl.shift, conf: best.conf,
          note: `gemessen an ${game.code} bei ${hex(best.addr)} (EN ${shex(best.delta)})` + (tbl.shift ? `; ${tbl.de} gilt für Schwarz/Schwarz 2, Weiß = +0x20 – mit einer Schwarz-ROM gegenprüfen` : '') });
      } else {
        patches.push({ file: 'lua/gen5.lua', table: `neues Profil ${game.code}`, key: field, value: best.addr, conf: best.conf, note: `Sprache ${lang}: EN ${shex(best.delta)}` });
      }
    }
    // gleiche Verschiebung für mehrere Felder → stärker
    const deltas = ['battleStatus', 'enemyTrainerId', 'doubleTripleFlag'].map((f) => (byField[f] || []).find((r) => r.kind === 'win' && r.semantic)).filter(Boolean).map((r) => r.delta);
    if (deltas.length >= 2 && deltas.every((d) => d === deltas[0])) findings.push({ topic: 'verschiebung', conf: 'hoch', text: `Alle gefundenen Kampf-Adressen liegen um EN ${shex(deltas[0])} verschoben – einheitliche Sprachverschiebung` });
    const tid = (byField.enemyTrainerId || []).find((r) => r.kind === 'win' && r.semantic);
    const tidUsed = (byField.enemyTrainerId || []).find((r) => r.kind === 'used');
    if (tidUsed && game.indicatorMode) findings.push({ topic: 'wild-trainer', conf: tidUsed.conf, text: tidUsed.semantic
      ? `Belegte DE-Trainer-ID des Profils ${game.profile} im Spiel bestätigt (wild = 0) – Wild/Trainer läuft automatisch, Rückfrage nur bei unplausiblen Werten`
      : `Belegte DE-Trainer-ID des Profils ${game.profile} trennt Wild/Trainer im Log NICHT – Profil prüfen (der Tracker fragt dann bei unplausiblen Werten nach)` });
    else if (tid && game.indicatorMode) findings.push({ topic: 'wild-trainer', conf: tid.conf, text: `Mit enemyTrainerId ${hex(tid.addr ?? tid.off)} kann der deutsche Modus Wild und Trainer unterscheiden → „unsureWild“/Rückfrage kann für ${game.code} entfallen (gen5.lua: DE-Pfad wie EN auf enemyTrainerId == 0 prüfen)` });
  }
  // --- beide Generationen: OT-Regel, benutzte Indikatoren ---
  const ot = (byField.otMatch || [])[0];
  if (ot) findings.push({ topic: 'otMatch', conf: ot.conf, text: `Regel „Gegner-OT = Spieler-ID ⇒ wild“: ${describeSets(ot)} – ${ot.semantic ? 'trennt Wild/Trainer' : 'trennt NICHT sauber'}` });
  for (const f of ['battleIndicator', 'enemyCount', 'foeCount']) {
    const u = (byField[f] || []).find((r) => r.kind === 'used');
    if (u) findings.push({ topic: f, conf: u.conf, text: `${f} (benutzt): ${describeSets(u)}${u.semantic ? ' – bestätigt' : ''}` });
  }
  // --- Gen 4: Gegner-Trainer-ID-Kandidaten (u16, wild = 0) und PokeAByte-Kampfausgang, relativ zu Gegner-Slot 1 ---
  if (game.gen === 4) {
    const tids = (byField.foeTrainerId || []).filter((r) => r.kind === 'used');
    for (const r of tids) findings.push({ topic: 'foeTrainerId', conf: r.conf, text: `foeTrainerId (Gegner-Slot 1 ${shex(r.delta)}): ${describeSets(r)} – ${r.semantic ? 'bestätigt (wild = 0, Trainer ≠ 0)' : 'Bedeutung passt NICHT'}` });
    const good = tids.filter((r) => r.semantic);
    if (tids.length > 1 && good.length === 1) patches.push({ file: 'lua/gen4.lua', table: `DIAG.foeTrainerId.${game.layout}`, key: 'richtig', value: good[0].delta, signed: true, conf: good[0].conf,
      note: 'von den widersprüchlichen Kandidaten trennt nur dieser Wild/Trainer' });
    const oc = (byField.outcome || []).find((r) => r.kind === 'used');
    if (oc) findings.push({ topic: 'outcome', conf: oc.conf, text: `outcome (PokeAByte, Gegner-Slot 1 ${shex(oc.delta)}): ${describeSets(oc)} – Werte nach Kampfende im raw-Log mit Fang/Flucht/Sieg vergleichen` });
  }
  if (game.gen === 4) {
    const usedInd = cands.get('used:battleIndicator:::');
    if (usedInd && !(byField.battleIndicator || []).some((r) => r.kind === 'used' && r.semantic) && segments.oberwelt && (segments.wild || segments.trainer || segments.doppel)) {
      warnings.push('Gen 4: Kampf-Indikator hat Oberwelt und Kampf NICHT sauber getrennt – Profil prüfen');
    }
  }

  // --- Gen-4-Anker-Proben (JP) ---
  const probes = use.flatMap((l) => l.recs.filter((r) => r.k === 'probe' && r.what === 'g4anchor'));
  if (probes.length) {
    const byOff = new Map();
    for (const p of probes) {
      // pokebot-Proben: Verschiebung (off); Real96-Proben: Spielstand-Zeiger (ptr) + Abstand zum Anker (adj)
      const key = p.off != null ? 'off:' + p.off : 'ptr:' + p.ptr;
      const e = byOff.get(key) || { off: p.off, ptr: p.ptr, adj: p.adj, name: p.name, n: 0, ok: 0, maps: new Set() };
      e.n++; if (p.ok && p.mapKnown) { e.ok++; if (p.map) e.maps.add(p.map); }
      byOff.set(key, e);
    }
    const list = [...byOff.values()].sort((a, b) => b.ok / b.n - a.ok / a.n || (a.off != null ? -1 : 1));
    const what = (e) => e.off != null ? `Gen-4-Verschiebung ${shex(e.off)}` : `Gen-4-Spielstand-Zeiger ${hex(e.ptr)} (+${hex(e.adj)})`;
    for (const e of list) if (e.ok) findings.push({ topic: 'g4anchor', conf: e.ok === e.n && e.n >= 3 ? 'hoch' : 'mittel', text: `${what(e)} (${e.name}): Team + Karte lesbar in ${e.ok}/${e.n} Proben (${[...e.maps].join(', ')})` });
    const best = list[0];
    const L = lang === 'ko' ? 'KO' : 'JP';
    const conf = best && best.ok === best.n && best.n >= 3 ? 'hoch' : 'mittel';
    if (best && best.ok && best.off == null && game.langOffset == null) {
      patches.push({ file: 'lua/gen4.lua', table: `R96_SAVE_PTR.${game.layout || game.edition}`, key: L, value: best.ptr, conf,
        note: `Anker = [${hex(best.ptr)}] + ${hex(best.adj)} ergab ${best.ok}/${best.n}× ein lesbares Team; für LANG_OFFSET fehlt weiter der Kampf-Indikator (${L}) – Kampf-Kandidaten im Log prüfen` });
    } else if (best && best.ok && game.langOffset == null) {
      const edition = game.edition;
      patches.push({ file: 'lua/gen4.lua', table: `LANG_OFFSET.${edition}`, key: L, value: best.off, signed: true, conf,
        note: `Probe „${best.name}“ ergab ${best.ok}/${best.n}× ein lesbares Team; zusätzlich FOE_PTR (${L}) nötig` });
    } else if (best && game.langOffset != null && best.off !== game.langOffset) {
      warnings.push(`Gen 4: belegte Verschiebung ${shex(game.langOffset)} passt schlechter als ${shex(best.off)} (${best.name})`);
    } else if (best && game.langOffset != null) {
      findings.push({ topic: 'g4anchor', conf: 'hoch', text: `Belegte Sprach-Verschiebung ${shex(game.langOffset)} bestätigt` });
    }
  }

  // --- Gen-5-Team-Proben (andere Sprachen) ---
  const g5p = use.flatMap((l) => l.recs.filter((r) => r.k === 'probe' && r.what === 'g5party'));
  if (g5p.length) {
    const cnt = new Map();
    for (const p of g5p) for (const h of p.hits || []) cnt.set(h.delta, (cnt.get(h.delta) || 0) + 1);
    const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) {
      const ratio = best[1] / g5p.length;
      findings.push({ topic: 'g5party', conf: ratio >= 0.9 && g5p.length >= 3 ? 'hoch' : 'mittel', text: `Team gefunden bei EN-Team-Adresse ${shex(best[0])} (${best[1]}/${g5p.length} Proben)` });
      if (lang !== 'en' && lang !== 'de') patches.push({ file: 'lua/gen5.lua', table: `neues Profil ${game.code}`, key: 'party / partyCount', value: best[0], signed: true, conf: ratio >= 0.9 && g5p.length >= 3 ? 'hoch' : 'mittel', note: 'Verschiebung gegenüber dem englischen Profil (Team-Anzahl 4 Byte davor)' });
    } else findings.push({ topic: 'g5party', conf: 'keine', text: 'Team-Probe: keine Verschiebung −0x200…+0x80 ergab ein lesbares Team' });
  }

  // --- Gegner-Adressen (z. B. B2W2 DE: enemyParty vs. enemyPartyAlt) ---
  const enemyOk = new Map();
  for (const l of use) {
    // je gewertetem Messpunkt in einem Kampf-Abschnitt: welche Gegner-Adresse hält ein gültiges, fremdes Pokémon?
    let partyPids = new Set(), enemy = [];
    for (const r of l.recs) {
      if (r.k === 'party') partyPids = new Set((r.list || []).map((m) => m.pid));
      if (r.k === 'enemy') enemy = r.list || [];
      if (r.k === 's' && r.L && r.L !== 'oberwelt' && !r.st) {
        for (const m of enemy) {
          const e = enemyOk.get(m.at) || { at: m.at, ok: 0, n: 0 };
          e.n++; if (m.ok && !partyPids.has(m.pid)) e.ok++;
          enemyOk.set(m.at, e);
        }
      }
    }
  }
  for (const e of enemyOk.values()) findings.push({ topic: 'enemy', conf: e.ok ? 'mittel' : 'keine', text: `Gegner-Adresse ${e.at}: ${e.ok ? 'gültiges Gegner-Pokémon gelesen' : 'nie gültig'} (${e.ok}/${e.n} Messpunkte im Kampf)` });
  if (game.gen === 5 && enemyOk.has('enemyPartyAlt')) {
    const a = enemyOk.get('enemyParty'), b = enemyOk.get('enemyPartyAlt');
    if (a && b && (a.ok > 0) !== (b.ok > 0)) {
      const good = a.ok > 0 ? 'enemyParty (pokebot)' : 'enemyPartyAlt (Real96)';
      findings.push({ topic: 'enemy', conf: 'mittel', text: `Widerspruch Gegner-Adresse aufgelöst: nur ${good} liefert gültige Gegner` });
      patches.push({ file: 'lua/gen5.lua', table: GEN5_TABLE[game.edition]?.de || game.profile, key: a.ok > 0 ? 'enemyPartyAlt' : 'enemyParty', value: null, conf: 'mittel', note: `entfernen bzw. durch die andere Adresse ersetzen – nur ${good} war gültig` });
    }
  }

  // --- Speicher-Scans: Doppelkampf (zweiter Gegner) ---
  const scanFindings = [];
  for (const l of use) {
    let addrs = {}, raw = {};
    for (const r of l.recs) {
      if (r.k === 'addr') addrs = r.a || {};
      if (r.k === 'raw') { if (r.full) raw = { ...r.v }; else for (const [k, v] of Object.entries(r.v || {})) { if (v === null) delete raw[k]; else raw[k] = v; } }
      if (r.k !== 'scan') continue;
      const foes = (r.hits || []).filter((h) => !h.own);
      const first = game.gen === 4 ? (addrs.foeDataAlt ?? addrs.foeData) : addrs.enemyParty;
      const base = game.gen === 4 ? raw.foePtr : null;
      scanFindings.push({ L: r.L, seg: l.name + '#' + r.seg, foes, first, base, own: (r.hits || []).length - foes.length });
    }
  }
  const dbl = scanFindings.filter((s) => s.L === 'doppel');
  if (dbl.length) {
    const rel = new Map();
    for (const s of dbl) {
      if (s.first == null) continue;
      const seen = new Set();
      for (const h of s.foes) {
        if (h.addr === s.first) continue;
        const d = h.addr - s.first;
        if (seen.has(d)) continue; seen.add(d);
        const e = rel.get(d) || { d, n: 0, baseOff: new Set(), species: [] };
        e.n++; if (s.base) e.baseOff.add(h.addr - s.base); e.species.push(h.species);
        rel.set(d, e);
      }
    }
    const list = [...rel.values()].sort((a, b) => b.n - a.n);
    const best = list[0];
    if (best) {
      const conf = best.n >= 2 && best.n === dbl.length ? 'hoch' : best.n === dbl.length ? 'mittel' : 'niedrig';
      findings.push({ topic: 'doppel', conf, text: `Doppelkampf: zweites Gegner-Pokémon bei erstem Gegner ${shex(best.d)} (in ${best.n}/${dbl.length} Doppelkämpfen; Arten ${best.species.join(', ')})` });
      if (game.gen === 4 && game.foe2Off != null && best.d === game.foe2Off) {
        findings.push({ topic: 'doppel', conf, text: `Belegte Lage der zweiten Gegner-Party (Gegner-Slot 1 ${shex(game.foe2Off)}, gen4.FOE2_OFF) bestätigt` });
      } else if (game.gen === 4) {
        if (game.foe2Off != null) warnings.push(`Gen 4 Doppelkampf: zweiter Gegner liegt bei ${shex(best.d)}, gen4.lua liest Gegner-Slot 1 ${shex(game.foe2Off)}`);
        const bo = best.baseOff.size === 1 ? [...best.baseOff][0] : null;
        patches.push({ file: 'lua/gen4.lua', table: 'FOE2_OFF (neu)', key: game.layout || game.edition, value: bo ?? best.d, conf,
          note: bo != null ? `zweite Gegner-Party = [FOE_PTR] + ${hex(bo)} (= Gegner-Slot 1 ${shex(best.d)}); in readState zusätzlich lesen und als dex2/level2 melden` : `relativ zu Gegner-Slot 1: ${shex(best.d)}` });
      } else if (best.d !== 220) {
        warnings.push(`Gen 5 Doppelkampf: zweiter Gegner liegt bei ${shex(best.d)}, gen5.lua liest enemyParty + 0xDC`);
      }
    } else findings.push({ topic: 'doppel', conf: 'keine', text: 'Doppelkampf: kein zweites Gegner-Pokémon im Speicher-Scan gefunden' });
  }

  // --- Box-Suche (Fang bei vollem Team) ---
  const battleAddrs = new Set();
  for (const s of scanFindings) for (const h of s.foes) battleAddrs.add(h.addr);
  for (const l of use) for (const r of l.recs) if (r.k === 'enemy') for (const m of r.list || []) if (m.addr != null) battleAddrs.add(m.addr);
  const boxHits = new Map();
  for (const l of use) for (const r of l.recs) if (r.k === 'boxhit' && r.ok && !battleAddrs.has(r.addr)) {
    const e = boxHits.get(r.addr) || { addr: r.addr, pid: r.pid, species: r.species, n: 0, inBox: r.inBox };
    e.n++; boxHits.set(r.addr, e);
  }
  const searches = use.flatMap((l) => l.recs.filter((r) => r.k === 'boxdone')).length;
  // Gen 4: Treffer auf einem Platz der Box-Lage aus gen4.lua (boxhit.box/slot) bestätigen gen4.BOX
  const inModuleBox = use.flatMap((l) => l.recs.filter((r) => r.k === 'boxhit' && r.ok && r.box != null));
  for (const r of inModuleBox) findings.push({ topic: 'box', conf: 'hoch', text: `Box-Lage aus gen4.lua bestätigt: Gegner #${r.species} (PID ${hex(r.pid)}) in Box ${r.box} Platz ${r.slot} (${hex(r.addr)})` });
  if (game.gen === 4 && searches && !inModuleBox.length && boxHits.size) warnings.push('Gen 4: Box-Treffer liegt NICHT in der Box-Lage aus gen4.lua (gen4.BOX) – Box-Offset prüfen');
  if (searches) {
    if (boxHits.size) {
      for (const e of boxHits.values()) findings.push({ topic: 'box', conf: e.inBox ? 'hoch' : 'mittel', text: `Fang bei vollem Team: Gegner #${e.species} (PID ${hex(e.pid)}) als Box-Pokémon gefunden bei ${hex(e.addr)} (außerhalb der Kampfdaten)`
        + (e.inBox ? ` – liegt in der belegten Box-Lage von gen5.lua (Box ${e.inBox.box}, Platz ${e.inBox.slot}): bestätigt` : '') });
      if (![...boxHits.values()].some((e) => e.inBox)) findings.push({ topic: 'box', conf: 'mittel', text: game.gen === 5 ? 'Box-Treffer liegt NICHT in der Box-Lage von gen5.lua (box / M.SAVE) – Profil prüfen' : 'Vorschlag: nach einem Wildkampf mit vollem Team die Gegner-PID im Speicher suchen (wie die Box-Suche des Diagnose-Scripts, ~1 s) statt einer festen Box-Adresse; gültige Prüfsumme außerhalb der Kampfdaten = gefangen' });
    } else findings.push({ topic: 'box', conf: 'keine', text: `Box-Suche lief ${searches}×: Gegner-PID nur in Kampfdaten gefunden (nicht gefangen oder Team nicht voll?)` });
  }
  // --- Gen-5-Spielstand-Kopie (Box-Lage, Pokédex) ---
  const g5s = use.flatMap((l) => l.recs.filter((r) => r.k === 'probe' && r.what === 'g5save'));
  if (g5s.length) {
    const last = g5s[g5s.length - 1];
    const dexOk = g5s.filter((p) => p.dexPlausible).length;
    findings.push({ topic: 'save', conf: dexOk === g5s.length && g5s.length >= 3 ? 'hoch' : dexOk ? 'mittel' : 'keine',
      text: `Pokédex bei ${hex(last.dex)}: ${dexOk}/${g5s.length} Proben plausibel (alle Team-Arten als gefangen markiert), zuletzt ${last.dexBits} Arten gefangen` });
    findings.push({ topic: 'save', conf: last.box1Used ? (last.box1Valid === last.box1Used ? 'hoch' : 'niedrig') : 'keine',
      text: `Box-Lage ${hex(last.box)}: ${last.boxUsed} belegte Plätze, Box 1: ${last.box1Valid}/${last.box1Used} mit gültiger Prüfsumme` });
    if (!dexOk) warnings.push('Gen 5: Pokédex-Adresse nie plausibel – Pokédex-Schutz bleibt im Tracker aus (dexCaught prüfen)');
  }

  // --- Orte ---
  const zones = [];
  for (const l of use) for (const r of l.recs) if (r.k === 'zone') zones.push(r);
  const unknown = [...new Set(zones.filter((z) => z.known === false).map((z) => z.zone))];
  if (zones.length) findings.push({ topic: 'orte', conf: 'info', text: 'Ortwechsel: ' + zones.map((z) => `${z.name} (${z.zone})`).join(' → ') });
  if (unknown.length) warnings.push(`Unbekannte Zonen/Maps ohne Ortsnamen: ${unknown.join(', ')} – Namen in der Zonen-/Map-Tabelle ergänzen`);

  // --- Team lesbar? ---
  let partyRecs = 0, partyBad = 0;
  for (const l of use) for (const r of l.recs) if (r.k === 'party') { partyRecs++; if (!(r.list || []).length || (r.list || []).some((m) => !m.ok)) partyBad++; }
  if (partyRecs) findings.push({ topic: 'team', conf: partyBad ? 'niedrig' : 'hoch', text: partyBad ? `Team ${partyBad}/${partyRecs}× nicht vollständig lesbar (Prüfsumme/Anzahl) – Team-Adresse des Profils prüfen` : `Team immer lesbar (${partyRecs} Stände, alle Prüfsummen ok)` });
  for (const l of use) for (const r of l.recs) if (r.k === 'text' && /Fehler/.test(r.t || '')) warnings.push(`${l.name}: ${r.t}`);

  return { game, segments, findings, patches, warnings, fields: Object.fromEntries(Object.entries(byField).map(([k, v]) => [k, v.slice(0, 5)])) };
}

// ------------------------------------------------------------------------------------------------
// Ausgabe
export function formatPatch(patches) {
  if (!patches.length) return '(kein Patch-Vorschlag – nichts Neues belegt)';
  const lines = [];
  const byFile = new Map();
  for (const p of patches) { if (!byFile.has(p.file)) byFile.set(p.file, []); byFile.get(p.file).push(p); }
  for (const [file, list] of byFile) {
    lines.push(`--- ${file}  (Vorschlag aus dem Diagnose-Log, Konfidenz je Zeile)`);
    const byTable = new Map();
    for (const p of list) { if (!byTable.has(p.table)) byTable.set(p.table, []); byTable.get(p.table).push(p); }
    for (const [table, ps] of byTable) {
      lines.push(`@@ ${table}`);
      for (const p of ps) {
        if (p.value == null) { lines.push(`-  ${p.key} = …, -- [DIAG] Konfidenz ${p.conf}: ${p.note}`); continue; }
        const val = (p.signed || p.ptr) ? (p.value < 0 ? '-' + hex(-p.value) : hex(p.value)) : '0x' + p.value.toString(16).toUpperCase().padStart(8, '0');
        lines.push(`+  ${p.ptr ? 'offsets.' : ''}${p.key} = ${val}, -- [DIAG] Konfidenz ${p.conf}: ${p.note}`);
      }
    }
  }
  return lines.join('\n');
}

export function formatReport(res, names) {
  const L = [];
  L.push('DS-Diagnose – Auswertung' + (names ? ' von ' + names.join(', ') : ''));
  if (!res.game) { L.push(...res.warnings.map((w) => '! ' + w)); return L.join('\n'); }
  const g = res.game;
  L.push(`Spiel: ${g.name || '?'} ${g.code} (Sprache ${g.lang}, Gen ${g.gen}), Profil ${g.profile || '?'}${g.unverified ? ' (unbelegt, Probe)' : ''}${g.profileNote ? ' – ' + g.profileNote : ''}`);
  L.push(`Gewertete Abschnitte: Oberwelt ${res.segments.oberwelt || 0}, Wild ${res.segments.wild || 0}, Trainer ${res.segments.trainer || 0}, Doppel ${res.segments.doppel || 0}`);
  L.push('');
  L.push('Befunde:');
  for (const f of res.findings) L.push(`  [${f.conf}] ${f.text}`);
  if (res.warnings.length) { L.push(''); L.push('Hinweise:'); for (const w of res.warnings) L.push('  ! ' + w); }
  L.push('');
  L.push('PATCH-VORSCHLAG:');
  L.push(formatPatch(res.patches));
  return L.join('\n');
}

function main(argv) {
  const files = argv.filter((a) => !a.startsWith('--'));
  if (!files.length) { console.error('Aufruf: node tools/ds-analyze-log.mjs <soullink-ds-diagnose-….txt> [weitere …] [--json]'); return 2; }
  const logs = files.map((f) => parseLog(fs.readFileSync(f, 'utf8'), path.basename(f)));
  const res = analyze(logs);
  if (argv.includes('--json')) console.log(JSON.stringify(res, null, 1));
  else console.log(formatReport(res, files.map((f) => path.basename(f))));
  return res.game ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
