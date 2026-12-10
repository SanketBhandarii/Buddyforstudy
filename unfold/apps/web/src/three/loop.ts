// A render loop that sleeps. Nothing is drawn unless something asked for a frame (invalidate) or something is moving
// (a ticker that answers true). A still scene costs no frames and no battery; a hidden tab or a canvas that is off
// screen is paused. No three.js in this file.

/** Called every frame while the loop is awake, with the seconds since the last frame. Answer true while you are still
 *  moving: that keeps the loop awake. A ticker stays registered until it is removed. */
export type Ticker = (dt: number, now: number) => boolean | void;

export class RenderLoop {
  private raf = 0;
  private last = 0;
  private dirty = false;
  private paused = false;
  private tickers = new Set<Ticker>();
  /** frame times in ms of the latest frames, newest last (for measuring and for the quality governor) */
  readonly times: number[] = [];
  frames = 0;
  /** told about every drawn frame: its time in ms, and whether it followed another frame (false: the first after a sleep) */
  onFrame: ((ms: number, running: boolean) => void) | null = null;

  constructor(private draw: () => void) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Something changed: draw one frame. */
  invalidate = () => { this.dirty = true; this.wake(); };
  /** Register something that moves. Returns a function that removes it. */
  add(fn: Ticker): () => void { this.tickers.add(fn); this.wake(); return () => { this.tickers.delete(fn); }; }
  /** Stop drawing (the canvas is hidden or off screen) or start again. */
  setPaused(p: boolean) {
    if (p === this.paused) return;
    this.paused = p;
    if (p) { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.last = 0; } else { this.dirty = true; this.wake(); }
  }
  get asleep() { return !this.raf; }
  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0; this.tickers.clear(); this.paused = true;
  }

  private onVisibility = () => { if (document.hidden) { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.last = 0; } else if (!this.paused) { this.dirty = true; this.wake(); } };
  // while a frame is being worked out, a request for a frame is only noted: the frame decides at its end whether another follows
  private stepping = false;
  private wake() { if (!this.raf && !this.stepping && !this.paused && !document.hidden) this.raf = requestAnimationFrame(this.step); }
  private step = (now: number) => {
    this.raf = 0;
    this.stepping = true;
    const running = this.last !== 0;
    // after a sleep the first frame counts as one normal frame, so nothing jumps
    const ms = running ? now - this.last : 1000 / 60;
    const dt = Math.min(0.1, ms / 1000);
    this.last = now;
    let moving = false;
    for (const t of [...this.tickers]) if (t(dt, now) === true) moving = true;
    if (this.dirty || moving) {
      this.dirty = false;
      this.draw();
      this.frames++;
      if (running) { this.times.push(ms); if (this.times.length > 900) this.times.splice(0, 300); }
      this.onFrame?.(ms, running);
    }
    this.stepping = false;
    // a ticker may have paused the loop: the frame it asked for is drawn, the next one is not
    if ((moving || this.dirty) && !this.paused && !document.hidden) this.raf = requestAnimationFrame(this.step); else this.last = 0;
  };
}
