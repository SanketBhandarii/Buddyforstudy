// A small map with a size limit and a lifetime per entry. Every page request reads through these, so a busy server
// keeps answering from memory while a quiet one forgets what nobody asks for.

export class TtlCache<V> {
  private map = new Map<string, { at: number; ttl: number; v: V; size: number }>();
  private bytes = 0;
  constructor(private maxEntries: number, private ttlMs: number, private maxBytes = Infinity) {}

  get(key: string): V | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (Date.now() - e.at > e.ttl) { this.delete(key); return undefined; }
    // most recently used goes to the end, so the oldest is the first to leave
    this.map.delete(key); this.map.set(key, e);
    return e.v;
  }

  set(key: string, v: V, opts: { ttlMs?: number; size?: number } = {}) {
    this.delete(key);
    const size = opts.size ?? 0;
    if (size > this.maxBytes) return;
    this.map.set(key, { at: Date.now(), ttl: opts.ttlMs ?? this.ttlMs, v, size });
    this.bytes += size;
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
  }

  delete(key: string) { const e = this.map.get(key); if (e) { this.bytes -= e.size; this.map.delete(key); } }
  clear() { this.map.clear(); this.bytes = 0; }
  get size() { return this.map.size; }
  get totalBytes() { return this.bytes; }
}

/** One load at a time per key: concurrent requests for the same thing share the same promise. */
export function memo<V>(cache: TtlCache<V>, inflight: Map<string, Promise<V>>, key: string, load: () => Promise<V>, ttlFor?: (v: V) => number): Promise<V> {
  const hit = cache.get(key);
  if (hit !== undefined) return Promise.resolve(hit);
  const running = inflight.get(key);
  if (running) return running;
  const p = load().then((v) => { cache.set(key, v, ttlFor ? { ttlMs: ttlFor(v) } : {}); return v; }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** The value, or `fallback` when it takes longer than `ms` (the load keeps going and fills the cache for next time). */
export function within<V>(p: Promise<V>, ms: number, fallback: V): Promise<V> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(fallback); });
  });
}
