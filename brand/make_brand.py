#!/usr/bin/env python3
"""Markenzeichen "Handheld" (Entwurf B, vom Besitzer gewählt) – erzeugt alle Icon-Dateien.

  uv run --with pillow python brand/make_brand.py

Zwei Pixel-Raster: 32×32 (für 32/64/128/256 px und alle großen Bilder) und ein eigens gezeichnetes
16×16 (für 16 und 48 px, damit das Icon in der Taskleiste nicht zu Pixelbrei wird).
Eigenes Design (generischer Handheld, im Bildschirm zwei verschränkte Kettenglieder = Soullink) –
keine Nintendo-Grafik.
Ausgabe: brand/icon-32.svg, brand/icon-16.svg, brand/icon-*.png, desktop/build/icon.{svg,png,ico},
desktop/build/icon-small.svg, website/img/favicon.svg
"""
import io, os, struct
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAL = {
    'k': (7, 6, 15), 'b': (42, 41, 66), 's': (15, 14, 26), 'e': (32, 31, 51), 'h': (58, 57, 92),
    '1': (108, 184, 255), '2': (255, 148, 204), 'y': (255, 203, 5), 'g': (67, 217, 138), 'l': (106, 104, 166),
}

def grid32():
    """32er-Raster programmatisch (wie concepts/make_concepts.py, Entwurf B) mit kleinen Verfeinerungen."""
    N = 32
    g = [['.'] * N for _ in range(N)]
    def rr(x, y, x0, y0, x1, y1, r):
        cx = min(max(x + .5, x0 + r), x1 - r); cy = min(max(y + .5, y0 + r), y1 - r)
        return (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r + .01 and x0 <= x + .5 <= x1 and y0 <= y + .5 <= y1
    def ring(x, y, box, r, t):
        x0, y0, x1, y1 = box
        return rr(x, y, x0, y0, x1, y1, r) and not rr(x, y, x0 + t, y0 + t, x1 - t, y1 - t, max(r - t, .5))
    for y in range(N):
        for x in range(N):
            if rr(x, y, 3, 1, 29, 31, 4): g[y][x] = 'k'
            if rr(x, y, 4, 2, 28, 30, 3.5): g[y][x] = 'b'
    for x in range(6, 26): g[3][x] = 'h' if 5 <= x <= 26 else g[3][x]      # Glanzkante oben
    for y in range(4, 15):
        for x in range(6, 26): g[y][x] = 'k'
    for y in range(5, 14):
        for x in range(7, 25): g[y][x] = 's'
    L = (8.5, 6.5, 17.5, 12.5); R = (14.5, 6.5, 23.5, 12.5)
    for y in range(N):
        for x in range(N):
            a, b = ring(x, y, L, 2.5, 2), ring(x, y, R, 2.5, 2)
            if a and b: g[y][x] = '2' if y < 9.5 else '1'
            elif a: g[y][x] = '1'
            elif b: g[y][x] = '2'
    for (x, y) in [(8, 20), (8, 21), (8, 22), (7, 21), (9, 21), (8, 23), (8, 19), (6, 21), (10, 21)]: g[y][x] = 'k'
    for (cx, cy, c) in [(22, 19, 'y'), (25, 21, '2'), (19, 21, '1'), (22, 23, 'g')]:
        for y in range(cy - 1, cy + 1):
            for x in range(cx - 1, cx + 1): g[y][x] = c
    for x in range(13, 19): g[26][x] = 'l'
    return [''.join(r) for r in g]

G16 = [
    "..kkkkkkkkkkkk..",
    ".kbbbbbbbbbbbbk.",
    ".kbkkkkkkkkkkbk.",
    ".kbks11222sskbk.",
    ".kbks1s1s2sskbk.",
    ".kbks11122sskbk.",
    ".kbkkkkkkkkkkbk.",
    ".kbbbbbbbbbbbbk.",
    ".kbbkbbbbbbybbk.",
    ".kbkkkbbbb2b1bk.",
    ".kbbkbbbbbbgbbk.",
    ".kbbbbbbbbbbbbk.",
    ".kbbbbllllbbbbk.",
    ".kbbbbbbbbbbbbk.",
    "..kkkkkkkkkkkk..",
    "................",
]

def to_img(g):
    n = len(g); im = Image.new('RGBA', (n, n), (0, 0, 0, 0)); px = im.load()
    for y, row in enumerate(g):
        assert len(row) == n, (y, row)
        for x, ch in enumerate(row):
            if ch != '.': px[x, y] = PAL[ch] + (255,)
    return im

def to_svg(g, comment):
    n = len(g); out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}" shape-rendering="crispEdges">',
                       f'<!-- {comment} -->']
    for y, row in enumerate(g):
        x = 0
        while x < n:
            ch = row[x]
            if ch == '.': x += 1; continue
            x0 = x
            while x < n and row[x] == ch: x += 1
            out.append(f'<rect x="{x0}" y="{y}" width="{x - x0}" height="1" fill="#%02x%02x%02x"/>' % PAL[ch])
    out.append('</svg>')
    return '\n'.join(out) + '\n'

def ico(images):
    head = struct.pack('<HHH', 0, 1, len(images)); ents = b''; data = b''
    off = 6 + 16 * len(images)
    for size, im in images:
        b = io.BytesIO(); im.save(b, 'PNG'); png = b.getvalue()
        ents += struct.pack('<BBBBHHII', 0 if size >= 256 else size, 0 if size >= 256 else size, 0, 0, 1, 32, len(png), off)
        data += png; off += len(png)
    return head + ents + data

G32 = grid32()
i32, i16 = to_img(G32), to_img(G16)
sizes = {16: i16.resize((16, 16), Image.NEAREST), 32: i32, 48: i16.resize((48, 48), Image.NEAREST),
         64: i32.resize((64, 64), Image.NEAREST), 128: i32.resize((128, 128), Image.NEAREST), 256: i32.resize((256, 256), Image.NEAREST)}
B = os.path.join(ROOT, 'brand'); D = os.path.join(ROOT, 'desktop', 'build')
note = 'Soullink-Tracker-Icon: eigener Pixel-Handheld (keine Nintendo-Grafik), im Bildschirm zwei verschränkte Kettenglieder (Spieler 1 blau, Spieler 2 pink). Quelle: brand/make_brand.py'
open(os.path.join(B, 'icon-32.svg'), 'w').write(to_svg(G32, note))
open(os.path.join(B, 'icon-16.svg'), 'w').write(to_svg(G16, note + ' – Variante für 16/48 px'))
open(os.path.join(D, 'icon.svg'), 'w').write(to_svg(G32, note))
open(os.path.join(D, 'icon-small.svg'), 'w').write(to_svg(G16, note + ' – Variante für 16/48 px'))
open(os.path.join(ROOT, 'website', 'img', 'favicon.svg'), 'w').write(to_svg(G32, note))
for s in (512, 1024): i32.resize((s, s), Image.NEAREST).save(os.path.join(B, f'icon-{s}.png'))
sizes[256].save(os.path.join(D, 'icon.png')); sizes[256].save(os.path.join(B, 'icon-256.png'))
open(os.path.join(D, 'icon.ico'), 'wb').write(ico([(s, sizes[s]) for s in (256, 128, 64, 48, 32, 16)]))
print('ok')
