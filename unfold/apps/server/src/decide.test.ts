import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// a key must be present before config.ts reads it; no real request leaves the test (fetch is mocked)
process.env.GEMINI_API_KEY = 'test-key-not-real';
delete process.env.SPEND_LEDGER;
const generateJson = vi.fn();
vi.mock('./gemini.js', async (orig) => ({ ...(await orig<typeof import('./gemini.js')>()), generateJson: (...a: any[]) => generateJson(...a) }));
const { decide } = await import('./decide.js');
const { thinkingFor, thinkingRoom } = await import('./gemini.js');

const ok = (body: any) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); generateJson.mockReset(); });
afterEach(() => vi.unstubAllGlobals());

describe('decide: the request', () => {
  it('sends every block type and question type in the shape the API takes', async () => {
    fetchMock.mockResolvedValue(ok({ answers: { a: { type: 'noul', noul: 0.9, confidence: 0.9 }, b: { type: 'choice', choice: 'x', probabilities: { x: 0.7, y: 0.3 }, confidence: 0.7 }, c: { type: 'score', score: 1.4, probabilities: { 0: 0.1, 1: 0.4, 2: 0.5 }, confidence: 0.5 } }, usage: { total_input_tokens: 1000 } }));
    const r = await decide([{ text: 'hello' }, { image: Buffer.from('img'), resolution: 'high' }, { pdf: Buffer.from('%PDF') }], {
      a: { type: 'yesno', ask: 'Is it?', yes: 'it is', no: 'it is not' },
      b: { type: 'choice', ask: 'Which?', options: { x: 'X', y: 'Y' } },
      c: { type: 'score', ask: 'How much?', levels: ['none', 'some', 'lots'] },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/decisions');
    expect(init.headers['x-goog-api-key']).toBe('test-key-not-real');
    expect(String(url)).not.toContain('key=');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('gemini-decision-1');
    expect(body.input).toEqual([
      { type: 'text', text: 'hello' },
      { type: 'image', data: Buffer.from('img').toString('base64'), mime_type: 'image/jpeg', resolution: 'high' },
      // measured 2026-11-19: "document" with mime_type is what the API takes for a PDF ("pdf" and a missing mime_type are 400s)
      { type: 'document', data: Buffer.from('%PDF').toString('base64'), mime_type: 'application/pdf' },
    ]);
    expect(body.questions).toEqual({
      a: { type: 'noul', instructions: 'Is it?', criteria: { true_description: 'it is', false_description: 'it is not' } },
      b: { type: 'choice', instructions: 'Which?', criteria: { x: 'X', y: 'Y' } },
      c: { type: 'score', instructions: 'How much?', criteria: ['none', 'some', 'lots'] },
    });
    expect(r.via).toBe('decisions');
    expect(r.answers.a).toEqual({ type: 'yesno', yes: 0.9, confidence: 0.9 });
    expect(r.answers.b.choice).toBe('x');
    expect(r.answers.c.probabilities).toEqual([0.1, 0.4, 0.5]);
    expect(r.inTokens).toBe(1000);
    expect(r.usd).toBeCloseTo(0.0001, 8);
  });
  it('sends a plain string as the input, and a yes/no without criteria when only one side is described', async () => {
    fetchMock.mockResolvedValue(ok({ answers: { a: { noul: 0.2, confidence: 0.8 } } }));
    await decide('some text', { a: { type: 'yesno', ask: 'Q?', yes: 'only yes' } });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.input).toBe('some text');
    expect(body.questions.a).toEqual({ type: 'noul', instructions: 'Q?' });
  });
  it('rejects keys the API would reject, before any request', async () => {
    await expect(decide('x', { 'bad key': { type: 'yesno', ask: '?' } })).rejects.toThrow(/must match/);
    await expect(decide('x', {})).rejects.toThrow(/no questions/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('decide: failures', () => {
  it('falls back to the quick model on an HTTP error, and says so', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: 'invalid_request', message: 'nope' } }), { status: 400 }));
    generateJson.mockResolvedValue({ json: { a: { yes: true, sure: 0.8 }, b: { choice: 'y', sure: 0.9 } }, usage: { inTokens: 50, costUsd: 0.00002 } });
    const r = await decide('x', { a: { type: 'yesno', ask: '?' }, b: { type: 'choice', ask: '?', options: { x: 'X', y: 'Y' } } });
    expect(r.via).toBe('fallback');
    expect(r.answers.a.yes).toBeCloseTo(0.8);
    expect(r.answers.b.choice).toBe('y');
    expect(r.answers.b.probabilities).toEqual({ x: expect.closeTo(0.1, 5), y: 0.9 });
    expect(generateJson.mock.calls[0]![0].model).toBe('quick');
  });
  it('falls back when an answer is missing from the response', async () => {
    fetchMock.mockResolvedValue(ok({ answers: {} }));
    generateJson.mockResolvedValue({ json: { a: { yes: false, sure: 2 } }, usage: { inTokens: 1, costUsd: 0 } });
    const r = await decide('x', { a: { type: 'yesno', ask: '?' } });
    expect(r.via).toBe('fallback');
    expect(r.answers.a.yes).toBeCloseTo(0.01); // "sure" is clamped to 0.99
  });
  it('throws instead of falling back when asked to', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }));
    await expect(decide('x', { a: { type: 'yesno', ask: '?' } }, { noFallback: true })).rejects.toThrow(/HTTP 503/);
    expect(generateJson).not.toHaveBeenCalled();
  });
  it('gives up on a slow answer after the timeout', async () => {
    fetchMock.mockImplementation((_u: string, init: any) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))));
    await expect(decide('x', { a: { type: 'yesno', ask: '?' } }, { noFallback: true, timeoutMs: 20 })).rejects.toThrow(/aborted/);
  });
  it('keeps a score inside the levels in the fallback', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));
    generateJson.mockResolvedValue({ json: { s: { level: 9, sure: 0.7 } }, usage: { inTokens: 1, costUsd: 0 } });
    const r = await decide('x', { s: { type: 'score', ask: '?', levels: ['a', 'b', 'c'] } });
    expect(r.answers.s.score).toBe(2);
    expect(r.answers.s.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});

describe('thinkingFor and thinkingRoom', () => {
  it('gives each model the nearest level it accepts', () => {
    expect(thinkingFor('gemini-3.1-flash-lite', 'minimal')).toBe('MINIMAL');
    expect(thinkingFor('gemini-3.6-flash', 'minimal')).toBe('MINIMAL');
    expect(thinkingFor('gemini-3.8-flash', 'minimal')).toBe('LOW');
    expect(thinkingFor('gemini-4-hydrogen', 'minimal')).toBe('LOW');
    expect(thinkingFor('gemini-4-carbon', 'minimal')).toBe('LOW');
    expect(thinkingFor('gemini-3.1-pro-preview', 'minimal')).toBe('LOW');
    expect(thinkingFor('gemini-4-hydrogen', 'medium')).toBe('MEDIUM');
    expect(thinkingFor('gemini-4-hydrogen', 'xhigh')).toBe('XHIGH');
    expect(thinkingFor('gemini-4-argon', 'xhigh')).toBe('HIGH');
    expect(thinkingFor('gemini-3.6-flash', 'high')).toBe('HIGH');
  });
  it('adds room for thinking only on the Gemini 4 models', () => {
    expect(thinkingRoom('gemini-3.6-flash', 'medium')).toBe(0);
    expect(thinkingRoom('gemini-4-hydrogen', 'minimal')).toBe(2000);
    expect(thinkingRoom('gemini-4-hydrogen', 'low')).toBe(2000);
    expect(thinkingRoom('gemini-4-hydrogen', 'medium')).toBe(6000);
    expect(thinkingRoom('gemini-4-argon', 'xhigh')).toBe(16000);
    expect(thinkingRoom('gemini-4-hydrogen', 'xhigh')).toBe(32000);
  });
});
