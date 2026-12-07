'use strict';
// "npm run stage": kopiert die Web-Dateien des Trackers nach desktop/app-web/.
// Warum eine Kopie: electron-builder packt nur, was unter desktop/ liegt; so landet genau der
// aktuelle Stand des Repos (HTML, Daten, Overlay-Grafiken, Relais, Lua-Skript) in der App.
const fs = require('node:fs');
const path = require('node:path');

const DESKTOP = path.resolve(__dirname, '..');
const ROOT = path.resolve(DESKTOP, '..');
const OUT = path.join(DESKTOP, 'app-web');

function copyDir(src, dst, skip) {
  let n = 0;
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    if (skip && skip(e)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) n += copyDir(s, d, skip);
    else if (e.isFile()) { fs.copyFileSync(s, d); n++; }
  }
  return n;
}
function copyFile(src, dst, required) {
  if (!fs.existsSync(src)) {
    if (required) { console.error('FEHLT (Pflicht): ' + src); process.exit(1); }
    console.log('  – übersprungen (nicht vorhanden): ' + path.relative(ROOT, src));
    return 0;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return 1;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
let count = 0;
count += copyFile(path.join(ROOT, 'soullink-tracker.html'), path.join(OUT, 'soullink-tracker.html'), true);
count += copyDir(path.join(ROOT, 'data'), path.join(OUT, 'data'));
count += copyDir(path.join(ROOT, 'overlay-assets'), path.join(OUT, 'overlay-assets'));
const relaySrc = path.join(ROOT, 'bridge', 'relay.js');
count += copyFile(relaySrc, path.join(OUT, 'relay.js'), false);
count += copyFile(path.join(ROOT, 'ram-reader-test', 'soullink-frlg-ram-test.lua'), path.join(OUT, 'soullink-frlg-ram-test.lua'), false);
// DS/BizHawk: ganzer Ordner lua/ (soullink-ds.lua, soullink-ds-diagnose.lua, ds_core.lua, ds_transport.lua, gen4.lua,
// gen4_maps.lua, gen5.lua), nur .lua – ohne Laufzeit-Dateien (Log, Warteschlange, Diagnose-Logs *.txt)
count += copyDir(path.join(ROOT, 'lua'), path.join(OUT, 'lua'), e => e.isFile() && !/\.lua$/i.test(e.name));
const DS_REQUIRED = ['soullink-ds.lua', 'soullink-ds-diagnose.lua', 'ds_core.lua', 'ds_transport.lua', 'gen4.lua', 'gen4_maps.lua', 'gen5.lua'];
const dsMissing = DS_REQUIRED.filter(f => !fs.existsSync(path.join(OUT, 'lua', f)));
if (dsMissing.length) console.warn('WARNUNG: DS-Lua-Dateien fehlen in app-web/lua: ' + dsMissing.join(', '));

// relay.js wird einzeln kopiert: relative require('./…') auf weitere Bridge-Dateien würden in der
// App ins Leere laufen – lieber hier laut warnen als später still ohne Bridge dastehen.
if (fs.existsSync(relaySrc)) {
  // Kommentare ignorieren: relay.js zeigt im Kopf ein Anwendungsbeispiel mit require('./relay')
  const src = fs.readFileSync(relaySrc, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const rel = src.match(/require\(\s*['"]\.{1,2}\/[^'"]+['"]\s*\)/g);
  if (rel) console.warn('WARNUNG: relay.js lädt relative Module ' + rel.join(', ') + ' – die werden nicht mit kopiert (scripts/stage.js anpassen).');
}
console.log('stage: ' + count + ' Dateien nach ' + path.relative(DESKTOP, OUT) + '/ kopiert.');
