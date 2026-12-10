// Fallback-only Groq gateway (Orpheus v1 English TTS, Whisper v3 Turbo STT, Llama 3.3 70B JSON chat).
// STRICT CONSERVATION: Called ONLY when all configured Gemini keys hit quota/errors so the 3-account
// Groq daily allowance (~300 req/day) is never spent unnecessarily.

import './env.js';

const groqKeys = [
  ...(process.env.GROQ_API_KEYS || '').split(/[\s,;]+/),
  process.env.GROQ_API_KEY || '',
].map((k) => k.trim()).filter(Boolean).filter((k, i, a) => a.indexOf(k) === i);

delete process.env.GROQ_API_KEY;
delete process.env.GROQ_API_KEYS;

let rrCursor = 0;
const cooldownUntil = new Map<number, number>();
const MAX_TTS_CHARS = 190; // Groq Orpheus limit is 200 chars/request; reserve room for subtle tag

export type OrpheusVoice = 'troy' | 'austin' | 'daniel' | 'autumn' | 'diana' | 'hannah';

export function groqAvailable(): boolean {
  return groqKeys.length > 0;
}

function orderedGroqIndices(): number[] {
  const n = groqKeys.length;
  if (n <= 1) return n === 1 ? [0] : [];
  const start = rrCursor++ % n;
  const now = Date.now();
  const order = Array.from({ length: n }, (_, k) => (start + k) % n);
  return [
    ...order.filter((i) => (cooldownUntil.get(i) ?? 0) <= now),
    ...order.filter((i) => (cooldownUntil.get(i) ?? 0) > now),
  ];
}

async function withGroqKey<T>(label: string, fn: (apiKey: string, idx: number) => Promise<T>): Promise<T> {
  if (!groqKeys.length) throw new Error('GROQ_API_KEYS not configured');
  const order = orderedGroqIndices();
  let lastErr: unknown;
  for (let i = 0; i < order.length; i++) {
    const idx = order[i]!;
    try {
      return await fn(groqKeys[idx]!, idx);
    } catch (e: any) {
      lastErr = e;
      const msg = String(e?.message || e);
      const transient = /429|rate|limit|quota|503|502|500|timeout/i.test(msg);
      if (transient && i < order.length - 1) {
        cooldownUntil.set(idx, Date.now() + 60_000);
        console.warn(`[groq] ${label}: key #${idx + 1} unavailable (${msg.slice(0, 80)}); rotating`);
        continue;
      }
      throw e;
    }
  }
  throw lastErr;
}

/** Split longer prose along sentence/clause edges into chunks <= maxLen so Orpheus never rejects >200 chars. */
function chunkSpeech(text: string, maxLen = MAX_TTS_CHARS): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) ?? [clean];
  const out: string[] = [];
  let cur = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (cur && cur.length + 1 + s.length <= maxLen) {
      cur += ' ' + s;
    } else if (s.length <= maxLen) {
      if (cur) out.push(cur);
      cur = s;
    } else {
      if (cur) { out.push(cur); cur = ''; }
      const words = s.split(' ');
      for (const w of words) {
        if (!cur) cur = w.slice(0, maxLen);
        else if (cur.length + 1 + w.length <= maxLen) cur += ' ' + w;
        else { out.push(cur); cur = w.slice(0, maxLen); }
      }
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Concatenate multiple standard 16-bit PCM WAV buffers (stripping headers after the first). */
function concatWavs(wavs: Buffer[]): Buffer {
  if (wavs.length === 1) return wavs[0]!;
  const chunks: Buffer[] = [];
  let totalData = 0;
  let head: Buffer | null = null;
  for (const w of wavs) {
    const dataIdx = w.indexOf(Buffer.from('data'));
    if (dataIdx < 0 || dataIdx + 8 > w.length) continue;
    if (!head) head = Buffer.from(w.subarray(0, dataIdx + 8));
    const pcm = w.subarray(dataIdx + 8);
    chunks.push(pcm);
    totalData += pcm.length;
  }
  if (!head || !chunks.length) return wavs[0]!;
  const combined = Buffer.concat([head, ...chunks]);
  combined.writeUInt32LE(combined.length - 8, 4);
  combined.writeUInt32LE(totalData, head.length - 4);
  return combined;
}

/** Expressive human speech via Groq Orpheus (canopylabs/orpheus-v1-english). Backup only. */
export async function groqSynthesizeOrpheus(opts: {
  text: string;
  voice?: OrpheusVoice;
  direction?: string;
}): Promise<{ wav: Buffer; durationMs: number }> {
  const voice: OrpheusVoice = opts.voice ?? 'troy';
  const parts = chunkSpeech(opts.text, MAX_TTS_CHARS - (opts.direction ? opts.direction.length + 3 : 0));
  if (!parts.length) throw new Error('empty tts text');

  const wavs: Buffer[] = [];
  for (const part of parts) {
    const input = opts.direction ? `[${opts.direction}] ${part}` : part;
    const wav = await withGroqKey('orpheus', async (apiKey) => {
      const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'canopylabs/orpheus-v1-english',
          input,
          voice,
          response_format: 'wav',
        }),
        signal: AbortSignal.timeout(18_000),
      });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${err.slice(0, 140)}`);
      }
      return Buffer.from(await res.arrayBuffer());
    });
    wavs.push(wav);
  }
  const wav = concatWavs(wavs);
  return { wav, durationMs: Math.max(1500, opts.text.trim().length * 64) };
}

/** Transcribe audio via Groq Whisper (whisper-large-v3-turbo). Backup only. */
export async function groqTranscribeAudio(audioBytes: Buffer, mime = 'audio/webm'): Promise<string> {
  const ext = mime.includes('wav') ? 'wav' : mime.includes('mp4') ? 'm4a' : 'webm';
  return withGroqKey('whisper', async (apiKey) => {
    const form = new FormData();
    form.append('model', 'whisper-large-v3-turbo');
    // Auto-detect English, Hindi, and mixed speech instead of forcing English words.
    form.append('file', new Blob([new Uint8Array(audioBytes)], { type: mime }), `question.${ext}`);
    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 120)}`);
    const json = (await res.json()) as { text?: string };
    return String(json.text || '').trim();
  });
}

/** JSON completion via Groq Llama 3.3 70B Versatile. Backup only when Gemini fails/hits quota. */
export async function groqChatJson<T = any>(opts: {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
}): Promise<T> {
  return withGroqKey('chat', async (apiKey) => {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: `${opts.system}\nReturn strictly valid JSON only.` },
          { role: 'user', content: opts.user },
        ],
        response_format: { type: 'json_object' },
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 450,
      }),
      signal: AbortSignal.timeout(18_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 120)}`);
    const data = (await res.json()) as any;
    const raw = String(data?.choices?.[0]?.message?.content ?? '{}');
    return JSON.parse(raw) as T;
  });
}
