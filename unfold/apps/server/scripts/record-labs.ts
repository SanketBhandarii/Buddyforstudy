// Run from apps/server with tsx. Only record missing or changed lines. The browser
// checks the transcript before playback, so an edit cannot play stale narration.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { synthesize } from '../src/gemini.js';
import { meta as lift } from '../../web/src/desk/models/hydraulic-lift.meta.js';
import { meta as circuit } from '../../web/src/desk/models/circuit.meta.js';
import { meta as motor } from '../../web/src/desk/models/electric-motor.meta.js';

const dir = fileURLToPath(new URL('../../web/src/desk/voice/', import.meta.url));
await mkdir(dir, { recursive: true });
const index = dir + 'lines.json';
const saved: Record<string, string> = JSON.parse(await readFile(index, 'utf8').catch(() => '{}'));
const ffmpeg = process.env.FFMPEG_BIN || 'ffmpeg';
if (spawnSync(ffmpeg, ['-version'], { windowsHide: true }).status !== 0) throw new Error('Set FFMPEG_BIN to ffmpeg');
for (const lab of [lift, circuit, motor]) {
  for (const step of lab.steps) {
    const name = lab.id + '-' + step.id;
    const file = dir + name + '.mp3';
    if (!process.argv.includes(name) && saved[name] === step.say && await readFile(file).catch(() => null)) continue;
    const clip = await synthesize({ text: step.say, voice: 'Despina' });
    if (!clip.usage.model.startsWith('gemini-')) throw new Error('Stopped to keep a consistent voice');
    const mp3 = spawnSync(ffmpeg, ['-v', 'error', '-i', 'pipe:0', '-af', 'loudnorm=I=-19:TP=-2:LRA=7',
      '-ar', '24000', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '80k', '-f', 'mp3', 'pipe:1'],
      { input: clip.wav, windowsHide: true });
    if (mp3.status !== 0 || !mp3.stdout.length) throw new Error('Could not encode ' + name);
    await writeFile(file, mp3.stdout);
    saved[name] = step.say;
    await writeFile(index, JSON.stringify(saved, null, 2) + '\n');
    console.log(name, clip.durationMs);
  }
}
