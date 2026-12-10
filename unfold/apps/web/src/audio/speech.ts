// Speech sequencing: one queue, never interrupts itself. Narration for a step, then that step's character lines,
// then a short beat, then the next step. Looping keeps the experience alive after the last step.
import { mixer } from './mixer';
import type { AudioClip } from '../lib/store';

export type SpeechItem = { clip: AudioClip; lang?: string; onStart?: () => void; onEnd?: () => void };

export class SpeechQueue {
  private items: SpeechItem[] = [];
  private running = false;
  private current: SpeechItem | null = null;
  private generation = 0;
  private paused = false;
  private resumeWaiters: (() => void)[] = [];
  onIdle: (() => void) | null = null;

  get busy() { return this.running; }
  get playing() { return this.current?.clip ?? null; }

  enqueue(...items: SpeechItem[]) { this.items.push(...items); void this.pump(); }

  /** Drop everything queued (and stop what is playing) — used when the user jumps to another step. */
  clear() { this.generation++; this.items = []; this.paused = false; this.resumeWaiters.splice(0).forEach((resolve) => resolve()); mixer.stopSpeech(); this.current = null; this.running = false; this.onIdle = null; }
  pause() { this.paused = true; mixer.pauseSpeech(); }
  resume() { this.paused = false; mixer.resumeSpeech(); this.resumeWaiters.splice(0).forEach((resolve) => resolve()); }
  private waitForResume() { return this.paused ? new Promise<void>((resolve) => this.resumeWaiters.push(resolve)) : Promise.resolve(); }

  private async pump() {
    if (this.running) return;
    this.running = true;
    const gen = this.generation;
    while (this.items.length && gen === this.generation) {
      await this.waitForResume();
      if (gen !== this.generation) break;
      const item = this.items.shift()!;
      this.current = item;
      item.onStart?.();
      try {
        if (item.clip.url) await mixer.say(item.clip.id, item.clip.url);
        else await mixer.sayText(item.clip.id, item.clip.text, item.lang);
      } catch {
        await this.waitForResume();
        if (gen !== this.generation) break;
        try { await mixer.sayText(item.clip.id, item.clip.text, item.lang); } catch { /* audio failure must not stall the experience */ }
      }
      if (gen !== this.generation) break;
      item.onEnd?.();
      await new Promise((r) => setTimeout(r, 350));
    }
    await this.waitForResume();
    if (gen === this.generation) {
      this.current = null;
      this.running = false;
      this.onIdle?.();
    }
  }
}
