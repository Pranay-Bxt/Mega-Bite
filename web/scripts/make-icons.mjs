// Generates the app icons (PNG) with no external tools: ink square, mint progress ring.
import fs from 'node:fs';
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const INK = [14, 26, 23], TRACK = [31, 58, 51], MINT = [29, 165, 135], GLOW = [64, 224, 190];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function shade(x, y, s) {
  const cx = s / 2, cy = s / 2, dx = x - cx, dy = y - cy;
  const r = Math.hypot(dx, dy) / s;
  let ang = Math.atan2(dx, -dy); if (ang < 0) ang += 2 * Math.PI;
  const inRing = r > 0.26 && r < 0.36;
  if (inRing) return ang < Math.PI * 1.5 ? mix(MINT, GLOW, ang / (Math.PI * 1.5)) : TRACK;
  // rounded end-cap at 270°
  const capX = cx - 0.31 * s, capY = cy;
  if (Math.hypot(x - capX, y - capY) < 0.05 * s) return GLOW;
  if (r < 0.06) return mix(GLOW, INK, r / 0.06);
  return INK;
}

function png(size) {
  const SS = 4, rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = shade(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS, size);
        acc = acc.map((v, i) => v + c[i]);
      }
      acc.forEach((v, i) => (row[1 + x * 3 + i] = Math.round(v / (SS * SS))));
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(new URL(`../public/${name}`, import.meta.url), png(size));
  console.log('wrote', name);
}
