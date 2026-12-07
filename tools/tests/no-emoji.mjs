// UI-Fundament (Phase 0): Emoji-/Symbol-Wächter für soullink-tracker.html.
// Sucht Emojis und emoji-artige Unicode-Symbole (★ ☠ ✓ ✕ ▶ ▾ → ⇄ « » ™ 📋 🏠 …) in allem, was sichtbar werden kann:
// HTML-Text und -Attribute, CSS (content:'…'), JS-Strings und Template-Literale – jeweils auch als Escape
// (★, \u{1F480}, CSS \25B6, &#9733; &rarr; …). Kommentare und Regex-Literale zählen NICHT.
// Erlaubt sind ♂ und ♀ (Pokémon-Namen wie "Nidoran♀" sind Daten; die Anzeige macht monNameHtml()).
// Ersatz ist pxIcon(name, {size}).
//
// Modus: BERICHT mit Obergrenze. MAX_ALLOWED ist der Stand beim Anlegen (Phase 0). Die Pakete A/B/Overlay
// senken die Zahl schrittweise und setzen MAX_ALLOWED danach auf den neuen, niedrigeren Stand (nie erhöhen!).
// Ziel nach Paket B: 0. SOULLINK_NO_EMOJI_STRICT=1 verlangt schon jetzt 0 Treffer.
//
// Aufruf: SOULLINK_HARNESS=$PWD/tools node tools/tests/no-emoji.mjs soullink-tracker.html [--list]
import fs from 'node:fs';

const MAX_ALLOWED = 0; // Ziel erreicht (Design-Umbau abgeschlossen): keine Emojis/Symbol-Zeichen mehr. Nicht erhöhen.

const file = process.argv[2] || 'soullink-tracker.html';
const LIST = process.argv.includes('--list') || process.env.SOULLINK_NO_EMOJI_LIST === '1';
const STRICT = process.env.SOULLINK_NO_EMOJI_STRICT === '1';
const src = fs.readFileSync(file, 'utf8');

// Verbotene Bereiche: Pfeile, Technik-Symbole, Formen/Verschiedenes/Dingbats (■…➿, darin ☀…⛿),
// Pfeile/Symbole B (⬀…⯿), Emoji-Blöcke, dazu « » ™ und das Emoji-Variantenzeichen U+FE0F.
const BAD = /[←-⇿⌀-⏿■-➿⬀-⯿\u{1F000}-\u{1FAFF}«»™️]/u;
const ALLOWED = new Set(['♀', '♂']);
const NAMED = { rarr: 0x2192, larr: 0x2190, uarr: 0x2191, darr: 0x2193, harr: 0x2194, rArr: 0x21D2, lArr: 0x21D0, hArr: 0x21D4,
  raquo: 0xBB, laquo: 0xAB, trade: 0x2122, hearts: 0x2665, spades: 0x2660, clubs: 0x2663, diams: 0x2666, check: 0x2713,
  cross: 0x2717, star: 0x2606, starf: 0x2605, squ: 0x25A1, square: 0x25A1, blacksquare: 0x25AA, female: 0x2640, male: 0x2642 };

// Zeilennummer → Bereich: nächste vorausgehende Slot-Markierung derselben Art (JS/CSS/HTML), sonst "Kern".
// HTML-Slots (TAB/PANEL/SETTINGS/MODAL) sind nur ungefähr zuzuordnen – Kern-HTML nach einem Slot erscheint dort.
const lineStarts = [0];
for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1);
function lineOf(pos) { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lineStarts[m] <= pos) lo = m; else hi = m - 1; } return lo + 1; }
const slotMarks = [];
{ const re = /@@SLOT-(\d+) (JS|CSS|TAB|PANEL|SETTINGS|MODAL)/g; let m; while ((m = re.exec(src))) slotMarks.push([m.index, 'S' + m[1], m[2] === 'JS' ? 'js' : m[2] === 'CSS' ? 'css' : 'html']); }
function areaOf(pos, kind) {
  const k = kind.split('-')[0];
  let a = 'Kern';
  for (const [p, s, mk] of slotMarks) { if (p > pos) break; if (mk === k) a = s; }
  return k.toUpperCase() + ' ' + a;
}

const hits = [];
function report(ch, pos, how) {
  if (ALLOWED.has(ch) || !BAD.test(ch)) return;
  const ln = lineOf(pos);
  const text = src.slice(lineStarts[ln - 1], (lineStarts[ln] || src.length + 1) - 1).trim();
  hits.push({ ch, cp: 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'), line: ln, area: areaOf(pos, how), how, text });
}
// Prüft einen sichtbaren Abschnitt [a,b) inkl. Escapes (JS/CSS/HTML-Entities).
function scan(a, b, kind) {
  const s = src.slice(a, b);
  for (const m of s.matchAll(/[^\x00-\x7F]/gu)) report(m[0], a + m.index, kind);
  if (kind === 'js') {
    for (const m of s.matchAll(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g)) {
      let cp = parseInt(m[1] || m[2], 16);
      // Surrogat-Paar 💀
      if (cp >= 0xD800 && cp <= 0xDBFF) { const n = s.slice(m.index + 6).match(/^\\u([0-9a-fA-F]{4})/); if (n) cp = 0x10000 + ((cp - 0xD800) << 10) + (parseInt(n[1], 16) - 0xDC00); }
      if (cp >= 0xDC00 && cp <= 0xDFFF) continue;
      report(String.fromCodePoint(cp), a + m.index, kind + '-escape');
    }
  }
  if (kind === 'css') for (const m of s.matchAll(/\\([0-9a-fA-F]{2,6})\s?/g)) report(String.fromCodePoint(parseInt(m[1], 16)), a + m.index, 'css-escape');
  for (const m of s.matchAll(/&#(x[0-9a-fA-F]+|\d+);|&([a-zA-Z]+);/g)) {
    const cp = m[1] ? (m[1][0] === 'x' ? parseInt(m[1].slice(1), 16) : parseInt(m[1], 10)) : NAMED[m[2]];
    if (cp) report(String.fromCodePoint(cp), a + m.index, kind + '-entity');
  }
}

// --- JS: Kommentare und Regex-Literale überspringen, Strings/Templates prüfen ---
const KW_BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'yield', 'await', 'instanceof']);
function scanJs(a, b) {
  let i = a;
  const stack = []; // offene Template-Ausdrücke: Klammertiefe beim Eintritt
  let depth = 0;
  let prevSig = ''; let prevWord = '';
  function readString(q) { // i steht auf dem Anführungszeichen
    const st = i + 1; i++;
    while (i < b && src[i] !== q && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
    scan(st, i, 'js'); i++; prevSig = 'a'; prevWord = '';
  }
  function readTemplate() { // i steht hinter ` oder hinter } eines ${…}
    const st = i;
    while (i < b) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '`') { scan(st, i, 'js'); i++; prevSig = 'a'; prevWord = ''; return; }
      if (src[i] === '$' && src[i + 1] === '{') { scan(st, i, 'js'); i += 2; stack.push(depth); depth++; prevSig = '{'; return; }
      i++;
    }
    scan(st, i, 'js');
  }
  while (i < b) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < b && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? b : e + 2; continue; }
    if (c === '"' || c === "'") { readString(c); continue; }
    if (c === '`') { i++; readTemplate(); continue; }
    if (c === '{') { depth++; prevSig = '{'; prevWord = ''; i++; continue; }
    if (c === '}') {
      depth--; i++;
      if (stack.length && depth === stack[stack.length - 1]) { stack.pop(); readTemplate(); continue; }
      prevSig = '}'; prevWord = ''; continue;
    }
    if (c === '/') {
      const regexCtx = prevSig === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prevSig) || KW_BEFORE_REGEX.has(prevWord);
      if (regexCtx) { // Regex-Literal überspringen (Zeichenklassen beachten)
        i++; let cls = false;
        while (i < b && src[i] !== '\n') {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; else if (src[i] === '/' && !cls) break;
          i++;
        }
        i++; while (/[a-z]/i.test(src[i] || '')) i++;
        prevSig = 'a'; prevWord = ''; continue;
      }
      prevSig = '/'; prevWord = ''; i++; continue;
    }
    if (/\s/.test(c)) { i++; continue; }
    if (/[A-Za-z0-9_$]/.test(c)) { const st = i; while (i < b && /[A-Za-z0-9_$]/.test(src[i])) i++; prevWord = src.slice(st, i); prevSig = 'a'; continue; }
    if (c === ')' || c === ']') { prevSig = 'a'; prevWord = ''; i++; continue; }
    if (/[^\x00-\x7F]/.test(c)) report(c, i, 'js-code');
    prevSig = c; prevWord = ''; i++;
  }
}
// --- CSS: Kommentare überspringen ---
function scanCss(a, b) {
  let i = a;
  while (i < b) {
    const e = src.indexOf('/*', i);
    if (e < 0 || e >= b) { scan(i, b, 'css'); return; }
    scan(i, e, 'css');
    const f = src.indexOf('*/', e + 2); i = f < 0 ? b : f + 2;
  }
}
// --- HTML: Kommentare überspringen, <script>/<style> gesondert ---
function scanHtml(a, b) {
  let i = a;
  while (i < b) {
    const e = src.indexOf('<!--', i);
    if (e < 0 || e >= b) { scan(i, b, 'html'); return; }
    scan(i, e, 'html');
    const f = src.indexOf('-->', e + 4); i = f < 0 ? b : f + 3;
  }
}
{
  const re = /<(script|style)\b[^>]*>/gi; let pos = 0, m;
  while ((m = re.exec(src))) {
    scanHtml(pos, m.index + m[0].length);
    const tag = m[1].toLowerCase();
    const close = src.indexOf('</' + tag, re.lastIndex);
    const end = close < 0 ? src.length : close;
    if (!/\bsrc=/.test(m[0])) (tag === 'script' ? scanJs : scanCss)(re.lastIndex, end);
    pos = end; re.lastIndex = end;
  }
  scanHtml(pos, src.length);
}

// --- Bericht ---
const byChar = {}, byArea = {};
for (const h of hits) { byChar[h.ch + ' ' + h.cp] = (byChar[h.ch + ' ' + h.cp] || 0) + 1; byArea[h.area] = (byArea[h.area] || 0) + 1; }
console.log('no-emoji: ' + hits.length + ' Fundstelle(n) in sichtbarem Code (Obergrenze ' + (STRICT ? 0 : MAX_ALLOWED) + ', Ziel 0)');
console.log('  nach Zeichen: ' + Object.entries(byChar).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + '×' + v).join('  '));
console.log('  nach Bereich: ' + Object.entries(byArea).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ':' + v).join('  '));
if (LIST) for (const h of hits) console.log('  Z.' + h.line + ' [' + h.area + '] ' + h.ch + ' ' + h.cp + ' (' + h.how + ')  ' + h.text.slice(0, 140));
else console.log('  (Einzelstellen: --list)');
const limit = STRICT ? 0 : MAX_ALLOWED;
if (hits.length > limit) {
  console.log('  FAIL mehr Symbole als erlaubt (' + hits.length + ' > ' + limit + ') – neue Stellen per pxIcon() ersetzen');
  process.exit(1);
}
if (hits.length < MAX_ALLOWED && !STRICT) console.log('  Hinweis: weniger als die Obergrenze – MAX_ALLOWED in tools/tests/no-emoji.mjs auf ' + hits.length + ' senken.');
console.log('  ok   Obergrenze eingehalten');
