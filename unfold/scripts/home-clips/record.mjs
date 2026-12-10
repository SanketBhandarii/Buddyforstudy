// Records the homepage's short lesson clips for phones (apps/web/public/home/clips): the other books' pages in "Any
// book" and the library's page. Each clip is one run of the page's real lesson, drawn by the real renderer on a
// computer-sized window where the homepage plays them live, over the whole printed page (a lesson writes its notes
// anywhere on its page). Then ffmpeg makes a small mp4 (H.264, three quarters of the page's size, no sound). No poster:
// the printed page is already under the film on the homepage.
//
// usage: node scripts/home-clips/record.mjs <base url, e.g. http://localhost:8080> [--only physics] [--out dir]
//   needs: playwright (apps/server's), ffmpeg on the PATH, a server that has the lessons (or reads them from the live site)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'apps/server/package.json'));
const { chromium } = require('playwright');
const base = process.argv[2];
if (!base || base.startsWith('--')) { console.error('usage: node scripts/home-clips/record.mjs <base url> [--only name] [--out dir]'); process.exit(1); }
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg('out', path.join(root, 'apps/web/public/home/clips')));
const only = arg('only', null);
fs.mkdirSync(out, { recursive: true });

// where each page is on the homepage (the part, how far through it the phone rests on the page), its size, and how
// long one run of its lesson lasts (its time variable's range, then the 1.2 s rest before it runs again)
const PAGES = [
  { name: 'physics', part: '#any-book', host: '.ab-live', idx: 0, at: 0.27, image: '/api/files/5136aac3-6822-4eae-9cf9-5bf970541dc9/page.jpg', w: 1000, h: 1294, ms: 8700 },
  { name: 'timezones', part: '#any-book', host: '.ab-live', idx: 1, at: 0.57, image: '/api/files/a3e22b0d-815a-4112-bbff-44a4fb266400/page.jpg', w: 1000, h: 1319, ms: 7200 },
  { name: 'eclipse', part: '#any-book', host: '.ab-live', idx: 2, at: 0.86, image: '/api/files/954284b0-52a2-425d-9e0d-453b4a51b2a1/page.jpg', w: 1000, h: 1322, ms: 11200 },
  { name: 'parabola', part: '#library .lr', host: '.lr-desk', idx: 0, at: 0.9, image: '/api/files/e54b9d55-4668-4591-8bb9-223c7ede4657/page.jpg', w: 1000, h: 1462, ms: 8200 },
];

const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
// a lesson that has nothing new to show skips drawing, and a WebGL canvas read between two drawings is empty: keep
// what was drawn last (recording only)
await page.addInitScript(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) { return get.call(this, type, /webgl/.test(String(type)) ? { ...(attrs || {}), preserveDrawingBuffer: true } : attrs); };
});
page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 200)));
await page.goto(`${base}/?3d=full&home=full`, { waitUntil: 'load' });
await page.waitForTimeout(3000);

for (const pg of PAGES) {
  if (only && only !== pg.name) continue;
  // scroll there in two moves (the part's lessons are made as the phone comes near)
  for (const k of [0.6, 1]) {
    await page.evaluate(({ part, at, k }) => {
      const sc = document.querySelector('main.hm'), el = document.querySelector(part);
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      sc.scrollTo(0, top + at * k * (el.offsetHeight - sc.clientHeight));
    }, { ...pg, k });
    await page.waitForTimeout(1200);
  }
  // record from the moment the page comes alive under the phone (its lesson starts its run then), for one run
  const b64 = await page.evaluate(async ({ host, idx, image, w, box, ms }) => {
    const hostEl = () => document.querySelectorAll(host)[idx];
    const t0 = performance.now();
    while (performance.now() - t0 < 30000) {
      const h = hostEl();
      if (h && h.querySelector('canvas') && (h.matches('.is-alive.is-found') || h.closest('.is-alive.is-found'))) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    const src = hostEl()?.querySelector('canvas');
    if (!src) return null;
    const im = new Image(); im.src = image; await im.decode();
    const [x0, y0, x1, y1] = box;
    const W = Math.round((x1 - x0) / 2) * 2, H = Math.round((y1 - y0) / 2) * 2;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const sx = src.width / w, ix = im.naturalWidth / w;
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 12e6 });
    const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
    let stop = false;
    const draw = () => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.drawImage(im, x0 * ix, y0 * ix, (x1 - x0) * ix, (y1 - y0) * ix, 0, 0, W, H);
      g.drawImage(src, x0 * sx, y0 * sx, (x1 - x0) * sx, (y1 - y0) * sx, 0, 0, W, H);
      if (!stop) requestAnimationFrame(draw);
    };
    draw(); rec.start(250);
    await new Promise((r) => setTimeout(r, ms));
    stop = true; rec.stop(); await new Promise((r) => { rec.onstop = r; });
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, { ...pg, box: [0, 0, pg.w, pg.h] });
  if (!b64) { console.log(pg.name, ': the lesson did not come alive; nothing recorded'); continue; }
  const raw = path.join(out, `${pg.name}.raw.webm`);
  fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
  // small: 24 frames a second, three quarters of the page's size (a phone shows it about that large), no sound
  const mp4 = path.join(out, `${pg.name}.mp4`);
  const vf = 'fps=24,scale=trunc(iw*0.75/2)*2:trunc(ih*0.75/2)*2';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-t', String(pg.ms / 1000), '-an', '-vf', vf, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '31', '-preset', 'veryslow', '-movflags', '+faststart', mp4]);
  fs.rmSync(raw);
  console.log(`${pg.name}: ${Math.round(fs.statSync(mp4).size / 1024)} KB`);
}
await browser.close();
