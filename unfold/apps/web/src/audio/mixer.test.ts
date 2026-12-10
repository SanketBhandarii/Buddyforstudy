import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../lib/a11y', () => ({ getA11y: () => ({ indianVoice: 'indian_calm' }) }));
import { Mixer } from './mixer';

const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };
let sources: any[], context: any, synth: any;
const buffer = { duration: 10 };
beforeEach(() => {
  sources = [];
  const node = () => ({ connect: vi.fn(), gain: { value: 1, setTargetAtTime: vi.fn() }, frequency: {}, Q: {} });
  context = { state: 'running', currentTime: 0, destination: {}, resume: vi.fn(async () => {}), createGain: node, createBiquadFilter: node,
    decodeAudioData: vi.fn(async () => buffer),
    createBufferSource: () => { const source = { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }; sources.push(source); return source; } };
  synth = { cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), speak: vi.fn(), getVoices: () => [] };
  vi.stubGlobal('window', { AudioContext: function () { return context; }, speechSynthesis: synth });
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
  vi.stubGlobal('document', { addEventListener: vi.fn() });
  vi.stubGlobal('SpeechSynthesisUtterance', function (this: any, text: string) { this.text = text; });
});
afterEach(() => vi.unstubAllGlobals());
const response = () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
const settle = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

describe('speech ownership', () => {
  it('does not start a fetched clip after it has been cancelled', async () => {
    const fetchResult = deferred<any>(); vi.stubGlobal('fetch', () => fetchResult.promise);
    const mixer = new Mixer(); const playing = mixer.say('old', '/old.wav');
    mixer.stopSpeech(); fetchResult.resolve(response()); await playing;
    expect(sources).toHaveLength(0);
  });
  it('ignores late TTS after newer narration has begun', async () => {
    const slow = deferred<any>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValue(response()));
    const mixer = new Mixer(); const old = mixer.sayText('old', 'Previous step');
    const latest = mixer.sayText('new', 'Current step'); await settle();
    expect(mixer.speakingId).toBe('new');
    slow.resolve(response()); await old;
    expect(sources).toHaveLength(1); expect(mixer.speakingId).toBe('new');
    mixer.stopSpeech(); await latest;
  });
  it('ignores decoded question audio after replay', async () => {
    const decode = deferred<any>(); context.decodeAudioData.mockReturnValue(decode.promise);
    const mixer = new Mixer(); const playing = mixer.playAudioBase64('answer', 'AAAA'); await settle();
    mixer.stopSpeech(); decode.resolve(buffer); await playing;
    expect(sources).toHaveLength(0);
  });
  it('resumes the same buffer at its paused position without fetching again', async () => {
    const fetch = vi.fn().mockResolvedValue(response()); vi.stubGlobal('fetch', fetch);
    const mixer = new Mixer(); const playing = mixer.say('step', '/step.wav'); await settle();
    context.currentTime = 3; mixer.pauseSpeech(); context.currentTime = 8;
    expect(mixer.speechClock()?.played).toBe(3);
    mixer.resumeSpeech(); expect(sources[1].buffer).toBe(buffer); expect(sources[1].start).toHaveBeenCalledWith(0, 3);
    expect(fetch).toHaveBeenCalledTimes(1); sources[1].onended(); await playing;
  });
  it('holds audio fetched during pause until resume', async () => {
    const fetchResult = deferred<any>(); vi.stubGlobal('fetch', () => fetchResult.promise);
    const mixer = new Mixer(); const playing = mixer.sayText('step', 'Current explanation');
    mixer.pauseSpeech(); fetchResult.resolve(response()); await settle();
    expect(sources).toHaveLength(0); mixer.resumeSpeech(); await settle();
    expect(sources).toHaveLength(1); mixer.stopSpeech(); await playing;
  });
  it('does not fall back to browser speech when a cancelled TTS request fails', async () => {
    const fetchResult = deferred<any>(); vi.stubGlobal('fetch', () => fetchResult.promise);
    const mixer = new Mixer(); const playing = mixer.sayText('old', 'Old explanation');
    mixer.stopSpeech(); fetchResult.resolve({ ok: false }); await playing;
    expect(synth.speak).not.toHaveBeenCalled();
  });
});
