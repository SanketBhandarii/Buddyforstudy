// How much the homepage draws live. Smoothness on an ordinary phone comes first.
//
//   'light'  a phone-sized screen, a touch screen, few cores or little memory, a reader who saves data, or frames that
//            come slowly once the page is up: one live lesson (the first page, in the phone), at a capped pixel ratio
//            and 30 frames a second; one live 3D model (the circuit); everything else is real recordings or the stored
//            pictures (the other books' lessons, the library walk, the other models). Nothing moves while it is off
//            screen, and the phone is held still.
//   'full'   a capable computer: more is drawn live, but still one heavy thing at a time, and nothing off screen.
//
// `?home=light|full` picks one by hand (for checks and recordings). No three.js and no graphics context here: the first
// paint never waits for this.
import { useSyncExternalStore } from 'react';

export type HomeTier = 'light' | 'full';

function forced(): HomeTier | null {
  try { const t = new URLSearchParams(location.search).get('home'); return t === 'light' || t === 'full' ? t : null; } catch { return null; }
}

/** What the device says about itself, without drawing anything. */
export function deviceTier(): HomeTier {
  if (typeof window === 'undefined') return 'full';
  const f = forced(); if (f) return f;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const small = mq('(max-width: 899px)') || mq('(max-height: 560px)');
  const touch = mq('(pointer: coarse)') && !mq('(pointer: fine)');
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  const save = !!nav.connection?.saveData || mq('(prefers-reduced-data: reduce)');
  return small || touch || weak || save ? 'light' : 'full';
}

let tier: HomeTier = deviceTier();
const subs = new Set<() => void>();
const set = (t: HomeTier) => { if (t === tier) return; tier = t; document.documentElement.dataset.home = t; for (const fn of subs) fn(); };
if (typeof document !== 'undefined') document.documentElement.dataset.home = tier;

/** The tier now (it only ever steps down, from 'full' to 'light', and only before the reader has gone far). */
export const homeTier = () => tier;
export const isLight = () => tier === 'light';
export function useHomeTier(): HomeTier {
  return useSyncExternalStore((fn) => { subs.add(fn); return () => { subs.delete(fn); }; }, () => tier, () => 'full');
}

/** A short look at how fast frames come once the first screen is up: a computer that cannot keep about 40 frames a
 *  second while the page is barely moving gets the light homepage. Run once, after the lesson is alive. */
let probed = false;
export function probeFrames() {
  if (probed || tier === 'light' || forced()) return;
  probed = true;
  const gaps: number[] = [];
  let last = 0, n = 0;
  const step = (t: number) => {
    if (last) gaps.push(t - last);
    last = t;
    if (++n < 50) { requestAnimationFrame(step); return; }
    gaps.sort((a, b) => a - b);
    const mid = gaps[gaps.length >> 1] ?? 16;
    if (mid > 25 && document.visibilityState === 'visible') set('light');
  };
  requestAnimationFrame(step);
}

/** Pixel ratio worth drawing a live canvas at, for this tier. */
export const homePixelRatio = () => Math.min(window.devicePixelRatio || 1, tier === 'light' ? 1.5 : 2);

/** The first screen is alive (its page is there, and on a computer its lesson draws): told once, for /?perf=1. */
let readyAt = 0;
export function homeReady() {
  if (readyAt) return;
  readyAt = performance.now();
  (window as unknown as { __homeReady?: number }).__homeReady = readyAt;
  window.dispatchEvent(new Event('home-ready'));
}
