// Runs the lesson pipeline in this process (no server) on one page and prints what the reader would get: the first
// feedback, the verification of each version, and any error. For the paths an evaluation run never takes:
//   a photo the triage refuses:       pnpm exec tsx scripts/pipeline-paths.mts blank
//   the verify model failing:         VERIFY_MODEL=gemini-none VERIFY_FALLBACK=gemini-none QUIZ_WARM=0 \
//                                       pnpm exec tsx scripts/pipeline-paths.mts <page.jpg>
// (STORE=local; LB_USE_GCLOUD_TOKEN, LB_ENV_FILE, SPEND_LEDGER and SPEND_WHO as for the other scripts.)
import fs from 'node:fs';
import sharp from 'sharp';
import { runPipeline } from '../src/pipeline.js';

const arg = process.argv[2] ?? '';
const image = arg === 'blank'
  ? await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 236, g: 232, b: 222 } } }).jpeg().toBuffer()
  : fs.readFileSync(arg);
const t0 = Date.now();
try {
  await runPipeline({ image, mime: 'image/jpeg', ownerId: 'eval' }, (e) => {
    if (e.type === 'quick-partial' || e.type === 'quick') console.log(`${e.t} ms ${e.type} ${JSON.stringify(e.data).slice(0, 120)}`);
    if (e.type === 'verification') console.log(`${e.t} ms verification v${e.version}: ${e.data.status}, ${e.data.checks.length} checks (${e.data.checks.filter((c) => !c.pass).length} failed), confidence on ${e.data.checks.filter((c) => typeof c.confidence === 'number').length}: ${e.data.summary}`);
    if (e.type === 'stage' && e.status === 'error') console.log(`${e.t} ms stage ${e.stage} error: ${e.detail?.slice(0, 120)}`);
    if (e.type === 'error') console.log(`${e.t} ms error: ${e.message}`);
  });
  console.log(`done in ${Date.now() - t0} ms`);
} catch (e: any) { console.log(`refused after ${Date.now() - t0} ms: ${e.message}`); }
process.exit(0);
