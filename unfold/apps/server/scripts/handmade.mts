// A lesson written by hand for a page we drew ourselves (the demo book, booth/src/book).
//
//   check:   reads the scene and lists every mistake in it (unknown names, parts that do not exist). No image needed.
//     pnpm exec tsx scripts/handmade.mts check --scene s.json
//
//   preview: no AI call, nothing spoken. Saves the page and the scene as a lesson in the LOCAL store, to look at on a
//            local server at /x/<id>?review=1. Use it while writing a scene.
//     STORE=local DATA_DIR=<dir> pnpm exec tsx scripts/handmade.mts preview --image p.jpg --scene s.json --id demo-p01
//
//   make:    the real lesson. Runs the pipeline with the scene taken as it is: the page is read, the narration is
//            recorded, the camera target is compiled and every number is checked against the page. With --page it
//            becomes the one lesson of that library page, so a reader who scans the page gets it at once.
//     STORE=cloud LB_USE_GCLOUD_TOKEN=1 PUBLIC_BASE= pnpm exec tsx scripts/handmade.mts make --image p.jpg --scene s.json \
//         --page lvtb1-01-003 --book lvtb1 --chapter 1
//     (STORE=local for a trial run on this machine)
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { SceneSchema, compile, type ExperienceRecord, type PipelineEvent } from '@living-book/scene';
import { store } from '../src/store.js';
import { runPipeline } from '../src/pipeline.js';
import { LIBRARY_OWNER } from '../src/library/lessons.js';

const [mode, ...rest] = process.argv.slice(2);
const arg = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const need = (name: string) => { const v = arg(name); if (!v) { console.error(`--${name} is missing`); process.exit(1); } return v; };

const raw = JSON.parse(await fs.readFile(need('scene'), 'utf8'));

/** Everything a hand-written scene can get wrong that the app would otherwise hide by dropping the part. */
function problems(input: any): string[] {
  const out: string[] = [];
  const parsed = SceneSchema.safeParse({ ...input, page: input.page ?? { w: 1000, h: 1414 }, v: 1 });
  if (!parsed.success) return parsed.error.issues.slice(0, 30).map((i) => `${i.path.join('.')}: ${i.message}`);
  const sc = parsed.data;
  const ids = new Set<string>();
  for (const el of sc.elements) { if (ids.has(el.id)) out.push(`element id used twice: ${el.id}`); ids.add(el.id); }
  const assets = new Set(sc.assets.map((a) => a.id)), anchors = new Set(Object.keys(sc.anchors));
  const names = new Set<string>(['t', 'W', 'H', 'dt', 'pi', 'e', 'tau', 'true', 'false', ...sc.vars.map((v) => v.id), ...sc.derived.map((d) => d.id)]);
  const expr = (where: string, v: unknown) => {
    if (typeof v !== 'string') return;
    try { const c = compile(v); for (const r of c.refs) if (!names.has(r)) out.push(`${where}: unknown name "${r}" in "${v}"`); } catch (e: any) { out.push(`${where}: ${e.message}`); }
  };
  for (const d of sc.derived) expr(`derived.${d.id}`, d.expr);
  for (const el of sc.elements as any[]) {
    for (const k of ['x', 'y', 'w', 'h', 'rot', 'opacity', 'scale', 'visible', 'rate', 'speed', 'marker']) expr(`${el.id}.${k}`, el[k]);
    if (Array.isArray(el.points)) el.points.forEach((p: any, i: number) => { expr(`${el.id}.points[${i}]`, p[0]); expr(`${el.id}.points[${i}]`, p[1]); });
    if (el.type === 'plot') { try { compile(el.fn); } catch (e: any) { out.push(`${el.id}.fn: ${e.message}`); } }
    if (el.type === 'sprite' && !assets.has(el.asset)) out.push(`${el.id}: no asset "${el.asset}"`);
    if (el.anchor && !anchors.has(el.anchor)) out.push(`${el.id}: no anchor "${el.anchor}"`);
    if (el.type === 'label' || el.type === 'bubble') for (const m of String(el.text).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)(?::[^}]*)?\}/g)) if (!names.has(m[1]!)) out.push(`${el.id}: text uses unknown name "${m[1]}"`);
  }
  const stepIds = new Set<string>();
  for (const s of sc.steps) {
    if (stepIds.has(s.id)) out.push(`step id used twice: ${s.id}`); stepIds.add(s.id);
    for (const id of [...(s.show ?? []), ...(s.hide ?? [])]) if (!ids.has(id)) out.push(`step ${s.id}: no element "${id}"`);
    for (const id of s.highlight ?? []) if (!ids.has(id) && !anchors.has(id)) out.push(`step ${s.id}: highlight names nothing: "${id}"`);
    for (const k of Object.keys(s.set ?? {})) if (!sc.vars.some((v) => v.id === k)) out.push(`step ${s.id}: sets unknown variable "${k}"`);
    if (!s.narration) out.push(`step ${s.id}: no narration`);
    else if (s.narration.length > 230) out.push(`step ${s.id}: narration is ${s.narration.length} characters (keep it under 230)`);
  }
  for (const it of sc.interactions) if (it.type === 'slider' && !sc.vars.some((v) => v.id === it.var)) out.push(`slider on unknown variable "${it.var}"`);
  if (sc.vars.some((v) => v.role === 'time')) out.push('a variable has role "time": the lesson then stops moving when it reaches its max. Use the built-in clock t instead.');
  return out;
}
if (mode === 'check') {
  const p = problems(raw);
  if (p.length) { console.log(`${p.length} problem(s):\n${p.join('\n')}`); process.exit(1); }
  const sc = SceneSchema.parse({ ...raw, page: raw.page ?? { w: 1000, h: 1414 }, v: 1 });
  const moving = sc.elements.filter((el: any) => el.anim.length || el.type === 'particles' || ['x', 'y', 'w', 'h', 'rot', 'opacity', 'scale'].some((k) => typeof el[k] === 'string') || (el.points ?? []).some((q: any) => typeof q[0] === 'string' || typeof q[1] === 'string')).length;
  console.log(`ok: ${sc.elements.length} parts (${moving} move), ${sc.steps.length} steps, ${sc.vars.length} variables`);
  process.exit(0);
}
const image = await fs.readFile(need('image'));
{ const p = problems(raw); if (p.length) { console.error(`the scene has ${p.length} problem(s):\n${p.join('\n')}`); process.exit(1); } }

if (mode === 'preview') {
  const id = need('id');
  const meta = await sharp(image).metadata();
  const page = { w: 1000, h: Math.round((1000 * meta.height!) / meta.width!) };
  // nothing is recorded in a preview, so nothing may wait for a voice: each step shows for a few seconds
  const scene = SceneSchema.parse({ ...raw, page, v: 1 });
  for (const s of scene.steps) { s.dur = Number(arg('step-seconds')) || 6; delete s.narration; delete s.say; }
  scene.audio.lines = [];
  const pageUrl = await store.putFile(id, 'page.jpg', await sharp(image).resize({ width: 1000 }).jpeg({ quality: 88 }).toBuffer(), 'image/jpeg');
  const rec: ExperienceRecord = {
    id, createdAt: new Date().toISOString(), ownerId: 'preview', page: { ...page, imageUrl: pageUrl },
    quick: { kind: 'science', subject: 'preview', language: 'en', title: scene.title ?? id, gist: '', figures: [], characters: [], spread: false, confidence: 1, opener: '' },
    scene, sceneVersion: 1, audio: [], assets: [], verification: { status: 'verified-page', checks: [], repaired: false, summary: 'A preview: nothing was checked.' } as ExperienceRecord['verification'],
    timings: {}, costUsd: 0, events: [],
  };
  await store.putRecord(rec);
  console.log(`preview saved: /x/${id}?review=1  (${scene.elements.length} parts, ${scene.steps.length} steps)`);
} else if (mode === 'make') {
  const pageId = arg('page'), bookId = arg('book'), chapter = Number(arg('chapter') ?? 1);
  const id = arg('id') ?? randomUUID();
  if (pageId) {
    if (!bookId) { console.error('--book is missing'); process.exit(1); }
    // the page's old lesson, if any, is let go first; the new one takes its place only when it is whole
    const old = await store.getLibLesson(pageId);
    if (old) await store.dropLibLesson(pageId, old.lessonId);
    const at = Date.now();
    await store.claimLibLesson({ pageId, bookId, chapter, lessonId: id, status: 'making', startedAt: at, updatedAt: at }, 1);
  }
  const notes: string[] = [];
  const emit = (e: PipelineEvent) => {
    if (e.type === 'stage' && (e.status === 'done' || e.status === 'error')) notes.push(`${e.stage} ${e.status}${e.detail ? `: ${e.detail}` : ''}`);
    if (e.type === 'error') notes.push(`ERROR ${e.message}`);
    if (e.type === 'verification') notes.push(`verification ${e.data.status}: ${e.data.checks.map((c) => `${c.pass ? 'ok' : 'FAIL'} ${c.name}${c.pass ? '' : ` (expected ${c.expected}, got ${c.got}; ${c.detail ?? ''})`}`).join(' | ').slice(0, 1500)}`);
  };
  try {
    const rec = await runPipeline({ id, image, mime: 'image/jpeg', ownerId: pageId ? LIBRARY_OWNER : 'handmade', bookId, scene: raw }, emit);
    if (pageId) await store.patchLibLesson(pageId, id, { status: 'ready', usable: true, readyAt: new Date().toISOString(), updatedAt: Date.now(), title: rec.quick?.title || undefined, verification: rec.verification?.status });
    console.log(notes.join('\n'));
    console.log(JSON.stringify({ lessonId: id, pageId, title: rec.quick?.title, verification: rec.verification?.status, clips: rec.audio.length, tracking: !!rec.tracking, costUsd: rec.costUsd }));
  } catch (e: any) {
    if (pageId) await store.dropLibLesson(pageId, id).catch(() => {});
    console.log(notes.join('\n'));
    console.error('FAILED:', String(e?.message || e));
    process.exit(1);
  }
  // the quiz is warmed in the background after a lesson is saved; give it a moment, then leave
  setTimeout(() => process.exit(0), 4000);
} else {
  console.error('usage: handmade.mts preview|make --image <jpg> --scene <json> ...'); process.exit(1);
}
