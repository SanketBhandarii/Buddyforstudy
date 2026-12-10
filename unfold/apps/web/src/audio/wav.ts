// Clean browser microphone -> 16 kHz mono PCM WAV recorder with real-time silence detection (VAD).
// Encodes standard audio/wav so both Gemini and Groq Whisper transcribe accurately without WebM/Opus quirks.

export type WavRecording = {
  base64: string;
  mime: 'audio/wav';
  heardSpeech: boolean;
  durationMs: number;
};

export type WavRecorderHandle = {
  stop: (force?: boolean) => WavRecording | null;
};

export async function startWavRecorder(opts: {
  onSpeechStart?: () => void;
  onAutoStop: () => void;
  onLevel?: (level: number) => void;
  autoSend?: boolean;
  silenceStopMs?: number;
  noSpeechTimeoutMs?: number;
  maxDurationMs?: number;
}): Promise<WavRecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });

  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ latencyHint: 'interactive' });
  try {
    if (ctx.state === 'suspended') await ctx.resume();
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    void ctx.close();
    throw error;
  }

  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const targetRate = 16000;
  const ratio = ctx.sampleRate / targetRate;

  const chunks: Int16Array[] = [];
  let totalSamples = 0;
  let heardSpeech = false;
  let peak = 0;
  let stopped = false;
  const startedAt = performance.now();
  let lastSpeechAt = startedAt;

  const silenceMs = opts.silenceStopMs ?? 1350;
  const noSpeechMs = opts.noSpeechTimeoutMs ?? 7000;
  const maxMs = opts.maxDurationMs ?? 60000;

  const timer = window.setInterval(() => {
    if (stopped) return;
    const now = performance.now();
    if (now - startedAt >= maxMs) {
      opts.onAutoStop();
      return;
    }
    if (opts.autoSend && heardSpeech && now - lastSpeechAt >= silenceMs) {
      opts.onAutoStop();
      return;
    }
    if (opts.autoSend && !heardSpeech && now - startedAt >= noSpeechMs) {
      opts.onAutoStop();
    }
  }, 150);

  proc.onaudioprocess = (ev) => {
    if (stopped) return;
    const input = ev.inputBuffer.getChannelData(0);
    const n = Math.floor(input.length / ratio);
    if (n <= 0) return;
    const out = new Int16Array(n);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      let acc = 0, c = 0;
      const s0 = Math.floor(i * ratio), s1 = Math.floor((i + 1) * ratio);
      for (let j = s0; j < s1 && j < input.length; j++) { acc += input[j]!; c++; }
      const v = c ? acc / c : 0;
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
      out[i] = Math.max(-1, Math.min(1, v)) * 32767;
    }
    chunks.push(out);
    totalSamples += n;
    const rms = Math.sqrt(energy / n);
    opts.onLevel?.(Math.min(1, rms * 12));
    if (rms >= 0.002) {
      if (!heardSpeech) {
        heardSpeech = true;
        opts.onSpeechStart?.();
      }
      lastSpeechAt = performance.now();
    }
  };

  // Silent gain node keeps ScriptProcessor ticking cleanly without speaker feedback
  const zero = ctx.createGain();
  zero.gain.value = 0;
  source.connect(proc);
  proc.connect(zero);
  zero.connect(ctx.destination);

  return {
    stop(force = false) {
      if (stopped) return null;
      stopped = true;
      window.clearInterval(timer);
      try { proc.disconnect(); source.disconnect(); zero.disconnect(); } catch { /* ok */ }
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});

      if (peak < 0.0005 || (!heardSpeech && !force) || totalSamples < targetRate * 0.25) return null;

      const pcmBytes = totalSamples * 2;
      const buf = new ArrayBuffer(44 + pcmBytes);
      const view = new DataView(buf);
      const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + pcmBytes, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, 1, true); // mono
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, pcmBytes, true);

      const dst = new Int16Array(buf, 44, totalSamples);
      let offset = 0;
      for (const c of chunks) {
        dst.set(c, offset);
        offset += c.length;
      }

      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      }
      return {
        base64: btoa(bin),
        mime: 'audio/wav',
        heardSpeech,
        durationMs: Math.round((totalSamples / targetRate) * 1000),
      };
    },
  };
}
