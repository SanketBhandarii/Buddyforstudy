// Browser regression check against the local dev server; audio/API delays are deterministic fixtures.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const base = process.env.LESSON_WEB_URL || 'http://localhost:5173';
const id = '3d9040a1-fbb1-4978-b989-3176a27e9a4d';
const rec = JSON.parse(await fs.readFile(`.data/experiences/${id}/record.json`, 'utf8'));
// Twenty seconds of silence exercises actual browser decoding, completion, and offset handling.
const wav = Buffer.alloc(44 + 16000 * 2 * 20);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('lb.mic', 'voice'));
await page.route(`**/api/experiences/${id}`, (route) => route.fulfill({ json: rec }));
let first = true, releaseFirst, releaseAsk;
await page.route('**/explain', async (route) => {
  const body = route.request().postDataJSON();
  if (first) { first = false; await new Promise((r) => { releaseFirst = r; }); }
  await route.fulfill({ json: { explanation: rec.scene.steps[body.stepIndex].narration, audioBase64: wav.toString('base64') } }).catch(() => {});
});
await page.route('**/ask', async (route) => {
  await new Promise((r) => { releaseAsk = r; });
  await route.fulfill({ json: { transcript: 'A delayed question', answer: 'STALE ANSWER MUST NOT PLAY', audioBase64: wav.toString('base64') } }).catch(() => {});
});
const state = () => page.evaluate(() => window.__lbState());
const until = async (fn, name) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`Timed out: ${name}`); };
try {
  await page.goto(`${base}/x/${id}?debug`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Pause', exact: true }).waitFor({ timeout: 60000 });
  await until(() => !!releaseFirst, 'first explanation requested');
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await until(async () => (await state())?.step === 1, 'step 2');
  releaseFirst();
  await until(async () => (await page.locator('.caption').innerText()).includes('macroscopic'), 'current caption');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await state(); await page.waitForTimeout(500);
  assert.equal((await state()).step, 1); assert.equal((await state()).t, paused.t);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  assert.equal((await state()).step, 1);
  await page.locator('.caption').click(); assert.equal((await state()).step, 1, 'caption clicks must not advance');
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await until(async () => (await state())?.step === 0, 'replay starts at step one');
  await page.locator('#ask-input').fill('Why does heat flow?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await until(() => !!releaseAsk, 'question sent');
  await page.getByRole('button', { name: 'Replay', exact: true }).click(); releaseAsk();
  await page.waitForTimeout(500);
  assert.equal((await state()).step, 0); assert.ok(!(await page.locator('.caption').innerText()).includes('STALE ANSWER'));
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page.getByRole('button', { name: 'Stop & Send', exact: true }).waitFor();
  await page.waitForTimeout(1700);
  assert.ok(await page.getByRole('button', { name: 'Stop & Send', exact: true }).isVisible(), 'normal pauses must not send a recording');
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  assert.equal(await page.locator('#mic-level').count(), 0);
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await until(async () => (await page.locator('.caption').innerText()).includes('Figure 4.3'), 'diagram explanation');
  await page.waitForTimeout(600);
  await page.screenshot({ path: '.data/lesson-flow-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: '.data/lesson-flow-mobile.png' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, 'mobile must not overflow horizontally');
  assert.deepEqual(errors, []);
  console.log('PASS: stale narration, pause/resume, caption clicks, replay, cancelled answers, manual microphone send, desktop and mobile layout.');
} finally { await browser.close(); }
