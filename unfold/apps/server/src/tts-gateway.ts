// Unified human-quality TTS gateway with persistent disk + memory caching and strict fallback order:
//   1. Disk & memory cache (.data/tts-cache + mem) -> 0 API calls
//   2. Gemini Natural Studio Voice (gemini-2.5-flash-preview-tts, soft calm voices like Vindemiatrix / Umbriel)
//   3. Groq Orpheus (canopylabs/orpheus-v1-english, autumn / troy) ONLY if Gemini keys fail/exhaust
//   4. Edge TTS (offline fallback ONLY if both Gemini & Groq are unavailable, or if explicitly requested)

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { synthesize } from './gemini.js';
import { synthesizeEdge, edgeTtsAvailable, type IndianVoice } from './edge-tts.js';

export type VoiceTone = 'indian_calm' | 'warm_male' | 'warm_female' | 'indian_male' | 'prabhat' | 'neerja';

export function resolveVoicePref(tone?: string): {
  forceEdge: boolean;
  edge: IndianVoice;
  gemini: string;
} {
  switch (tone) {
    case 'indian_male':
    case 'prabhat':
      return { forceEdge: true, edge: 'prabhat', gemini: 'Umbriel' };
    case 'neerja':
      return { forceEdge: true, edge: 'neerja_exp', gemini: 'Vindemiatrix' };
    case 'warm_male':
    case 'umbriel':
      return { forceEdge: false, edge: 'prabhat', gemini: 'Umbriel' };
    case 'warm_female':
    case 'sulafat':
      return { forceEdge: false, edge: 'neerja_exp', gemini: 'Sulafat' };
    case 'indian_calm':
    default:
      return { forceEdge: true, edge: 'neerja_exp', gemini: 'Vindemiatrix' };
  }
}

const memCache = new Map<string, { bytes: Buffer; mime: string; durationMs: number; provider: string }>();
const MAX_MEM = 80;
const cacheDir = path.resolve(config.dataDir, 'tts-cache');
let dirReady: Promise<void> | null = null;

function ensureCacheDir(): Promise<void> {
  dirReady ??= fs.mkdir(cacheDir, { recursive: true }).then(() => undefined).catch(() => undefined);
  return dirReady;
}

export async function speakWithGateway(opts: {
  text: string;
  tone?: string;
  allowAi?: boolean;
}): Promise<{ bytes: Buffer; mime: string; durationMs: number; provider: string }> {
  const clean = opts.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!clean) throw new Error('empty speech text');
  const pref = resolveVoicePref(opts.tone);
  const modeKey = pref.forceEdge || opts.allowAi === false ? `edge:${pref.edge}` : `human:${pref.gemini}`;
  const hash = crypto.createHash('sha1').update(`expressive-v3|${modeKey}|${clean}`).digest('hex');

  const hit = memCache.get(hash);
  if (hit) return hit;

  await ensureCacheDir();
  for (const ext of pref.forceEdge ? ['mp3', 'wav'] : ['wav', 'mp3']) {
    const filePath = path.join(cacheDir, `${hash}.${ext}`);
    try {
      const bytes = await fs.readFile(filePath);
      if (bytes.length > 100) {
        const mime = ext === 'wav' ? 'audio/wav' : 'audio/mpeg';
        const entry = { bytes, mime, durationMs: Math.max(1500, clean.length * 62), provider: 'cache' };
        memPut(hash, entry);
        return entry;
      }
    } catch { /* miss */ }
  }

  let res: { bytes: Buffer; mime: string; durationMs: number; provider: string } | null = null;

  if (pref.forceEdge && edgeTtsAvailable()) {
    try {
      const r = await synthesizeEdge({ text: clean, voice: pref.edge });
      res = { bytes: r.bytes, mime: r.mime, durationMs: r.durationMs, provider: `edge:${pref.edge}` };
    } catch (e: any) {
      console.warn('[tts-gateway] edge voice unavailable, failing over to AI voice:', String(e?.message || e).slice(0, 100));
    }
  }

  if (!res && opts.allowAi !== false) {
    try {
      // synthesize() tries all Gemini keys on gemini-3.1-flash-tts-preview / gemini-2.5-flash-preview-tts, then fails over to Groq Orpheus
      const r = await synthesize({ text: clean, voice: pref.gemini });
      res = {
        bytes: r.wav,
        mime: 'audio/wav',
        durationMs: r.durationMs,
        provider: r.usage.model,
      };
    } catch (e: any) {
      console.warn('[tts-gateway] human AI voices failed, trying edge fallback:', String(e?.message || e).slice(0, 100));
    }
  }

  if (!res) {
    if (!edgeTtsAvailable()) throw new Error('all tts providers unavailable');
    const r = await synthesizeEdge({ text: clean, voice: pref.edge });
    res = { bytes: r.bytes, mime: r.mime, durationMs: r.durationMs, provider: `edge:${pref.edge}` };
  }

  const ext = res.mime.includes('wav') ? 'wav' : 'mp3';
  void fs.writeFile(path.join(cacheDir, `${hash}.${ext}`), res.bytes).catch(() => {});
  memPut(hash, res);
  return res;
}

function memPut(key: string, val: { bytes: Buffer; mime: string; durationMs: number; provider: string }) {
  if (memCache.size >= MAX_MEM) {
    const oldest = memCache.keys().next().value;
    if (oldest) memCache.delete(oldest);
  }
  memCache.set(key, val);
}
