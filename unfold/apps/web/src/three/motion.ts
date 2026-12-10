// Moving things: easing curves, a value that follows its target, one-off tweens, and a timeline of named stretches
// that can be played forward, backward and skipped to its end. All of it is driven by a RenderLoop, so the loop
// sleeps as soon as everything has come to rest. No three.js in this file.
import type { RenderLoop } from './loop';

export type Ease = (t: number) => number;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 below `a`, 1 above `b`, a smooth step between. */
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - (1 - t) ** 3,
  /** slow start, slow stop: camera moves */
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  inOutSoft: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  /** fast start, long gentle stop: something thrown by a finger */
  outQuint: (t: number) => 1 - (1 - t) ** 5,
  /** overshoots a little and settles: a book put down, a cover swung open */
  outBack: (t: number) => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
} satisfies Record<string, Ease>;

/** Moves `current` towards `target` so that the gap shrinks by the same share every instant (`rate` per second). */
export const follow = (current: number, target: number, rate: number, dt: number) => target + (current - target) * Math.exp(-rate * dt);

export class Tween {
  private t = 0;
  done = false;
  constructor(private duration: number, private update: (k: number, t: number) => void, private easing: Ease = ease.inOut, private end?: () => void) {
    if (duration <= 0) this.finish();
  }
  /** Advance by `dt` seconds. False when finished. */
  step(dt: number): boolean {
    if (this.done) return false;
    this.t = Math.min(1, this.t + dt / this.duration);
    this.update(this.easing(this.t), this.t);
    if (this.t >= 1) { this.done = true; this.end?.(); }
    return !this.done;
  }
  /** Jump to the end now (the reader acted again: nothing makes them wait). */
  finish() { if (this.done) return; this.t = 1; this.update(this.easing(1), 1); this.done = true; this.end?.(); }
  /** Stop where it is; the end callback is not called. */
  cancel() { this.done = true; }
}

/** A timeline of named stretches. `at(t)` gives each stretch's eased progress (0 before it, 1 after it), so a pose is
 *  a pure function of time: it plays backward as well as forward, and can be skipped to either end. */
export class Timeline<K extends string> {
  readonly duration: number;
  readonly p: Record<K, number>;
  constructor(private spans: Record<K, [from: number, to: number, easing?: Ease]>) {
    this.duration = Math.max(...Object.values<[number, number, Ease?]>(spans).map((s) => s[1]));
    this.p = {} as Record<K, number>;
    this.at(0);
  }
  at(t: number): Record<K, number> {
    for (const k in this.spans) {
      const [from, to, easing = ease.inOut] = this.spans[k];
      this.p[k] = easing(clamp((t - from) / Math.max(1e-6, to - from)));
    }
    return this.p;
  }
}

/** Everything that is moving in one scene. Tweens are stepped once a frame; the loop stays awake while any is left. */
export class Motion {
  private tweens = new Set<Tween>();
  /** 1 is normal; 0 means "do not animate": every tween ends on its first frame (calm mode) */
  speed = 1;
  private off: () => void;
  constructor(private loop: RenderLoop) {
    this.off = loop.add((dt) => this.step(dt));
  }
  /** Run `update(k)` with k from 0 to 1 over `seconds`. */
  to(seconds: number, update: (k: number, t: number) => void, easing: Ease = ease.inOut, end?: () => void): Tween {
    const tw = new Tween(this.speed <= 0 ? 0 : seconds / this.speed, update, easing, end);
    if (!tw.done) { this.tweens.add(tw); this.loop.invalidate(); }
    return tw;
  }
  get busy() { return this.tweens.size > 0; }
  private step(dt: number): boolean {
    for (const tw of [...this.tweens]) if (!tw.step(dt)) this.tweens.delete(tw);
    return this.tweens.size > 0;
  }
  dispose() { this.off(); this.tweens.clear(); }
}
