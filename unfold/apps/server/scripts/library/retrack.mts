// Finds library lessons whose detection data belongs to other pages, and compiles it again from the lesson's own page
// image. Before the fix in src/tracking.ts (2026-11-20), pages compiled at the same time took each other's detection
// levels, so on the reader's book a page that left the camera's view was never found again (tracking itself was not
// affected). This uses no model and costs nothing: the compile runs on this machine's CPU (about a second a page).
//
//   cd apps/server && STORE=cloud LB_USE_GCLOUD_TOKEN=1 pnpm exec tsx scripts/library/retrack.mts [--write] [--all] [--only <page id>,<page id>]
//
// The quick test (every detection level has the size of this page, scaled) cannot see two pages of the same size that
// took each other's levels, and the books of one series have pages of one size. --all compiles every lesson again and
// compares the result with what is stored: a lesson whose stored levels differ gets the new file.
//
// Without --write it only counts the lessons that need it. With --write each one gets a new file, tracking-2.mind
// (files are served as immutable, so the old name cannot be replaced in place), and its record's tracking.url points
// to it; the old file is left where it is, so undoing is patching tracking.url back.
import sharp from 'sharp';
import { decode } from '@msgpack/msgpack';
import { store } from '../../src/store.js';
import { compileTracking } from '../../src/tracking.js';

const WRITE = process.argv.includes('--write'), ALL = process.argv.includes('--all');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt > 0 ? new Set(String(process.argv[onlyAt + 1] ?? '').split(',').filter(Boolean)) : null;

/** Every detection level must be the target scaled by its own scale (MindAR's buildImageList). */
export function levelsMatchTarget(buffer: Uint8Array): boolean {
  const t = (decode(buffer) as any)?.dataList?.[0];
  const W = t?.targetImage?.width, H = t?.targetImage?.height;
  if (!W || !H || !Array.isArray(t.matchingData) || !t.matchingData.length) return false;
  return t.matchingData.every((k: any) => Math.abs(k.width - Math.round(W * k.scale)) <= 1 && Math.abs(k.height - Math.round(H * k.scale)) <= 1);
}

/** What the detection levels hold, shortly: for each level its size and how many points it found. Two compiles of the
 *  same page give the same line; levels taken from another page do not. */
export function levelsPrint(buffer: Uint8Array): string {
  const t = (decode(buffer) as any)?.dataList?.[0];
  return (t?.matchingData ?? []).map((k: any) => `${k.width}x${k.height}:${k.maximaPoints?.length ?? 0}+${k.minimaPoints?.length ?? 0}`).join(' ');
}

const ready = (await store.listReadyLibLessons()).filter((d) => !only || only.has(d.pageId));
let i = 0, read = 0, broken = 0, fixed = 0, missing = 0, same = 0, swapped = 0;
await Promise.all(Array.from({ length: WRITE ? 4 : 16 }, async () => {
  for (;;) {
    const d = ready[i++];
    if (!d) return;
    const rec = await store.getRecord(d.lessonId).catch(() => null);
    read++;
    const url = rec?.tracking?.url;
    const name = url?.split('/').pop();
    const file = name ? await store.getFile(d.lessonId, name).catch(() => null) : null;
    if (!rec || !file) { missing++; continue; }
    if (name === 'tracking-2.mind') { same++; continue; } // compiled again already, by this script
    const sizesRight = levelsMatchTarget(new Uint8Array(file.bytes));
    if (!sizesRight) broken++;
    if (sizesRight && !ALL) continue;
    if (!WRITE && !ALL) continue;
    const page = await store.getFile(d.lessonId, 'page.jpg');
    if (!page) { console.log(`${d.pageId} ${d.lessonId}: no page image`); continue; }
    const img = sharp(page.bytes).greyscale();
    const { width, height } = await img.metadata();
    const grey = await img.raw().toBuffer();
    const r = await compileTracking(new Uint8Array(grey.buffer, grey.byteOffset, grey.byteLength), width!, height!);
    if (!levelsMatchTarget(r.buffer)) { console.log(`${d.pageId} ${d.lessonId}: the new compile is not right either; left as it was`); continue; }
    if (sizesRight) {
      // the sizes were right: only a compile shows whether the levels are this page's own
      if (levelsPrint(r.buffer) === levelsPrint(new Uint8Array(file.bytes))) { same++; continue; }
      swapped++;
    }
    if (!WRITE) continue;
    const newUrl = await store.putFile(d.lessonId, 'tracking-2.mind', Buffer.from(r.buffer), 'application/octet-stream');
    await store.patchRecord(d.lessonId, { tracking: { ...rec.tracking!, url: newUrl, width: width!, height: height!, trackPts: r.trackPts } });
    fixed++;
    if (fixed % 50 === 0) console.log(`${fixed} fixed (${read} of ${ready.length} read)`);
  }
}));
console.log(`${read} lessons read, ${missing} without tracking data, ${broken} with detection levels of another size${ALL ? `, ${swapped} more with levels of another page of the same size, ${same} right as they are` : ''}${WRITE ? `, ${fixed} given new detection data` : ' (nothing written: add --write)'}`);
process.exit(0);
