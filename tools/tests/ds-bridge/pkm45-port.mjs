// Node-Portierung von tools/tests/ds-bridge/pkm45.lua – NUR zum Testen (Gegenprobe ohne Lua-Interpreter).
// Bewusst unabhängig geschrieben, direkt nach PKHeX.Core/PKM/Util/PokeCrypto.cs (Decrypt45/CryptArray/Shuffle):
//   sv = (pid >> 13) & 31, Tabelle mit 32 Zeilen (24–31 = Wiederholung von 0–7) statt "% 24".
// Eingabe/Ausgabe: Uint8Array (0-basiert).

const BLOCK_POSITION = [
  0, 1, 2, 3, 0, 1, 3, 2, 0, 2, 1, 3, 0, 3, 1, 2,
  0, 2, 3, 1, 0, 3, 2, 1, 1, 0, 2, 3, 1, 0, 3, 2,
  2, 0, 1, 3, 3, 0, 1, 2, 2, 0, 3, 1, 3, 0, 2, 1,
  1, 2, 0, 3, 1, 3, 0, 2, 2, 1, 0, 3, 3, 1, 0, 2,
  2, 3, 0, 1, 3, 2, 0, 1, 1, 2, 3, 0, 1, 3, 2, 0,
  2, 1, 3, 0, 3, 1, 2, 0, 2, 3, 1, 0, 3, 2, 1, 0,
  // Wiederholung 0–7 (PKHeX: "duplicates of 0-7 to eliminate modulus")
  0, 1, 2, 3, 0, 1, 3, 2, 0, 2, 1, 3, 0, 3, 1, 2,
  0, 2, 3, 1, 0, 3, 2, 1, 1, 0, 2, 3, 1, 0, 3, 2,
];

export function lcrngNext(seed) {
  // 32-Bit-Multiplikation ohne Genauigkeitsverlust
  return (Math.imul(seed >>> 0, 0x41C64E6D) + 0x6073) >>> 0;
}

function cryptArray(buf, from, to, seed) {
  let s = seed >>> 0;
  for (let off = from; off + 1 < to; off += 2) {
    s = lcrngNext(s);
    const key = s >>> 16;
    const w = (buf[off] | (buf[off + 1] << 8)) ^ key;
    buf[off] = w & 0xff;
    buf[off + 1] = (w >>> 8) & 0xff;
  }
}

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;

export function decrypt45(input) {
  const data = Uint8Array.from(input);
  const pv = u32(data, 0);
  const chk = u16(data, 6);
  const sv = (pv >>> 13) & 31;
  cryptArray(data, 8, 136, chk);
  if (data.length > 136) cryptArray(data, 136, data.length, pv);
  // Shuffle: Ergebnis-Block i = Quell-Block BLOCK_POSITION[sv*4+i]
  const src = data.slice(8, 136);
  for (let i = 0; i < 4; i++) {
    const from = BLOCK_POSITION[sv * 4 + i];
    data.set(src.subarray(from * 32, from * 32 + 32), 8 + i * 32);
  }
  return data;
}

export function checksum(data) {
  let sum = 0;
  for (let o = 8; o < 136; o += 2) sum = (sum + u16(data, o)) & 0xffff;
  return sum;
}

export function decode(input) {
  const d = decrypt45(input);
  const party = d.length > 136;
  return {
    pid: u32(d, 0),
    checksum: u16(d, 6),
    checksumOk: checksum(d) === u16(d, 6),
    species: u16(d, 8),
    otId: u16(d, 0x0c),
    otSid: u16(d, 0x0e),
    isEgg: ((u32(d, 0x38) >>> 30) & 1) === 1,
    level: party ? d[0x8c] : undefined,
    data: d,
  };
}

export function fromHex(h) { const a = new Uint8Array(h.length / 2); for (let i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
export function toHex(a) { return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(''); }
