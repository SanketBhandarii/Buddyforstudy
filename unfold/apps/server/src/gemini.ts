// Thin wrapper over @google/genai (Agent Platform / Vertex AI, global endpoint): streamed JSON generation with
// first-token callbacks, image generation, speech synthesis, and token/cost accounting per call.
import { GoogleGenAI, Modality, type Part } from '@google/genai';
import { OAuth2Client } from 'google-auth-library';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config, type ModelKey, type Thinking } from './config.js';
import { pcmToWav } from './wav.js';
import { recordSpend } from './spend.js';
import { groqAvailable, groqChatJson, groqSynthesizeOrpheus, type OrpheusVoice } from './groq.js';

const execFileP = promisify(execFile);

let cached: Promise<{ ai: GoogleGenAI; liveAi: GoogleGenAI; keyAi: GoogleGenAI | null; keyPool: GoogleGenAI[] }> | null = null;
let gcloudToken: { token: string; at: number } | null = null;
let rrCursor = 0;
const keyCooldownUntil = new Map<number, number>();
const isTransientKeyErr = (msg: string) => /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|quota|high demand/i.test(msg);

export async function gcloudAuthClient() {
  // Local development only: Workspace ADC can require re-auth; the gcloud CLI token always works.
  const client = new OAuth2Client();
  // gcloud hands back its cached token until shortly before it expires, so asking every few minutes is cheap and
  // means a token is never used past its hour
  const refresh = async () => {
    if (!gcloudToken || Date.now() - gcloudToken.at > 4 * 60 * 1000) {
      const { stdout } = await execFileP('gcloud', ['auth', 'print-access-token']);
      gcloudToken = { token: stdout.trim(), at: Date.now() };
    }
    client.setCredentials({ access_token: gcloudToken.token });
  };
  await refresh();
  setInterval(() => refresh().catch(() => {}), 4 * 60 * 1000).unref();
  return client;
}

export function clients(): Promise<{ ai: GoogleGenAI; liveAi: GoogleGenAI; keyAi: GoogleGenAI | null; keyPool: GoogleGenAI[] }> {
  // the promise is kept, not the result, so calls that arrive together share one set of clients
  cached ??= (async () => {
    const keyPool = config.apiKeys.map((k) => new GoogleGenAI({ apiKey: k }));
    if (config.aiProvider === 'aistudio') {
      if (!keyPool.length) throw new Error('GEMINI_API_KEY (or GEMINI_API_KEYS) is required in aistudio mode');
      return { ai: keyPool[0]!, liveAi: keyPool[0]!, keyAi: keyPool[0]!, keyPool };
    }
    const googleAuthOptions = config.useGcloudToken ? ({ authClient: await gcloudAuthClient() } as any) : undefined;
    return {
      ai: new GoogleGenAI({ vertexai: true, project: config.project, location: config.location, googleAuthOptions }),
      liveAi: new GoogleGenAI({ vertexai: true, project: config.project, location: config.liveLocation, googleAuthOptions }),
      // the Gemini Developer API, for the few models that our Vertex project cannot call (see config.apiKeyModels)
      keyAi: keyPool[0] ?? null,
      keyPool,
    };
  })();
  return cached;
}

/** Ordered client indices starting at the round-robin cursor, preferring keys not currently in cooldown for that model. */
export function orderedKeyIndices(total: number, modelKey = '_global'): number[] {
  if (total <= 1) return total === 1 ? [0] : [];
  const start = rrCursor++ % total;
  const now = Date.now();
  const cooled = (i: number) => Math.max(keyCooldownUntil.get(i) ?? 0, modelKeyCooldownUntil.get(`${modelKey}:${i}`) ?? 0) > now;
  const order = Array.from({ length: total }, (_, k) => (start + k) % total);
  return [...order.filter((i) => !cooled(i)), ...order.filter((i) => cooled(i))];
}

const modelKeyCooldownUntil = new Map<string, number>();

/** Run an AI Studio call across all configured keys, rotating immediately on 429/503/quota errors. */
export async function runWithKeyFallback<T>(fn: (ai: GoogleGenAI, keyIndex: number) => Promise<T>, modelKey = '_global'): Promise<T> {
  const c = await clients();
  if (!c.keyPool.length) throw new Error('GEMINI_API_KEY (or GEMINI_API_KEYS) is not configured');
  const order = orderedKeyIndices(c.keyPool.length, modelKey);
  const now = Date.now();
  const readyOrder = order.filter((i) => Math.max(keyCooldownUntil.get(i) ?? 0, modelKeyCooldownUntil.get(`${modelKey}:${i}`) ?? 0) <= now);
  if (!readyOrder.length && modelKey !== '_global') {
    throw new Error(`429 all Gemini keys cooled down for ${modelKey}`);
  }
  const activeOrder = readyOrder.length ? readyOrder : order;
  let lastErr: unknown;
  for (let n = 0; n < activeOrder.length; n++) {
    const idx = activeOrder[n]!;
    try { return await fn(c.keyPool[idx]!, idx); }
    catch (e: any) {
      lastErr = e;
      const msg = String(e?.message || e);
      if (isTransientKeyErr(msg)) {
        const isQuotaExhausted = /exceeded your current quota|RESOURCE_EXHAUSTED/i.test(msg);
        if (modelKey !== '_global') {
          modelKeyCooldownUntil.set(`${modelKey}:${idx}`, Date.now() + (isQuotaExhausted ? 300_000 : 15_000));
        } else {
          keyCooldownUntil.set(idx, Date.now() + 15_000);
        }
        if (n < activeOrder.length - 1) {
          console.warn(`[gemini] key #${idx + 1} (${modelKey}) hit transient limit (${msg.slice(0, 90)}); failing over to next key`);
          continue;
        }
      }
      throw e;
    }
  }
  throw lastErr;
}

/** The client that can call this model: AI Studio key pool in free mode, else Vertex / keyAi by model. */
export async function clientFor(modelId: string): Promise<GoogleGenAI> {
  const c = await clients();
  if (config.aiProvider === 'aistudio' || config.apiKeyModels.includes(modelId)) {
    if (!c.keyPool.length) throw new Error(`${modelId} needs GEMINI_API_KEY: not found`);
    const idx = orderedKeyIndices(c.keyPool.length)[0] ?? 0;
    return c.keyPool[idx]!;
  }
  return c.ai;
}

export type { Thinking };
const isGemini4 = (modelId: string) => modelId.startsWith('gemini-4-');
/** Each family accepts different thinking levels (a wrong one is a 400): Gemini 4, 3.8 Flash, Pro, and
 *  gemini-flash-latest have no MINIMAL, and only Hydrogen has XHIGH. */
export function thinkingFor(modelId: string, level: Thinking): string {
  let l = level;
  if (l === 'minimal' && (isGemini4(modelId) || modelId === 'gemini-3.8-flash' || modelId === 'gemini-flash-latest' || modelId.includes('-pro'))) l = 'low';
  if (l === 'xhigh' && modelId !== 'gemini-4-hydrogen') l = 'high';
  return l.toUpperCase();
}

/** Thinking is paid for out of the same limit as the answer (maxOutputTokens): a model that runs out while it thinks
 *  answers with half a JSON, or nothing. */
export function thinkingRoom(modelId: string, level: Thinking): number {
  if (!isGemini4(modelId) && modelId !== 'gemini-flash-latest' && modelId !== 'gemini-flash-lite-latest' && modelId !== 'gemini-3-flash-preview' && !modelId.includes('3.1-flash-lite')) return 0;
  const l = thinkingFor(modelId, level);
  return l === 'MINIMAL' ? 1536 : l === 'LOW' ? 2000 : l === 'MEDIUM' ? 6000 : l === 'HIGH' ? 16000 : 32000;
}

/** `label` names the call (the stage that asked); `ttfbMs` is the time to the first streamed piece of the answer. */
export type Usage = { label?: string; model: string; inTokens: number; outTokens: number; thoughtTokens: number; images?: number; costUsd: number; ms: number; ttfbMs?: number };

export function costOf(model: string, inTokens: number, outTokens: number): number {
  const p = config.prices[model];
  if (!p) return 0;
  return (inTokens * p.in + outTokens * p.out) / 1e6;
}

export function imagePart(bytes: Buffer, mime = 'image/jpeg'): Part {
  return { inlineData: { data: bytes.toString('base64'), mimeType: mime } };
}
/** A whole PDF as one part (Gemini reads the pages as images and text). */
export function pdfPart(bytes: Buffer): Part {
  return { inlineData: { data: bytes.toString('base64'), mimeType: 'application/pdf' } };
}

/** Extract the first JSON object from model text (tolerates code fences and trailing prose). */
export function extractJson(text: string): any {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in model output');
  const raw = cleaned.slice(start, end + 1);
  try { return JSON.parse(raw); }
  catch (e) {
    // repair the usual slips before giving up: raw line breaks inside strings, trailing commas, smart quotes as delimiters
    let fixed = '';
    let inStr = false, esc = false;
    for (const ch of raw) {
      if (inStr) { if (esc) { fixed += ch; esc = false; } else if (ch === '\\') { fixed += ch; esc = true; } else if (ch === '"') { fixed += ch; inStr = false; } else if (ch === '\n') fixed += '\\n'; else if (ch === '\r') continue; else if (ch === '\t') fixed += '\\t'; else fixed += ch; }
      else if (ch === '"') { fixed += ch; inStr = true; } else fixed += ch;
    }
    fixed = fixed.replace(/,\s*([}\]])/g, '$1');
    try { return JSON.parse(fixed); } catch { throw e; }
  }
}

export type GenJsonOptions = {
  model: ModelKey;
  system: string;
  parts: Part[];
  schema?: object;
  maxTokens?: number;
  thinking?: Thinking;
  mediaResolution?: 'low' | 'medium' | 'high';
  temperature?: number;
  timeoutMs?: number;
  onText?: (soFar: string) => void;
  label?: string;
};

export type GenJsonResult<T = any> = { json: T; text: string; usage: Usage };

/** Streamed structured generation. Falls back to the model's fallback id on a model-not-found / quota error.
 *  The thinking level is the call's, else the step's in config, else 'minimal'. */
/** How long to wait before asking a busy model again (it answered 429 or 503). The site asks once more at once, so a
 *  reader is not kept waiting; a patient run (LB_PATIENCE over 1) asks four more times over about 45 seconds. */
const BUSY_WAITS_MS = (Number(process.env.LB_PATIENCE) || 1) > 1 ? [1500, 5000, 12000, 25000] : [325];

export async function generateJson<T = any>(opts: GenJsonOptions): Promise<GenJsonResult<T>> {
  const m = config.models[opts.model];
  const level: Thinking = opts.thinking ?? m.thinking ?? 'minimal';
  const run = async (modelId: string) => {
    const exec = async (ai: GoogleGenAI) => {
      const t0 = Date.now();
      let ttfb: number | undefined;
      let text = '';
      let usage: any = null;
      let finish = '';
      const callTimeout = Math.round((opts.timeoutMs ?? 28_000) * Math.max(1, Number(process.env.LB_PATIENCE) || 1));
      const stream = await ai.models.generateContentStream({
        model: modelId,
        contents: [{ role: 'user', parts: opts.parts }],
        config: {
          systemInstruction: opts.system,
          responseMimeType: 'application/json',
          ...(opts.schema ? { responseSchema: opts.schema } : {}),
          maxOutputTokens: (opts.maxTokens ?? 2000) + thinkingRoom(modelId, level),
          // the Gemini 4 models ignore sampling settings (their guide says to leave them out)
          ...(isGemini4(modelId) ? {} : { temperature: opts.temperature ?? 0.4 }),
          thinkingConfig: { thinkingLevel: thinkingFor(modelId, level) } as any,
          ...(opts.mediaResolution ? { mediaResolution: `MEDIA_RESOLUTION_${opts.mediaResolution.toUpperCase()}` as any } : {}),
          abortSignal: AbortSignal.timeout(callTimeout),
        },
      });
      for await (const chunk of stream) {
        const piece = chunk.text ?? '';
        if (piece) { if (ttfb === undefined) ttfb = Date.now() - t0; text += piece; opts.onText?.(text); }
        if (chunk.usageMetadata) usage = chunk.usageMetadata;
        const fr = chunk.candidates?.[0]?.finishReason; if (fr) finish = String(fr);
      }
      const inTokens = usage?.promptTokenCount ?? 0, outTokens = usage?.candidatesTokenCount ?? 0, thoughtTokens = usage?.thoughtsTokenCount ?? 0;
      const u: Usage = { label: opts.label ?? opts.model, model: modelId, inTokens, outTokens, thoughtTokens, costUsd: costOf(modelId, inTokens, outTokens + thoughtTokens), ms: Date.now() - t0, ttfbMs: ttfb };
      recordSpend({ purpose: opts.label ?? opts.model, model: modelId, inTokens, outTokens: outTokens + thoughtTokens, usd: u.costUsd });
      let json: T;
      try { json = extractJson(text) as T; }
      catch (e: any) {
        // say why the JSON is broken when the model simply ran out of room (callers retry on "JSON" in the message)
        if (finish === 'MAX_TOKENS') throw new Error(`no complete JSON in model output: the answer was cut at the token limit (${outTokens} answer + ${thoughtTokens} thinking tokens)`);
        if (finish && finish !== 'STOP') throw new Error(`no complete JSON in model output: the model stopped with ${finish}`);
        throw e;
      }
      return { json, text, usage: u };
    };
    if (config.aiProvider === 'aistudio' || config.apiKeyModels.includes(modelId)) {
      return runWithKeyFallback((ai) => exec(ai), modelId);
    }
    return exec(await clientFor(modelId));
  };
  // Dynamic shared quota can answer 429 under platform load: retry once quickly with jitter, then switch model.
  // A run that makes lessons ahead of time (LB_PATIENCE set: nobody is waiting) waits and asks the same model again,
  // several times, before it switches: a lesson that is kept for every reader should come from the model we chose.
  for (let attempt = 0; ; attempt++) {
    try { return await run(m.id); }
    catch (e: any) {
      const msg = String(e?.message || e);
      const transient = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE/i.test(msg);
      if (transient && attempt < BUSY_WAITS_MS.length) {
        const wait = BUSY_WAITS_MS[attempt]! * (0.75 + Math.random() * 0.5);
        console.warn(`[gemini] ${opts.label ?? opts.model}: ${m.id} 429; retrying ${BUSY_WAITS_MS.length === 1 ? 'once' : `in ${Math.round(wait / 1000)} s (${attempt + 1} of ${BUSY_WAITS_MS.length})`}`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if ((transient || /not found|unsupported|404/i.test(msg)) && m.fallback !== m.id) {
        try {
          console.warn(`[gemini] ${opts.label ?? opts.model}: ${m.id} failed (${msg.slice(0, 120)}); switching to ${m.fallback}`);
          return await run(m.fallback);
        } catch (e2: any) {
          if (groqAvailable()) return await groqFallbackJson<T>(opts, e2);
          throw e2;
        }
      }
      if ((transient || /not found|unsupported|404/i.test(msg)) && groqAvailable()) {
        return await groqFallbackJson<T>(opts, e);
      }
      throw e;
    }
  }
}

export type ImageResult = { bytes: Buffer; mime: string; usage: Usage };

/** Generate one image. `refs` are reference images for character consistency (only honoured by imageRef models). */
export async function generateImage(opts: { prompt: string; model?: ModelKey; aspect?: string; refs?: Buffer[]; noFallback?: boolean }): Promise<ImageResult> {
  if (!config.imageGenEnabled) throw new Error('image generation is disabled in free-tier mode');
  const { ai } = await clients();
  const key = opts.model ?? (opts.refs?.length ? 'imageRef' : 'image');
  const m = config.models[key];
  const run = async (modelId: string) => {
    const exec = async (client: GoogleGenAI) => {
      const t0 = Date.now();
      const parts: Part[] = [...(opts.refs ?? []).map((b) => imagePart(b, 'image/png')), { text: opts.prompt }];
      const res = await client.models.generateContent({
        model: modelId,
        contents: [{ role: 'user', parts }],
        config: { responseModalities: [Modality.IMAGE], imageConfig: { aspectRatio: opts.aspect ?? '1:1' } } as any,
      });
      const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
      if (!part?.inlineData?.data) { const c = res.candidates?.[0]; const said = c?.content?.parts?.map((p) => p.text).filter(Boolean).join(' ').slice(0, 160); throw new Error(`no image in response (${c?.finishReason ?? (res as any).promptFeedback?.blockReason ?? 'unknown'}${said ? `: ${said}` : ''})`); }
      const u = res.usageMetadata;
      const inTokens = u?.promptTokenCount ?? 0, outTokens = u?.candidatesTokenCount ?? 0;
      recordSpend({ purpose: 'image', model: modelId, inTokens, outTokens, usd: costOf(modelId, inTokens, outTokens) });
      return { bytes: Buffer.from(part.inlineData.data, 'base64'), mime: part.inlineData.mimeType ?? 'image/png',
        usage: { label: 'image', model: modelId, inTokens, outTokens, thoughtTokens: 0, images: 1, costUsd: costOf(modelId, inTokens, outTokens), ms: Date.now() - t0 } };
    };
    return config.aiProvider === 'aistudio' ? runWithKeyFallback((client) => exec(client)) : exec(ai);
  };
  try { return await run(m.id); } catch (e: any) { if (m.fallback !== m.id && !opts.noFallback) { console.warn(`[gemini] image: ${m.id} failed (${String(e?.message).slice(0, 120)}); retrying with ${m.fallback}`); return run(m.fallback); } throw e; }
}

export type TtsResult = { wav: Buffer; durationMs: number; usage: Usage };

/** Synthesize speech (streamed PCM 24 kHz mono → WAV). `style` is a natural-language delivery instruction. */
export async function synthesize(opts: { text: string; voice?: string; style?: string; lang?: string; model?: ModelKey }): Promise<TtsResult> {
  const { ai } = await clients();
  const m = config.models[opts.model ?? 'tts'];
  const run = async (modelId: string) => {
    const exec = async (client: GoogleGenAI) => {
      const t0 = Date.now();
      let ttfb: number | undefined;
      const chunks: Buffer[] = [];
      let usage: any = null;
      // 3.8 can read directions aloud. Only direct the English preview voices.
      const prompt = ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'].includes(modelId) && opts.lang !== 'hi' && !/[\u0900-\u097f]/.test(opts.text)
        ? 'Speak in a natural, understated Indian English conversational voice, as if sitting beside one person. Keep a steady everyday pace with connected phrases, relaxed pitch and light sentence endings. No dramatic beats, word-by-word emphasis or performance. Read only the text below.\n\n' + opts.text.trim()
        : opts.text.trim();
      const stream = await client.models.generateContentStream({
        model: modelId,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice ?? config.voices.narrator.en } } },
          abortSignal: AbortSignal.timeout(18_000),
        } as any,
      });
      for await (const chunk of stream) {
        for (const p of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (p.inlineData?.data) { if (ttfb === undefined) ttfb = Date.now() - t0; chunks.push(Buffer.from(p.inlineData.data, 'base64')); }
        }
        if (chunk.usageMetadata) usage = chunk.usageMetadata;
      }
      const pcm = Buffer.concat(chunks);
      if (!pcm.length) throw new Error('no audio in response');
      const inTokens = usage?.promptTokenCount ?? 0, outTokens = usage?.candidatesTokenCount ?? 0;
      recordSpend({ purpose: 'tts', model: modelId, inTokens, outTokens, usd: costOf(modelId, inTokens, outTokens) });
      return { wav: pcmToWav(pcm, 24000, 1), durationMs: Math.round((pcm.length / 2 / 24000) * 1000),
        usage: { label: 'tts', model: modelId, inTokens, outTokens, thoughtTokens: 0, costUsd: costOf(modelId, inTokens, outTokens), ms: Date.now() - t0, ttfbMs: ttfb } };
    };
    return config.aiProvider === 'aistudio' ? runWithKeyFallback((client) => exec(client), modelId) : exec(ai);
  };
  const tryGroqTts = async (err: unknown): Promise<TtsResult> => {
    if (!groqAvailable()) throw err;
    console.warn(`[gemini] tts exhausted (${String((err as any)?.message || err).slice(0, 100)}); falling back to Groq Orpheus`);
    const t0 = Date.now();
    const v = String(opts.voice || config.voices.narrator.en).toLowerCase();
    const orpheusVoice: OrpheusVoice = /vindemiatrix|despina|erinome|sulafat|aoede|leda|neerja|kore|female/.test(v) ? 'autumn' : 'troy';
    const g = await groqSynthesizeOrpheus({ text: opts.text, voice: orpheusVoice });
    return {
      wav: g.wav,
      durationMs: g.durationMs,
      usage: { label: 'tts-groq', model: 'canopylabs/orpheus-v1-english', inTokens: 0, outTokens: 0, thoughtTokens: 0, costUsd: 0, ms: Date.now() - t0 },
    };
  };
  try { return await run(m.id); } catch (e: any) {
    if (m.fallback !== m.id) {
      try {
        console.warn(`[gemini] tts: ${m.id} failed (${String(e?.message).slice(0, 120)}); retrying with ${m.fallback}`);
        return await run(m.fallback);
      } catch (e2: any) { return tryGroqTts(e2); }
    }
    return tryGroqTts(e);
  }
}

async function groqFallbackJson<T>(opts: GenJsonOptions, err: unknown): Promise<GenJsonResult<T>> {
  // A text-only model cannot hear audio. Dropping it silently invents a student's question.
  if (opts.parts.some((p) => 'inlineData' in p && p.inlineData?.mimeType?.startsWith('audio/'))) throw err;
  const userText = opts.parts.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : '')).filter(Boolean).join('\n\n').trim();
  if (!userText) throw err;
  console.warn(`[gemini] ${opts.label ?? opts.model} exhausted; falling back to Groq Llama`);
  const t0 = Date.now();
  const json = await groqChatJson<T>({ system: opts.system, user: userText, maxTokens: opts.maxTokens, temperature: opts.temperature });
  const text = JSON.stringify(json);
  return {
    json,
    text,
    usage: { label: `${opts.label ?? opts.model}-groq`, model: 'llama-3.3-70b-versatile', inTokens: 0, outTokens: 0, thoughtTokens: 0, costUsd: 0, ms: Date.now() - t0 },
  };
}
