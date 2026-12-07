// Erzeugt die Galar-Orden (overlay-assets/badges/galar/*.png) als EIGENE Pixel-Grafiken.
// Warum selbst gezeichnet: Für Galar gibt es in PokéAPI/sprites keine Orden-Grafiken (die runden Orden dort
// sind die aus Paldea), und eine frei nutzbare Quelle haben wir nicht gefunden. Deshalb: runde Medaille im
// Stil der Galar-Orden (Goldrand, Feld in Typfarbe, Typ-Symbol), komplett aus den Pixel-Karten unten.
// Keine Abhängigkeiten (PNG per node:zlib). Aufruf: node tools/badges/galar-badges.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'overlay-assets', 'badges', 'galar');
const GRID = 24, SCALE = 2; // 24×24 Pixel-Raster, doppelt skaliert -> 48×48 PNG (gleich groß wie die anderen Orden)

// Typ-Symbole, 10×10 ('#' = Symbol)
const GLYPH = {
  grass: ['......##..', '....####..', '...#####..', '..######..', '..#####...', '.##.##....', '.#.##.....', '..##......', '.##.......', '##........'],
  water: ['....##....', '....##....', '...####...', '...####...', '..######..', '.###.####.', '.##.#####.', '.########.', '..######..', '...####...'],
  fire: ['....#.....', '....##....', '...###..#.', '..####.##.', '..#######.', '.########.', '.###..###.', '.##....##.', '..##..##..', '...####...'],
  fighting: ['..........', '.##.##.##.', '.########.', '.########.', '.########.', '########..', '.#######..', '..######..', '...####...', '..........'],
  ghost: ['...####...', '..######..', '.########.', '.#..##..#.', '.#..##..#.', '.########.', '.########.', '.########.', '.##.##.##.', '.#..#..#..'],
  fairy: ['....##....', '....##....', '...####...', '.########.', '##########', '.########.', '...####...', '....##....', '....##....', '..........'],
  rock: ['..........', '...#####..', '..#######.', '.####.###.', '.###.####.', '.#########', '.########.', '..######..', '...####...', '..........'],
  ice: ['....##....', '.#..##..#.', '..#.##.#..', '...####...', '##########', '##########', '...####...', '..#.##.#..', '.#..##..#.', '....##....'],
  dark: ['...#####..', '..###.....', '.###......', '.###......', '.###......', '.###......', '.###......', '..###.....', '...#####..', '..........'],
  dragon: ['.#......#.', '.##....##.', '.###..###.', '.########.', '..######..', '..#.##.#..', '..######..', '...####...', '....##....', '..........']
};
const TYPE_COLOR = {
  grass: [120, 200, 80], water: [104, 144, 240], fire: [240, 128, 48], fighting: [192, 48, 40], ghost: [112, 88, 152],
  fairy: [238, 153, 172], rock: [184, 160, 56], ice: [152, 216, 216], dark: [112, 88, 72], dragon: [112, 56, 248]
};
// Datei -> Typ(en). Zwei Typen = versionsexklusive Arena (Schwert / Schild), Medaille diagonal geteilt.
const BADGES = {
  grass: ['grass'], water: ['water'], fire: ['fire'], 'fighting-ghost': ['fighting', 'ghost'], fairy: ['fairy'],
  'rock-ice': ['rock', 'ice'], dark: ['dark'], dragon: ['dragon']
};

const OUTLINE = [48, 32, 16, 255], GOLD = [216, 176, 72, 255], GOLD_D = [160, 120, 40, 255], GOLD_L = [248, 224, 136, 255];
const GLYPH_C = [248, 248, 240, 255], GLYPH_S = [32, 24, 24, 150];
const shade = (c, f) => [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f), 255];

function draw(types) {
  const px = Array.from({ length: GRID * GRID }, () => [0, 0, 0, 0]);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < GRID && y < GRID) px[y * GRID + x] = c; };
  const c0 = (GRID - 1) / 2;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const d = Math.hypot(x - c0, y - c0);
    const ang = Math.atan2(y - c0, x - c0);
    if (d <= 11.6 && d > 10.6) set(x, y, OUTLINE);
    else if (d <= 10.6 && d > 8.2) {
      // Goldrand mit "Lorbeer"-Kerben (abwechselnd hell/dunkel) und Licht von oben links
      const notch = Math.floor((ang + Math.PI) / (Math.PI / 10)) % 2 === 0;
      set(x, y, notch ? (y < c0 ? GOLD_L : GOLD) : GOLD_D);
    } else if (d <= 8.2 && d > 7.4) set(x, y, OUTLINE);
    else if (d <= 7.4) {
      const t = types.length === 2 && (x + y) > 2 * c0 ? types[1] : types[0];
      const base = TYPE_COLOR[t];
      set(x, y, shade(base, (x + y) < 2 * c0 - 6 ? 1.12 : 1).map((v, i) => i < 3 ? Math.min(255, v) : v));
    }
  }
  if (types.length === 1) {
    const g = GLYPH[types[0]], o = Math.round(c0 - 5 + 0.5);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if (g[y][x] === '#') {
      const sx = o + x + 1, sy = o + y + 1; if (g[y + 1]?.[x + 1] !== '#') set(sx, sy, GLYPH_S);
    }
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if (g[y][x] === '#') set(o + x, o + y, GLYPH_C);
  } else {
    // geteilte Medaille: dunkle Trennlinie auf der Diagonale
    for (let i = 0; i < GRID; i++) { const x = i, y = Math.round(2 * c0 - i); const d = Math.hypot(x - c0, y - c0); if (d <= 7.4) set(x, y, OUTLINE); }
  }
  return px;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(px) {
  const W = GRID * SCALE;
  const raw = Buffer.alloc((W * 4 + 1) * W);
  for (let y = 0; y < W; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const p = px[Math.floor(y / SCALE) * GRID + Math.floor(x / SCALE)];
      raw.set(p, y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(OUT, { recursive: true });
for (const [name, types] of Object.entries(BADGES)) {
  const buf = png(draw(types));
  fs.writeFileSync(path.join(OUT, name + '.png'), buf);
  console.log(name + '.png ' + buf.length + ' Bytes');
}
