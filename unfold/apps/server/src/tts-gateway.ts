// Keep one recording per text and voice. The default uses studio speech, with
// the lighter Edge voices still available by preference and as a fallback.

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
      return { forceEdge: true, edge: 'neerja', gemini: 'Despina' };
    case 'warm_male':
    case 'algieba':
      return { forceEdge: false, edge: 'prabhat', gemini: 'Algieba' };
    case 'umbriel':
      return { forceEdge: false, edge: 'prabhat', gemini: 'Umbriel' };
    case 'warm_female':
    case 'sulafat':
      return { forceEdge: false, edge: 'neerja', gemini: 'Sulafat' };
    case 'indian_calm':
    default:
      return { forceEdge: false, edge: 'neerja', gemini: config.voices.narrator.en };
  }
}

type Recording = { bytes: Buffer; mime: string; durationMs: number; provider: string };
const memCache = new Map<string, Recording>();
const pending = new Map<string, Promise<Recording>>();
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
}): Promise<Recording> {
  const clean = opts.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!clean) throw new Error('empty speech text');
  const pref = resolveVoicePref(opts.tone);
  const allowAi = opts.allowAi !== false;
  if (config.ttsMode === 'edge' || !allowAi) pref.forceEdge = true;
  const modeKey = pref.forceEdge ? `edge:${pref.edge}:${allowAi}` : `studio:${pref.gemini}`;
  const hash = crypto.createHash('sha1').update(`conversational-v1|${modeKey}|${clean}`).digest('hex');

  const hit = memCache.get(hash);
  if (hit) return hit;
  const request = pending.get(hash);
  if (request) return request;
  const job = record(clean, pref, hash, allowAi).finally(() => pending.delete(hash));
  pending.set(hash, job);
  return job;
}

async function record(clean: string, pref: ReturnType<typeof resolveVoicePref>, hash: string, allowAi: boolean): Promise<Recording> {
  await ensureCacheDir();
  for (const ext of pref.forceEdge ? ['mp3', 'wav'] : ['wav', 'mp3']) {
    const filePath = path.join(cacheDir, `${hash}.${ext}`);
    try {
      const bytes = await fs.readFile(filePath);
      if (bytes.length > 100) {
        const mime = ext === 'wav' ? 'audio/wav' : 'audio/mpeg';
        const byteRate = ext === 'wav' ? bytes.readUInt32LE(28) : 0;
        const durationMs = byteRate ? Math.round((bytes.length - 44) * 1000 / byteRate) : Math.max(1500, clean.length * 62);
        const entry = { bytes, mime, durationMs, provider: 'cache' };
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

  if (!res && allowAi) {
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

  // Do not keep a temporary fallback as the requested studio voice after recovery.
  if (!pref.forceEdge && !res.provider.startsWith('gemini-')) return res;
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
