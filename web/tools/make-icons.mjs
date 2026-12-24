// Draws the app icon and writes the PNG sizes iOS and Android ask for.
// Run: node tools/make-icons.mjs   (no dependencies)
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Signed distance to a rounded rectangle centred at (cx, cy).
const sdRound = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const cover = (d, aa) => Math.min(1, Math.max(0, 0.5 - d / aa));

// Graphite tile like the budget card; a white slip with a blue tick and two text lines.
function draw(size, { inset = 1 } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const top = hex('#3A3A3C'), bottom = hex('#111113');
  const white = [255, 255, 255], blue = hex('#0A84FF'), line = hex('#C7C7CC');
  const s = size * inset, o = (size - s) / 2, aa = 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5 - o) / s, v = (y + 0.5 - o) / s;
    let c = mix(top, bottom, Math.min(1, Math.max(0, (u + v) / 2)));
    // soft sheen, top-left
    const g = Math.max(0, 1 - Math.hypot(u - 0.2, v - 0.05) / 0.7);
    c = mix(c, white, g * 0.10);
    // slip
    const slip = cover(sdRound(u, v, 0.5, 0.52, 0.25, 0.31, 0.06) * s, aa);
    c = mix(c, white, slip);
    // tick disc
    const disc = cover((Math.hypot(u - 0.5, v - 0.36) - 0.085) * s, aa);
    c = mix(c, blue, disc);
    // tick mark: two segments
    const seg = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(u - ax - t * dx, v - ay - t * dy); };
    const tick = Math.min(seg(0.462, 0.362, 0.49, 0.39), seg(0.49, 0.39, 0.542, 0.334));
    c = mix(c, white, cover((tick - 0.014) * s, aa) * disc);
    // text lines
    c = mix(c, blue, cover(sdRound(u, v, 0.5, 0.56, 0.13, 0.022, 0.022) * s, aa) * 0.9);
    c = mix(c, line, cover(sdRound(u, v, 0.5, 0.645, 0.17, 0.016, 0.016) * s, aa));
    c = mix(c, line, cover(sdRound(u, v, 0.5, 0.71, 0.11, 0.016, 0.016) * s, aa));
    const i = (y * size + x) * 4;
    px[i] = Math.round(c[0]); px[i + 1] = Math.round(c[1]); px[i + 2] = Math.round(c[2]); px[i + 3] = 255;
  }
  return png(size, px);
}

const out = new URL('../icons/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('apple-touch-icon.png', out), draw(180));
writeFileSync(new URL('icon-192.png', out), draw(192));
writeFileSync(new URL('icon-512.png', out), draw(512));
writeFileSync(new URL('icon-maskable-512.png', out), draw(512, { inset: 1 }));
console.log('icons written');
