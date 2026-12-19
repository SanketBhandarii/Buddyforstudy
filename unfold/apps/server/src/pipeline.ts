// The generation pipeline: one captured page in, a stream of events out. Stages run in parallel wherever they can;
// every stage degrades gracefully so the client always ends with something renderable.
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import {
  normalizeScene, fallbackScene, SceneRuntime, SceneSchema, inkMapFromGrey, formatDecimals, freeRegionsFromInk, layoutScene, motionReport,
  type Scene, type QuickRead, type Extraction, type PipelineEvent, type ExperienceRecord, type Verification, type VerificationCheck, type BoxT, type Issue, type StageName, type ApiInfo, type CallUsage,
} from '@living-book/scene';
import { generateJson, generateImage, synthesize, imagePart, type Usage } from './gemini.js';
import { speakWithGateway } from './tts-gateway.js';
import type { Part } from '@google/genai';
import { QUICK_SYSTEM, QUICK_SCHEMA, sceneSystem, extractRequest, verifyRequest } from './prompts.js';
import { settleVerdict, gradeLesson, gradeChecks, statusOf, extractionText, GRADE_AT } from './verify.js';
import { quizFor } from './quiz.js';
import { triagePage, shouldRefuse, triageMessage, SHOW_KIND_AT } from './triage.js';
import { compileTracking } from './tracking.js';
import { griddedFigure } from './gridcrop.js';
import { store } from './store.js';
import { config } from './config.js';

export type PipelineInput = { id?: string; image: Buffer; mime: string; ownerId: string; bookId?: string; api?: ApiInfo
  emphasis?: string;              // extra direction for the scene model (showcase assets), appended to its instructions
  scene?: unknown;                // a lesson written by hand for this page: used as it is instead of a composed one
};
type Emit = (e: PipelineEvent) => void;

function pLimit(n: number) {
  let active = 0; const queue: (() => void)[] = [];
  const next = () => { active--; queue.shift()?.(); };
  return <T>(fn: () => Promise<T>) => new Promise<T>((resolve, reject) => {
    const run = () => { active++; fn().then(resolve, reject).finally(next); };
    active < n ? run() : queue.push(run);
  });
}
/** How many times longer than a reader would wait a run may wait for a model. 1 for the site; a batch that makes
 *  lessons ahead of time has no reader waiting, so it sets LB_PATIENCE and loses fewer lessons to a slow answer. */
const PATIENCE = Math.max(1, Number(process.env.LB_PATIENCE) || 1);
const withTimeout = <T>(p: Promise<T>, ms: number, what: string) => {
  const limit = Math.round(ms * PATIENCE);
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${what} timed out after ${limit} ms`)), limit).unref())]);
};

const toPageBox = (box2d: number[], w: number, h: number): BoxT => {
  const [ymin, xmin, ymax, xmax] = box2d.map((v) => Math.min(Math.max(Number(v) || 0, 0), 1000)) as [number, number, number, number];
  return [Math.round((xmin / 1000) * w), Math.round((ymin / 1000) * h), Math.round((xmax / 1000) * w), Math.round((ymax / 1000) * h)];
};

/** The photo as each step sees it: upright, the page at 1000 px wide (the lesson's own coordinates), a small copy for
 *  the quick read and a sharper one for the careful read. */
export async function pageImages(image: Buffer): Promise<{ pageJpeg: Buffer; quickJpeg: Buffer; hiresJpeg: Buffer; page: { w: number; h: number } }> {
  const base = sharp(image, { failOn: 'none' }).rotate();
  const meta = await base.metadata();
  const pageJpeg = await base.clone().resize({ width: config.pageWidth, withoutEnlargement: false }).jpeg({ quality: 86 }).toBuffer();
  const pageMeta = await sharp(pageJpeg).metadata();
  const quickJpeg = await base.clone().resize({ width: 768 }).jpeg({ quality: 80 }).toBuffer();
  const hiresJpeg = (meta.width ?? 0) > 1400 ? await base.clone().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer() : pageJpeg;
  return { pageJpeg, quickJpeg, hiresJpeg, page: { w: pageMeta.width!, h: pageMeta.height! } };
}

export async function runPipeline(input: PipelineInput, emit: Emit): Promise<ExperienceRecord> {
  const id = input.id ?? randomUUID();
  const t0 = Date.now();
  const T = () => Date.now() - t0;
  const timings: Record<string, number> = {};
  // every model call of this lesson, with the moment it returned: the cost line, and the per-step numbers of the
  // evaluation (first word, total, tokens) come from here
  const calls: CallUsage[] = [];
  const usages = { push: (u: Usage) => { calls.push({ label: u.label ?? 'call', model: u.model, t: T(), ms: u.ms, ttfbMs: u.ttfbMs, inTokens: u.inTokens, outTokens: u.outTokens, thoughtTokens: u.thoughtTokens, costUsd: u.costUsd }); }, cost: () => calls.reduce((a, u) => a + u.costUsd, 0) };
  const events: PipelineEvent[] = [];
  const send: Emit = (e) => { events.push(e); emit(e); };
  const stage = (stage: StageName, status: 'start' | 'done' | 'error', extra: Partial<{ detail: string; model: string; ms: number }> = {}) => {
    if (status === 'done' && extra.ms !== undefined) timings[stage] = extra.ms;
    send({ type: 'stage', stage, status, t: T(), ...extra } as PipelineEvent);
  };
  const audioClips: ExperienceRecord['audio'] = [];
  const assets: ExperienceRecord['assets'] = [];

  // ---- upload: normalise the photo ----
  stage('upload', 'start', { detail: 'preparing the page image' });
  const tUp = Date.now();
  const { pageJpeg, quickJpeg, hiresJpeg, page } = await pageImages(input.image);
  const greyRaw = await sharp(pageJpeg).greyscale().raw().toBuffer();
  // where the ink is: a coarse map of dark pixels, so overlays can be kept off printed text deterministically
  const ink = inkMapFromGrey(new Uint8Array(greyRaw.buffer, greyRaw.byteOffset, greyRaw.byteLength), page.w, page.h);
  let characterCrops: Record<string, BoxT> = {};
  const normalize = (raw: unknown, extra: { dropTexts?: string[] } = {}) => normalizeScene(raw, { ink, dropTexts: extra.dropTexts, characterCrops });
  const sceneMetrics = (sc: Scene, issues: Issue[]) => { const now = layoutScene(structuredClone(sc), ink, []); const m = motionReport(sc); return { layout: { mean: Math.round(now.inkBefore * 1000) / 1000, worst: Math.round(now.worstBefore * 1000) / 1000, moved: issues.filter((i) => /moved off printed ink/.test(i.message)).length, dropped: issues.filter((i) => /no clean space/.test(i.message)).length }, motion: { moving: m.moving.length, total: m.total } }; };
  const pageUrl = await store.putFile(id, 'page', pageJpeg, 'image/jpeg');
  stage('upload', 'done', { ms: Date.now() - tUp, detail: `${page.w}×${page.h}` });

  // ---- track: compile detection data (needed only for re-acquisition, so it waits for the quick read to avoid CPU contention) ----
  let releaseTracking!: () => void;
  const trackingGate = new Promise<void>((r) => { releaseTracking = r; });
  const trackingP = (async () => {
    await trackingGate;
    stage('track', 'start', { detail: 'learning what the page looks like, so the lesson stays on it' });
    const t = Date.now();
    try {
      const r = await compileTracking(new Uint8Array(greyRaw.buffer, greyRaw.byteOffset, greyRaw.byteLength), page.w, page.h);
      const url = await store.putFile(id, 'tracking.mind', Buffer.from(r.buffer), 'application/octet-stream');
      stage('track', 'done', { ms: Date.now() - t, detail: `${r.trackPts.join(' + ')} points to follow on the page` });
      const tracking = { url, width: page.w, height: page.h, trackPts: r.trackPts };
      send({ type: 'tracking', ...tracking, t: T() });
      return tracking;
    } catch (e: any) { stage('track', 'error', { detail: String(e?.message || e) }); return undefined; }
  })();

  // ---- understand: deep extraction. It needs nothing from the quick read: told no language, the careful read finds
  // it itself (measured 2026-11-19: language right on 10/10, values 27/27 either way), so by default it starts with the
  // quick read instead of after it, and the check that waits for it comes about two seconds sooner.
  const startExtraction = (language?: string) => (async (): Promise<Extraction | undefined> => {
    stage('understand', 'start', { detail: 'reading every word, number and picture', model: config.models.extract.id });
    const t = Date.now();
    try {
      const req = extractRequest(hiresJpeg, language);
      let r: Awaited<ReturnType<typeof generateJson<any>>>;
      try { r = await withTimeout(generateJson<any>(req), 40000, 'extraction'); }
      catch (e: any) {
        // a dense page can need a longer answer than the limit allows (the answer is then cut), and now and then an
        // answer is not JSON at all: one more read, with more room
        if (!/JSON/i.test(String(e?.message))) throw e;
        console.warn('[understand] malformed JSON, reading again with more room:', String(e?.message).slice(0, 120));
        r = await withTimeout(generateJson<any>({ ...req, maxTokens: 5000, temperature: 0.3, label: 'extract-retry' }), 40000, 'extraction retry');
      }
      usages.push(r.usage);
      const x = r.json;
      const ex: Extraction = {
        text: String(x.text ?? ''), headings: x.headings ?? [], values: x.values ?? [], worked: x.worked ?? [], equations: x.equations ?? [], entities: x.entities ?? [],
        setting: x.setting || undefined, dialogue: x.dialogue ?? [], steps: x.steps ?? [], claims: x.claims ?? [], language: String(x.language || language || 'en').split('-')[0]!,
      };
      stage('understand', 'done', { ms: Date.now() - t, detail: `${ex.values.length} numbers, ${ex.worked.length} worked examples, ${ex.claims.length} facts`, model: r.usage.model });
      send({ type: 'extraction', data: ex, t: T() });
      return ex;
    } catch (e: any) { console.warn('[understand] the careful read failed:', String(e?.message || e).slice(0, 160)); stage('understand', 'error', { detail: String(e?.message || e) }); return undefined; }
  })();
  const earlyExtraction = config.extractEarly ? startExtraction() : undefined;
  earlyExtraction?.catch(() => {});

  // ---- read: quick pass (streamed) ----
  stage('read', 'start', { detail: 'reading the page', model: config.models.quick.id });
  const tRead = Date.now();
  let partialSent = 0;
  // ---- triage beside the quick read: a photo that cannot be a lesson is refused as soon as the triage is sure, and a
  // sure kind is shown before the quick read's first words. A slow or failed triage changes nothing.
  let refuse!: (e: Error) => void;
  const refused = new Promise<never>((_, rej) => { refuse = rej; });
  refused.catch(() => {});
  let quickDone = false;
  if (config.triage && !input.bookId) {
    triagePage(quickJpeg).then((t) => {
      console.log(`[triage] ${t.ms} ms: page ${t.page.toFixed(2)}, ${t.problem ?? 'ok'}, ${t.kind} (${t.kindP.toFixed(2)})`);
      if (quickDone) return;
      if (shouldRefuse(t)) { refuse(new Error(triageMessage(t))); return; }
      if (partialSent === 0 && t.problem === null && t.kindP >= SHOW_KIND_AT) { partialSent = 1; send({ type: 'quick-partial', data: { kind: t.kind }, t: T() }); }
    }, (e) => console.warn('[triage] no answer:', String(e?.message || e).slice(0, 120)));
  }
  const quickRead = (nudge: string, temperature: number, maxTokens = 1600, limitMs = 22000, model: 'quick' | 'scene' = 'quick') => withTimeout(generateJson<any>({
    model, system: QUICK_SYSTEM, schema: QUICK_SCHEMA, parts: [imagePart(quickJpeg), { text: `Read this page.${nudge}` }],
    maxTokens, mediaResolution: 'low', temperature, thinking: 'minimal', label: 'quick', timeoutMs: limitMs,
    onText: (so) => {
      const got: Partial<QuickRead> = {};
      for (const key of ['kind', 'subject', 'language', 'title', 'gist'] as const) {
        const m = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(so);
        if (m) (got as any)[key] = JSON.parse(`"${m[1]}"`);
      }
      const n = Object.keys(got).length;
      if (n > partialSent) { partialSent = n; send({ type: 'quick-partial', data: got, t: T() }); }
    },
  }), limitMs, 'quick read');
  const firstRead = () => quickRead('', 0.2, 1600, 12000, 'quick').catch((e: any) => {
    console.warn(`[read] quick model failed (${String(e?.message || e).slice(0, 90)}), falling back to scene model`);
    return quickRead('', 0.2, 2400, 22000, 'scene');
  });
  let quickRes: Awaited<ReturnType<typeof quickRead>> | null = null;
  try { quickRes = await Promise.race([firstRead(), refused]); }
  catch (e: any) {
    if (!/JSON|503|UNAVAILABLE|429|timed out/i.test(String(e?.message))) throw e;
    console.warn('[read] retrying quick read with scene model:', String(e?.message).slice(0, 120));
    try { quickRes = await Promise.race([quickRead(' Answer with strictly valid JSON only: escape every quotation mark inside strings and never break a string across lines. If the page is dense text, return concise title/gist/opener and list any figures/textBlocks.', 0.1, 2600, 24000, 'scene'), refused]); }
    catch (e2: any) {
      if (!input.bookId) throw e2;
      console.warn('[read] all quick read attempts failed on library page, using fallback metadata:', String(e2?.message || e2).slice(0, 120));
    }
  }
  quickDone = true;
  if (quickRes) usages.push(quickRes.usage);
  const q = quickRes?.json ?? {
    kind: 'other-subject',
    subject: 'Engineering Textbook Concept',
    language: 'en',
    title: 'Engineering Concept',
    gist: 'Core concepts, principles, and system architecture on this page.',
    figures: [{ id: 'fig1', label: 'Page Diagram', kind: 'diagram', box_2d: [140, 80, 720, 920] }],
    textBlocks: [],
    characters: [],
    spread: false,
    confidence: 0.7,
    opener: 'Let us examine the core engineering concepts and relationships on this page.',
  };
  const quick: QuickRead = {
    kind: q.kind ?? 'mixed', subject: q.subject ?? '', language: (q.language ?? 'en').split('-')[0], title: q.title ?? '', gist: q.gist ?? '',
    // figure ids are normalised to fig1..figN: the scene prompt's examples use that convention, so anchors line up
    figures: (Array.isArray(q.figures) ? q.figures : []).slice(0, 6).map((f: any, i: number) => ({ id: `fig${i + 1}`, label: String(f.label ?? ''), kind: f.kind ?? 'other', box: toPageBox(f.box_2d ?? [0, 0, 1000, 1000], page.w, page.h) })),
    textBlocks: (Array.isArray(q.textBlocks) ? q.textBlocks : []).slice(0, 8).map((b: any) => toPageBox(b.box_2d ?? [0, 0, 0, 0], page.w, page.h)),
    characters: (Array.isArray(q.characters) ? q.characters : []).slice(0, 8).map((c: any) => { const box = Array.isArray(c.box_2d) && c.box_2d.length === 4 ? toPageBox(c.box_2d, page.w, page.h) : undefined; return { name: String(c.name ?? ''), look: String(c.look ?? ''), box: box && box[2] - box[0] > 20 && box[3] - box[1] > 20 ? box : undefined }; }),
    spread: !!q.spread, confidence: Number(q.confidence ?? 0.5), opener: q.opener ?? '', bookTitle: q.bookTitle || undefined,
  };
  // a character the page draws is the printed art: generated look-alikes are swapped for cut-outs of that drawing
  characterCrops = Object.fromEntries(quick.characters.filter((c) => c.box).map((c) => [c.name, c.box!]));
  stage('read', 'done', { ms: Date.now() - tRead, detail: `${quick.kind} · ${quick.subject} · ${quick.language}`, model: quickRes?.usage.model ?? 'fallback' });
  if (quickRes) console.log(`[read] ttfb ${quickRes.usage.ttfbMs} ms, total ${quickRes.usage.ms} ms, in ${quickRes.usage.inTokens} out ${quickRes.usage.outTokens}, image ${quickJpeg.length} bytes`);
  send({ type: 'quick', data: quick, t: T() });

  const narratorVoice = config.voices.narrator[quick.language as 'en' | 'hi'] ?? config.voices.narrator.en;
  // the opener used to be voiced here; nothing is spoken before the validated scene is revealed, so it is no longer synthesised
  const openerP = Promise.resolve();


  // ---- build: scene v1 fast (with one repair retry and a guaranteed fallback); scene v2 richer, in parallel ----
  const system = sceneSystem(quick, page, freeRegionsFromInk(ink, quick.figures[0]?.box)) + (input.emphasis ? `\n${input.emphasis}` : '');
  // the main figure, cropped and overlaid with a labelled grid in anchor-relative units, so coordinates are read, not guessed
  const gridParts: Part[] = [];
  const mainFig = quick.figures[0];
  if (mainFig) {
    try {
      const g = await griddedFigure(pageJpeg, page, mainFig.box);
      if (g) gridParts.push({ text: `Figure ${mainFig.id} ("${mainFig.label}") cropped, with a grid in anchor-relative units: x 0..${g.bw} left→right, y 0..${g.bh} top→bottom (grid lines every 10 %). Use these units for elements anchored to ${mainFig.id}.` }, imagePart(g.jpeg));
    } catch (e: any) { console.warn('[build] grid crop failed', String(e?.message || e)); }
  }
  const sceneParts = [imagePart(pageJpeg), ...gridParts, { text: `Quick read of the page: ${JSON.stringify({ kind: quick.kind, subject: quick.subject, title: quick.title, gist: quick.gist })}\nCompose the LivingScene JSON now.` }];
  releaseTracking(); // the compile is CPU-heavy; it starts once the scene requests are on their way
  const anchorsFromQuick = Object.fromEntries(quick.figures.map((f) => [f.id, f.box]));
  const sceneP = (async (): Promise<{ scene: Scene; issues: Issue[]; version: number }> => {
    stage('build', 'start', { detail: 'building the lesson', model: config.models.scene.id });
    const t = Date.now();
    if (input.scene) {
      // a lesson written by hand for this page (our own demo book): taken as it is, in the page's units; no model
      // composes it, the layout pass does not move it, and a mistake in it is an error for its writer to see
      const hand = SceneSchema.parse({ ...(input.scene as object), page, v: 1 });
      stage('build', 'done', { ms: Date.now() - t, detail: `written by hand: ${hand.elements.length} parts, ${hand.steps.length} steps` });
      return { scene: hand, issues: [], version: 1 };
    }
    const parts = sceneParts;
    let issues: Issue[] = [];
    try {
      const r1 = await withTimeout(generateJson({ model: 'scene', system, parts, maxTokens: 5200, mediaResolution: 'medium', temperature: 0.4, label: 'scene' }), 35000, 'scene');
      usages.push(r1.usage);
      const n1 = normalize({ ...r1.json, page, v: 1, anchors: { ...(r1.json.anchors ?? {}), ...anchorsFromQuick } }, { dropTexts: [quick.title] });
      issues = n1.issues;
      if (!n1.scene) console.warn('[build] v1 invalid:', issues.slice(0, 4).map((i) => `${i.where}: ${i.message}`).join(' | ').slice(0, 300), '| raw:', JSON.stringify(r1.json).slice(0, 400));
      if (n1.scene) {
        stage('build', 'done', { ms: Date.now() - t, detail: `${n1.scene.elements.length} parts, ${n1.scene.steps.length} steps${issues.length ? `, ${issues.length} fixes` : ''}`, model: r1.usage.model });
        return { scene: n1.scene, issues, version: 1 };
      }
      const r2 = await withTimeout(generateJson({ model: 'scene', system, parts: [...parts, { text: `Your previous output was invalid: ${issues.slice(0, 6).map((i) => `${i.where}: ${i.message}`).join('; ')}. Output a corrected LivingScene JSON.` }], maxTokens: 5200, thinking: 'low', mediaResolution: 'medium', temperature: 0.3, label: 'scene-repair' }), 35000, 'scene repair');
      usages.push(r2.usage);
      const n2 = normalize({ ...r2.json, page, v: 1, anchors: { ...(r2.json.anchors ?? {}), ...anchorsFromQuick } }, { dropTexts: [quick.title] });
      if (n2.scene) { stage('build', 'done', { ms: Date.now() - t, detail: `fixed: ${n2.scene.elements.length} parts`, model: r2.usage.model }); return { scene: n2.scene, issues: [...issues, ...n2.issues], version: 1 }; }
      issues = [...issues, ...n2.issues];
    } catch (e: any) { issues.push({ level: 'error', where: 'build', message: String(e?.message || e) }); }
    const fb = fallbackScene({ page, title: quick.title, gist: quick.gist, figures: quick.figures.map((f) => f.box), lang: quick.language });
    stage('build', 'done', { ms: Date.now() - t, detail: 'a simple version made from parts of the page' });
    return { scene: fb, issues, version: 1 };
  })();

  // ---- understand: the careful read, started where config.extractEarly says (see startExtraction) ----
  const extractionP = earlyExtraction ?? startExtraction(quick.language);

  // scene v2: the richer model, swapped in by the client at the next loop (on free-tier, skip duplicate v2 unless SCENE_RICH=1 to keep generation fast and quota-safe)
  const richP = (async (): Promise<Scene | undefined> => {
    if (quick.kind === 'unsupported' || input.scene || (config.freeTier && process.env.SCENE_RICH !== '1')) return undefined;
    const t = Date.now();
    try {
      const richSystem = system + '\nThis is the detailed version: use the full element budget (6–10 elements, 5 steps) while staying compact in syntax.'
        + '\nTeach one concept at a time. Animate only a physical change or relation supported by this page, within the detected diagram. A still highlight is appropriate for definitions. Never invent quantities to create motion or add decorative particles. Labels remain stationary and each step hides annotations no longer relevant.';
      let r: { json: any; usage: Usage };
      try { r = await withTimeout(generateJson({ model: 'sceneRich', system: richSystem, parts: sceneParts, maxTokens: 5200, mediaResolution: 'medium', temperature: 0.5, label: 'scene-rich' }), 60000, 'scene rich'); }
      catch (e: any) {
        if (!/JSON/i.test(String(e?.message))) throw e;
        // malformed JSON (an unquoted expression, a truncated string): one more try with the error in hand
        r = await withTimeout(generateJson({ model: 'sceneRich', system: richSystem, parts: [...sceneParts, { text: `Your previous output was not valid JSON (${String(e?.message).slice(0, 120)}). Output the LivingScene again as strictly valid JSON: every expression is a quoted string.` }], maxTokens: 5200, mediaResolution: 'medium', temperature: 0.3, label: 'scene-rich-retry' }), 60000, 'scene rich retry');
      }
      usages.push(r.usage);
      const n = normalize({ ...r.json, page, v: 1, anchors: { ...(r.json.anchors ?? {}), ...anchorsFromQuick } }, { dropTexts: [quick.title] });
      if (!n.scene) { console.warn('[build] rich scene invalid:', n.issues.slice(0, 3).map((i) => i.message).join('; ')); return undefined; }
      let rich = n.scene, richIssues = n.issues;
      stage('build', 'done', { ms: Date.now() - t, detail: `a richer version: ${rich.elements.length} parts, ${rich.steps.length} steps, ${motionReport(rich).moving.length} that move`, model: r.usage.model });
      send({ type: 'scene', data: rich, issues: richIssues, version: 2, t: T(), ...sceneMetrics(rich, richIssues) });
      return rich;
    } catch (e: any) { console.warn('[build] rich scene failed:', String(e?.message || e).slice(0, 160)); return undefined; }
  })();

  const built = await sceneP;
  let scene = built.scene;
  send({ type: 'scene', data: scene, issues: built.issues, version: built.version, t: T(), ...sceneMetrics(scene, built.issues) });

  // ---- voice: narration per step + character lines, for each scene version ----
  const speakerVoice = new Map<string, string>();
  let poolIdx = 0;
  const voiceFor = (sc: Scene, speaker: string) => {
    if (!speakerVoice.has(speaker)) speakerVoice.set(speaker, sc.audio.speakers[speaker]?.voice ?? config.voices.pool[poolIdx++ % config.voices.pool.length]!);
    return speakerVoice.get(speaker)!;
  };
  const superseded = new Set<string>(); // clip ids re-voiced after a repair: an older synthesis of the same id is dropped when it lands
  const useGatewayTts = config.ttsMode === 'auto' || config.ttsMode === 'edge';
  const synthClip = async (sc: Scene, version: number, clipId: string, text: string, kind: 'narration' | 'line', extra: { stepId?: string; lineId?: string; speaker?: string; voice: string }, generation = 0) => {
    const prefix = version === 1 ? '' : `v${version}-`;
    const fullId = prefix + clipId;
    try {
      if (useGatewayTts) {
        try {
          const tone = config.ttsMode === 'edge' ? 'neerja' : extra.speaker ? 'warm_male' : 'indian_calm';
          const r = await withTimeout(speakWithGateway({ text, tone }), 22000, `gateway-tts ${clipId}`);
          if (generation === 0 && superseded.has(fullId)) return;
          const url = await store.putFile(id, fullId + (generation ? `-${generation}` : ''), r.bytes, r.mime);
          const clip = { id: fullId, url, kind, text, stepId: extra.stepId, lineId: extra.lineId, speaker: extra.speaker, durationMs: r.durationMs, version,
            voice: tone === 'indian_calm' && (r.provider.startsWith('gemini-') || r.provider === 'cache') ? 'Despina' : undefined };
          const at = audioClips.findIndex((c) => c.id === fullId);
          if (at >= 0) audioClips.splice(at, 1);
          audioClips.push(clip);
          send({ type: 'audio', ...clip, t: T() });
          return;
        } catch {
          emitBrowserClip(version, clipId, text, kind, extra);
          return;
        }
      }
      const r = await withTimeout(synthesize({ text, voice: extra.voice, lang: sc.lang }), 20000, `tts ${clipId}`);
      usages.push(r.usage);
      if (generation === 0 && superseded.has(fullId)) return; // a repair already replaced this clip
      const url = await store.putFile(id, fullId + (generation ? `-${generation}` : ''), r.wav, 'audio/wav');
      const clip = { id: fullId, url, kind, text, stepId: extra.stepId, lineId: extra.lineId, speaker: extra.speaker, durationMs: r.durationMs, version,
        voice: r.usage.model.startsWith('gemini-') ? extra.voice : undefined };
      const at = audioClips.findIndex((c) => c.id === fullId);
      if (at >= 0) audioClips.splice(at, 1);
      audioClips.push(clip);
      send({ type: 'audio', ...clip, t: T() });
    } catch (e: any) { send({ type: 'error', message: `voice ${clipId}: ${String(e?.message || e)}`, recoverable: true, t: T() }); }
  };
  const emitBrowserClip = (version: number, clipId: string, text: string, kind: 'narration' | 'line', extra: { stepId?: string; lineId?: string; speaker?: string }) => {
    const prefix = version === 1 ? '' : `v${version}-`;
    const fullId = prefix + clipId;
    const clip = { id: fullId, url: '', kind, text, stepId: extra.stepId, lineId: extra.lineId, speaker: extra.speaker, durationMs: Math.max(2500, text.length * 65), version };
    const at = audioClips.findIndex((c) => c.id === fullId);
    if (at >= 0) audioClips.splice(at, 1);
    audioClips.push(clip);
    send({ type: 'audio', ...clip, t: T() });
  };
  const revoiceSteps = async (sc: Scene, version: number, stepIds: string[]) => {
    const prefix = version === 1 ? '' : `v${version}-`;
    for (const sid of stepIds) superseded.add(`${prefix}step-${sid}`);
    if (config.ttsMode === 'off') return;
    if (config.ttsMode === 'browser') {
      for (const s of sc.steps) if (stepIds.includes(s.id) && s.narration) emitBrowserClip(version, `step-${s.id}`, s.narration, 'narration', { stepId: s.id });
      return;
    }
    await Promise.all(sc.steps.filter((s) => stepIds.includes(s.id) && s.narration).map((s) => synthClip(sc, version, `step-${s.id}`, s.narration!, 'narration', { stepId: s.id, voice: narratorVoice }, 1)));
  };
  const voiceScene = async (sc: Scene, version: number) => {
    if (config.ttsMode === 'off') return;
    if (config.ttsMode === 'browser') {
      for (const s of sc.steps) if (s.narration) emitBrowserClip(version, `step-${s.id}`, s.narration, 'narration', { stepId: s.id });
      for (const l of sc.audio.lines) emitBrowserClip(version, `line-${l.id}`, l.text, 'line', { lineId: l.id, speaker: l.speaker });
      for (const s of sc.steps) for (const [i, l] of (s.say ?? []).entries()) emitBrowserClip(version, `say-${s.id}-${i}`, l.text, 'line', { stepId: s.id, speaker: l.speaker });
      return;
    }
    const limit = pLimit(3);
    const jobs: Promise<void>[] = [];
    const t = Date.now();
    stage('voice', 'start', { detail: `recording the voice for ${sc.steps.filter((s) => s.narration).length} steps and ${sc.audio.lines.length} lines`, model: config.models.tts.id });
    const say = (clipId: string, text: string, kind: 'narration' | 'line', extra: { stepId?: string; lineId?: string; speaker?: string; voice: string }) => jobs.push(limit(() => synthClip(sc, version, clipId, text, kind, extra)));
    for (const s of sc.steps) if (s.narration) say(`step-${s.id}`, s.narration, 'narration', { stepId: s.id, voice: narratorVoice });
    for (const l of sc.audio.lines) say(`line-${l.id}`, l.text, 'line', { lineId: l.id, speaker: l.speaker, voice: voiceFor(sc, l.speaker) });
    for (const s of sc.steps) for (const [i, l] of (s.say ?? []).entries()) say(`say-${s.id}-${i}`, l.text, 'line', { stepId: s.id, speaker: l.speaker, voice: voiceFor(sc, l.speaker) });
    await Promise.all(jobs);
    stage('voice', 'done', { ms: Date.now() - t, detail: `${jobs.length} voice clips (version ${version})` });
  };
  const voiceP = voiceScene(scene, 1);
  const richVoiceP = richP.then((sc) => (sc ? voiceScene(sc, 2) : undefined));

  // ---- illustrate: generated assets (v1 now, v2's extra ones when it lands) ----
  const illustrated = new Set<string>();
  const drawn = new Map<string, string>(); // character name or normalised prompt → url, so a later scene version reuses the same picture
  const drawnKey = (a: { prompt: string; character?: string }) => (a.character ? `c:${a.character.toLowerCase().trim()}` : `p:${a.prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`);
  const illustrate = async (sc: Scene) => {
    if (!config.imageGenEnabled) return;
    const wanted = sc.assets.filter((a) => a.type === 'gen' && !illustrated.has(a.id));
    wanted.forEach((a) => illustrated.add(a.id));
    const gens = wanted.filter((a) => {
      if (a.type !== 'gen') return false;
      const url = drawn.get(drawnKey(a));
      if (!url) return true;
      assets.push({ id: a.id, url }); send({ type: 'asset', id: a.id, url, t: T() });
      return false;
    });
    if (!gens.length) return;
    stage('illustrate', 'start', { detail: `drawing ${gens.length} ${gens.length === 1 ? 'picture' : 'pictures'}`, model: config.models.image.id });
    const t = Date.now();
    const limit = pLimit(3);
    const styleHint = sc.style?.mood ? `, ${sc.style.mood} mood` : '';
    await Promise.all(gens.map((a) => limit(async () => {
      if (a.type !== 'gen') return;
      try {
        const prompt = `${a.prompt}. Clean technical engineering illustration style${styleHint}, sharp lines, centered, plain pure white background, no text.`;
        const r = await withTimeout(generateImage({ prompt, aspect: a.w && a.h ? (a.w > a.h * 1.3 ? '4:3' : a.h > a.w * 1.3 ? '3:4' : '1:1') : '1:1' }), 25000, `image ${a.id}`);
        usages.push(r.usage);
        const png = await sharp(r.bytes).resize({ width: 768, withoutEnlargement: true }).png().toBuffer();
        const url = await store.putFile(id, `asset-${a.id}`, png, 'image/png');
        drawn.set(drawnKey(a), url);
        assets.push({ id: a.id, url });
        send({ type: 'asset', id: a.id, url, t: T() });
      } catch (e: any) { send({ type: 'error', message: `image ${a.id}: ${String(e?.message || e)}`, recoverable: true, t: T() }); }
    })));
    stage('illustrate', 'done', { ms: Date.now() - t, detail: `${assets.length}/${illustrated.size} ready` });
  };
  const illustrateP = illustrate(scene);
  const richIllustrateP = richP.then((sc) => (sc ? illustrate(sc) : undefined));

  // ---- verify: against the page's own answers, independently, and for faithfulness ----
  const verifyScene = async (ex: Extraction, sc: Scene, version: number): Promise<{ v: Verification; scene: Scene }> => {
    let scene = sc;
    stage('verify', 'start', { detail: 'checking numbers and facts against the page', model: config.models.verify.id });
    const t = Date.now();
    try {
      const r = await withTimeout(generateJson<any>(verifyRequest(ex, scene)), 40000, 'verify');
      usages.push(r.usage);
      const out = settleVerdict(r.json, ex, scene, normalize);
      // a hand-written lesson is checked and reported like any other, but never rewritten: its writer fixes it
      if (input.scene) { out.v.repaired = false; out.revoice.length = 0; } else scene = out.scene;
      const v = out.v, all = v.checks, repaired = v.repaired;
      // a narration the verifier rewrote is recorded again before the lesson is shown
      if (out.revoice.length) await revoiceSteps(scene, version, out.revoice);
      stage('verify', 'done', { ms: Date.now() - t, detail: `${all.filter((c) => c.pass).length} of ${all.length} checks passed${repaired ? ', lesson fixed' : ''}`, model: r.usage.model });
      if (repaired) send({ type: 'scene', data: scene, issues: [], version, t: T(), ...sceneMetrics(scene, []) });
      send({ type: 'verification', data: v, version, t: T() });
      return { v, scene };
    } catch (e: any) {
      stage('verify', 'error', { detail: String(e?.message || e) });
      // the verifier did not answer: the Decisions API grades every text against the careful read instead (no repairs)
      const v = (await backupVerdict(scene, { text: extractionText(ex) })) ?? { status: 'unverified', checks: [], repaired: false, summary: 'Verification did not complete.' } as Verification;
      send({ type: 'verification', data: v, version, t: T() });
      return { v, scene };
    }
  };
  /** The backup check: every label, narration sentence and line graded against the page by the Decisions API in one
   *  pass, each check keeping its probability. Measured 2026-11-19 (scripts/verify-bench.mts, 234 cases): it caught
   *  every planted wrong number, near-miss number and false sentence, as the verifier model did, with a few more false
   *  alarms (12 against 8 of 326 units), in 0.4 s against 3.8 s. It cannot repair a lesson or check a worked answer,
   *  so it stands in only when the verifier model fails, or when the page could not be read in detail. */
  const backupVerdict = async (sc: Scene, page: { text?: string; image?: Buffer }): Promise<Verification | null> => {
    try {
      const g = await gradeLesson(sc, page, { timeoutMs: 8000 });
      usages.push({ label: 'verify-grade', model: g.via === 'decisions' ? config.decisionModel : config.models.quick.id, inTokens: 0, outTokens: 0, thoughtTokens: 0, costUsd: g.usd, ms: g.ms });
      const checks = gradeChecks(g.grades, GRADE_AT);
      if (!checks.length) return null;
      const failed = checks.filter((c) => !c.pass).length;
      return { status: statusOf(checks), checks, repaired: false, summary: failed ? `${failed} of ${checks.length} texts may not match the page.` : 'Every label and sentence matches the page (quick check).' };
    } catch (e: any) { console.warn('[verify] backup grading failed:', String(e?.message || e).slice(0, 120)); return null; }
  };
  let richScene: Scene | undefined;
  const verifyP = (async (): Promise<Verification | undefined> => {
    const ex = await extractionP;
    if (!ex) {
      // The page could not be read in detail: each version is graded against the page image instead. The richer
      // version is still the one the lesson opens into. (It used to be built, voiced and then dropped here, so a
      // dense page whose careful read failed kept only its first draft.)
      const graded = async (sc: Scene, version: number): Promise<Verification> => {
        const v: Verification = (await backupVerdict(sc, { image: hiresJpeg })) ?? { status: 'unverified', checks: [], repaired: false, summary: 'The page could not be read in detail, so nothing was checked.' };
        send({ type: 'verification', data: v, version, t: T() });
        return v;
      };
      const v1 = await graded(scene, 1);
      const rich = await richP;
      if (!rich) return v1;
      const v2 = await graded(rich, 2);
      richScene = rich;
      return v2;
    }
    const r1 = await verifyScene(ex, scene, 1);
    scene = r1.scene;
    timings.ready = T();
    // the tutor may connect from this moment: a provisional record (verified scene v1, clips and pictures so far) is saved now
    try { await store.putRecord({ id, createdAt: new Date(t0).toISOString(), ownerId: input.ownerId, bookId: input.bookId, api: input.api, page: { ...page, imageUrl: pageUrl, ink }, quick, extraction: ex, scene, sceneVersion: 1, audio: [...audioClips], assets: [...assets], tracking: undefined, verification: r1.v, timings: { ...timings }, costUsd: usages.cost(), events: [] }); } catch (e: any) { console.warn('[pipeline] provisional save failed', String(e?.message || e).slice(0, 120)); }
    send({ type: 'ready', t: T(), experienceId: id });
    const rich = await richP;
    if (!rich) return r1.v;
    const r2 = await verifyScene(ex, rich, 2);
    richScene = r2.scene;
    return r2.v;
  })();

  const [tracking, verification] = await Promise.all([trackingP, verifyP, openerP, voiceP, illustrateP, richVoiceP, richIllustrateP]);
  if (richScene) scene = richScene; // the saved experience opens straight into the richer version
  const costUsd = usages.cost();
  timings.total = T();
  stage('save', 'start');
  const record: ExperienceRecord = {
    id, createdAt: new Date(t0).toISOString(), ownerId: input.ownerId, bookId: input.bookId, api: input.api,
    page: { ...page, imageUrl: pageUrl, ink }, quick, extraction: await extractionP, scene, sceneVersion: richScene ? 2 : 1, audio: audioClips, assets, tracking, verification,
    timings, costUsd, events: [],
  };
  await store.putRecord({ ...record, events });
  stage('save', 'done', { ms: 0 });
  send({ type: 'done', t: T(), timings, costUsd, experienceId: id, usage: calls });
  if (config.quizWarm) void quizFor(id).catch((e) => console.warn('[quiz] warm-up failed:', String(e?.message || e).slice(0, 120)));
  console.log(`[pipeline] ${id} done in ${T()} ms, $${costUsd.toFixed(4)}, stages ${JSON.stringify(timings)}, usage ${calls.map((u) => `${u.model}:${u.inTokens}/${u.outTokens}`).join(' ')}`);
  return record;
}

export { SceneSchema };
