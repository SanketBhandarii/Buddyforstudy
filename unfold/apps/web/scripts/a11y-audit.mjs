// The accessibility audit: axe-core run in a real browser over the main routes, at a phone and a desktop size.
//
//   node apps/web/scripts/a11y-audit.mjs [--base http://localhost:8105] [--out report.json] [--shots dir] [--only home,lesson]
//     [--profile '{"contrast":"high","textScale":1.5}']   (a reader's accessibility settings, as lib/a11y.ts stores them)
//
// It needs a running server (see docs/V2_PLAN.md, section 8). Playwright is installed in apps/server, so it is loaded
// from there. Nothing is written to the server: learning events and metrics are answered here, and the tutor's voice
// session is refused, so a run costs nothing.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.resolve(here, '../../server/package.json'))('playwright');
const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg('base', 'http://localhost:8105');
const OUT = arg('out', '');
const SHOTS = arg('shots', '');
const ONLY = (arg('only', '') || '').split(',').filter(Boolean);
const LESSON = arg('lesson', '9aee2e9b-606b-4086-bb15-1f872b687149');
const PROFILE = arg('profile', '');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SIZES = [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1280, height: 800 }];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Scroll a page's own scroller to its end and back, so content that appears on scroll is there to be checked. */
async function scrollThrough(page, selector) {
  await page.evaluate(async (sel) => {
    const el = document.querySelector(sel); if (!el) return;
    for (let y = 0; y <= el.scrollHeight; y += Math.max(200, el.clientHeight * 0.8)) { el.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    el.scrollTo(0, 0);
  }, selector);
  await sleep(500);
}
const lessonReady = async (page) => { await page.waitForSelector('.experience.revealed', { timeout: 60000 }); await sleep(2500); };

/** Each state that is checked: where it is, who is looking, and how to get the page into that state. */
const STATES = [
  { name: 'home', path: '/', ready: async (page) => { await page.waitForSelector('.home', { timeout: 20000 }); await scrollThrough(page, '.home'); } },
  { name: 'scan', path: '/scan?sim=0.3', ready: async (page) => { await page.waitForSelector('.capture-actions, .capture-intro .actions', { timeout: 20000 }); await sleep(1500); } },
  { name: 'lesson', path: `/x/${LESSON}`, ready: lessonReady },
  { name: 'lesson-quiz', path: `/x/${LESSON}`, ready: async (page) => { await lessonReady(page); await page.click('.quiz-pill'); await page.waitForSelector('.quiz-option, .quiz-wait', { timeout: 30000 }); await page.waitForSelector('.quiz-option', { timeout: 60000 }).catch(() => {}); await sleep(600); } },
  { name: 'lesson-checks', path: `/x/${LESSON}`, ready: async (page) => { await lessonReady(page); await page.click('.seal'); await page.waitForSelector('.sheet-body', { timeout: 10000 }); await sleep(400); } },
  { name: 'app', path: '/app', reader: true, ready: async (page) => { await page.waitForSelector('.app-main', { timeout: 20000 }); await sleep(1200); } },
  { name: 'app-new', path: '/app', reader: true, ready: async (page) => { await page.waitForSelector('.app-main', { timeout: 20000 }); await sleep(800); await page.click('.new-btn:visible, .tab-new:visible'); await page.waitForSelector('.new-sheet', { timeout: 10000 }); await sleep(500); } },
  { name: 'books', path: '/books', ready: async (page) => { await page.waitForSelector('.site-main', { timeout: 20000 }); await sleep(1200); await scrollThrough(page, '.site-main'); } },
  { name: 'search', path: '/search', ready: async (page) => { await page.waitForSelector('.site-main', { timeout: 20000 }); await sleep(1200); } },
  { name: 'settings', path: '/settings/accessibility', ready: async (page) => { await page.waitForSelector('.site-main', { timeout: 20000 }); await sleep(1000); await scrollThrough(page, '.site-main'); } },
  // states that exist only once the accessibility work is in: skipped (and reported as absent) when their way in is missing
  { name: 'settings-panel', path: '/books', optional: '.a11y-btn[aria-haspopup]', ready: async (page) => { await page.waitForSelector('.site-main', { timeout: 20000 }); await sleep(600); await page.click('.a11y-btn'); await page.waitForSelector('.a11y-panel', { timeout: 10000 }); await sleep(500); } },
  { name: 'lesson-settings', path: `/x/${LESSON}`, optional: '.experience .a11y-btn', ready: async (page) => { await lessonReady(page); await page.click('.experience .a11y-btn'); await page.waitForSelector('.a11y-panel', { timeout: 10000 }); await sleep(500); } },
  { name: 'every-learner', path: '/settings/every-learner', optional: '.every-learner', ready: async (page) => { await page.waitForSelector('.every-learner', { timeout: 20000 }); await sleep(1500); await scrollThrough(page, '.site-main'); } },
];

async function newContext(browser, size, reader) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
  if (reader) await ctx.addInitScript(() => { try { localStorage.setItem('lb.devUser', 'a11y-audit'); } catch { /* the page still loads signed out */ } });
  if (PROFILE) await ctx.addInitScript((p) => { try { localStorage.setItem('lt.a11y', p); } catch { /* defaults */ } }, PROFILE);
  await ctx.route(/\/api\/progress$|\/api\/experiences\/[^/]+\/metrics$/, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }) : r.continue()));
  await ctx.routeWebSocket(/\/api\/live/, (ws) => ws.close());
  return ctx;
}

const browser = await chromium.launch();
const results = [];
for (const state of STATES) {
  if (ONLY.length && !ONLY.includes(state.name)) continue;
  for (const size of SIZES) {
    const ctx = await newContext(browser, size, state.reader);
    const page = await ctx.newPage();
    const entry = { state: state.name, size: size.name, path: state.path, violations: [], incomplete: 0, error: '' };
    try {
      await page.goto(BASE + state.path, { waitUntil: 'domcontentloaded' });
      if (state.optional) { await sleep(2500); if (!(await page.$(state.optional))) { entry.error = 'absent'; results.push(entry); await ctx.close(); continue; } }
      await state.ready(page);
      await page.addScriptTag({ content: axeSource });
      const r = await page.evaluate(async (tags) => await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] }), TAGS);
      entry.incomplete = r.incomplete.reduce((n, v) => n + v.nodes.length, 0);
      entry.violations = r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 160), why: (n.failureSummary || '').replace(/\s+/g, ' ').slice(0, 220) })) }));
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${state.name}-${size.name}.png`) }); }
    } catch (e) { entry.error = String(e?.message || e).split('\n')[0].slice(0, 200); }
    results.push(entry);
    await ctx.close();
  }
}
await browser.close();

// ---- the report: totals, then every finding grouped by rule
const checked = results.filter((r) => !r.error);
const nodes = (r) => r.violations.reduce((n, v) => n + v.nodes.length, 0);
const byImpact = {};
for (const r of checked) for (const v of r.violations) byImpact[v.impact] = (byImpact[v.impact] || 0) + v.nodes.length;
const totals = { states: checked.length, rules: checked.reduce((n, r) => n + r.violations.length, 0), nodes: checked.reduce((n, r) => n + nodes(r), 0), byImpact, incomplete: checked.reduce((n, r) => n + r.incomplete, 0) };
console.log(`axe: ${totals.nodes} failing elements in ${totals.rules} rule failures over ${totals.states} states (${Object.entries(byImpact).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}); ${totals.incomplete} need a manual look`);
for (const r of results) {
  if (r.error) { console.log(`\n${r.state} (${r.size}): ${r.error === 'absent' ? 'not built yet' : `ERROR ${r.error}`}`); continue; }
  console.log(`\n${r.state} (${r.size}): ${nodes(r)} failing elements`);
  for (const v of r.violations) {
    console.log(`  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`);
    for (const n of v.nodes.slice(0, 6)) console.log(`      ${n.target}`);
    if (v.nodes.length > 6) console.log(`      and ${v.nodes.length - 6} more`);
  }
}
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), tags: TAGS, totals, results }, null, 2)); console.log(`\nwritten to ${OUT}`); }
