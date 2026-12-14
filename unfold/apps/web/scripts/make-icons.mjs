// Regenerate every app icon from Unfold's blue-and-white double-page mark.
// Run from apps/web: node scripts/make-icons.mjs (uses the server's existing sharp dependency).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../server/package.json', import.meta.url));
const sharp = require('sharp');
const out = fileURLToPath(new URL('../public/icons/', import.meta.url));
const mark = `<rect x="3" y="3" width="27" height="27" rx="8" fill="#202020"/>
<rect x="1.5" y="1.5" width="27" height="27" rx="8" fill="#f0d7ff" stroke="#202020" stroke-width="1.5"/>
<rect x="6" y="7" width="7.5" height="16" rx="2" fill="#0041ca"/>
<rect x="16.5" y="7" width="7.5" height="16" rx="2" fill="#ffffff" stroke="#202020" stroke-width="1.5"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${mark}</svg>\n`;
const padded = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ffffeb"/><g transform="translate(${16*(1-scale)} ${16*(1-scale)}) scale(${scale})">${mark}</g></svg>`;
await fs.mkdir(out, { recursive: true });
await fs.writeFile(path.join(out, 'icon.svg'), svg);
for (const [name, size, padding] of [
  ['favicon-32.png', 32, null], ['icon-192.png', 192, .82], ['icon-512.png', 512, .82],
  ['apple-touch-icon.png', 180, .82], ['maskable-512.png', 512, .64],
]) {
  await sharp(Buffer.from(padding ? padded(padding) : svg)).resize(size, size).png().toFile(path.join(out, name));
}
console.log('Generated Unfold SVG, favicon, Apple and installable app icons.');
