// Makes the stored files of the desk models ("On your desk", /ar) and puts them in apps/web/public/models/:
//   index.json     what each model is (the server reads it for page titles, share previews and the sitemap)
//   <id>.jpg       the model's picture (the gallery card, the share preview, the plain version)
//   <id>.usdz      the model for Apple's AR viewer on iPhone and iPad, with one loop of its motion recorded
// It opens each model's page in a real browser, so the web app must be running (the dev server, or a built one):
//   pnpm --filter @living-book/web exec vite --port 5183      (in another terminal)
//   node apps/web/scripts/desk-store.mjs http://localhost:5183 [id ...]      (no ids: every model)
// Each .usdz is checked with Apple's `usdchecker --arkit` when that tool is on this machine.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(path.resolve(here, '../../server/package.json'));
const { chromium } = require('playwright');
const sharp = require('sharp');
const PAPER = '#fdfbf7';
const [base, ...only] = process.argv.slice(2);
if (!base) { console.error('usage: node desk-store.mjs <base url> [id ...]'); process.exit(1); }
const out = path.resolve(here, '../public/models');
fs.mkdirSync(out, { recursive: true });
const has = (tool) => { try { execFileSync('which', [tool], { stdio: 'ignore' }); return true; } catch { return false; } };
const checker = has('usdchecker');

const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 2 });
const first = await ctx.newPage();
await first.goto(`${base}/ar/seasons?lab=1`, { waitUntil: 'domcontentloaded' });
await first.waitForFunction(() => Array.isArray(window.__deskList), null, { timeout: 30000 });
const list = await first.evaluate(() => window.__deskList);
await first.close();
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(list.map(({ posterStep, ...m }) => m), null, 1) + '\n');
console.log(`${list.length} models in index.json`);

let bad = 0;
for (const m of list) {
  if (only.length && !only.includes(m.id)) continue;
  const page = await ctx.newPage();
  const notes = [];
  page.on('pageerror', (e) => notes.push(String(e).slice(0, 200)));
  await page.goto(`${base}/ar/${m.id}?poster`, { waitUntil: 'domcontentloaded' });
  const ok = await page.waitForFunction(() => !!window.__desk && !!window.__deskUsdz, null, { timeout: 30000 }).then(() => true, () => false);
  if (!ok) { console.log(`FAIL ${m.id}: the model did not start ${notes.join(' | ')}`); bad++; await page.close(); continue; }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(3200); // the step's motion has settled
  // the picture: the model alone on plain paper, cut close to the model, then set in a 4:3 frame with a margin
  const shot = await page.screenshot({ type: 'png' });
  const cut = await sharp(shot).trim({ background: PAPER, threshold: 14 }).toBuffer({ resolveWithObject: true });
  const W = 960, H = 720, room = 0.86;
  const fit = await sharp(cut.data).resize({ width: Math.round(W * room), height: Math.round(H * room), fit: 'inside', withoutEnlargement: false }).toBuffer({ resolveWithObject: true });
  const left = Math.round((W - fit.info.width) / 2), top = Math.round((H - fit.info.height) / 2);
  await sharp({ create: { width: W, height: H, channels: 3, background: PAPER } }).composite([{ input: fit.data, left, top }]).jpeg({ quality: 86 }).toFile(path.join(out, `${m.id}.jpg`));
  const b64 = await page.evaluate(() => window.__deskUsdz()).catch((e) => { notes.push(String(e).slice(0, 200)); return ''; });
  await page.close();
  if (!b64) { console.log(`FAIL ${m.id}: no file for Apple's AR viewer ${notes.join(' | ')}`); bad++; continue; }
  const file = path.join(out, `${m.id}.usdz`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  let check = 'not checked (no usdchecker here)';
  if (checker) { try { const r = execFileSync('usdchecker', ['--arkit', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); check = /Success/.test(r) ? 'passes usdchecker --arkit' : `usdchecker: ${r.trim().split('\n').pop()}`; } catch (e) { check = `usdchecker FAILED: ${String(e.stdout || e.message).trim().split('\n').slice(-2).join(' ')}`; bad++; } }
  console.log(`ok   ${m.id}: picture ${(fs.statSync(path.join(out, `${m.id}.jpg`)).size / 1024).toFixed(0)} kB, usdz ${(fs.statSync(file).size / 1024).toFixed(0)} kB, ${check}${notes.length ? ` | ${notes.join(' | ')}` : ''}`);
}
await browser.close();
process.exit(bad ? 1 : 0);
