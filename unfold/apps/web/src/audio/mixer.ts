// Web Audio mixer: narration/line clips (WAV from the server), procedural ambience and sound effects (no licensed
// assets), speech ducking, global mute. Everything is unlocked by the user's first gesture.
import { getA11y } from '../lib/a11y';
type Clip = { buffer: AudioBuffer; durationMs: number };

const AMBIENCE_PRESETS = ['forest', 'rain', 'wind', 'classroom', 'lab', 'night', 'sea', 'city'] as const;

export class Mixer {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private speechBus!: GainNode;
  private fxBus!: GainNode;
  private ambBus!: GainNode;
  private clips = new Map<string, Promise<Clip>>();
  private current: { src: AudioBufferSourceNode; id: string; at: number; dur: number; offset: number; resolve: () => void } | null = null;
  private paused = false;
  private browserFinish: (() => void) | null = null;
  private resumeWaiters: (() => void)[] = [];
  private ambience: { name: string; stop: () => void } | null = null;
  muted = false;
  onSpeechState?: (speaking: boolean, id: string | null) => void;
  onLockChange?: (locked: boolean) => void;

  get isLocked(): boolean {
    if (!this.ctx) {
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
      return !!(activation && !activation.hasBeenActive);
    }
    return this.ctx.state === 'suspended';
  }

  private made!: () => void;
  /** Resolves once the audio context exists (after the reader's first tap or key on the page). */
  private ready = new Promise<void>((r) => { this.made = r; });
  whenReady() { this.unlock(); return this.ready; }
  private waiting = false;
  private decoder: OfflineAudioContext | null = null;
  private resumeVisible = () => { if (document.visibilityState === 'visible') void this.ctx?.resume().catch(() => {}); };

  /** Call from a user gesture. Safe to call repeatedly. Called before the reader has touched the page (a lesson opened
   *  from a link), it waits for their first tap or key instead: browsers refuse sound before that, and say so in the
   *  console. Clips still load and decode meanwhile. */
  unlock() {
    if (!this.ctx) {
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
      if (activation && !activation.hasBeenActive) {
        if (!this.waiting) {
          this.waiting = true;
          const go = () => { for (const t of ['pointerdown', 'keydown', 'touchend'] as const) window.removeEventListener(t, go, true); this.waiting = false; this.unlock(); };
          for (const t of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(t, go, true);
        }
        this.onLockChange?.(true);
        return;
      }
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => this.onLockChange?.(this.isLocked);
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.speechBus = this.ctx.createGain();
      // Warm & soften harsh treble glare on laptop speakers/headphones
      const warm = this.ctx.createBiquadFilter(); warm.type = 'lowshelf'; warm.frequency.value = 220; warm.gain.value = 0;
      const deEss = this.ctx.createBiquadFilter(); deEss.type = 'highshelf'; deEss.frequency.value = 4000; deEss.gain.value = -1.8;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000; lp.Q.value = 0.6;
      const sg = this.ctx.createGain(); sg.gain.value = 0.9;
      this.speechBus.connect(warm); warm.connect(deEss); deEss.connect(lp); lp.connect(sg); sg.connect(this.master);
      this.fxBus = this.ctx.createGain(); this.fxBus.gain.value = 0.75; this.fxBus.connect(this.master);
      this.ambBus = this.ctx.createGain(); this.ambBus.gain.value = 0.045; this.ambBus.connect(this.master);
      document.addEventListener('visibilitychange', this.resumeVisible);
      this.made();
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().then(() => this.onLockChange?.(this.isLocked)).catch(() => {});
    } else {
      this.onLockChange?.(false);
    }
    this.applyMute();
  }

  setMuted(m: boolean) { this.muted = m; this.applyMute(); }
  get effectsOutput() { return this.ctx ? this.fxBus : null; }
  private applyMute() { if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx!.currentTime, 0.02); }

  /** Pre-decode a clip so playback starts instantly. Keyed by full URL so clips from another book/page never collide. */
  preload(id: string, url: string): Promise<Clip> {
    const key = url || id;
    let p = this.clips.get(key);
    if (!p) {
      p = (async () => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`audio HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (!this.ctx) this.unlock();
        // before the first tap there is no context to play in; a silent one can still decode (buffers work in any)
        const buffer = await (this.ctx ?? (this.decoder ??= new OfflineAudioContext(1, 1, 48000))).decodeAudioData(buf);
        return { buffer, durationMs: Math.round(buffer.duration * 1000) };
      })();
      this.clips.set(key, p);
      void p.catch(() => { if (this.clips.get(key) === p) this.clips.delete(key); });
    }
    return p;
  }

  private async ensureRunningCtx(): Promise<boolean> {
    if (!this.ctx) {
      const hushes = this.hushes, ticket = ++this.waiters;
      this.onLockChange?.(true);
      await this.ready;
      this.onLockChange?.(false);
      if (hushes !== this.hushes || ticket !== this.waiters) return false;
    }
    if (this.ctx!.state !== 'running') {
      await Promise.race([this.ctx!.resume().catch(() => {}), new Promise((r) => setTimeout(r, 140))]);
      if ((this.ctx!.state as string) !== 'running') {
        const hushes = this.hushes, ticket = ++this.waiters;
        this.onLockChange?.(true);
        await new Promise<void>((res) => {
          const w = () => {
            for (const t of ['pointerdown', 'keydown', 'touchend'] as const) window.removeEventListener(t, w, true);
            void this.ctx?.resume().finally(() => { this.onLockChange?.(false); res(); });
          };
          for (const t of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(t, w, true);
        });
        if (hushes !== this.hushes || ticket !== this.waiters) return false;
      }
    }
    return true;
  }

  /** Play a clip (interrupting any current speech); resolves when it ends or is interrupted. */
  async say(id: string, url: string): Promise<void> {
    this.stopSpeech();
    const ticket = this.hushes;
    this.unlock();
    const clip = await this.preload(id, url);
    await this.waitForResume();
    if (ticket !== this.hushes || !(await this.ensureRunningCtx()) || ticket !== this.hushes) return;
    return this.playBuffer(id, clip.buffer);
  }

  private playBuffer(id: string, buffer: AudioBuffer): Promise<void> {
    const src = this.ctx!.createBufferSource();
    src.buffer = buffer;
    src.connect(this.speechBus);
    this.duck(true);
    return new Promise<void>((resolve) => {
      const entry = { src, id, at: this.ctx!.currentTime, dur: buffer.duration, offset: 0, resolve: () => { if (this.current === entry) { this.current = null; this.duck(false); this.onSpeechState?.(false, null); } resolve(); } };
      this.current = entry;
      src.onended = entry.resolve;
      this.onSpeechState?.(true, id);
      src.start();
    });
  }

  /** Play base64-encoded audio bytes directly through the speech bus (e.g. from /api/experiences/:id/ask). */
  async playAudioBase64(id: string, b64: string): Promise<void> {
    if (this.muted || !b64) return;
    this.stopSpeech();
    const ticket = this.hushes;
    this.unlock();
    if (!(await this.ensureRunningCtx()) || ticket !== this.hushes) return;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const buffer = await this.ctx!.decodeAudioData(bytes.buffer.slice(0));
    await this.waitForResume();
    if (ticket !== this.hushes) return;
    return this.playBuffer(id, buffer);
  }

  /** Fetch one step ahead without starting speech or interrupting the current sentence. */
  preloadText(text: string): Promise<Clip> {
    const voice = getA11y().indianVoice ?? 'indian_calm';
    const cacheKey = `gw:${voice}:${text.trim()}`;
    const cached = this.clips.get(cacheKey);
    if (cached) return cached;
    const request = (async () => {
      const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice }), signal: AbortSignal.timeout(18000) });
      if (!res.ok) throw new Error('tts http error');
      const buf = await res.arrayBuffer();
      const buffer = await (this.ctx ?? (this.decoder ??= new OfflineAudioContext(1, 1, 48000))).decodeAudioData(buf);
      return { buffer, durationMs: Math.round(buffer.duration * 1000) };
    })();
    this.clips.set(cacheKey, request);
    void request.catch(() => { if (this.clips.get(cacheKey) === request) this.clips.delete(cacheKey); });
    return request;
  }

  async sayText(id: string, text: string, lang = 'en'): Promise<void> {
    if (this.muted || !text.trim()) return;
    this.stopSpeech();
    const ticket = this.hushes;
    try {
      this.unlock();
      const clip = await this.preloadText(text);
      await this.waitForResume();
      if (ticket !== this.hushes || !(await this.ensureRunningCtx()) || ticket !== this.hushes) return;
      return await this.playBuffer(id, clip.buffer);
    } catch { /* last resort: use the device voice */ }
    await this.waitForResume();
    if (ticket !== this.hushes || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    return new Promise<void>((resolve) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices?.() ?? [];
        const preferred = lang.startsWith('hi')
          ? voices.find((v) => /hi[-_]IN/i.test(v.lang))
          : voices.find((v) => /en[-_]IN/i.test(v.lang) || /india|heera|ravi|neerja|prabhat|aditi|raveena/i.test(v.name))
            ?? voices.find((v) => /en/i.test(v.lang));
        if (preferred) u.voice = preferred;
        u.lang = lang.startsWith('hi') ? 'hi-IN' : 'en-IN';
        u.rate = 1;
        u.pitch = 1;
        u.volume = 0.85;
        let done = false;
        const finish = () => { if (done) return; done = true; this.browserFinish = null; this.duck(false); this.onSpeechState?.(false, null); resolve(); };
        this.browserFinish = finish;
        u.onend = finish;
        u.onerror = finish;
        this.duck(true);
        this.onSpeechState?.(true, id);
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch { resolve(); }
    });
  }

  private hushes = 0;
  private waiters = 0;
  private waitForResume(): Promise<void> {
    return this.paused ? new Promise((resolve) => this.resumeWaiters.push(resolve)) : Promise.resolve();
  }
  pauseSpeech() {
    if (this.paused) return;
    this.paused = true;
    const c = this.current;
    if (c && this.ctx) {
      c.offset = Math.min(c.dur, c.offset + this.ctx.currentTime - c.at);
      c.src.onended = null;
      try { c.src.stop(); } catch { /* ended */ }
    }
    window.speechSynthesis?.pause();
  }
  resumeSpeech() {
    if (!this.paused) return;
    this.paused = false;
    const c = this.current;
    if (c && this.ctx) {
      this.unlock();
      const buffer = c.src.buffer;
      c.src = this.ctx.createBufferSource();
      c.src.buffer = buffer;
      c.src.connect(this.speechBus);
      c.src.onended = c.resolve;
      c.at = this.ctx.currentTime;
      c.src.start(0, c.offset);
    }
    window.speechSynthesis?.resume();
    this.resumeWaiters.splice(0).forEach((resolve) => resolve());
  }
  stopSpeech() {
    this.hushes++;
    this.paused = false;
    this.resumeWaiters.splice(0).forEach((resolve) => resolve());
    this.browserFinish?.();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch { /* ignore */ } }
    if (this.current) { const c = this.current; try { c.src.onended = null; c.src.stop(); } catch { /* already stopped */ } c.resolve(); }
  }
  get speakingId() { return this.current?.id ?? null; }
  /** How far the recorded clip now playing has played (for the word lit in the captions). */
  speechClock(): { played: number; total: number; done: boolean } | null {
    const c = this.current;
    if (!c || !this.ctx || !c.dur) return null;
    return { played: c.offset + (this.paused ? 0 : this.ctx.currentTime - c.at), total: c.dur, done: true };
  }

  private duck(on: boolean) {
    if (!this.ctx) return;
    this.ambBus.gain.setTargetAtTime(on ? 0 : 0.045, this.ctx.currentTime, 0.12);
  }

  /** Procedural sound effects. */
  sfx(name: string) {
    if (!this.ctx || this.muted || this.current || this.browserFinish || !getA11y().interfaceSounds) return;
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain();
    out.gain.value = 0.22;
    out.connect(this.fxBus);
    const osc = (type: OscillatorType, f0: number, f1: number, dur: number, gain = 0.3) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
    };
    const noise = (dur: number, f0: number, f1: number, gain = 0.4) => {
      const n = c.createBufferSource(); n.buffer = this.noiseBuffer();
      const filt = c.createBiquadFilter(); filt.type = 'bandpass'; filt.Q.value = 0.8;
      filt.frequency.setValueAtTime(f0, t); filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      n.connect(filt).connect(g).connect(out); n.start(t); n.stop(t + dur + 0.05);
    };
    switch (name) {
      case 'pop': osc('sine', 520, 280, 0.09, 0.09); break;
      case 'chime': osc('sine', 880, 880, 0.9, 0.25); osc('sine', 1320, 1320, 0.7, 0.12); osc('sine', 1760, 1760, 0.5, 0.06); break;
      case 'ding': osc('triangle', 1200, 1180, 0.6, 0.3); break;
      case 'whoosh': case 'swoosh': noise(0.5, 300, 2400, 0.5); break;
      case 'splash': noise(0.6, 1500, 300, 0.5); osc('sine', 300, 80, 0.3, 0.2); break;
      case 'thud': osc('sine', 140, 40, 0.3, 0.6); noise(0.15, 200, 80, 0.3); break;
      case 'sparkle': for (let i = 0; i < 5; i++) setTimeout(() => osc('sine', 1500 + Math.random() * 1500, 2500, 0.25, 0.08), i * 60); break;
      case 'rise': osc('sine', 330, 494, 0.24, 0.12); break;
      default: osc('sine', 500, 400, 0.1, 0.2);
    }
  }

  private _noise: AudioBuffer | null = null;
  private noiseBuffer() {
    if (!this._noise) { const c = this.ctx!; const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this._noise = b; }
    return this._noise;
  }

  /** Looping procedural ambience. */
  private wantedAmbience: string | undefined;
  private ambienceQueued = false;
  setAmbience(name: string | undefined) {
    // before the first tap: remembered, and started with the sound (the last one asked for wins)
    if (!this.ctx) {
      this.wantedAmbience = name;
      if (!this.ambienceQueued) { this.ambienceQueued = true; void this.ready.then(() => this.setAmbience(this.wantedAmbience)); }
      return;
    }
    const want = name && (AMBIENCE_PRESETS as readonly string[]).includes(name) ? name : null;
    if (this.ambience?.name === want) return;
    this.ambience?.stop(); this.ambience = null;
    if (!want) return;
    const c = this.ctx, nodes: AudioNode[] = [], timers: number[] = [];
    const g = c.createGain(); g.gain.setValueAtTime(0.001, c.currentTime); g.gain.exponentialRampToValueAtTime(1, c.currentTime + 2); g.connect(this.ambBus);
    const loopNoise = (type: BiquadFilterType, freq: number, q: number, gain: number, lfo?: number) => {
      const n = c.createBufferSource(); n.buffer = this.noiseBuffer(); n.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const gg = c.createGain(); gg.gain.value = gain;
      if (lfo) { const o = c.createOscillator(); o.frequency.value = lfo; const og = c.createGain(); og.gain.value = gain * 0.6; o.connect(og).connect(gg.gain); o.start(); nodes.push(o); }
      n.connect(f).connect(gg).connect(g); n.start(); nodes.push(n);
    };
    const chirps = (minF: number, maxF: number, every: number) => {
      const tick = () => { const o = c.createOscillator(), og = c.createGain(); const f = minF + Math.random() * (maxF - minF); o.frequency.setValueAtTime(f, c.currentTime); o.frequency.exponentialRampToValueAtTime(f * 1.4, c.currentTime + 0.12); og.gain.setValueAtTime(0.12, c.currentTime); og.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25); o.connect(og).connect(g); o.start(); o.stop(c.currentTime + 0.3); timers.push(window.setTimeout(tick, every * (0.5 + Math.random()))); };
      timers.push(window.setTimeout(tick, 500));
    };
    switch (want) {
      case 'rain': loopNoise('bandpass', 1800, 0.5, 0.35); loopNoise('lowpass', 400, 0.7, 0.15, 0.3); break;
      case 'wind': loopNoise('bandpass', 500, 0.4, 0.3, 0.2); break;
      case 'forest': loopNoise('lowpass', 900, 0.5, 0.12, 0.15); chirps(1800, 3200, 2500); break;
      case 'night': loopNoise('lowpass', 300, 0.5, 0.1); chirps(3800, 4400, 900); break;
      case 'sea': loopNoise('lowpass', 600, 0.6, 0.3, 0.12); break;
      case 'city': loopNoise('bandpass', 350, 0.7, 0.2, 0.08); break;
      case 'classroom': loopNoise('lowpass', 500, 0.5, 0.06); break;
      case 'lab': { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 60; const og = c.createGain(); og.gain.value = 0.05; o.connect(og).connect(g); o.start(); nodes.push(o); loopNoise('lowpass', 2000, 0.3, 0.03); break; }
    }
    this.ambience = { name: want, stop: () => { g.gain.setTargetAtTime(0.001, c.currentTime, 0.4); timers.forEach(clearTimeout); setTimeout(() => { nodes.forEach((n) => { try { (n as any).stop?.(); } catch { /* ok */ } n.disconnect(); }); g.disconnect(); }, 1500); } };
  }

  destroy() { this.stopSpeech(); this.clips.clear(); this.ambience?.stop(); this.ambience = null; this.wantedAmbience = undefined; }
  /** For a private lab mixer only. The main lesson mixer is reused between routes. */
  dispose() {
    if (!this.ctx) return;
    this.destroy();
    document.removeEventListener('visibilitychange', this.resumeVisible);
    void this.ctx.close().catch(() => {});
  }
}

export const mixer = new Mixer();
