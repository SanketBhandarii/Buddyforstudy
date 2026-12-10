// The real lessons of real pages, played by the real renderer (render/SceneRenderer, PixiJS) inside the homepage's
// drawn phone, and moved by the scroll instead of a clock: the story asks for a step, or for the visitor's question to
// be answered, and this file makes the lesson show it. The question is answered with the same tool the live tutor
// uses (`set_parameter` in packages/scene/src/tools.ts); no model is called.
//
// The first page's record is fetched as soon as this file is loaded (with the homepage), and the renderer right after
// the first paint, so the page in the phone moves within a moment of opening. The other pages' lessons are fetched
// only when their part of the page comes near.
import type { ExperienceRecord } from '@living-book/scene';
import type { SceneRenderer } from '../../render/SceneRenderer';
import { getExperience } from '../../lib/api';
import { isLight } from './tier';

import { OHM } from './ohm';
export { OHM, STEPS, ASK_STEP, QUESTION, answerFor, type LessonPage, type Step } from './ohm';

const records = new Map<string, Promise<ExperienceRecord>>();
export const lessonRecord = (id: string) => {
  let p = records.get(id);
  if (!p) { p = getExperience(id); records.set(id, p); p.catch(() => records.delete(id)); }
  return p;
};
export const ohmRecord = () => lessonRecord(OHM.lesson);
let renderer: Promise<typeof import('../../render/SceneRenderer')> | null = null;
export const loadRenderer = () => (renderer ??= import('../../render/SceneRenderer'));

// on the homepage, with motion wanted, the record and the renderer are asked for as soon as this code runs (index.html
// has already asked for the record: this fetch takes that answer). Never on a phone: the light homepage draws nothing live.
if (typeof location !== 'undefined' && location.pathname === '/' && !isLight() && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.motion !== 'reduced') {
  void ohmRecord().catch(() => {});
  void loadRenderer().catch(() => {});
}

/** What the story wants the lesson to show. */
export type Want = { step: number; asked: boolean; running: boolean };

/** A lesson on a canvas over its page image. `want` can be set at any time; it is shown once the renderer is ready. */
export class PageLesson {
  private r: SceneRenderer | null = null;
  private ready = false;
  private gone = false;
  private shown = { step: -2, asked: false };
  private want: Want = { step: 0, asked: false, running: true };
  private replay = 0;
  private tools: typeof import('../../render/SceneRenderer') | null = null;
  /** the voltage the tool reported for four cells (6 V on the Ohm's law page) */
  volts = 6;

  constructor(private canvas: HTMLCanvasElement, private opts: { lesson: string; image: string; resolution: number; maxFps: number; onAlive(): void; onFail(): void }) {
    // a browser short of memory (Safari) can take the graphics context away: the page then stays as printed
    canvas.addEventListener('webglcontextlost', this.lost);
    void this.start();
  }
  private lost = (e: Event) => { e.preventDefault(); if (this.gone) return; this.dispose(); this.opts.onFail(); };

  private async start() {
    try {
      // the scene tools come with the renderer's code, not with the homepage
      const [rec, mod, img] = await Promise.all([lessonRecord(this.opts.lesson), loadRenderer(), picture(this.opts.image)]);
      if (this.gone) return;
      this.tools = mod;
      const r = new mod.SceneRenderer({ scene: rec.scene, pageImage: img, assetUrls: Object.fromEntries(rec.assets.map((a) => [a.id, a.url])), resolution: this.opts.resolution, maxFps: this.opts.maxFps, taps: false });
      this.r = r;
      await r.init(this.canvas);
      if (this.gone) { r.destroy(); return; }
      const time = rec.scene.vars.find((v) => v.role === 'time');
      // the simulation reached the end of its time: breathe, then run again (only while it is wanted)
      r.runtime.on((e) => {
        if (e.type === 'play' && !e.playing && time && (r.runtime.getVar(time.id) ?? 0) >= time.max) {
          clearTimeout(this.replay);
          this.replay = window.setTimeout(() => { if (!this.gone && this.want.running) { r.runtime.resetTime(); r.runtime.setPlaying(true); } }, 1200);
        }
      });
      for (let n = 0; n < 100 && r.pendingAssets > 0 && !this.gone; n++) await new Promise((res) => setTimeout(res, 100));
      if (this.gone) return;
      this.ready = true;
      this.apply();
      this.opts.onAlive();
    } catch (e) {
      console.warn('[home] a lesson did not start; its page stays as printed', this.opts.lesson, e);
      if (!this.gone) this.opts.onFail();
    }
  }

  set(want: Want) {
    const same = want.step === this.want.step && want.asked === this.want.asked && want.running === this.want.running;
    this.want = want;
    if (this.ready && !same) this.apply();
  }

  private apply() {
    const r = this.r; if (!r || !this.ready) return;
    const { step, asked, running } = this.want;
    if (step !== this.shown.step || asked !== this.shown.asked) {
      // a step is the sum of those before it (each shows, hides and sets things): walk to it from the first
      for (let i = 0; i <= step; i++) r.runtime.goToStep(i, true);
      if (asked && this.tools) {
        const res = this.tools.executeTool(r.runtime, 'set_parameter', { parameter: 'cells', value: 4 });
        const v = (res.derived as { id: string; value: number }[] | undefined)?.find((d) => d.id === 'V')?.value;
        if (typeof v === 'number') this.volts = v;
      }
      r.runtime.resetTime();
      r.runtime.setPlaying(true);
      this.shown = { step, asked };
    }
    if (running) r.resume(); else r.pause();
  }

  dispose() {
    this.gone = true; this.ready = false;
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    clearTimeout(this.replay);
    this.r?.destroy(); this.r = null;
  }
}

export function picture(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = rej; im.src = src; });
}
