// Walks through AR placement of a desk model with an emulated WebXR device (IWER, with a scanned room for hit tests):
// start AR, find a surface, tap to put the model down, walk a step, size it, use the steps, pick it up, leave AR.
// No phone is needed, and it says nothing about a real phone's camera: it checks our own code path.
//
//   mkdir /tmp/iwer && cd /tmp/iwer && npm init -y && npm i iwer @iwer/sem        (once; version 2.8 was used)
//   IWER_DIR=/tmp/iwer/node_modules node apps/web/scripts/desk-ar-check.mjs <base url> <model id | /diagrams/<figure>?3d=1> <out folder>
//
// The emulator has no "DOM overlay": it lays its camera picture over the page, so the page's buttons are clicked by
// script here. On a real phone they lie over the camera picture and are tapped.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(path.resolve(here, '../../server/package.json'));
const { chromium } = require('playwright');
const IW = process.env.IWER_DIR;
if (!IW || !fs.existsSync(path.join(IW, 'iwer/build/iwer.min.js'))) { console.error('Set IWER_DIR to a node_modules folder that has iwer and @iwer/sem (see the top of this file).'); process.exit(1); }
const [base, id, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const name = id.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
const results = [];
const note = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };

const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } });
await ctx.addInitScript({ path: path.join(IW, 'iwer/build/iwer.min.js') });
await ctx.addInitScript({ path: path.join(IW, '@iwer/sem/build/iwer-sem.min.js') });
const room = fs.readFileSync(path.join(IW, '@iwer/sem/captures/office_small.json'), 'utf8');
await ctx.addInitScript(`(() => {
  const dev = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false });
  dev.installRuntime({ forceInstall: true });
  dev.installSEM(IWER_SEM.SyntheticEnvironmentModule);
  dev.sem.loadEnvironment(${room});
  window.__xr = dev;
})();`);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/502/.test(m.text())) errors.push(m.text().slice(0, 240)); });
// a model id opens the model alone; a path ("/diagrams/<figure>?3d=1") opens the page a reader uses
await page.goto(id.startsWith('/') ? `${base}${id}` : `${base}/ar/${id}?lab=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__desk, null, { timeout: 30000 });
const phase = () => page.evaluate(() => window.__desk.phase);
const until = (p, ms = 8000) => page.waitForFunction((p) => window.__desk.phase === p, p, { timeout: ms }).then(() => true, () => false);

// the reader stands and looks down at the floor in front of them
await page.evaluate(() => { const d = window.__xr; d.position.set(0, 1.5, 0.5); d.quaternion.set(-0.435, 0, 0, 0.9005); });
await page.waitForFunction(() => /my desk/.test(document.querySelector('.dk-ar')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
const button = page.getByRole('button', { name: /on my desk/i });
note('the button offers AR on a device that has it', await button.count() === 1, await page.locator('.dk-ar').innerText().catch(() => 'no button'));
await button.click();
note('AR starts and looks for a surface, then finds one', await until('ready'), `phase ${await phase()}`);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(out, `${name}-ar-1-ring.png`) });
const hint = await page.locator('.dk-hint').first().innerText().catch(() => '');
note('the reader is told to tap', /tap/i.test(hint), hint);

// a tap: the trigger of the emulated controller is a "select"
const tap = async () => { await page.evaluate(() => window.__xr.controllers.right.updateButtonValue('trigger', 1)); await page.waitForTimeout(150); await page.evaluate(() => window.__xr.controllers.right.updateButtonValue('trigger', 0)); };
await tap();
note('a tap puts the model down', await until('placed'), `phase ${await phase()}`);
await page.waitForTimeout(900);
const placed = await page.evaluate(() => { const d = window.__desk; return { y: d.holder.position.y, x: d.holder.position.x, z: d.holder.position.z, visible: d.pivot.visible, scale: d.pivot.scale.x, anchor: !!d.anchor }; });
note('it stands on the surface that was found, at its own size', placed.visible && Math.abs(placed.scale - 1) < 0.02 && placed.y < 1.2, JSON.stringify(placed));
await page.screenshot({ path: path.join(out, `${name}-ar-2-placed.png`) });

// the reader walks a step to the side: the model stays where it was put
await page.evaluate(() => { const d = window.__xr; d.position.set(0.5, 1.4, 0.7); });
await page.waitForTimeout(500);
const after = await page.evaluate(() => { const d = window.__desk; return { x: d.holder.position.x, y: d.holder.position.y, z: d.holder.position.z }; });
note('it stays on its spot when the reader moves', Math.hypot(after.x - placed.x, after.y - placed.y, after.z - placed.z) < 0.02, JSON.stringify(after));
await page.screenshot({ path: path.join(out, `${name}-ar-3-moved.png`) });

// size and turn (what the two-finger and one-finger gestures call)
await page.evaluate(() => { const d = window.__desk; d.setScale(2); });
await page.waitForTimeout(300);
note('it can be made larger', Math.abs(await page.evaluate(() => window.__desk.pivot.scale.x) - 2) < 0.05);
// the lesson's buttons still work in AR
await page.evaluate(() => [...document.querySelectorAll('.dk-steps-nav button')].pop().click());
note('the steps work in AR', await page.evaluate(() => window.__desk.state.step) >= 1);

await page.evaluate(() => [...document.querySelectorAll('.dk-actions button')].find((b) => b.textContent.trim() === 'Move it').click());
note('"Move it" picks the model up and the ring comes back', await until('ready'), `phase ${await phase()}`);
await tap();
note('a second tap puts it down again', await until('placed'));

await page.evaluate(() => document.querySelector('.dk-top button[aria-label="Leave AR"]').click());
note('leaving AR brings the model back to the screen', await until('off'), `phase ${await phase()}`);
await page.waitForTimeout(800);
const back = await page.evaluate(() => { const d = window.__desk; return { holder: d.holder.position.toArray(), scale: d.pivot.scale.x, visible: d.pivot.visible }; });
note('on the screen it is whole again, at its own size', back.visible && Math.abs(back.scale - 1) < 0.02 && back.holder.every((v) => v === 0), JSON.stringify(back));
await page.screenshot({ path: path.join(out, `${name}-ar-4-back.png`) });
note('no errors on the page', errors.length === 0, [...new Set(errors)].join(' | '));
await browser.close();
const bad = results.filter((r) => !r).length;
console.log(bad ? `${bad} of ${results.length} FAILED` : `all ${results.length} checks passed`);
process.exit(bad ? 1 : 0);
