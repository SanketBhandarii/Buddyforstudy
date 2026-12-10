import './env.js';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { randomUUID, createHash } from 'node:crypto';
import { transcribeQuestion } from './transcription.js';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from './config.js';
import { runPipeline } from './pipeline.js';
import { store } from './store.js';
import { warmTracking } from './tracking.js';
import { WebSocketServer } from 'ws';
import { deskModels } from './seo/desk.js';
import { handleLiveSocket, LiveGate, LIVE_LIMITS, liveAddress } from './live.js';
// trust and safety: report a mistake, "Your data", the child-safe check on a reader's words
import { mountReports } from './reports.js';
import { mountPerfBeacon } from './perfbeacon.js';
import { mountAccount } from './account.js';
import { guardWords } from './guard.js';
import { deleteEvents, countEvents, dropQueued } from './bq.js';
import { SHOWCASE_LESSONS, showcaseStories } from './seo/showcase-ids.js';
import { LIBRARY_OWNER } from './library/lessons.js';
import { getAuth } from 'firebase-admin/auth';
import { showcase, askShowcase } from './showcase.js';
import { speakWithGateway } from './tts-gateway.js';
import { groqAvailable, groqTranscribeAudio } from './groq.js';
import { generateJson, imagePart } from './gemini.js';
import { userFromRequest, ownerOf } from './auth.js';
import { recordEvent, touchUser, me, insights } from './progress.js';
import { quizFor } from './quiz.js';
import { createJob, runJob, heal, retryJob } from './jobs.js';
import { createStoryJob } from './story/job.js';
import { matchPage } from './story/pages.js';
import { mountDeveloperPlatform } from './devapi.js';
import { library, lessonsReady, mountLibrary } from './library/routes.js';
import { engine as searchEngine, mountSearch } from './search/routes.js';
import { mountSeo, pageHtml } from './seo.js';
import { mountProfile } from './profile.js'; // onboarding: the reader's class and role
import { clientIp, istDay, ipKey, FREE_LESSONS, MEMBER_LESSONS, exempt, lessonKey } from './quota.js';
import { resolveKey, originAllowed, publicOrigin, rateLimit, touchKey, apiOwner, utcDay, frameAncestors, DEV_DAILY, EMBED_PER_VISITOR } from './devkeys.js';
import type { Context } from 'hono';
import type { PipelineEvent, ApiInfo } from '@living-book/scene';

const app = new Hono();
// Phones on mobile data: the site's own files and pages go out compressed. Hashed files under /assets never change, so
// they are packed once (brotli at its best, and gzip), kept in memory, and browsers keep them for a year; pages are
// packed as they go out and never kept. Only GET and HEAD outside the API: the event streams of the lesson routes,
// the API's own answers, the WebSocket and ranges of media are never touched or held back.
const packable = /^(text\/(?!event-stream)|application\/(javascript|json|manifest\+json|wasm|xml)|image\/svg\+xml)/;
const packed = new Map<string, Promise<{ br: Buffer; gzip: Buffer }>>();
const pack = (body: Buffer, best: boolean) => Promise.all([
  new Promise<Buffer>((ok, no) => zlib.brotliCompress(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: best ? 11 : 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }, (e, r) => (e ? no(e) : ok(r)))),
  new Promise<Buffer>((ok, no) => zlib.gzip(body, { level: best ? 9 : 6 }, (e, r) => (e ? no(e) : ok(r)))),
]).then(([br, gzip]) => ({ br, gzip }));
app.use('*', async (c, next) => {
  const method = c.req.method, p = c.req.path;
  if ((method !== 'GET' && method !== 'HEAD') || p.startsWith('/api/') || p.startsWith('/v1/') || p.startsWith('/sdk/') || c.req.header('range')) return next();
  await next();
  const res = c.res, type = res.headers.get('content-type') ?? '';
  const asset = p.startsWith('/assets/') && res.status === 200;
  if (asset) res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  else if (type.includes('text/html')) res.headers.set('Cache-Control', 'no-cache');
  if (res.status !== 200 || !res.body || method === 'HEAD' || res.headers.has('content-encoding') || !packable.test(type)) return;
  res.headers.append('Vary', 'Accept-Encoding');
  const accepts = c.req.header('accept-encoding') ?? '';
  const enc = /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : '';
  if (!enc) return;
  const body = Buffer.from(await res.arrayBuffer());
  let packs = asset ? packed.get(p) : undefined;
  if (!packs && body.length >= 1024) { packs = pack(body, asset); if (asset) packed.set(p, packs); }
  const out = packs ? (await packs)[enc] : body;
  if (packs) { res.headers.set('Content-Encoding', enc); res.headers.set('Content-Length', String(out.length)); }
  c.res = new Response(new Uint8Array(out), res); // Hono copies the old headers onto the new answer, so they are set above
});
app.use('/api/*', cors());

// Development without cloud access: with STORE=local, API_FALLBACK=<the live site> lets this server show what the live
// site has (the homepage samples, saved lessons, stories and their files) when it does not have them itself.
// Read-only, and never set on Cloud Run.
const liveOrigin = process.env.STORE !== 'cloud' ? (process.env.API_FALLBACK || '').replace(/\/+$/, '') : '';
if (liveOrigin) {
  // the library (its list, pages, covers and figures, and the suggestions while typing, which call no model) too, so the homepage and the shelves can be worked on without it
  const fromLive = /^\/api\/(showcase$|experiences\/[^/]+(\/quiz)?$|files\/|stories\/[^/]+$|books(\/|$)|lib\/files\/|figures(\/|$)|search\/suggest$)/;
  const alwaysLive = /^\/api\/(showcase|books|figures|search\/suggest)(\/|$)/; // these answer here with an empty list, not a 404
  app.use('/api/*', async (c, next) => {
    await next();
    if (c.req.method !== 'GET' || !fromLive.test(c.req.path)) return;
    if (c.res.status !== 404 && !alwaysLive.test(c.req.path)) return;
    try {
      const range = c.req.header('range');
      const r = await fetch(`${liveOrigin}${c.req.path}${new URL(c.req.url).search}`, { headers: range ? { range } : {} });
      if (!r.ok) return;
      const headers: Record<string, string> = {};
      for (const h of ['content-type', 'cache-control', 'content-range', 'accept-ranges']) { const v = r.headers.get(h); if (v) headers[h] = v; }
      // (fetch has already unpacked the live answer. Setting c.res copies the local answer's headers onto the new one,
      // and the local answer may be gzip (the catalogue is): its Content-Encoding and Content-Length would then
      // describe a body that is no longer there. Clearing c.res first drops them.)
      const body = await r.arrayBuffer();
      c.res = undefined;
      c.res = new Response(body, { status: r.status, headers });
    } catch { /* the local answer stands */ }
  });
  console.log(`[dev] what is not found here is read from ${liveOrigin}`);
}

// ---- who may make what: lessons are free to try (a few a day); short videos and chapter films need an account
// (the allowance rules themselves are in quota.ts, shared with the book library)
const MEMBER_SHORTS = 10, MEMBER_CHAPTERS = 4;
const signinRequired = (c: Context, what: string) => c.json({ error: `Sign in to ${what}.`, code: 'signin-required' }, 401);

app.get('/api/health', (c) => c.json({ ok: true, models: Object.fromEntries(Object.entries(config.models).map(([k, v]) => [k, v.id])), time: new Date().toISOString() }));

/** Create an experience from a page photo. Body: raw image bytes. Response: SSE stream of pipeline events. */
app.post('/api/experiences', async (c) => {
  const mime = c.req.header('content-type') || 'image/jpeg';
  if (!mime.startsWith('image/')) return c.json({ error: 'Send the photo of the page as the body of the request, with an image/* content type.' }, 400);
  const image = Buffer.from(await c.req.arrayBuffer());
  if (image.length < 1000) return c.json({ error: 'The image is too small to read.' }, 400);
  if (image.length > 15 * 1024 * 1024) return c.json({ error: 'The image is too large. The limit is 15 MB.' }, 413);
  let { owner: ownerId, user } = await ownerOf(c);
  let api: ApiInfo | undefined;
  const embedKey = c.req.header('x-embed-key');
  if (embedKey) {
    // the scanner embed on a partner's site: the lesson counts against the partner's allowance, not the reader's
    const key = await resolveKey(embedKey);
    if (!key || key.kind !== 'publishable') return c.json({ error: "This scanner's key is not valid. Please let the site's team know.", code: 'embed-key-invalid' }, 401);
    const parent = c.req.header('x-embed-parent') || '';
    if (!originAllowed(parent, key.origins) && parent !== publicOrigin(c)) return c.json({ error: 'This site is not allowed to use this scanner. Please let its team know.', code: 'embed-origin' }, 403);
    if (!exempt(c)) {
      const v = await store.bumpQuota(`embed-${key.id}-${ipKey(clientIp(c))}-${utcDay()}`, EMBED_PER_VISITOR).catch(() => ({ allowed: true, used: 0 }));
      if (!v.allowed) return c.json({ error: 'That is a lot of pages for one day. Try again tomorrow.', code: 'daily-limit' }, 429);
    }
    const rl = rateLimit(key.id);
    if (!rl.ok) return c.json({ error: `Many people are scanning right now. Try again in ${rl.resetSeconds} seconds.`, code: 'rate-limited' }, 429);
    const q = await store.bumpDevUsage(key.owner, utcDay(), key.id, DEV_DAILY).catch(() => ({ allowed: true, used: 0 }));
    if (!q.allowed) return c.json({ error: "This site has used today's lessons. Try again tomorrow.", code: 'daily-limit' }, 429);
    touchKey(key, true);
    ownerId = apiOwner(key.owner); user = null;
    api = { keyId: key.id, source: 'embed', origin: parent };
  } else if (!exempt(c)) {
    const limit = user ? MEMBER_LESSONS : FREE_LESSONS;
    const q = await store.bumpQuota(lessonKey(user?.uid ?? null, clientIp(c)), limit).catch(() => ({ allowed: true, used: 0 }));
    if (!q.allowed) return c.json(user
      ? { error: 'That is a lot of pages for one day. Try again tomorrow.', code: 'daily-limit', limit }
      : { error: `You used all ${limit} free pages for today. Sign in to make more. It is free.`, code: 'signin-required', limit }, 429);
  }
  const bookId = c.req.header('x-book-id') || undefined;
  const id = randomUUID();
  return streamSSE(c, async (stream) => {
    // writes are chained so the stream only closes after the last event has been flushed
    let chain: Promise<void> = Promise.resolve();
    const write = (e: PipelineEvent) => { chain = chain.then(() => stream.writeSSE({ event: e.type, data: JSON.stringify(e) })).catch(() => {}); return chain; };
    const keepAlive = setInterval(() => { chain = chain.then(() => stream.writeSSE({ event: 'ping', data: String(Date.now()) })).catch(() => {}); }, 15000);
    try {
      await runPipeline({ id, image, mime, ownerId, bookId, api }, (e) => { void write(e); });
    } catch (e: any) {
      console.error('[pipeline] fatal', e);
      void write({ type: 'error', message: String(e?.message || e), recoverable: false, t: 0 });
    } finally { clearInterval(keepAlive); await chain; }
  });
});

app.get('/api/experiences/:id', async (c) => {
  const rec = await store.getRecord(c.req.param('id'));
  if (!rec) return c.json({ error: 'not found' }, 404);
  // the owner is never sent: with it, anyone holding a shared link could list or claim that reader's pages
  const { events, ownerId, api, ...rest } = rec; // nor a partner's references (their user ids and metadata)
  return c.json(c.req.query('events') ? { ...rest, events } : rest, 200, { 'Cache-Control': 'private, max-age=60' });
});

/** How many free pages are left today (signed-out readers), or the member allowance. */
app.get('/api/quota', async (c) => {
  const user = await userFromRequest(c);
  const limit = user ? MEMBER_LESSONS : FREE_LESSONS;
  const used = await store.peekQuota(lessonKey(user?.uid ?? null, clientIp(c))).catch(() => 0);
  return c.json({ signedIn: !!user, limit, used, remaining: Math.max(0, limit - used) }, 200, { 'Cache-Control': 'no-store' });
});

/** Public web configuration: Firebase (sign-in, analytics) comes from the environment, so no keys live in the repo. */
app.get('/api/config', (c) => {
  const apiKey = process.env.FIREBASE_API_KEY, appId = process.env.FIREBASE_APP_ID;
  const firebase = apiKey && appId ? { apiKey, appId, projectId: config.project, authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${config.project}.firebaseapp.com`, messagingSenderId: appId.split(':')[1], measurementId: process.env.FIREBASE_MEASUREMENT_ID || undefined } : null;
  return c.json({ firebase, devUsers: process.env.DEV_USERS === '1', features: { stories: config.storiesEnabled, imageGen: config.imageGenEnabled, ttsMode: config.ttsMode } }, 200, { 'Cache-Control': 'public, max-age=300' });
});
/** On first sign-in on a device, the pages made there before signing in move to the reader's account. */
app.post('/api/me/claim', async (c) => {
  const user = await userFromRequest(c); if (!user) return c.json({ error: 'sign in first' }, 401);
  const anon = c.req.header('x-owner-id');
  if (!anon || anon === user.uid || anon === 'anonymous' || anon === 'eval' || anon === 'showcase') return c.json({ moved: 0 });
  const recs = await store.listRecords(anon, 500);
  for (const r of recs) await store.patchRecord(r.id, { ownerId: user.uid });
  return c.json({ moved: recs.length });
});

/** A signed-in reader: profile and progress, insights, and the events that feed them. Anonymous events are kept too. */
app.get('/api/me', async (c) => {
  const user = await userFromRequest(c); if (!user) return c.json({ error: 'sign in first' }, 401);
  await touchUser(user);
  const m = await me(user);
  return c.json({ ...m, user: { ...m.user, uid: user.uid, name: user.name, email: user.email, picture: user.picture } });
});
app.get('/api/me/insights', async (c) => {
  const user = await userFromRequest(c); if (!user) return c.json({ error: 'sign in first' }, 401);
  return c.json(await insights(user, c.req.query('fresh') === '1'));
});
app.post('/api/progress', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.event !== 'string') return c.json({ error: 'event required' }, 400);
  const { owner, user } = await ownerOf(c);
  await recordEvent(user, owner, body, c.req.header('user-agent') || '').catch((e) => console.warn('[progress]', String(e?.message).slice(0, 120)));
  return c.json({ ok: true, signedIn: !!user });
});
/** Human-voice TTS gateway (Cache -> Gemini 2.5 Flash TTS -> Groq Orpheus -> Edge TTS fallback). */
app.post('/api/tts', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const text = String(body?.text ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return c.json({ error: 'text required' }, 400);
  try {
    const r = await speakWithGateway({ text, tone: String(body?.voice || 'warm_male') });
    return new Response(new Uint8Array(r.bytes), {
      status: 200,
      headers: { 'Content-Type': r.mime, 'X-TTS-Provider': r.provider, 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (e: any) {
    return c.json({ error: String(e?.message || 'tts unavailable').slice(0, 120) }, 503);
  }
});

const explainMem = new Map<string, { text: string; provider: string }>();

/** Plain-English intuitive explanation for a lesson step (cached per experience+step), voiced via human TTS gateway. */
app.post('/api/experiences/:id/explain', async (c) => {
  const id = c.req.param('id');
  const rec = await store.getRecord(id);
  if (!rec) return c.json({ error: 'not found' }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const sc = rec.scene;
  const stepIdx = typeof body?.stepIndex === 'number'
    ? Math.max(0, Math.min(Math.max(0, sc.steps.length - 1), Math.round(body.stepIndex)))
    : 0;
  const activeStep = sc.steps[stepIdx];
  const tone = String(body?.voice || 'indian_calm');
  const revision = createHash('sha256').update(JSON.stringify(['teaching-v4-concise', rec.quick, rec.extraction, sc.steps])).digest('hex').slice(0, 20);
  const cacheKey = `${id}|${stepIdx}|${revision}`;

  let explanation = sc.style.mood === 'reviewed-teaching-v4' ? activeStep?.narration : explainMem.get(cacheKey)?.text;
  let diskCachePath = '';
  if (!explanation) {
    try {
      const dir = path.resolve(config.dataDir, 'explain-cache');
      await fs.promises.mkdir(dir, { recursive: true });
      diskCachePath = path.join(dir, `${id.replace(/[^a-zA-Z0-9_-]/g, '')}-${revision}-s${stepIdx}.json`);
      const cachedRaw = await fs.promises.readFile(diskCachePath, 'utf8').catch(() => '');
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { text?: string };
        if (parsed.text) explanation = parsed.text;
      }
    } catch { /* ignore cache miss */ }
  }

  if (!explanation) {
    const ex = rec.extraction;
    const system = `You are a calm, helpful Indian engineering teacher explaining THIS SINGLE TEXTBOOK PAGE directly to a student.
HOW TO EXPLAIN (CRITICAL):
- NEVER say "Think of..." or use fake metaphors, analogies, or riddles.
- NEVER read stiff definitions word-for-word or give a cryptic one-liner.
- Use a formal, calm, accessible teaching style. Explain the meaning first, then the cause and mechanism, then the conclusion. Define unfamiliar terms and explain each symbol and its unit before using it. Use 3–4 short sentences, 40–60 words total. Explain one idea clearly; avoid repeating the page or adding unnecessary detail.
- Begin the first step with the prerequisites needed to understand the page. Build on earlier steps without repeating them. End the last step by connecting the main ideas on the page. Explain the general principle before any example; use an example only if the page provides it and it helps.
- Use only the supplied page facts. A generated scene script is a guide, not evidence; do not repeat invented numerical values or formulae. State limitations where the page does not supply a value. Never claim a visual is moving unless the step actually animates it. Plain prose only, no markdown or lists.`;
    const promptText = `OPEN PAGE ONLY: "${rec.quick.title}" (${rec.quick.subject})
Page summary: ${(ex?.text ?? rec.quick.gist).slice(0, 2600)}
Key claims on this page: ${JSON.stringify(ex?.claims?.slice(0, 8) ?? [])}
Equations on this page: ${JSON.stringify(ex?.equations ?? [])}
Lesson sequence: ${JSON.stringify(sc.steps.map((step) => step.title))}
Step ${stepIdx + 1} of ${Math.max(1, sc.steps.length)} (${activeStep?.title ?? 'Overview'}): "${activeStep?.narration ?? rec.quick.gist}"
Return JSON {"explanation": "..."} explaining this one step simply and clearly.`;
    try {
      const r = await generateJson<{ explanation: string }>({
        model: 'ask',
        system,
        parts: [{ text: promptText }],
        maxTokens: 260,
        temperature: 0.35,
        label: 'step-explain',
        schema: { type: 'object', properties: { explanation: { type: 'string' } }, required: ['explanation'] },
      });
      explanation = String(r.json?.explanation || '').replace(/\s+/g, ' ').trim();
    } catch { /* fallback to original narration below */ }
    if (explanation) {
      if (explainMem.size >= 200) explainMem.delete(explainMem.keys().next().value!);
      explainMem.set(cacheKey, { text: explanation, provider: 'ai' });
      if (diskCachePath) void fs.promises.writeFile(diskCachePath, JSON.stringify({ text: explanation }), 'utf8').catch(() => {});
    } else explanation = activeStep?.narration || rec.quick.gist || 'The explanation is unavailable. Please try again.';
  }

  let audioB64: string | undefined;
  let audioMime: string | undefined;
  let provider = 'text';
  try {
    const tts = await speakWithGateway({ text: explanation, tone });
    audioB64 = tts.bytes.toString('base64');
    audioMime = tts.mime;
    provider = tts.provider;
  } catch { /* fallback cleanly on client */ }
  return c.json({ explanation, audioBase64: audioB64, mime: audioMime, provider });
});

/** Single-page strictly isolated tutor Q&A (text or recorded mic audio) answered clearly via Gemini->Groq fallback. */
app.post('/api/experiences/:id/ask', async (c) => {
  const id = c.req.param('id');
  const rec = await store.getRecord(id);
  if (!rec) return c.json({ error: 'not found' }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  let question = typeof body?.question === 'string' ? body.question.replace(/\s+/g, ' ').trim().slice(0, 400) : '';
  const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const rawMime = typeof body?.audioMime === 'string' && body.audioMime.startsWith('audio/') ? body.audioMime : 'audio/wav';
  const audioMime = rawMime.split(';')[0]!.trim() || 'audio/wav';
  if (!question && !audioBase64) return c.json({ error: 'Send a question or voice clip.' }, 400);
  if (!question && audioBase64) {
    try { question = await transcribeQuestion(Buffer.from(audioBase64, 'base64'), audioMime); }
    catch { return c.json({ error: 'Voice transcription is unavailable. Please try again or type your question.' }, 503); }
    if (!question) return c.json({ error: 'No clear speech was detected. Please record again or type your question.' }, 422);
  }
  if (question) {
    const verdict = await guardWords(question, 'ask');
    if (!verdict.ok) return c.json({ transcript: question, answer: verdict.message, guarded: true });
  }
  const ex = rec.extraction;
  const sc = rec.scene;
  const stepIdx = typeof body?.stepIndex === 'number' ? Math.max(0, Math.min(sc.steps.length - 1, Math.round(body.stepIndex))) : 0;
  const activeStep = sc.steps[stepIdx];
  const system = `You are a warm, approachable human engineering mentor helping an undergraduate understand THIS SINGLE OPEN PAGE ONLY.
STRICT PAGE ISOLATION: Answer ONLY from THIS page ("${rec.quick.title}", ${rec.quick.subject}), its printed image, extraction notes, and current values below. Never bring up topics, chapters, equations, or diagrams from any other book or earlier page. If the question is outside this page or unclear audio noise/silence, say kindly what this page actually covers.
SIMPLE, DIRECT TEACHING: Be formal, calm and clear. Answer the question directly, define the necessary terms, explain the cause and mechanism step by step, and finish with the result. Use 3–4 short sentences, 40–60 words total. Give more detail only when the student explicitly asks for it. Do not use riddles, metaphors, or begin with an example. Explain the principle first. Use only the page's facts and numbers; generated scene values are not evidence.
If audio is attached, transcribe the student's spoken question into "transcript" first.
CURRENT PAGE:
Title: ${rec.quick.title}
Gist: ${rec.quick.gist}
Text: ${(ex?.text ?? '').slice(0, 5000)}
Facts: ${JSON.stringify(ex?.claims?.slice(0, 12) ?? [])}
Equations: ${JSON.stringify(ex?.equations ?? [])}
Current step (${stepIdx + 1}/${sc.steps.length}): ${activeStep ? `${activeStep.title ?? ''} — ${activeStep.narration ?? ''}` : 'overview'}
Variables: ${JSON.stringify(body?.vars ?? Object.fromEntries(sc.vars.map((v) => [v.id, v.init])))}`;
  const parts: any[] = [];
  const pageFile = await store.getFile(id, 'page.jpg').catch(() => null);
  if (pageFile) parts.push(imagePart(pageFile.bytes, 'image/jpeg'));
  parts.push({ text: question ? `Student typed question: ${question}` : 'Transcribe the student audio accurately and answer strictly from this open page in simple plain English.' });

  let transcript = question;
  let answer = '';
  try {
    const r = await generateJson<{ transcript: string; answer: string }>({
      model: 'ask',
      system,
      parts,
      maxTokens: 320,
      mediaResolution: 'low',
      temperature: 0.28,
      label: 'page-ask',
      schema: {
        type: 'object',
        properties: { transcript: { type: 'string' }, answer: { type: 'string' } },
        required: ['transcript', 'answer'],
      },
    });
    transcript = question;
    answer = String(r.json?.answer || '').replace(/\s+/g, ' ').trim();
  } catch (e: any) {
    // Fallback if Gemini failed on binary audio/image parts: transcribe via Groq Whisper + ask via Groq text
    if (!transcript && audioBase64 && groqAvailable()) {
      transcript = await groqTranscribeAudio(Buffer.from(audioBase64, 'base64'), audioMime).catch(() => '');
    }
    if (transcript) {
      const r2 = await generateJson<{ transcript: string; answer: string }>({
        model: 'ask',
        system,
        parts: [{ text: `Student asked: ${transcript}` }],
        maxTokens: 320,
        temperature: 0.28,
        label: 'page-ask-text',
      }).catch(() => null);
      answer = String(r2?.json?.answer || '').replace(/\s+/g, ' ').trim();
    } else {
      throw e;
    }
  }
  if (!answer) return c.json({ transcript, error: 'The tutor could not generate an answer. Please try again.' }, 503);
  const verdict = transcript ? await guardWords(transcript, 'ask') : { ok: true as const };
  if (!verdict.ok) return c.json({ transcript, answer: verdict.message, guarded: true });
  let audioB64: string | undefined;
  let audioType: string | undefined;
  let provider = 'text';
  try {
    const tts = await speakWithGateway({ text: answer, tone: String(body?.voice || 'indian_calm') });
    audioB64 = tts.bytes.toString('base64');
    audioType = tts.mime;
    provider = tts.provider;
  } catch { /* frontend falls back smoothly */ }
  return c.json({ transcript, answer, audioBase64: audioB64, mime: audioType, provider });
});

app.get('/api/experiences/:id/quiz', async (c) => {
  const quiz = await quizFor(c.req.param('id')).catch((e) => { console.warn('[quiz]', String(e?.message).slice(0, 160)); return null; });
  return quiz ? c.json(quiz) : c.json({ error: 'no quiz for this page yet' }, 404);
});

/** The homepage's living samples, and a text preview of the tutor about one of them. */
app.get('/api/showcase', async (c) => c.json({ ...(await showcase()), lessons: lessonsReady() }));
app.post('/api/showcase/ask', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  // trust and safety: the child-safe check on the reader's question, before it reaches the model (see guard.ts)
  const verdict = await guardWords(String(body?.question ?? ''), 'ask');
  if (!verdict.ok) return c.json({ answer: verdict.message, guarded: true });
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const r = await askShowcase({ id: String(body?.id ?? ''), question: String(body?.question ?? ''), ip }).catch((e) => ({ error: String(e?.message || e).slice(0, 120), status: 400 as const }));
  return 'error' in r ? c.json({ error: r.error }, r.status) : c.json(r);
});

/** Short videos (a page in, a narrated video out) and chapter films (a chapter PDF in, a 16:9 explainer out) are
 *  background jobs for signed-in readers: they keep running when the reader leaves, and the dashboard shows them. */
async function startJob(c: Context, kind: 'short' | 'chapter') {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, kind === 'short' ? 'make short videos' : 'make chapter films');
  const mime = c.req.header('content-type') || 'application/octet-stream';
  const body = Buffer.from(await c.req.arrayBuffer());
  const isPdf = body.subarray(0, 4).toString() === '%PDF';
  if (kind === 'chapter' && (body.length < 1000 || !isPdf)) return c.json({ error: 'Send the chapter as a PDF.' }, 400);
  if (kind === 'short' && (body.length < 1000 || (!isPdf && !mime.startsWith('image/')))) return c.json({ error: 'Send a photo of the page or a PDF.' }, 400);
  if (body.length > 30 * 1024 * 1024) return c.json({ error: 'The file is larger than 30 MB.' }, 413);
  const q = await store.bumpQuota(`${kind}-u-${user.uid.replace(/[^A-Za-z0-9_-]/g, '')}-${istDay()}`, kind === 'short' ? MEMBER_SHORTS : MEMBER_CHAPTERS).catch(() => ({ allowed: true, used: 0 }));
  if (!q.allowed && !exempt(c)) return c.json({ error: kind === 'short' ? 'You made ten short videos today. Try again tomorrow.' : 'You made four chapter films today. Try again tomorrow.', code: 'daily-limit' }, 429);
  const name = (c.req.header('x-file-name') || '').slice(0, 120) || undefined;
  const job = await createJob(kind, user.uid, body, isPdf ? 'application/pdf' : mime, kind === 'short' ? { seconds: Number(c.req.query('seconds')) || 45 } : { sections: Number(c.req.query('sections')) || 5 }, name);
  void recordEvent(user, user.uid, { event: kind === 'short' ? 'reel' : 'chapter', detail: `started ${job.id}` }, c.req.header('user-agent') || '').catch(() => {});
  return c.json(job);
}
app.post('/api/shorts', (c) => startJob(c, 'short'));

/** Stories made alive: photos of a fiction story's pages in, an interactive film out (a background job of several
 *  minutes). Each one films about a minute of video, so a reader makes at most two a day and everyone together twenty. */
app.post('/api/stories', async (c) => {
  if (!config.storiesEnabled) return c.json({ error: 'Story video generation requires paid video/music APIs and is disabled in free-tier mode.', code: 'feature-disabled' }, 501);
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'make stories');
  const form = await c.req.formData().catch(() => null);
  const files = form ? form.getAll('pages').filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f) : [];
  if (!files.length || files.length > 6) return c.json({ error: 'Send one to six photos of the story pages, in reading order.' }, 400);
  const pages = await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer())));
  if (pages.some((b) => b.length < 1000 || b.length > 15 * 1024 * 1024)) return c.json({ error: 'Each page must be a photo under 15 MB.' }, 400);
  // pages someone has already brought to life open that story: the same film for everyone, nothing made again
  const known = await matchPage(pages[0]!).catch(() => null);
  if (known) return c.json({ reused: true, storyId: known.storyId, status: known.status, title: known.title });
  if (!exempt(c)) {
    const mine = await store.bumpQuota(`story-u-${user.uid.replace(/[^A-Za-z0-9_-]/g, '')}-${istDay()}`, 2).catch(() => ({ allowed: true, used: 0 }));
    if (!mine.allowed) return c.json({ error: 'You made two stories today. Try again tomorrow.', code: 'daily-limit' }, 429);
    const all = await store.bumpQuota(`story-all-${istDay()}`, 20).catch(() => ({ allowed: true, used: 0 }));
    if (!all.allowed) return c.json({ error: 'Many stories were made today. Try again tomorrow.', code: 'daily-limit' }, 429);
  }
  const job = await createStoryJob(user.uid, pages);
  void recordEvent(user, user.uid, { event: 'story', detail: `started ${job.id}` }, c.req.header('user-agent') || '').catch(() => {});
  return c.json(job);
});
/** A story page scanned as a lesson can become a film: the lesson's saved page photo goes to the story engine. */
app.post('/api/stories/from-lesson/:id', async (c) => {
  if (!config.storiesEnabled) return c.json({ error: 'Story video generation requires paid video/music APIs and is disabled in free-tier mode.', code: 'feature-disabled' }, 501);
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'make stories');
  const rec = await store.getRecord(c.req.param('id'));
  const page = rec ? await store.getFile(rec.id, 'page.jpg') : null;
  if (!rec || !page) return c.json({ error: 'not found' }, 404);
  const known = await matchPage(page.bytes).catch(() => null);
  if (known) return c.json({ reused: true, storyId: known.storyId, status: known.status, title: known.title });
  if (!exempt(c)) {
    const mine = await store.bumpQuota(`story-u-${user.uid.replace(/[^A-Za-z0-9_-]/g, '')}-${istDay()}`, 2).catch(() => ({ allowed: true, used: 0 }));
    if (!mine.allowed) return c.json({ error: 'You made two stories today. Try again tomorrow.', code: 'daily-limit' }, 429);
    const all = await store.bumpQuota(`story-all-${istDay()}`, 20).catch(() => ({ allowed: true, used: 0 }));
    if (!all.allowed) return c.json({ error: 'Many stories were made today. Try again tomorrow.', code: 'daily-limit' }, 429);
  }
  return c.json(await createStoryJob(user.uid, [page.bytes]));
});
/** Is this photo a page of a story that already exists? Public: the scanner asks it for every page, and a hit opens
 *  that story's film on the page (with where the printed picture is in the photo). A few dozen a minute per visitor. */
const matchHits = new Map<string, number[]>();
app.post('/api/pages/match', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now(), hits = (matchHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 40) return c.json({ error: 'too many pages for a minute' }, 429);
  hits.push(now); matchHits.set(ip, hits); if (matchHits.size > 5000) matchHits.clear();
  const body = Buffer.from(await c.req.arrayBuffer());
  if (body.length < 1000 || body.length > 15 * 1024 * 1024) return c.json({ error: 'send a photo of a page' }, 400);
  const t0 = Date.now();
  const match = await matchPage(body, { locate: c.req.query('locate') !== '0' }).catch((e) => { console.warn('[pages] match failed', e?.message); return null; });
  console.log(`[pages] ${match ? `${match.title} (${match.exact ? 'the page' : 'another page'}, ${match.score}, picture ${match.box ? 'found' : 'not found'})` : 'no story'} in ${Date.now() - t0} ms`);
  return c.json({ match, ms: Date.now() - t0 }, 200, { 'Cache-Control': 'no-store' });
});
app.get('/api/stories', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'see your stories');
  const docs = await store.listStories(user.uid, 100);
  return c.json(docs.map(({ owner, ...d }) => d), 200, { 'Cache-Control': 'no-store' });
});
app.get('/api/stories/:id', async (c) => {
  const doc = await store.getStory(c.req.param('id'));
  if (!doc) return c.json({ error: 'not found' }, 404);
  const { owner, ...pub } = doc;
  return c.json(pub, 200, { 'Cache-Control': doc.status === 'ready' ? 'public, max-age=30' : 'no-store' });
});
app.delete('/api/stories/:id', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'manage your stories');
  const doc = await store.getStory(c.req.param('id'));
  if (!doc || doc.owner !== user.uid) return c.json({ error: 'not found' }, 404);
  await store.patchStory(doc.id, { owner: `deleted-${doc.owner}` });
  return c.json({ ok: true });
});
app.post('/api/reels', (c) => startJob(c, 'short'));
app.post('/api/chapters', (c) => startJob(c, 'chapter'));

async function myJob(c: Context) {
  const user = await userFromRequest(c);
  if (!user) return { error: signinRequired(c, 'see your videos') };
  const job = await store.getJob(c.req.param('id') ?? '');
  if (!job || job.owner !== user.uid) return { error: c.json({ error: 'not found' }, 404) };
  return { job, user };
}
app.get('/api/jobs', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'see your videos');
  const jobs = await store.listJobs(user.uid, 100);
  return c.json(await Promise.all(jobs.map((j) => (j.status === 'queued' || j.status === 'running' ? heal(j) : j))), 200, { 'Cache-Control': 'no-store' });
});
async function getJobRoute(c: Context) {
  const r = await myJob(c); if ('error' in r && r.error) return r.error;
  let job = await heal(r.job!);
  // ?wait=<ms>: answer when the job changes (or the wait runs out), so a progress page does not need to poll hard
  const wait = Math.min(25000, Math.max(0, Number(c.req.query('wait')) || 0));
  const until = Date.now() + wait;
  while (wait && Date.now() < until && (job.status === 'queued' || job.status === 'running')) {
    await new Promise((res) => setTimeout(res, 1500));
    const next = await store.getJob(job.id); if (!next) break;
    if (next.updatedAt !== job.updatedAt || next.status !== job.status) { job = next; break; }
  }
  return c.json(job, 200, { 'Cache-Control': 'no-store' });
}
app.get('/api/jobs/:id', getJobRoute);
app.get('/api/reels/:id', getJobRoute);
app.get('/api/chapters/:id', getJobRoute);
/** The runner: Cloud Tasks calls this and the job runs inside the request (the instance keeps its CPU meanwhile). */
app.post('/api/jobs/:id/run', async (c) => c.json({ result: await runJob(c.req.param('id')) }));
app.post('/api/jobs/:id/retry', async (c) => { const r = await myJob(c); if ('error' in r && r.error) return r.error; return c.json(await retryJob(r.job!)); });
app.delete('/api/jobs/:id', async (c) => { const r = await myJob(c); if ('error' in r && r.error) return r.error; await store.deleteJob(r.job!.id); return c.json({ ok: true }); });

/** AR metrics from the phone (fps, losses, re-acquisitions); appended to the experience for evaluation. */
app.post('/api/experiences/:id/metrics', async (c) => {
  const rec = await store.getRecord(c.req.param('id'));
  if (!rec) return c.json({ error: 'not found' }, 404);
  let m: any; try { m = await c.req.json(); } catch { return c.json({ error: 'bad json' }, 400); }
  const list = [...((rec as any).arMetrics ?? []), m].slice(-50);
  await store.putRecord({ ...rec, arMetrics: list } as any);
  if (m.tutor) console.log(`[tutor] ${rec.id.slice(0, 8)} ${m.tutor} ${m.detail ?? ''} (${m.ua ?? ''})`);
  else console.log(`[ar] ${rec.id.slice(0, 8)} ${m.state} ${m.fps} fps ${m.trackedPts} pts losses ${m.losses} reacq ${m.reacquisitions} tracked ${m.framesTracked} lost ${m.framesLost}${m.final ? ' (final)' : ''}`);
  return c.json({ ok: true, n: list.length });
});

app.get('/api/library', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'keep a library');
  const recs = await store.listRecords(user.uid, 200);
  return c.json(recs.map((r) => ({ id: r.id, createdAt: r.createdAt, title: r.quick.title, kind: r.quick.kind, subject: r.quick.subject, language: r.quick.language, pageImageUrl: r.page.imageUrl, verification: r.verification?.status, bookId: r.bookId })));
});

app.delete('/api/library', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'manage your library');
  return c.json({ deleted: await store.deleteOwner(user.uid) });
});
app.delete('/api/experiences/:id', async (c) => {
  const user = await userFromRequest(c);
  if (!user) return signinRequired(c, 'manage your library');
  const rec = await store.getRecord(c.req.param('id'));
  if (!rec || rec.ownerId !== user.uid) return c.json({ error: 'not found' }, 404);
  await store.deleteRecord(rec.id);
  return c.json({ ok: true });
});

app.get('/api/files/:id/:name', async (c) => {
  const f = await store.getFile(c.req.param('id'), c.req.param('name'));
  if (!f) return c.text('not found', 404);
  const size = f.bytes.length;
  const headers = { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return c.body(null, 416, { 'Content-Range': `bytes */${size}` });
    return c.body(new Uint8Array(f.bytes.subarray(start, end + 1)), 206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) });
  }
  return c.body(new Uint8Array(f.bytes), 200, { ...headers, 'Content-Length': String(size) });
});

// ---- trust and safety (reports.ts, account.ts, guard.ts)
// The search answers as fast as before: the child-safe check on the words runs beside it, and only a clear "no" that
// arrives in time replaces the results with a kind message. A slow or failing check never blocks a search.
app.use('/api/search', async (c, next) => {
  const q = (c.req.query('q') ?? '').slice(0, 200);
  let verdict: Awaited<ReturnType<typeof guardWords>> | null = null;
  const checking = q.trim().length > 1 ? guardWords(q, 'search', 2500).then((v) => { verdict = v; }) : null;
  await next();
  if (!checking || c.res.status !== 200) return;
  await Promise.race([checking, new Promise((r) => setTimeout(r, 30))]);
  const v = verdict as Awaited<ReturnType<typeof guardWords>> | null;
  if (!v || v.ok) return;
  const body = await c.res.clone().json().catch(() => null) as Record<string, unknown> | null;
  const empty = Object.fromEntries(Object.entries(body ?? {}).map(([k, x]) => [k, Array.isArray(x) ? [] : k === 'groups' ? {} : x]));
  c.res = new Response(JSON.stringify({ ...empty, query: q, didYouMean: undefined, canMake: false, notice: v.message, error: v.message, code: 'not-for-search' }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
});
// how smooth the homepage is on real phones (/?perf=1): one log line per report, nothing kept
mountPerfBeacon(app);
mountReports(app, { store, user: userFromRequest, samples: () => ({ lessons: SHOWCASE_LESSONS, stories: showcaseStories() }), libraryOwners: new Set([LIBRARY_OWNER, 'library']) });
mountAccount(app, {
  store, user: userFromRequest, events: { deleteEvents, countEvents, dropQueued }, protectedStories: showcaseStories,
  // the Google sign-in record itself; test readers (DEV_USERS) have none
  removeSignIn: async (uid) => { if (uid.startsWith('dev-')) return false; try { await getAuth().deleteUser(uid); return true; } catch (e: any) { console.warn('[account] sign-in record not removed:', String(e?.code || e?.message).slice(0, 80)); return false; } },
});

// The book library and the search (see library/routes.ts and search/routes.ts)
mountLibrary(app);
mountSearch(app);

// ---- warm-up. A server that has just started loads the search index and the catalogue in the background, and Cloud
// Run gives a server almost no processor between requests. Measured on 2026-11-19: the index took 6 to 25 seconds to
// load on a new server, and minutes when nobody asked for anything, so the first search after a quiet time waited.
// This request stays open until they are loaded (45 seconds at most), which keeps the processor on; a new server asks
// its own service for it once (below, after it starts to listen). Asking again later costs nothing.
app.get('/api/warm', async (c) => {
  const t0 = Date.now();
  const loaded = Promise.all([searchEngine.ready().catch(() => null), library.catalog().catch(() => null), warmTracking().catch(() => null)]);
  await Promise.race([loaded, new Promise((r) => setTimeout(r, 45_000).unref())]);
  return c.json({ ok: true, search: !!searchEngine.ix, ms: Date.now() - t0 }, 200, { 'Cache-Control': 'no-store' });
});
// The reader's profile from onboarding (see profile.ts)
mountProfile(app, { store, user: userFromRequest });
// robots.txt, the sitemap and share cards (see seo.ts)
mountSeo(app);

// The developer platform: key management for the dashboard (/api/dev) and the public REST API (/v1)
mountDeveloperPlatform(app);

// The embed SDK (a script tag for partner sites) and the Node SDK package, built from packages/sdk
const sdkDist = process.env.SDK_DIST || path.resolve(process.cwd(), '../../packages/sdk/dist');
const SDK_FILES: Record<string, string> = { 'v1.js': 'text/javascript; charset=utf-8', 'living-textbook-sdk.tgz': 'application/gzip' };
app.get('/sdk/:file', (c) => {
  const name = path.basename(c.req.param('file'));
  const type = SDK_FILES[name];
  const file = path.join(sdkDist, name);
  if (!type || !fs.existsSync(file)) return c.text('not found', 404);
  return c.body(new Uint8Array(fs.readFileSync(file)), 200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': name.endsWith('.js') ? 'public, max-age=300' : 'no-cache', ...(name.endsWith('.tgz') ? { 'Content-Disposition': `attachment; filename="${name}"` } : {}) });
});

// Who may frame what: a lesson embed anywhere; the scanner embed only on the sites its publishable key lists (and on
// this site, for the dashboard's preview); every other page only here.
app.use('*', async (c, next) => {
  await next();
  if (!c.req.path.startsWith('/embed/') && (c.res.headers.get('content-type') ?? '').includes('text/html')) c.res.headers.set('Content-Security-Policy', "frame-ancestors 'self'");
});

// Production: serve the built web app (apps/web/dist) and fall back to index.html for client routes.
const webDist = process.env.WEB_DIST || path.resolve(process.cwd(), '../web/dist');
if (fs.existsSync(webDist)) {
  const rel = path.relative(process.cwd(), webDist) || '.';
  const indexHtml = () => fs.readFileSync(path.join(webDist, 'index.html'), 'utf8');
  // packing the biggest files at their best takes a few seconds: do it once at start, one file after another
  void (async () => {
    const dir = path.join(webDist, 'assets');
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (!/\.(js|css|json|svg|wasm)$/.test(name) || packed.has(`/assets/${name}`)) continue;
      const done = pack(fs.readFileSync(path.join(dir, name)), true);
      packed.set(`/assets/${name}`, done);
      await done.catch(() => packed.delete(`/assets/${name}`));
    }
  })();
  // A 3D model lives in its diagram's page. The addresses it once had of its own lead there (the picture-taking and
  // checking views, ?poster and ?lab, stay).
  app.get('/ar', (c) => c.redirect('/diagrams', 301));
  app.get('/ar/:id', async (c, next) => {
    if (c.req.query('poster') !== undefined || c.req.query('lab') !== undefined) return next();
    const m = deskModels().find((x) => x.id === c.req.param('id'));
    return c.redirect(m?.figureId ? `/diagrams/${m.figureId}?3d=1` : '/diagrams', m ? 301 : 302);
  });
  // the desk models' files for Apple's AR viewer: it opens a .usdz only when the file is sent as one
  app.get('/models/:name{[a-z0-9-]+\\.usdz}', (c) => {
    const file = path.join(webDist, 'models', c.req.param('name'));
    if (!fs.existsSync(file)) return c.text('not found', 404);
    return c.body(new Uint8Array(fs.readFileSync(file)), 200, { 'Content-Type': 'model/vnd.usdz+zip', 'Cache-Control': 'public, max-age=3600' });
  });
  app.use('/assets/*', serveStatic({ root: rel }));
  app.use('/*', serveStatic({ root: rel }));
  app.get('/embed/*', async (c) => {
    let ancestors = '*';
    if (c.req.path.startsWith('/embed/scan')) {
      const key = await resolveKey(c.req.query('key'));
      ancestors = key && key.kind === 'publishable' ? `'self' ${frameAncestors(key.origins)}` : "'self'";
    }
    return c.html(indexHtml(), 200, { 'Content-Security-Policy': `frame-ancestors ${ancestors}`, 'Cache-Control': 'no-cache' });
  });
  // every page goes out with the title, description and share card of its own address (see seo.ts)
  // The few query values that change what a page is about (the class of a shelf, the words of a search) go with it;
  // anything else in the query string (tracking tags, filters) does not make a new page.
  const seoPath = (c: Context) => {
    const p = c.req.path;
    const key = p === '/books' ? 'class' : p === '/search' ? 'q' : '';
    const v = key ? (c.req.query(key) ?? '').slice(0, 80) : '';
    return v ? `${p}?${key}=${encodeURIComponent(v)}` : p;
  };
  app.get('*', async (c) => {
    const page = await pageHtml(seoPath(c), indexHtml(), publicOrigin(c));
    return c.html(page.html, page.status === 404 ? 404 : 200, page.headers ?? {});
  });
  console.log(`[web] serving ${webDist}`);
}

warmTracking().then(() => console.log('[tracking] worker pool warm')).catch((e) => console.warn('[tracking] pool failed', e));
const server = serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => console.log(`[server] listening on http://0.0.0.0:${info.port} (project ${config.project}, ${config.location})`));
// on Cloud Run: one request to this service's own address, so the processor stays on while the index loads (see
// /api/warm). The request may reach another server of the service; that one is then warm too, or was already.
if (process.env.K_REVISION && process.env.PUBLIC_ORIGIN) {
  setTimeout(() => {
    fetch(`${process.env.PUBLIC_ORIGIN!.replace(/\/+$/, '')}/api/warm`, { signal: AbortSignal.timeout(60_000) })
      .then((r) => r.text())
      .then((t) => console.log(`[warm] ${t.slice(0, 120)}`), (e) => console.warn(`[warm] no answer: ${String(e?.message || e).slice(0, 120)}`));
  }, 200).unref();
}
// Voice Q&A: WebSocket proxy to the Gemini Live API at /api/live
// ---- trust and safety: sessions open at once per address and in total, new sessions per address per hour, an idle
// timeout and a longest session (numbers and env names in live.ts, readLiveLimits). A refused session gets a kind
// message and the lesson goes on with the recorded voice.
const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
const liveGate = new LiveGate(LIVE_LIMITS);
console.log(`[live] limits: ${LIVE_LIMITS.perAddress} open per address, ${LIVE_LIMITS.total} open in all, ${LIVE_LIMITS.newPerAddressHour} new per address an hour, idle ${LIVE_LIMITS.idleMs / 1000} s, longest ${LIVE_LIMITS.maxMs / 60_000} min`);
(server as any).on('upgrade', (req: any, socket: any, head: any) => {
  if (!String(req.url).startsWith('/api/live')) { socket.destroy(); return; }
  const address = liveAddress(req);
  wss.handleUpgrade(req, socket, head, (ws) => {
    const pass = liveGate.admit(address);
    if (!pass.ok) {
      console.warn(`[live] refused (${pass.code}); ${liveGate.openTotal} open`);
      try { ws.send(JSON.stringify({ type: 'error', code: pass.code, message: pass.message })); ws.close(1013, pass.code); } catch { /* ok */ }
      return;
    }
    ws.once('close', pass.release);
    handleLiveSocket(ws, LIVE_LIMITS).catch((e) => { console.error('[live]', e); try { ws.close(); } catch { /* ok */ } });
  });
});
