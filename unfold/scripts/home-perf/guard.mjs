// A pass/fail guard for the light homepage (phones): it fails when the page does any of the things that made it hang on
// real phones, whatever a computer's frame times say. Checked while a phone-sized touch browser scrolls the whole page
// in flicks with rests between them:
//
//   - a WebGL context is made (any canvas.getContext('webgl'/'webgl2'))
//   - a script of the live renderers is fetched: three.js, PixiJS and the lesson renderer, the desk models, the computer's
//     story and its later parts (their chunk names are matched)
//   - a requestAnimationFrame callback runs in the 2 s of quiet after a part has settled (3.5 s after the scroll stopped)
//   - a style attribute is written while the page scrolls (something placed from the scroll position by script)
//   - more than one video plays at once, or a video far off the screen still holds its file
//   - a touch or wheel listener that is not passive, scroll snapping or smooth scrolling on the scroller, a sticky
//     element that is moved
// It also says how many bytes and requests come before the first screen is alive and over the whole scroll.
//
// usage: node scripts/home-perf/guard.mjs <base url> [--size 390x844] [--webkit] [--json out.json]
//   needs: playwright (apps/server's). Exit code 1 when a check fails.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'apps/server/package.json'));
const pw = require('playwright');
const base = process.argv[2];
if (!base) { console.error('usage: node scripts/home-perf/guard.mjs <base url> [--size 390x844] [--webkit] [--json out.json]'); process.exit(1); }
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const webkit = process.argv.includes('--webkit');
const [W, H] = arg('size', '390x844').split('x').map(Number);

// the chunks a phone must never fetch: the renderers' own, and every desk model's build
const models = fs.readdirSync(path.join(root, 'apps/web/src/desk/models')).filter((f) => f.endsWith('.ts') && !f.endsWith('.meta.ts')).map((f) => f.replace(/\.ts$/, ''));
const heavy = ['three\\.core', 'three\\.module', 'SceneRenderer', 'browserAll', 'webworkerAll', 'CanvasPool', 'GraphicsContext', 'RenderTargetSystem', 'getTexelRangeRects', 'getTextureBatchBindGroup', 'GCManagedHash', 'canvasUtils', 'Filter', 'desk3d', 'ShelfWorld', 'kit', 'Story', 'HomeMore', ...models.map((m) => m.replace(/[-.]/g, '\\$&'))];
const forbidden = new RegExp(`/assets/(${heavy.join('|')})-[A-Za-z0-9_-]{8}\\.js$`);

const browser = await (webkit ? pw.webkit : pw.chromium).launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: !webkit, hasTouch: true });
await ctx.addInitScript(() => {
  const g = (window.__guard = { webgl: 0, raf: [], style: [], scrolls: 0, scrolling: false, listeners: [] });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { if (/webgl/.test(String(type))) g.webgl++; return get.call(this, type, ...rest); };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => { const where = (new Error().stack || '').split('\n').slice(2, 5).map((l) => l.trim()).join(' | ').slice(0, 300); return raf((t) => { g.raf.push({ t: performance.now(), where }); fn(t); }); };
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (/^(touchstart|touchmove|wheel|mousewheel)$/.test(type)) {
      const passive = typeof opts === 'object' && opts !== null && opts.passive === true;
      // (browsers make these passive by themselves on window, document and body; anything else must say so)
      const byDefault = this === window || this === document || this === document.body || this === document.documentElement;
      if (!passive && !byDefault) g.listeners.push(`${type} on ${this.nodeName || 'window'}`);
    }
    return add.call(this, type, fn, opts);
  };
  addEventListener('scroll', () => { g.scrolls++; }, { capture: true, passive: true });
  addEventListener('DOMContentLoaded', () => {
    new MutationObserver((ms) => { if (g.scrolling) for (const m of ms) g.style.push(`${m.target.nodeName.toLowerCase()}.${String(m.target.className).split(' ')[0]}`); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['style'], subtree: true });
  });
});
const page = await ctx.newPage();
const net = [], errors = [];
const t0 = Date.now();
page.on('requestfinished', async (rq) => { try { const s = await rq.sizes(); net.push({ url: rq.url(), type: rq.resourceType(), bytes: s.responseBodySize + s.responseHeadersSize, at: Date.now() - t0 }); } catch { /* gone */ } });
page.on('request', (rq) => { if (forbidden.test(new URL(rq.url()).pathname)) net.push({ url: rq.url(), forbidden: true, at: Date.now() - t0, bytes: 0 }); });
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto(base, { waitUntil: 'load' });
// the first screen is alive when the homepage says so (its page is there; on a computer, its lesson draws)
await page.waitForFunction(() => window.__homeReady || document.querySelector('.st-stage.is-alive'), null, { timeout: 15000 }).catch(() => {});
const readyAt = Date.now() - t0;
const tier = await page.evaluate(() => document.documentElement.dataset.home);
const first = { bytes: net.filter((n) => n.at <= readyAt).reduce((a, n) => a + n.bytes, 0), requests: net.filter((n) => n.at <= readyAt && !n.forbidden).length, ms: readyAt };
await page.waitForTimeout(3000);

const fails = [], notes = [];
const scroller = await page.evaluate(() => {
  const m = document.querySelector('main.hm'), doc = !m || getComputedStyle(m).overflowY === 'visible';
  const el = doc ? document.documentElement : m, s = getComputedStyle(el);
  const sticky = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'sticky').map((e) => ({ name: `${e.nodeName.toLowerCase()}.${String(e.className).split(' ')[0]}`, transform: getComputedStyle(e).transform }));
  return { doc, snap: s.scrollSnapType, behavior: s.scrollBehavior, sticky };
});
if (scroller.snap && scroller.snap !== 'none') fails.push(`scroll snapping on the scroller: ${scroller.snap}`);
if (scroller.behavior === 'smooth') fails.push('smooth scrolling on the scroller');
for (const s of scroller.sticky) if (s.transform && s.transform !== 'none') fails.push(`a sticky element is moved: ${s.name} (${s.transform})`);

// the walk: a flick, a rest; after each rest the quiet is watched for animation frames
await page.mouse.move(W / 2, H / 2);
let maxPlaying = 0, idleRaf = 0, holding = 0;
const idleWhere = new Set();
const height = () => page.evaluate(() => Math.max(document.scrollingElement.scrollHeight, document.querySelector('main.hm')?.scrollHeight ?? 0));
const y = () => page.evaluate(() => Math.max(document.scrollingElement.scrollTop, document.querySelector('main.hm')?.scrollTop ?? 0));
const videos = () => page.evaluate(() => {
  const vs = [...document.querySelectorAll('video')];
  const playing = vs.filter((v) => !v.paused && !v.ended && v.readyState > 2).length;
  // a video more than two screens away that still has its file
  const far = vs.filter((v) => { const r = v.getBoundingClientRect(); return (r.bottom < -2 * innerHeight || r.top > 3 * innerHeight) && v.getAttribute('src'); }).length;
  return { playing, far };
});
for (let stop = 0; stop < 60; stop++) {
  await page.evaluate(() => { window.__guard.scrolling = true; });
  for (let i = 0; i < 15; i++) {
    if (webkit) await page.evaluate(() => window.scrollBy(0, 60)); else await page.mouse.wheel(0, 60);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.__guard.scrolling = false; });
  for (let k = 0; k < 7; k++) { const v = await videos(); maxPlaying = Math.max(maxPlaying, v.playing); holding = Math.max(holding, v.far); await page.waitForTimeout(500); }
  const n0 = await page.evaluate(() => window.__guard.raf.length);
  await page.waitForTimeout(2000);
  const after = await page.evaluate((n0) => window.__guard.raf.slice(n0), n0);
  idleRaf += after.length; after.slice(0, 3).forEach((r) => idleWhere.add(r.where));
  if ((await y()) + H >= (await height()) - 4) break;
}
const g = await page.evaluate(() => ({ webgl: window.__guard.webgl, style: [...new Set(window.__guard.style)].slice(0, 8), styleCount: window.__guard.style.length, listeners: window.__guard.listeners, raf: window.__guard.raf.length }));

const bad = net.filter((n) => n.forbidden).map((n) => path.basename(new URL(n.url).pathname));
if (tier !== 'light') notes.push(`the page is on the '${tier}' tier: these checks are for the light homepage`);
if (g.webgl) fails.push(`${g.webgl} WebGL context(s) made`);
if (bad.length) fails.push(`live renderer code fetched: ${[...new Set(bad)].join(', ')}`);
if (idleRaf) fails.push(`${idleRaf} animation frame callback(s) in the quiet after a part settled: ${[...idleWhere].slice(0, 3).join(' || ')}`);
if (g.styleCount) fails.push(`${g.styleCount} style attribute write(s) while scrolling: ${g.style.join(', ')}`);
if (maxPlaying > 1) fails.push(`${maxPlaying} videos played at once`);
if (holding) fails.push(`${holding} video(s) far off the screen still hold their file`);
if (g.listeners.length) fails.push(`touch or wheel listeners that are not passive: ${[...new Set(g.listeners)].join(', ')}`);
if (errors.length) fails.push(`page errors: ${errors.slice(0, 3).join(' | ')}`);

const whole = { bytes: net.reduce((a, n) => a + n.bytes, 0), requests: net.filter((n) => !n.forbidden).length };
const js = net.filter((n) => n.type === 'script' && n.at <= readyAt).reduce((a, n) => a + n.bytes, 0);
const result = { base, size: `${W}x${H}`, engine: webkit ? 'webkit' : 'chromium', tier, scroller: scroller.doc ? 'document' : 'main.hm', first: { ...first, js }, whole, rafTotal: g.raf, fails, notes };
if (arg('json', null)) fs.writeFileSync(arg('json'), JSON.stringify(result, null, 2));
console.log(`${base} ${W}x${H} ${result.engine}, tier ${tier}, scroller ${result.scroller}`);
console.log(`first screen alive at ${first.ms} ms: ${Math.round(first.bytes / 1024)} KB in ${first.requests} requests (scripts ${Math.round(js / 1024)} KB); whole scroll ${Math.round(whole.bytes / 1024)} KB in ${whole.requests} requests`);
for (const n of notes) console.log('note:', n);
if (fails.length) { console.log('FAIL'); for (const f of fails) console.log(' -', f); } else console.log('PASS: no WebGL, no live renderer code, no animation frames in the quiet, no style writes while scrolling, one video at a time');
await browser.close();
process.exit(fails.length ? 1 : 0);
