// Text and pictures as vectors in one shared space (gemini-embedding-2 on Vertex), for the search and for matching
// pages. Vectors are cut to `dims` numbers (768 by default; the model's full size is 3072) and scaled to length 1, so
// a dot product is the cosine similarity. Measured 2026-11-18 from a laptop: about 0.8 s for one short text.
import { clients, imagePart, runWithKeyFallback } from './gemini.js';
import { config } from './config.js';
import { recordSpend } from './spend.js';
import type { Part } from '@google/genai';

export const EMBED_DIMS = 768;
export type EmbedOptions = { dims?: number; label?: string };

export function normalize(v: ArrayLike<number>): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]! * v[i]!;
  const k = 1 / Math.sqrt(s || 1);
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i]! * k;
  return out;
}
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

async function embedParts(parts: Part[], opts: EmbedOptions, usd: number, tokens: number): Promise<Float32Array> {
  const exec = async (client: Awaited<ReturnType<typeof clients>>['ai']) => {
    const r: any = await client.models.embedContent({ model: config.embedModel, contents: [{ role: 'user', parts }] as any, config: { outputDimensionality: opts.dims ?? EMBED_DIMS } as any });
    const v: number[] = r.embeddings?.[0]?.values ?? [];
    if (!v.length) throw new Error('no embedding in the response');
    recordSpend({ purpose: opts.label ?? 'embed', model: config.embedModel, inTokens: tokens, outTokens: 0, usd });
    return normalize(v);
  };
  if (config.aiProvider === 'aistudio') return runWithKeyFallback((ai) => exec(ai));
  const { ai } = await clients();
  return exec(ai);
}

const textUsd = (text: string) => ((text.length / 4) * (config.prices[config.embedModel]?.in ?? 0.2)) / 1e6;

/** One text. For a search query pass the query as typed; for a document pass its title and text together. */
export function embedText(text: string, opts: EmbedOptions = {}): Promise<Float32Array> {
  const t = text.trim().slice(0, 8000);
  return embedParts([{ text: t }], opts, textUsd(t), Math.ceil(t.length / 4));
}

/** Many texts, a few at a time (the model takes one content per call). Order is kept. */
export async function embedTexts(texts: string[], opts: EmbedOptions & { concurrency?: number } = {}): Promise<Float32Array[]> {
  const out = new Array<Float32Array>(texts.length);
  let next = 0;
  const worker = async () => { for (;;) { const i = next++; if (i >= texts.length) return; out[i] = await withRetry(() => embedText(texts[i]!, opts)); } };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 8, texts.length) }, worker));
  return out;
}

/** One picture (a page or a figure), with optional words about it (a caption) in the same vector. */
export function embedImage(image: Buffer, opts: EmbedOptions & { mime?: string; text?: string } = {}): Promise<Float32Array> {
  const parts: Part[] = [imagePart(image, opts.mime ?? 'image/jpeg')];
  const t = opts.text?.trim().slice(0, 2000);
  if (t) parts.push({ text: t });
  return embedParts(parts, opts, config.embedImageUsd + (t ? textUsd(t) : 0), 0);
}

/** Shared quota answers 429 or 503 under load: wait a little and try again, a few times. */
export async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await fn(); }
    catch (e: any) {
      const msg = String(e?.message || e);
      if (attempt >= tries || !/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|ECONNRESET|fetch failed|timeout/i.test(msg)) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt + Math.random() * 300));
    }
  }
}
