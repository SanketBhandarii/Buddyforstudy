// Loading pictures for textures: a few at a time, the most wanted first, made small while they are decoded (a cover
// that is 1,400 pixels wide is never held at that size), and remembered so nothing is fetched twice.
//
// Every request goes through one queue for the whole page (`pictureBytes`), so a bookcase never starts a hundred
// downloads at once: at most AT_ONCE run, the lowest priority number first, and work for later (priority IDLE and up)
// runs only while the line is otherwise quiet. The bytes are kept for the visit (a cover thumbnail is a few kB), so a
// bookcase seen again, or a library window opened again, is drawn without asking the network.
// No three.js in this file.

export type Picture = (ImageBitmap | HTMLImageElement) & { width: number; height: number };

/** Requests that may run at once; work for later uses at most IDLE_AT_ONCE of them. */
const AT_ONCE = 6, IDLE_AT_ONCE = 2;
/** Priorities from this number up are work for later: the rest of the library, after what the reader sees. */
export const IDLE = 100;
/** How many bytes of pictures are kept for the visit. */
const KEEP_BYTES = 24 * 1024 * 1024;

type Fetch = { url: string; priority: number; resolve: (b: Blob) => void; reject: (e: unknown) => void };
const waiting = new Map<string, Fetch>();
const kept = new Map<string, Promise<Blob>>();
const sizes = new Map<string, number>();
let running = 0, keptBytes = 0;

/** The bytes of a picture, through the one queue. Asking again for a picture that is waiting moves it up when the
 *  new priority is more urgent. A failure is not remembered. */
export function pictureBytes(url: string, priority = 0): Promise<Blob> {
  const job = waiting.get(url);
  if (job && priority < job.priority) job.priority = priority;
  let p = kept.get(url);
  if (!p) {
    p = new Promise<Blob>((resolve, reject) => { waiting.set(url, { url, priority, resolve, reject }); });
    kept.set(url, p);
    p.then((b) => { sizes.set(url, b.size); keptBytes += b.size; trim(); }, () => { kept.delete(url); });
    queueMicrotask(pump); // pictures asked for together are sorted together
  } else {
    kept.delete(url); kept.set(url, p); // most recently wanted last: the oldest go first when there are too many
  }
  return p;
}
/** Fetch these pictures ahead of time, in this order, from `priority` on (bytes only: nothing is decoded). */
export function prefetchPictures(urls: (string | undefined)[], priority = 0) {
  urls.forEach((u, i) => { if (u) void pictureBytes(u, priority + i * 0.001).catch(() => {}); });
}
/** Pictures still waiting that match `drop` are given up (the reader moved on). */
export function forgetPictures(drop: (url: string) => boolean) {
  for (const [url, job] of waiting) if (drop(url)) { waiting.delete(url); kept.delete(url); job.reject(new Error('not needed any more')); }
}

function pump() {
  while (running < AT_ONCE && waiting.size) {
    let next: Fetch | null = null;
    for (const j of waiting.values()) if (!next || j.priority < next.priority) next = j;
    if (!next || (next.priority >= IDLE && running >= IDLE_AT_ONCE)) return;
    waiting.delete(next.url);
    running++;
    const job = next;
    fetch(job.url).then((res) => { if (!res.ok) throw new Error(`picture ${res.status}`); return res.blob(); })
      .then(job.resolve, job.reject).finally(() => { running--; pump(); });
  }
}
function trim() {
  for (const [url, p] of kept) {
    if (keptBytes <= KEEP_BYTES) return;
    const n = sizes.get(url);
    if (n === undefined) continue; // still loading
    kept.delete(url); sizes.delete(url); keptBytes -= n; void p;
  }
}

export class PictureLoader {
  private done = new Map<string, Promise<Picture>>();
  private mine = new Set<string>();
  /** `atOnce` is kept for older callers: the page-wide queue decides how many requests run. */
  constructor(_atOnce = 4) {}

  /** A picture at most `maxW` pixels wide. Lower `priority` numbers load first. A failure is not remembered. */
  load(url: string, maxW: number, priority = 0): Promise<Picture> {
    const key = `${maxW}|${url}`;
    let p = this.done.get(key);
    if (!p) {
      this.mine.add(url);
      p = decodePicture(url, maxW, priority);
      this.done.set(key, p);
      p.catch(() => this.done.delete(key));
    } else pictureBytes(url, priority).catch(() => {}); // asked again, maybe more urgently: move it up if it waits
    return p;
  }
  /** Pictures of this loader still waiting that match `drop` are given up (the reader moved on). */
  forget(drop: (url: string) => boolean) { forgetPictures((u) => this.mine.has(u) && drop(u)); }
  /** Let go of what was decoded (bitmaps hold memory until they are closed). The bytes stay for the visit. */
  dispose() {
    for (const p of this.done.values()) void p.then((pic) => { if ('close' in pic) pic.close(); }, () => {});
    this.done.clear(); this.mine.clear();
  }
}

async function decodePicture(url: string, maxW: number, priority: number): Promise<Picture> {
  const blob = await pictureBytes(url, priority);
  if (typeof createImageBitmap === 'function') {
    try {
      // made small when it is larger than wanted, never larger than it is (an enlarged picture is only a blurred one)
      const full = await createImageBitmap(blob);
      if (full.width <= maxW) return full;
      try { const small = await createImageBitmap(full, { resizeWidth: maxW, resizeHeight: Math.round((full.height * maxW) / full.width), resizeQuality: 'high' }); full.close(); return small; } catch { return full; }
    } catch { /* an old browser, or a picture it cannot read this way: the <img> way below */ }
  }
  const img = new Image();
  const src = URL.createObjectURL(blob);
  img.decoding = 'async';
  try { await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('picture did not load')); img.src = src; }); }
  finally { setTimeout(() => URL.revokeObjectURL(src), 0); }
  return img;
}

/** The main colour of a picture, with a dark and a light of the same hue: for a spine when the server sent no
 *  colours. Looks at a tiny copy; paper-white and near-grey pixels do not vote. */
export function colorsOf(pic: CanvasImageSource): { main: string; dark: string; light: string } | null {
  try {
    const c = document.createElement('canvas'); c.width = 24; c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(pic, 0, 0, 24, 32);
    const d = ctx.getImageData(0, 0, 24, 32).data;
    const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!, max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (max - min < 36 || max < 40) continue; // grey, white or black
      const hue = hueOf(r, g, b), key = Math.round(hue / 30) % 12;
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      const weight = (max - min) / 255; // the more colourful a pixel, the more it counts
      bin.n += weight; bin.r += r * weight; bin.g += g * weight; bin.b += b * weight;
      bins.set(key, bin);
    }
    const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
    if (!best || best.n < 4) return null;
    const r = best.r / best.n, g = best.g / best.n, b = best.b / best.n;
    const hex = (x: number, y: number, z: number) => `#${[x, y, z].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
    return { main: hex(r, g, b), dark: hex(r * 0.42, g * 0.42, b * 0.42), light: hex(255 - (255 - r) * 0.14, 255 - (255 - g) * 0.14, 255 - (255 - b) * 0.14) };
  } catch { return null; }
}
function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min || 1;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
