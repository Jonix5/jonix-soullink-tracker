// Kern-Test: 3-Wege-Merge (mergeStates) aus soullink-tracker.html isoliert prüfen.
// Aufruf: node tools/tests/merge.mjs soullink-tracker.html
// Der Test extrahiert die Funktion per Regex und führt sie ohne DOM aus, damit Konfliktfälle
// (beide Spieler speichern gleichzeitig) reproduzierbar bleiben.
import fs from 'node:fs';
const src = fs.readFileSync(process.argv[2] || 'soullink-tracker.html', 'utf8');
const m = src.match(/function mergeStates\(base, local, remote\)\{[\s\S]*?\n\}/);
if (!m) { console.log('FAIL: mergeStates nicht gefunden'); process.exit(1); }
const mergeStates = new Function('EVENT_LOG_MAX', m[0] + '; return mergeStates;')(400);
const C = (o) => JSON.parse(JSON.stringify(o));
const base = { mode:'soullink', players:['A','B'], tryCount:1, levelCapIndex:2, rev:5, links:[
  {id:'l1', route:'Route 1', p1:{dex:16,caught:true,level:''}, p2:{dex:19,caught:true,level:''}},
  {id:'l2', route:'Route 2', p1:{dex:10,caught:false,level:''}, p2:{dex:0,caught:false,level:''}},
  {id:'l3', route:'Route 3', p1:{dex:21,caught:true,level:''}, p2:{dex:23,caught:true,level:''}},
], deadLinks:[], team:['l1',null,null,null,null,null], events:[{id:'e1',ts:'2026-01-01T00:00:00Z',type:'catch'}] };
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL', msg); } };

// 1: lokal gefangen, remote getötet + Cap weiter
{ const local = C(base); local.links[1].p2 = {dex:13,caught:true,level:''}; local.events.push({id:'e2',ts:'2026-01-01T00:01:00Z',type:'catch'});
  const remote = C(base); remote.rev = 6; const dead = remote.links.splice(2,1)[0]; dead.death = {cause:'crit'}; remote.deadLinks.push(dead); remote.levelCapIndex = 3; remote.events.push({id:'e3',ts:'2026-01-01T00:00:30Z',type:'death'});
  const r = mergeStates(C(base), local, remote);
  ok(r.links.find(l => l.id==='l2').p2.dex === 13, 'lokaler Fang bleibt');
  ok(r.deadLinks.length === 1 && r.deadLinks[0].id === 'l3', 'remote Tod bleibt');
  ok(r.links.length === 2, 'l3 nicht doppelt');
  ok(r.levelCapIndex === 3, 'remote Cap gewinnt (lokal unverändert)');
  ok(r.events.map(e => e.id).join(',') === 'e1,e3,e2', 'Events vereinigt + sortiert');
  ok(r.rev === 6, 'rev = remote.rev'); }
// 2: Doppeländerung -> remote; lokal neu -> angehängt; lokal gelöscht -> weg
{ const local = C(base); local.links[0].p1.level = '12'; local.links.push({id:'l9',route:'Neu',p1:{dex:1,caught:false,level:''},p2:{dex:0,caught:false,level:''}}); local.links.splice(1,1);
  const remote = C(base); remote.links[0].p1.level = '15';
  const r = mergeStates(C(base), local, remote);
  ok(r.links.find(l => l.id==='l1').p1.level === '15', 'Doppeländerung: remote gewinnt');
  ok(!!r.links.find(l => l.id==='l9'), 'lokal neuer Link angehängt');
  ok(!r.links.find(l => l.id==='l2'), 'lokal gelöschter Link entfernt');
  ok(r.links.map(l => l.id).join(',') === 'l1,l3,l9', 'Reihenfolge remote + Anhang'); }
// 3: lokal gelöscht, remote geändert -> remote-Version überlebt
{ const local = C(base); local.links.splice(1,1);
  const remote = C(base); remote.links[1].p1.caught = true;
  const r = mergeStates(C(base), local, remote);
  ok(!!r.links.find(l => l.id==='l2'), 'remote-geänderter Link überlebt lokale Löschung'); }
// 4: ohne Basis -> Felder remote, lokale Neuanlagen bleiben
{ const local = C(base); local.players = ['X','B']; local.links.push({id:'l7',route:'R7',p1:{dex:4,caught:false,level:''},p2:{dex:0,caught:false,level:''}});
  const remote = C(base); remote.players = ['A','Y'];
  const r = mergeStates(null, local, remote);
  ok(r.players[0] === 'A' && r.players[1] === 'Y', 'ohne Basis: remote-Felder');
  ok(!!r.links.find(l => l.id==='l7'), 'ohne Basis: lokal neuer Link bleibt'); }
// 5: lokale Feldänderung, remote unverändert -> lokal
{ const local = C(base); local.players = ['Jonix','B']; const remote = C(base); remote.rev = 9;
  const r = mergeStates(C(base), local, remote);
  ok(r.players[0] === 'Jonix', 'lokale Feldänderung bleibt'); ok(r.rev === 9, 'rev remote'); }

console.log(`MERGE TESTS: ${passes} passed, ${fails} failed`);
if (!fails) console.log('MERGE OK');
process.exit(fails ? 1 : 0);
