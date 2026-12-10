// How long a reader waits for the first animation and for the richer one, with the models set in the environment.
//   cd apps/server && STORE=local LB_USE_GCLOUD_TOKEN=1 [SCENE_MODEL=gemini-4-hydrogen SCENE_THINKING=low] \
//     pnpm exec tsx scripts/scene-timing.mts <page.jpg> [...]
import fs from 'node:fs';
import { runPipeline } from '../src/pipeline.js';
import { config } from '../src/config.js';

console.log(`scene v1: ${config.models.scene.id} (${config.models.scene.thinking ?? 'default'}), scene v2: ${config.models.sceneRich.id}`);
const rows: string[] = [];
for (const file of process.argv.slice(2)) {
  const seen: Record<string, number> = {};
  let moving1 = -1, moving2 = -1, cost = 0;
  try {
    await runPipeline({ image: fs.readFileSync(file), mime: 'image/jpeg', ownerId: 'timing' }, (e) => {
      if (e.type === 'scene') {
        const k = `scene${e.version}`;
        if (!(k in seen)) seen[k] = e.t;
        if (e.version === 1) moving1 = e.motion?.moving ?? -1; else moving2 = e.motion?.moving ?? -1;
      } else if (e.type === 'ready' || e.type === 'done' || e.type === 'quick') {
        if (!(e.type in seen)) seen[e.type] = e.t;
        if (e.type === 'done') cost = e.costUsd;
      } else if (e.type === 'audio' && !('audio' in seen)) seen.audio = e.t;
    });
    const s = (k: string) => (k in seen ? (seen[k]! / 1000).toFixed(1).padStart(5) : '    -');
    rows.push(`${file.split('/').slice(-3).join('/').padEnd(26)} quick ${s('quick')} | first animation ${s('scene1')} s (${moving1} moving) | narration ${s('audio')} | ready ${s('ready')} | rich animation ${s('scene2')} s (${moving2} moving) | done ${s('done')} | $${cost.toFixed(3)}`);
  } catch (e: any) { rows.push(`${file}: FAILED ${String(e?.message).slice(0, 120)}`); }
}
console.log(rows.join('\n'));
process.exit(0);
