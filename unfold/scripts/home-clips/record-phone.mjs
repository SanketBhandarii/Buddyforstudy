// Records what the light homepage (phones) plays instead of drawing live (apps/web/public/home/phone and
// apps/web/public/home/pages): every clip comes from our own renderer and our own stored pages and models.
//
//   <lesson>.mp4       the page's real lesson (render/SceneRenderer through components/home/lesson.ts), cut to exactly the
//                      part of the page the drawn phone's screen covers (components/home/scenes.ts: screenFor), 360 x 720
//   circuit-turn.mp4   the real 3D circuit (components/home/desk3d.ts, the desk model desk/models/circuit), one slow
//                      turn on the paper, 360 x 720, and its first frame as circuit-turn.webp
//   model-<id>.webp    small copies of the other desk models' stored pictures (/models/<id>.jpg), 480 x 360
//   pages/<name>-640.webp and -1000.webp   phone-sized copies of the printed pages (the lessons' own page.jpg)
//
// It drives the site's own modules in the browser, so it needs the Vite dev server (which can import them by path),
// with /api reaching a server that has the lessons (a local server with API_FALLBACK reads them from the live site):
//   cd apps/web && API_TARGET=http://localhost:8082 pnpm exec vite --port 5186 --strictPort
//   node scripts/home-clips/record-phone.mjs http://localhost:5186 [--only ohm-hero] [--skip-stills] [--crf 30]
//   needs: playwright (apps/server's), ffmpeg on the PATH, a Mac or a machine whose Chromium draws WebGL on the GPU
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'apps/server/package.json'));
const { chromium } = require('playwright');
const base = process.argv[2];
if (!base || base.startsWith('--')) { console.error('usage: node scripts/home-clips/record-phone.mjs <vite dev url> [--only name] [--skip-stills] [--crf 30]'); process.exit(1); }
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('only', null), crf = arg('crf', '30');
const pub = path.join(root, 'apps/web/public/home');
const outClips = path.join(pub, 'phone'), outPages = path.join(pub, 'pages');
fs.mkdirSync(outClips, { recursive: true }); fs.mkdirSync(outPages, { recursive: true });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'lb-phone-'));
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;

const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 1500 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
// a WebGL canvas read between two drawings is empty: keep what was drawn last (recording only)
await page.addInitScript(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) { return get.call(this, type, /webgl/.test(String(type)) ? { ...(attrs || {}), preserveDrawingBuffer: true } : attrs); };
});
page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 200)));
await page.goto(`${base}/record-phone-clips`, { waitUntil: 'load' });
await page.waitForTimeout(1500);
const scenes = await page.evaluate(async () => { const m = await import('/src/components/home/scenes.ts'); return { CLIPS: m.CLIPS, OHM: m.OHM_PAGE, PAGES: m.SCENE_PAGES, W: m.CLIP_W, H: m.CLIP_H, TURN: m.DESK_TURN }; });

// the recording in the page: a canvas of the clip's size, drawn every frame, captured by MediaRecorder
const encode = (name, b64) => {
  const raw = path.join(tmp, `${name}.webm`);
  fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
  const mp4 = path.join(outClips, `${name}.mp4`);
  ff(['-i', raw, '-an', '-vf', 'fps=24', '-c:v', 'libx264', '-profile:v', 'main', '-level', '3.1', '-pix_fmt', 'yuv420p', '-crf', crf, '-preset', 'veryslow', '-movflags', '+faststart', mp4]);
  return mp4;
};

for (const clip of scenes.CLIPS) {
  if (only && only !== clip.name) continue;
  const b64 = await page.evaluate(async ({ clip, W, H }) => {
    const { PageLesson } = await import('/src/components/home/lesson.ts');
    const { screenFor } = await import('/src/components/home/scenes.ts');
    const pg = clip.page;
    document.body.innerHTML = '';
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:0;top:0;width:${pg.w}px;height:${pg.h}px;background:#fff`;
    const canvas = document.createElement('canvas'); canvas.width = pg.w; canvas.height = pg.h;
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    host.appendChild(canvas); document.body.appendChild(host);
    const image = `/api/files/${pg.lesson}/page.jpg`;
    let alive = false, failed = false;
    const l = new PageLesson(canvas, { lesson: pg.lesson, image, resolution: 1, maxFps: 60, onAlive: () => { alive = true; }, onFail: () => { failed = true; } });
    l.set({ step: clip.step, asked: !!clip.asked, running: true });
    const t0 = performance.now();
    while (!alive && !failed && performance.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 100));
    if (!alive) return null;
    // the lesson starts its run again from the step asked for, then the recording starts
    l.set({ step: clip.step, asked: !!clip.asked, running: false });
    await new Promise((r) => setTimeout(r, 200));
    l.set({ step: clip.step, asked: !!clip.asked, running: true });
    await new Promise((r) => setTimeout(r, 120));
    const im = new Image(); im.src = image; await im.decode();
    const [x0, y0, x1, y1] = screenFor(pg.figure, pg.w, pg.h);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const sx = canvas.width / pg.w, ix = im.naturalWidth / pg.w;
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 10e6 });
    const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
    let stop = false;
    const draw = () => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.drawImage(im, x0 * ix, y0 * ix, (x1 - x0) * ix, (y1 - y0) * ix, 0, 0, W, H);
      g.drawImage(canvas, x0 * sx, y0 * sx, (x1 - x0) * sx, (y1 - y0) * sx, 0, 0, W, H);
      if (!stop) requestAnimationFrame(draw);
    };
    draw(); rec.start(250);
    const start = performance.now();
    // a clip of the steps: the next step every few seconds (as the tutor walks them)
    if (clip.steps) for (let s = 1; s < clip.steps; s++) setTimeout(() => l.set({ step: clip.step + s, asked: false, running: true }), s * clip.stepSeconds * 1000);
    while (performance.now() - start < clip.seconds * 1000) await new Promise((r) => setTimeout(r, 50));
    stop = true; rec.stop(); await new Promise((r) => { rec.onstop = r; });
    l.dispose();
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, { clip, W: scenes.W, H: scenes.H });
  if (!b64) { console.log(`${clip.name}: the lesson did not come alive; nothing recorded`); continue; }
  const mp4 = encode(clip.name, b64);
  console.log(`${clip.name}: ${kb(mp4)}`);
}

// the 3D circuit, turning once on the paper
if (!only || only === scenes.TURN.name) {
  const b64 = await page.evaluate(async ({ W, H, T }) => {
    const { mountDesk } = await import('/src/components/home/desk3d.ts');
    const { meta } = await import('/src/desk/models/circuit.meta.ts');
    document.body.innerHTML = '';
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
    document.body.appendChild(host);
    let ready = false;
    const v = mountDesk(host, [meta], { tier: 'full', fps: 60, onReady: () => { ready = true; }, onLost: () => {}, values: { circuit: { cells: 4 } }, steps: { circuit: 4 } });
    const y0 = -0.5;
    v.set({ index: 0, grow: 1, lift: 1, yaw: y0, awake: true });
    const t0 = performance.now();
    while (!ready && performance.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 100));
    if (!ready) return null;
    await new Promise((r) => setTimeout(r, 1500));
    const src = host.querySelector('canvas');
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 10e6 });
    const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
    let stop = false;
    const start = performance.now();
    const draw = () => {
      const t = (performance.now() - start) / 1000;
      v.set({ index: 0, grow: 1, lift: 1, yaw: y0 + (t / T) * Math.PI * 2, awake: true });
      // the paper of the stored model pictures (#fcfbf7), so the clip and the pictures sit on the same ground
      g.fillStyle = '#fcfbf7'; g.fillRect(0, 0, W, H);
      g.drawImage(src, 0, 0, W, H);
      if (!stop) requestAnimationFrame(draw);
    };
    draw(); rec.start(250);
    while (performance.now() - start < T * 1000) await new Promise((r) => setTimeout(r, 50));
    stop = true; rec.stop(); await new Promise((r) => { rec.onstop = r; });
    v.dispose();
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, { W: scenes.W, H: scenes.H, T: scenes.TURN.seconds });
  if (!b64) console.log('circuit-turn: the model did not come; nothing recorded');
  else {
    const mp4 = encode(scenes.TURN.name, b64);
    const poster = path.join(outClips, `${scenes.TURN.name}.webp`);
    ff(['-i', mp4, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '72', poster]);
    console.log(`circuit-turn: ${kb(mp4)}, poster ${kb(poster)}`);
  }
}

// the stills: the other models' pictures and the printed pages, at phone sizes
if (!process.argv.includes('--skip-stills') && !only) {
  for (const id of ['seasons', 'heart', 'dna', 'solar-system', 'volcano']) {
    const out = path.join(outClips, `model-${id}.webp`);
    ff(['-i', path.join(root, 'apps/web/public/models', `${id}.jpg`), '-vf', 'scale=480:-2', '-c:v', 'libwebp', '-quality', '72', out]);
    console.log(`model-${id}: ${kb(out)}`);
  }
  const pages = [['ohm', path.join(pub, 'ohm-page-1000.webp')], ...Object.entries(scenes.PAGES).map(([name, p]) => [name, `${base}/api/files/${p.lesson}/page.jpg`])];
  for (const [name, src] of pages) {
    let file = src;
    if (src.startsWith('http')) { file = path.join(tmp, `${name}.jpg`); fs.writeFileSync(file, Buffer.from(await (await fetch(src)).arrayBuffer())); }
    for (const w of [640, 1000]) {
      if (name === 'ohm' && w === 1000) continue; // (kept as it is: index.html asks for it at once)
      const out = path.join(outPages, `${name}-${w}.webp`);
      ff(['-i', file, '-vf', `scale=${w}:-2`, '-c:v', 'libwebp', '-quality', w === 640 ? '74' : '70', out]);
      console.log(`pages/${name}-${w}: ${kb(out)}`);
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
await browser.close();
