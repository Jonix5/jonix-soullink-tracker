// UI-Fundament (Phase 0): WCAG-2.1-Kontraste der Design-Token-Paare je Theme.
// Liest die Token-Werte direkt aus dem CSS-Kern von soullink-tracker.html (:root = Kanto Tag, [data-theme="…"] = Themen),
// löst var(--x)-Verweise auf und prüft die Paare unten.
// PFLICHT sind die Themen in STRICT_THEMES (Phase 0: Kanto Nacht + Kanto Tag). Die übrigen Themen werden nur berichtet,
// bis Paket A1 sie überarbeitet und hier einträgt. SOULLINK_CONTRAST_STRICT=all macht alle Themen zur Pflicht.
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/theme-contrast.mjs soullink-tracker.html
import fs from 'node:fs';

const STRICT_THEMES = ['night', 'kanto', 'pocket', 'ember', 'aqua', 'electric']; // seit Paket A1 alle sechs Pflicht
const PAIRS = [ // [Vordergrund, Hintergrund, Mindestkontrast, Zweck]
  ['text', 'surface', 4.5, 'Text'],
  ['text-2', 'surface', 4.5, 'Text Stufe 2'],
  ['text-3', 'surface', 4.5, 'Text Stufe 3'],
  ['text-3', 'surface-2', 4.5, 'Text Stufe 3 auf Hover/Karte'],
  ['text', 'surface-3', 4.5, 'Text auf aktiver Fläche'],
  ['on-brand', 'brand', 4.5, 'Primäraktion'],
  ['on-blue', 'blue', 4.5, 'Sekundäraktion'],
  ['ok', 'ok-bg', 4.5, 'Status ok'],
  ['warn', 'warn-bg', 4.5, 'Status Warnung'],
  ['danger', 'danger-bg', 4.5, 'Status Gefahr'],
  ['on-ok', 'ok', 4.5, 'Fläche ok'],
  ['on-warn', 'warn', 4.5, 'Fläche Warnung'],
  ['on-danger', 'danger', 4.5, 'Fläche Gefahr'],
  ['line-strong', 'surface', 3, 'Rahmen Bedienelement'],
  ['line-strong', 'surface-2', 3, 'Rahmen Bedienelement auf Karte'],
  ['focus', 'surface', 3, 'Fokusring'],
];
const REQUIRED = ['bg', 'surface', 'surface-2', 'surface-3', 'surface-hi', 'line', 'line-strong', 'text', 'text-2', 'text-3', 'brand', 'on-brand',
  'blue', 'on-blue', 'ok', 'ok-bg', 'on-ok', 'warn', 'warn-bg', 'on-warn', 'danger', 'danger-bg', 'on-danger', 'shiny', 'p1', 'p2', 'focus'];

const file = process.argv[2] || 'soullink-tracker.html';
const html = fs.readFileSync(file, 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
let failed = 0, passed = 0, warned = 0;
function ok(cond, label, extra) { if (cond) { passed++; console.log('  ok   ' + label); } else { failed++; console.log('  FAIL ' + label + (extra !== undefined ? ' -> ' + extra : '')); } }

function decls(body) { const o = {}; for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) o[m[1]] = m[2].trim(); return o; }
const rootM = css.match(/(?:^|\n):root\{([\s\S]*?)\n\}/);
ok(!!rootM, ':root-Block mit Tokens gefunden');
const root = decls(rootM ? rootM[1] : '');
const themes = { kanto: {} };
for (const m of css.matchAll(/\[data-theme="([a-z-]+)"\]\{([\s\S]*?)\n\}/g)) themes[m[1]] = Object.assign(themes[m[1]] || {}, decls(m[2]));
// THEMES aus dem JS: jedes Theme braucht einen CSS-Block (kanto = :root)
const jsThemes = [...(html.match(/const THEMES = \[([\s\S]*?)\];/) || ['', ''])[1].matchAll(/id:'([a-z-]+)'/g)].map(m => m[1]);
ok(jsThemes[0] === 'night' && jsThemes.includes('kanto') && !jsThemes.includes('twilight'), 'THEMES: night zuerst, kanto vorhanden, twilight entfallen', jsThemes.join(','));
for (const id of jsThemes) ok(id in themes, 'CSS-Block für Theme ' + id);

function resolve(vars, name, seen = new Set()) {
  let v = vars[name];
  if (v == null) return null;
  for (let i = 0; i < 10 && /var\(--/.test(v); i++) {
    v = v.replace(/var\(--([a-z0-9-]+)(?:\s*,\s*([^)]+))?\)/g, (_, n, fb) => { if (seen.has(n)) return 'ZYKLUS'; seen.add(n); return resolve(vars, n, seen) ?? (fb || 'FEHLT'); });
  }
  return v;
}
function hex(c) {
  c = String(c).trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3})$/); if (m) return m[1].split('').map(x => parseInt(x + x, 16));
  m = c.match(/^#([0-9a-f]{6})$/); if (m) return [0, 2, 4].map(i => parseInt(m[1].substr(i, 2), 16));
  return null;
}
function lum(rgb) { const [r, g, b] = rgb.map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

const strictAll = process.env.SOULLINK_CONTRAST_STRICT === 'all';
for (const id of Object.keys(themes)) {
  const vars = Object.assign({}, root, themes[id]);
  const strict = strictAll || STRICT_THEMES.includes(id);
  console.log('[' + id + ']' + (strict ? ' (Pflicht)' : ' (nur Bericht, Paket A1)'));
  const missing = REQUIRED.filter(n => !hex(resolve(vars, n) || ''));
  if (strict) ok(!missing.length, 'alle Tokens als Hex-Farbe definiert', missing.join(','));
  else if (missing.length) { warned++; console.log('  WARN fehlende/ungültige Tokens: ' + missing.join(',')); }
  const rows = [];
  for (const [fg, bg, min, why] of PAIRS) {
    const a = hex(resolve(vars, fg) || ''), b = hex(resolve(vars, bg) || '');
    if (!a || !b) { if (strict) ok(false, fg + ' / ' + bg, 'nicht auflösbar'); continue; }
    const r = ratio(a, b);
    const label = (fg + ' / ' + bg).padEnd(24) + ' ' + r.toFixed(2).padStart(5) + ' (≥ ' + min + ', ' + why + ')';
    if (strict) ok(r >= min - 1e-9, label);
    else if (r < min) { warned++; rows.push('  WARN ' + label); }
  }
  rows.forEach(r => console.log(r));
}
// Alias-Pflicht: bestehende Ansichten lesen die alten Namen – sie müssen im :root existieren.
const LEGACY = ['panel', 'panel-2', 'card-bg', 'border-dark', 'border-blue', 'text-dim', 'accent', 'accent-dim', 'danger-dim', 'lock', 'yellow', 'mono', 'pixel', 'bg-glow-1', 'bg-glow-2'];
ok(LEGACY.every(n => n in root), 'alte Variablen bleiben als Aliase im :root', LEGACY.filter(n => !(n in root)).join(','));
console.log('\n' + (failed ? 'FEHLER' : 'OK') + ': ' + passed + ' ok, ' + failed + ' fehlgeschlagen, ' + warned + ' Warnung(en) in Nicht-Pflicht-Themen');
process.exit(failed ? 1 : 0);
