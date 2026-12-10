// Judges the stored verdict of library lessons again by today's rules, without asking a model (see refreshVerdict in
// src/verify.ts). The rules for settling a verdict were corrected after many lessons had been made, so some lessons
// carry a "failed" that today's rules would not give. This costs nothing and makes no lesson again.
//
//   cd apps/server && STORE=cloud LB_USE_GCLOUD_TOKEN=1 LIBRARY_DIR=<repo>/data/library \
//     pnpm exec tsx scripts/library/recheck.mts [--write] [--only <page id>,<page id>]
//
// Without --write it only says what would change. With --write the old verdict of every changed lesson is first
// appended to <LIBRARY_DIR>/_work/recheck-undo.jsonl (one line: lesson id, page id, the old verdict).
import fs from 'node:fs';
import path from 'node:path';
import { store } from '../../src/store.js';
import { refreshVerdict } from '../../src/verify.js';

const WRITE = process.argv.includes('--write');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt > 0 ? new Set(String(process.argv[onlyAt + 1] ?? '').split(',').filter(Boolean)) : null;
const undoFile = path.join(path.resolve(process.env.LIBRARY_DIR || '.', '_work'), 'recheck-undo.jsonl');

const ready = (await store.listReadyLibLessons()).filter((d) => !only || only.has(d.pageId));
let i = 0, read = 0, failed = 0, changed = 0, healed = 0;
await Promise.all(Array.from({ length: 24 }, async () => {
  for (;;) {
    const d = ready[i++];
    if (!d) return;
    const rec = await store.getRecord(d.lessonId).catch(() => null);
    read++;
    const v = rec?.verification;
    if (!rec || v?.status !== 'failed') continue;
    failed++;
    const now = refreshVerdict(v, rec.scene);
    if (!now) continue;
    changed++;
    if (now.status !== 'failed') healed++;
    const passedNow = now.checks.filter((c, k) => c.pass && !v.checks[k]!.pass).map((c) => c.name);
    console.log(`${d.pageId} ${d.lessonId}: failed -> ${now.status} (${passedNow.length} of ${v.checks.filter((c) => !c.pass).length} failed checks pass today: ${passedNow.join(', ').slice(0, 140)})`);
    if (WRITE) {
      fs.appendFileSync(undoFile, JSON.stringify({ at: new Date().toISOString(), lessonId: d.lessonId, pageId: d.pageId, verification: v }) + '\n');
      await store.patchRecord(d.lessonId, { verification: now });
    }
  }
}));
console.log(`${read} lessons read, ${failed} with a failed check; ${changed} verdicts change, ${healed} of them are no longer failed${WRITE ? ` (written; the old verdicts are in ${undoFile})` : ' (nothing written: add --write)'}`);
process.exit(0);
