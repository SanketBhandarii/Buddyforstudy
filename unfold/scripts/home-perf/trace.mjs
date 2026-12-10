// Chrome tracing over a scripted scroll of the homepage, as a phone would scroll it: what the compositor did (frames
// drawn, frames dropped, long gaps between drawn frames) and where the time went (Paint, Raster, Layout, Style, Script,
// Image decode), part by part. This sees raster and the compositor, which counting requestAnimationFrame gaps does not.
// It still runs on a computer: a real phone's GPU, video decoder and iOS Safari are not here (see /?perf=1 for those).
//
// usage: node scripts/home-perf/trace.mjs <base url> <out.json> [--size 390x844] [--cpu 4] [--dpr 3] [--keep-trace] [--css '<rules>']
//   needs: playwright (apps/server's). The page's parts are found by their <section id>; the part in the middle of the
//   screen at each moment is written into the trace (console.timeStamp) so the numbers can be split by part.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(root, 'apps/server/package.json'));
const { chromium } = require('playwright');

const base = process.argv[2], out = process.argv[3];
if (!base || !out) { console.error('usage: node scripts/home-perf/trace.mjs <base url> <out.json> [--size 390x844] [--cpu 4] [--dpr 3] [--keep-trace]'); process.exit(1); }
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '390x844').split('x').map(Number);
const cpu = Number(arg('cpu', '4')), dpr = Number(arg('dpr', '3'));
// --css '<rules>': a stylesheet added to the page, to compare one change against the page as it is (A/B)
const css = arg('css', '');

const browser = await chromium.launch({ args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({
  viewport: { width: W, height: H }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
});
if (css) await ctx.addInitScript((css) => { addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }); }, css);
await ctx.addInitScript(() => {
  // the part in the middle of the screen, written into the trace when it changes
  addEventListener('DOMContentLoaded', () => {
    let cur = '';
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting && e.target.id !== cur) { cur = e.target.id; console.timeStamp(`part:${cur}`); }
    }, { rootMargin: '-50% 0px -50% 0px' });
    const look = () => document.querySelectorAll('section[id]').forEach((s) => { if (!s.dataset.traced) { s.dataset.traced = '1'; io.observe(s); } });
    look(); new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  });
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });

// what is fetched, and when
const net = [];
const t0 = Date.now();
page.on('requestfinished', async (rq) => {
  try { const s = await rq.sizes(); net.push({ url: rq.url(), type: rq.resourceType(), bytes: s.responseBodySize + s.responseHeadersSize, at: Date.now() - t0 }); } catch { /* gone */ }
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));

const cats = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'cc', 'viz', 'gpu', 'benchmark', 'toplevel', 'v8.execute', 'blink', 'loading'];
const chunks = [];
cdp.on('Tracing.dataCollected', (e) => chunks.push(...e.value));
await cdp.send('Tracing.start', { categories: cats.join(','), transferMode: 'ReportEvents' });

await page.goto(base, { waitUntil: 'load' });
const loadAt = Date.now() - t0;
await page.waitForTimeout(4000);
const firstBytes = net.filter((n) => n.at <= loadAt + 4000).reduce((a, n) => a + n.bytes, 0);

// the scroll: a flick of about 900 px, then a rest, down the whole page (the wheel goes to whatever scrolls)
await page.mouse.move(W / 2, H / 2);
const heightOf = () => page.evaluate(() => Math.max(document.scrollingElement.scrollHeight, document.querySelector('main.hm')?.scrollHeight ?? 0));
const yOf = () => page.evaluate(() => Math.max(document.scrollingElement.scrollTop, document.querySelector('main.hm')?.scrollTop ?? 0));
const scrollStart = Date.now() - t0;
for (let guard = 0; guard < 200; guard++) {
  await page.evaluate(() => console.timeStamp('flick:start'));
  for (let i = 0; i < 15; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(16); }
  await page.waitForTimeout(150);
  await page.evaluate(() => console.timeStamp('flick:end'));
  await page.waitForTimeout(550);
  const y = await yOf(), h = await heightOf();
  if (y + H >= h - 4) break;
}
await page.waitForTimeout(1500);
const scrollEnd = Date.now() - t0;

await cdp.send('Tracing.end');
await new Promise((r) => cdp.once('Tracing.tracingComplete', r));
if (process.argv.includes('--keep-trace')) fs.writeFileSync(out.replace(/\.json$/, '') + '.trace.json', JSON.stringify({ traceEvents: chunks }));

// ---- reading the trace
const ev = chunks;
const marks = ev.filter((e) => e.name === 'TimeStamp' && String(e.args?.data?.message ?? '').startsWith('part:')).map((e) => ({ ts: e.ts, part: e.args.data.message.slice(5) })).sort((a, b) => a.ts - b.ts);
const partAt = (ts) => { let p = 'top'; for (const m of marks) { if (m.ts <= ts) p = m.part; else break; } return p; };
// the renderer process that ran the page: the one with the most Paint events
const pidCount = new Map();
for (const e of ev) if (e.name === 'Paint') pidCount.set(e.pid, (pidCount.get(e.pid) ?? 0) + 1);
const pid = [...pidCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
const scrollTs0 = marks[0]?.ts ?? 0;

const per = {};
const slot = (p) => (per[p] ??= { ms: { Paint: 0, Raster: 0, Layout: 0, Style: 0, Script: 0, Decode: 0, Layerize: 0, Commit: 0 }, drawn: 0, dropped: 0, begun: 0, gaps50: 0, gaps100: 0, gaps250: 0, worstGap: 0, longTasks: 0 });
const NAME = { Paint: 'Paint', RasterTask: 'Raster', Layout: 'Layout', UpdateLayoutTree: 'Style', FunctionCall: 'Script', EvaluateScript: 'Script', 'Decode Image': 'Decode', ImageDecodeTask: 'Decode', Layerize: 'Layerize', Commit: 'Commit' };
for (const e of ev) {
  if (e.ph !== 'X' || !e.dur) continue;
  const k = NAME[e.name];
  if (k && (k === 'Raster' || k === 'Decode' || e.pid === pid)) slot(partAt(e.ts)).ms[k] += e.dur / 1000;
  if (e.name === 'RunTask' && e.pid === pid && e.dur > 50000 && e.ts >= scrollTs0) slot(partAt(e.ts)).longTasks++;
}
// frames: the compositor's own record (DrawFrame: a frame drawn; DroppedFrame: one it gave up; BeginFrame: one it began)
const draws = [];
for (const e of ev) {
  if (e.pid !== pid && !(e.name === 'DrawFrame' || e.name === 'DroppedFrame')) continue;
  if (e.ts < scrollTs0) continue;
  if (e.name === 'DrawFrame' && e.pid === pid) { slot(partAt(e.ts)).drawn++; draws.push(e.ts); }
  else if (e.name === 'DroppedFrame' && e.pid === pid) slot(partAt(e.ts)).dropped++;
  else if (e.name === 'BeginFrame' && e.pid === pid) slot(partAt(e.ts)).begun++;
}
draws.sort((a, b) => a - b);
// (a gap during a rest, when nothing changes, is not a dropped frame: only gaps inside a flick are counted)
const flicks = [];
for (const e of ev.filter((x) => x.name === 'TimeStamp' && String(x.args?.data?.message ?? '').startsWith('flick:')).sort((a, b) => a.ts - b.ts)) {
  if (e.args.data.message === 'flick:start') flicks.push([e.ts, Infinity]); else if (flicks.length) flicks[flicks.length - 1][1] = e.ts;
}
const inFlick = (a, b) => flicks.some(([s0, s1]) => a >= s0 && b <= s1);
for (let i = 1; i < draws.length; i++) {
  const g = (draws[i] - draws[i - 1]) / 1000, s = slot(partAt(draws[i]));
  if (!inFlick(draws[i - 1], draws[i])) continue;
  if (g > 50) s.gaps50++; if (g > 100) s.gaps100++; if (g > 250) s.gaps250++;
  s.worstGap = Math.max(s.worstGap, Math.round(g));
}
for (const p of Object.values(per)) for (const k of Object.keys(p.ms)) p.ms[k] = Math.round(p.ms[k]);

const bytesBy = (f) => net.filter(f).reduce((a, n) => a + n.bytes, 0);
const result = {
  base, size: `${W}x${H}`, cpu, dpr, loadMs: loadAt, scrollMs: scrollEnd - scrollStart,
  bytes: { firstScreen: firstBytes, whole: bytesBy(() => true), js: bytesBy((n) => n.type === 'script'), media: bytesBy((n) => n.type === 'media'), image: bytesBy((n) => n.type === 'image') },
  requests: { firstScreen: net.filter((n) => n.at <= loadAt + 4000).length, whole: net.length },
  scripts: net.filter((n) => n.type === 'script').map((n) => `${path.basename(new URL(n.url).pathname)} ${Math.round(n.bytes / 1024)}KB @${n.at}ms`),
  images: net.filter((n) => n.type === "image").map((n) => `${new URL(n.url).pathname.slice(0, 70)} ${Math.round(n.bytes / 1024)}KB @${n.at}ms`),
  media: net.filter((n) => n.type === 'media' || /\.mp4/.test(n.url)).map((n) => `${new URL(n.url).pathname} ${Math.round(n.bytes / 1024)}KB @${n.at}ms`),
  errors, parts: per,
};
const total = { drawn: 0, dropped: 0, gaps50: 0, gaps100: 0, gaps250: 0, worstGap: 0, longTasks: 0, ms: {} };
for (const p of Object.values(per)) {
  for (const k of ['drawn', 'dropped', 'gaps50', 'gaps100', 'gaps250', 'longTasks']) total[k] += p[k];
  total.worstGap = Math.max(total.worstGap, p.worstGap);
  for (const [k, v] of Object.entries(p.ms)) total.ms[k] = (total.ms[k] ?? 0) + v;
}
result.total = total;
fs.writeFileSync(out, JSON.stringify(result, null, 2));
console.log(`${base} ${W}x${H} cpu x${cpu}: load ${loadAt} ms, first screen ${Math.round(firstBytes / 1024)} KB in ${result.requests.firstScreen} requests, whole scroll ${Math.round(result.bytes.whole / 1024)} KB in ${net.length} requests`);
console.log('part'.padEnd(16), 'drawn dropped gap>50 >100 >250 worst long | Paint Raster Layout Style Script Decode');
for (const [k, p] of Object.entries({ ...per, TOTAL: total })) console.log(k.padEnd(16), String(p.drawn).padStart(5), String(p.dropped).padStart(7), String(p.gaps50).padStart(6), String(p.gaps100).padStart(4), String(p.gaps250).padStart(4), String(p.worstGap).padStart(5), String(p.longTasks).padStart(4), '|', ['Paint', 'Raster', 'Layout', 'Style', 'Script', 'Decode'].map((m) => String(p.ms[m] ?? 0).padStart(5)).join(' '));
if (errors.length) console.log('page errors:', errors);
await browser.close();
