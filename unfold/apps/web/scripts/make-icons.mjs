// The app icons, drawn in code from the wordmark's mark (index.css .wordmark .mark): a post-it yellow book with a
// pencil outline, rounder on the open side, a hard offset shadow, tilted like the wordmark, on warm paper.
// Writes public/icons/*.png and public/icons/icon.svg. Run: node scripts/make-icons.mjs (no dependencies).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PAPER = [0xfd, 0xfb, 0xf7], POSTIT = [0xff, 0xf9, 0xc4], PENCIL = [0x2d, 0x2d, 0x2d];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'icons');

// the mark in its own units (the CSS: 18 x 24, border 2.5, corners 3 on the spine and 8 on the open side, shadow 2)
const MW = 18, MH = 24, BORDER = 2.5, R_SPINE = 3, R_OPEN = 8, SHADOW = 2, TILT = (-4 * Math.PI) / 180;

/** Signed distance to a rounded box centred at 0 with half sizes (hx, hy): left corners rl, right corners rr. */
function box(x, y, hx, hy, rl, rr) {
  const r = x > 0 ? rr : rl;
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

/** One icon: `size` pixels, the mark `fill` of the height (smaller for maskable icons, which are cropped). */
function draw(size, fill) {
  const unit = (size * fill) / MH; // pixels per mark unit
  const px = new Uint8Array(size * size * 3);
  const cx = size / 2 - (SHADOW * unit) / 2, cy = size / 2 - (SHADOW * unit) / 2;
  const cos = Math.cos(-TILT), sin = Math.sin(-TILT);
  const hx = (MW / 2) * unit, hy = (MH / 2) * unit, rl = R_SPINE * unit, rr = R_OPEN * unit, b = BORDER * unit, s = SHADOW * unit;
  const SS = 4; // 4 x 4 samples a pixel: soft edges like a pencil line, not jagged ones
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, bl = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const fx = x + (i + 0.5) / SS - cx, fy = y + (j + 0.5) / SS - cy;
      const ux = fx * cos - fy * sin, uy = fx * sin + fy * cos; // into the mark's own (untilted) frame
      let c = PAPER;
      if (box(ux - s, uy - s, hx, hy, rl, rr) <= 0) c = PENCIL; // the hard shadow, down and to the right
      const d = box(ux, uy, hx, hy, rl, rr);
      if (d <= 0) c = d > -b ? PENCIL : POSTIT;
      r += c[0]; g += c[1]; bl += c[2];
    }
    const k = (y * size + x) * 3, n = SS * SS;
    px[k] = Math.round(r / n); px[k + 1] = Math.round(g / n); px[k + 2] = Math.round(bl / n);
  }
  return png(size, size, px);
}

function png(w, h, rgb) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** The same drawing as a vector, for the browser tab. */
function svg() {
  const shape = (hx, hy, rl, rr, dx = 0, dy = 0) => `M${dx - hx + rl} ${dy - hy}H${dx + hx - rr}A${rr} ${rr} 0 0 1 ${dx + hx} ${dy - hy + rr}V${dy + hy - rr}A${rr} ${rr} 0 0 1 ${dx + hx - rr} ${dy + hy}H${dx - hx + rl}A${rl} ${rl} 0 0 1 ${dx - hx} ${dy + hy - rl}V${dy - hy + rl}A${rl} ${rl} 0 0 1 ${dx - hx + rl} ${dy - hy}Z`;
  const hx = MW / 2, hy = MH / 2, deg = ((TILT * 180) / Math.PI).toFixed(1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#fdfbf7"/>`
    + `<g transform="translate(15 15) rotate(${deg})"><path d="${shape(hx, hy, R_SPINE, R_OPEN, SHADOW, SHADOW)}" fill="#2d2d2d"/><path d="${shape(hx, hy, R_SPINE, R_OPEN)}" fill="#2d2d2d"/>`
    + `<path d="${shape(hx - BORDER, hy - BORDER, R_SPINE - BORDER, R_OPEN - BORDER)}" fill="#fff9c4"/></g></svg>\n`;
}

fs.mkdirSync(OUT, { recursive: true });
const files = { 'icon-192.png': draw(192, 0.62), 'icon-512.png': draw(512, 0.62), 'maskable-512.png': draw(512, 0.46), 'apple-touch-icon.png': draw(180, 0.58), 'favicon-32.png': draw(32, 0.78) };
for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), buf);
fs.writeFileSync(path.join(OUT, 'icon.svg'), svg());
console.log('wrote', Object.keys(files).concat('icon.svg').map((n) => `public/icons/${n}`).join(', '));
