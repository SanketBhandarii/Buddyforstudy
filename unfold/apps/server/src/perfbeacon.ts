// How smooth the homepage is on a real phone: the homepage opened with ?perf=1 sends what it measured (frames, gaps,
// long tasks, videos) with navigator.sendBeacon, at most every few seconds and when the page is left. Each report is
// written as one line to the server's log (Cloud Run keeps it; read it with gcloud). Nothing is stored and nothing that
// names a person is kept: no address, no account, no cookie; the browser's user agent and screen size only.
import type { Hono } from 'hono';

/** the largest report taken (bytes) and how many reports one server instance takes a minute */
export const PERF_LIMITS = { bytes: 8 * 1024, perMinute: 120 };

type Opts = { log?: (line: string) => void; now?: () => number };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : undefined);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

/** Only the fields the homepage sends, each cut to size: anything else in the body is dropped. */
export function cleanPerf(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {
    v: num(r.v), seq: num(r.seq), final: r.final === true || undefined, tier: str(r.tier, 12), ua: str(r.ua, 300),
    screen: str(r.screen, 40), dpr: num(r.dpr), cores: num(r.cores), memory: num(r.memory), scroller: str(r.scroller, 12),
    fp: num(r.fp), ready: num(r.ready), ms: num(r.ms), worst: num(r.worst), webgl: num(r.webgl), webglLost: num(r.webglLost),
    jumps: num(r.jumps), longTasks: num(r.longTasks),
  };
  if (r.parts && typeof r.parts === 'object' && !Array.isArray(r.parts)) {
    const parts: Record<string, unknown> = {};
    for (const [id, p] of Object.entries(r.parts as Record<string, unknown>).slice(0, 30)) {
      if (!/^[a-z0-9-]{1,40}$/.test(id) || !p || typeof p !== 'object') continue;
      const q = p as Record<string, unknown>;
      parts[id] = { frames: num(q.frames), worst: num(q.worst), g50: num(q.g50), g100: num(q.g100), g250: num(q.g250), long: num(q.long), loaf: num(q.loaf), stalls: num(q.stalls), ms: num(q.ms) };
    }
    out.parts = parts;
  }
  if (Array.isArray(r.loaf)) out.loaf = r.loaf.slice(0, 8).map((x) => {
    const q = (x ?? {}) as Record<string, unknown>;
    return { part: str(q.part, 40), ms: num(q.ms), block: num(q.block), src: str(q.src, 160), fn: str(q.fn, 80), invoker: str(q.invoker, 80) };
  });
  if (Array.isArray(r.videos)) out.videos = r.videos.slice(0, 12).map((x) => {
    const q = (x ?? {}) as Record<string, unknown>;
    return { src: str(q.src, 80), waits: num(q.waits), stalls: num(q.stalls) };
  });
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

export function mountPerfBeacon(app: Hono, opts: Opts = {}) {
  const log = opts.log ?? ((l: string) => console.log(l));
  const now = opts.now ?? Date.now;
  let minute = -1, count = 0;
  app.post('/api/perf-beacon', async (c) => {
    // a simple limit for this instance: so many reports a minute, the rest are not read
    const m = Math.floor(now() / 60000);
    if (m !== minute) { minute = m; count = 0; }
    if (++count > PERF_LIMITS.perMinute) return c.body(null, 204);
    const len = Number(c.req.header('content-length') ?? '0');
    if (len > PERF_LIMITS.bytes) return c.body(null, 413);
    let text = '';
    try { text = await c.req.text(); } catch { return c.body(null, 400); }
    if (text.length > PERF_LIMITS.bytes) return c.body(null, 413);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return c.body(null, 400); }
    const clean = cleanPerf(raw);
    if (!clean) return c.body(null, 400);
    log(JSON.stringify({ perfBeacon: clean }));
    return c.body(null, 204);
  });
}
