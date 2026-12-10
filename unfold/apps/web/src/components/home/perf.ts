// /?perf=1 on the homepage: how smooth it really is on this phone. Loaded only with that parameter (its own small
// chunk); without it nothing here runs and nothing is measured.
//
// While the reader scrolls it counts, for each part of the page (the <section id> in the middle of the screen): frames,
// the worst gap between two frames, gaps over 50, 100 and 250 ms, long tasks, long animation frames (with the script
// that ran, where the browser says), and videos that had to wait. Also: the tier, the browser, the screen, when the
// first paint and the first screen came, WebGL contexts made or lost, and how often the page jumped without a scroll
// event. It sends a small JSON with navigator.sendBeacon to POST /api/perf-beacon at most every 5 s while something new
// was measured, and once more when the page is left. A small line at the bottom of the screen shows the worst gap so
// far and how many reports were sent. No names, no account, no address are sent.
import { homeTier } from './tier';

type Part = { frames: number; worst: number; g50: number; g100: number; g250: number; long: number; loaf: number; stalls: number; ms: number };
type Loaf = { part: string; ms: number; block: number; src?: string; fn?: string; invoker?: string };

let started = false;
export function startPerf() {
  if (started) return;
  started = true;
  const t0 = performance.now();
  const parts: Record<string, Part> = {};
  const part = (id: string) => (parts[id] ??= { frames: 0, worst: 0, g50: 0, g100: 0, g250: 0, long: 0, loaf: 0, stalls: 0, ms: 0 });
  let current = 'start', worst = 0, longTasks = 0, jumps = 0, webgl = 0, webglLost = 0, sent = 0, seq = 0, dirty = true;
  const loafs: Loaf[] = [];
  const videos = new Map<string, { waits: number; stalls: number }>();

  // which part is in the middle of the screen
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) current = e.target.id; }, { rootMargin: '-50% 0px -50% 0px' });
  const look = () => document.querySelectorAll<HTMLElement>('main.hm section[id]').forEach((s) => { if (!s.dataset.perf) { s.dataset.perf = '1'; io.observe(s); } });
  look();
  const mo = new MutationObserver(() => look());
  mo.observe(document.body, { childList: true, subtree: true });

  // WebGL contexts made from now on, and any lost
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const c = (get as (this: HTMLCanvasElement, t: string, ...r: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    if (c && /webgl/.test(type)) { webgl++; dirty = true; }
    return c;
  } as typeof get;
  document.addEventListener('webglcontextlost', () => { webglLost++; dirty = true; }, true);

  // videos that waited or stalled
  const vid = (e: Event, k: 'waits' | 'stalls') => {
    const v = e.target as HTMLVideoElement; if (!(v instanceof HTMLVideoElement)) return;
    let src = v.currentSrc || v.getAttribute('src') || '';
    try { src = new URL(src, location.href).pathname; } catch { /* as it is */ }
    const r = videos.get(src) ?? { waits: 0, stalls: 0 }; r[k]++; videos.set(src, r);
    if (k === 'stalls' || k === 'waits') part(current).stalls++;
    dirty = true;
  };
  document.addEventListener('waiting', (e) => vid(e, 'waits'), true);
  document.addEventListener('stalled', (e) => vid(e, 'stalls'), true);

  // long tasks and long animation frames, where the browser has them (Chrome; Safari has neither)
  try {
    new PerformanceObserver((l) => { for (const _e of l.getEntries()) { longTasks++; part(current).long++; } dirty = true; }).observe({ type: 'longtask', buffered: true });
  } catch { /* not here */ }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { blockingDuration?: number; scripts?: { sourceURL?: string; sourceFunctionName?: string; invoker?: string; duration?: number }[] })[]) {
        part(current).loaf++;
        const s = [...(e.scripts ?? [])].sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))[0];
        loafs.push({ part: current, ms: Math.round(e.duration), block: Math.round(e.blockingDuration ?? 0), src: s?.sourceURL, fn: s?.sourceFunctionName, invoker: s?.invoker });
        loafs.sort((a, b) => b.ms - a.ms); loafs.length = Math.min(loafs.length, 8);
      }
      dirty = true;
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch { /* not here */ }

  // the page's scroller: the document on a phone, the homepage's own element on a computer
  const main = document.querySelector<HTMLElement>('main.hm');
  const docScroll = () => !main || getComputedStyle(main).overflowY === 'visible' || main.scrollHeight <= main.clientHeight + 4;
  const y = () => (docScroll() ? window.scrollY : main!.scrollTop);
  let scrolled = false;
  const onScroll = () => { scrolled = true; };
  window.addEventListener('scroll', onScroll, { passive: true });
  main?.addEventListener('scroll', onScroll, { passive: true });

  // the frames (this loop runs only in this mode)
  let last = 0, lastY = y();
  const frame = (t: number) => {
    if (last) {
      const g = t - last, p = part(current);
      p.frames++; p.ms += g;
      if (g > p.worst) p.worst = g;
      if (g > worst) worst = g;
      if (g > 50) p.g50++; if (g > 100) p.g100++; if (g > 250) p.g250++;
      if (g > 50) dirty = true;
    }
    last = document.visibilityState === 'visible' ? t : 0;
    const nowY = y();
    // the position moved by a lot between two frames and no scroll event came: a jump
    if (Math.abs(nowY - lastY) > 300 && !scrolled) jumps++;
    lastY = nowY; scrolled = false;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { last = 0; });

  const paint = (n: string) => performance.getEntriesByName(n, 'paint')[0]?.startTime;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const report = (final: boolean) => {
    const r = (v: number) => Math.round(v * 10) / 10;
    const ps: Record<string, Part> = {};
    for (const [k, p] of Object.entries(parts)) ps[k] = { ...p, worst: r(p.worst), ms: Math.round(p.ms) };
    const body = {
      v: 1, seq: ++seq, final, tier: homeTier(), ua: navigator.userAgent, screen: `${screen.width}x${screen.height}`, dpr: devicePixelRatio,
      cores: navigator.hardwareConcurrency, memory: nav.deviceMemory, scroller: docScroll() ? 'document' : 'main',
      fp: paint('first-contentful-paint') ?? paint('first-paint'), ready: (window as unknown as { __homeReady?: number }).__homeReady,
      ms: Math.round(performance.now() - t0), worst: r(worst), webgl, webglLost, jumps, longTasks, parts: ps, loaf: loafs,
      videos: [...videos.entries()].slice(0, 12).map(([src, v]) => ({ src, ...v })),
    };
    let json = JSON.stringify(body);
    // (the server takes 8 KB at most: the long frames go first, then the parts)
    if (json.length > 7800) { body.loaf = body.loaf.slice(0, 2); json = JSON.stringify(body); }
    if (json.length > 7800) { body.parts = Object.fromEntries(Object.entries(body.parts).slice(0, 12)); json = JSON.stringify(body); }
    if (navigator.sendBeacon?.('/api/perf-beacon', new Blob([json], { type: 'text/plain' }))) { sent++; dirty = false; }
  };
  window.setInterval(() => { if (dirty) report(false); }, 5000);
  addEventListener('pagehide', () => report(true));

  // the line on the screen: the worst gap so far and how many reports went
  const line = document.createElement('div');
  line.setAttribute('aria-hidden', 'true');
  line.style.cssText = 'position:fixed;left:6px;bottom:calc(6px + env(safe-area-inset-bottom));z-index:99;padding:2px 8px;font:12px/1.4 ui-monospace,monospace;background:#fff;color:#2d2d2d;border:1.5px solid #2d2d2d;border-radius:6px;pointer-events:none';
  document.body.appendChild(line);
  window.setInterval(() => { line.textContent = `perf ${homeTier()} · worst ${Math.round(worst)} ms · ${current} · sent ${sent}`; }, 500);
}
