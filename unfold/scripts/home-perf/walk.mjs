// Pictures down the homepage, page errors, sideways overflow and an axe check, at a phone's size (or any size).
//
// usage: node scripts/home-perf/walk.mjs <base url> <out folder> [--size 390x844] [--mobile] [--webkit] [--shots 14]
//        [--reduced] [--big-text] [--wait 3500]
//   --mobile   a touch phone (isMobile, hasTouch, pixel ratio 3)      --reduced   prefers-reduced-motion
//   --big-text the reader's text at 1.5x (the app's own setting)      --webkit    Playwright's WebKit (not iOS Safari)
//   needs: playwright (apps/server's) and axe-core (apps/web's)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'apps/server/package.json'));
const pw = require('playwright');
const axePath = createRequire(path.join(root, 'apps/web/package.json')).resolve('axe-core/axe.min.js');
const base = process.argv[2], out = process.argv[3];
if (!base || !out) { console.error('usage: node scripts/home-perf/walk.mjs <base url> <out folder> [--size 390x844] [--mobile] [--webkit] [--shots 14] [--reduced] [--big-text]'); process.exit(1); }
const has = (n) => process.argv.includes(`--${n}`);
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '390x844').split('x').map(Number);
const shots = Number(arg('shots', '14')), wait = Number(arg('wait', '3500'));
fs.mkdirSync(out, { recursive: true });

const browser = await (has('webkit') ? pw.webkit : pw.chromium).launch();
const ctx = await browser.newContext({
  viewport: { width: W, height: H }, deviceScaleFactor: has('mobile') ? 3 : 1, isMobile: has('mobile') && !has('webkit'), hasTouch: has('mobile'),
  reducedMotion: has('reduced') ? 'reduce' : 'no-preference',
});
if (has('big-text')) await ctx.addInitScript(() => { try { localStorage.setItem('lt.a11y', JSON.stringify({ textScale: 1.5 })); } catch { /* none */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`); });
await page.goto(base, { waitUntil: 'load' });
await page.waitForTimeout(wait);

const scroller = () => page.evaluate(() => {
  const m = document.querySelector('main.hm');
  const doc = !m || getComputedStyle(m).overflowY === 'visible';
  return { doc, h: doc ? document.scrollingElement.scrollHeight : m.scrollHeight };
});
const scrollTo = (y) => page.evaluate((y) => { const m = document.querySelector('main.hm'); if (m && getComputedStyle(m).overflowY !== 'visible') m.scrollTo(0, y); else window.scrollTo(0, y); }, y);
const overflow = [];
let { h, doc } = await scroller();
for (let i = 0; i < shots; i++) {
  const y = Math.round((i / Math.max(1, shots - 1)) * Math.max(0, h - H));
  // walk there in steps, as a reader would (parts start when they come into view)
  await scrollTo(y); await page.waitForTimeout(i === 0 ? 300 : wait);
  ({ h } = await scroller());
  await page.screenshot({ path: path.join(out, `${String(i).padStart(2, '0')}.png`) });
  const wide = await page.evaluate((W) => {
    const bad = [];
    for (const el of document.querySelectorAll('main.hm *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > W + 1 && !el.closest('.ls, .hm-story-row, .hm-covers ul, [aria-hidden="true"]')) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right ${Math.round(r.right)}`);
      if (bad.length > 5) break;
    }
    return { page: document.scrollingElement.scrollWidth > W + 1 ? document.scrollingElement.scrollWidth : 0, bad };
  }, W);
  if (wide.page || wide.bad.length) overflow.push({ at: y, ...wide });
}
await page.addScriptTag({ path: axePath });
const axe = await page.evaluate(async () => {
  const r = await window.axe.run(document, { resultTypes: ['violations'] });
  return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, first: v.nodes[0]?.target?.join(' ') }));
});
const result = { base, size: `${W}x${H}`, engine: has('webkit') ? 'webkit' : 'chromium', scroller: doc ? 'document' : 'main.hm', height: h, errors, overflow, axe };
fs.writeFileSync(path.join(out, 'walk.json'), JSON.stringify(result, null, 2));
console.log(`${base} ${W}x${H} ${result.engine}: scroller ${result.scroller}, height ${h}, errors ${errors.length}, overflow ${overflow.length}, axe ${axe.length}`);
if (errors.length) console.log(errors.slice(0, 8));
if (overflow.length) console.log(JSON.stringify(overflow.slice(0, 4)));
if (axe.length) console.log(axe);
await browser.close();
