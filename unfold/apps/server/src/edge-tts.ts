// Free, zero-API-key Indian English neural speech synthesis powered by Microsoft Edge Read Aloud (python edge_tts).
// Keeps a single lightweight Python worker process warm so repeated requests finish quickly (~0.4-0.8 s) and never
// incur Google Cloud TTS or paid quota charges. Falls back gracefully if Python/edge_tts is unavailable or offline.

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import readline from 'node:readline';

export type IndianVoice = 'neerja_exp' | 'neerja' | 'prabhat';

const VOICE_MAP: Record<IndianVoice, string> = {
  neerja_exp: 'en-IN-NeerjaExpressiveNeural',
  neerja: 'en-IN-NeerjaNeural',
  prabhat: 'en-IN-PrabhatNeural',
};

const WORKER_PY = `
import asyncio, base64, json, sys, threading, edge_tts

async def handle(line):
    req = json.loads(line)
    rid = req["id"]
    try:
        comm = edge_tts.Communicate(
            req["text"],
            req.get("voice", "en-IN-NeerjaExpressiveNeural"),
            rate=req.get("rate", "+0%"),
            pitch=req.get("pitch", "+0Hz"),
        )
        chunks = []
        async for msg in comm.stream():
            if msg["type"] == "audio":
                chunks.append(msg["data"])
        data = base64.b64encode(b"".join(chunks)).decode("ascii")
        sys.stdout.write(json.dumps({"id": rid, "ok": True, "data": data}) + "\\n")
    except Exception as e:
        sys.stdout.write(json.dumps({"id": rid, "ok": False, "error": str(e)}) + "\\n")
    sys.stdout.flush()

async def main():
    loop = asyncio.get_running_loop()
    done = asyncio.Event()
    def reader():
        for raw in sys.stdin:
            s = raw.strip()
            if s:
                asyncio.run_coroutine_threadsafe(handle(s), loop)
        loop.call_soon_threadsafe(done.set)
    threading.Thread(target=reader, daemon=True).start()
    await done.wait()

asyncio.run(main())
`.trim();

type Pending = { res: (buf: Buffer) => void; rej: (err: Error) => void; timer: NodeJS.Timeout };

let worker: ChildProcessWithoutNullStreams | null = null;
let workerFailed = false;
let reqSeq = 0;
const pending = new Map<string, Pending>();
const memCache = new Map<string, Buffer>();
const MAX_CACHE = 80;

function ensureWorker(): ChildProcessWithoutNullStreams | null {
  if (workerFailed) return null;
  if (worker && !worker.killed && worker.exitCode === null) return worker;
  try {
    const child = spawn(process.env.PYTHON_BIN || 'python', ['-u', '-c', WORKER_PY], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      try {
        const msg = JSON.parse(line) as { id: string; ok: boolean; data?: string; error?: string };
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.ok && msg.data) p.res(Buffer.from(msg.data, 'base64'));
        else p.rej(new Error(msg.error || 'edge-tts failed'));
      } catch { /* ignore malformed output */ }
    });
    child.stderr.on('data', (d) => {
      const s = String(d).trim();
      if (/ModuleNotFoundError.*edge_tts|No module named/i.test(s)) workerFailed = true;
    });
    child.on('error', (error) => {
      workerFailed = true;
      if (worker === child) worker = null;
      for (const [id, p] of pending) { clearTimeout(p.timer); p.rej(error); pending.delete(id); }
    });
    child.on('exit', () => {
      if (worker === child) worker = null;
      for (const [id, p] of pending) {
        clearTimeout(p.timer);
        p.rej(new Error('edge-tts worker exited'));
        pending.delete(id);
      }
    });
    worker = child;
    return child;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function edgeTtsAvailable(): boolean {
  return !workerFailed;
}

export async function synthesizeEdge(opts: {
  text: string;
  voice?: IndianVoice | string;
  rate?: string;
  pitch?: string;
}): Promise<{ bytes: Buffer; mime: string; durationMs: number }> {
  const clean = opts.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!clean) throw new Error('empty speech text');
  const voiceKey = String(opts.voice || 'neerja_exp').toLowerCase();
  const voice = VOICE_MAP[voiceKey as IndianVoice]
    ?? (voiceKey.includes('prabhat') || voiceKey.includes('male') ? VOICE_MAP.prabhat
      : voiceKey === 'neerja' ? VOICE_MAP.neerja : VOICE_MAP.neerja_exp);
  const rate = opts.rate ?? '+0%';
  const pitch = opts.pitch ?? '+0Hz';

  const cacheKey = crypto.createHash('sha1').update(`${voice}|${rate}|${pitch}|${clean}`).digest('hex');
  const cached = memCache.get(cacheKey);
  if (cached) {
    return { bytes: cached, mime: 'audio/mpeg', durationMs: Math.max(1400, clean.length * 68) };
  }

  const w = ensureWorker();
  if (!w) throw new Error('edge-tts worker unavailable');
  const id = String(++reqSeq);
  const bytes = await new Promise<Buffer>((res, rej) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      rej(new Error('edge-tts timed out'));
    }, 15_000);
    pending.set(id, { res, rej, timer });
    w.stdin.write(JSON.stringify({ id, text: clean, voice, rate, pitch }) + '\n');
  });

  if (memCache.size >= MAX_CACHE) {
    const oldest = memCache.keys().next().value;
    if (oldest) memCache.delete(oldest);
  }
  memCache.set(cacheKey, bytes);
  return { bytes, mime: 'audio/mpeg', durationMs: Math.max(1400, clean.length * 68) };
}
