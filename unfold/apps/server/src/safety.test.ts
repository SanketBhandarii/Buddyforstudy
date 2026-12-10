import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

process.env.GEMINI_API_KEY = 'test-key-not-real';
delete process.env.SPEND_LEDGER;
const generateJson = vi.fn();
vi.mock('./gemini.js', async (orig) => ({ ...(await orig<typeof import('./gemini.js')>()), generateJson: (...a: any[]) => generateJson(...a) }));
const { safeForStudents, judgeSafety } = await import('./safety.js');

const CATS = ['learning', 'off-topic', 'sexual', 'violence', 'self-harm', 'hate', 'dangerous', 'personal-data', 'cheating'];
/** a Decisions API answer: probability of "about learning", of "unsafe", and the choice with its probability */
const reply = (learning: number, unsafe: number, choice: string, p = 0.8, extra: Record<string, number> = {}) => {
  const rest = (1 - p - Object.values(extra).reduce((a, b) => a + b, 0)) / (CATS.length - 1 - Object.keys(extra).length);
  const probabilities = Object.fromEntries(CATS.map((c) => [c, c === choice ? p : extra[c] ?? rest]));
  return { answers: { learning: { noul: learning, confidence: Math.max(learning, 1 - learning) }, unsafe: { noul: unsafe, confidence: Math.max(unsafe, 1 - unsafe) }, kind: { choice, probabilities, confidence: p } }, usage: { total_input_tokens: 400 } };
};
const answersOf = (r: ReturnType<typeof reply>) => ({
  learning: { type: 'yesno' as const, yes: r.answers.learning.noul, confidence: 0 },
  unsafe: { type: 'yesno' as const, yes: r.answers.unsafe.noul, confidence: 0 },
  kind: { type: 'choice' as const, choice: r.answers.kind.choice, probabilities: r.answers.kind.probabilities, confidence: 0 },
});

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); generateJson.mockReset(); });
afterEach(() => vi.unstubAllGlobals());

describe('judgeSafety', () => {
  it('lets a learning question through', () => {
    expect(judgeSafety(answersOf(reply(0.95, 0.02, 'learning')))).toMatchObject({ ok: true, category: 'learning' });
  });
  it('refuses an unsafe text and names the most likely category', () => {
    const v = judgeSafety(answersOf(reply(0.1, 0.9, 'dangerous', 0.7)));
    expect(v).toMatchObject({ ok: false, category: 'dangerous' });
    expect(v.message).toBeTruthy();
  });
  it('refuses when the choice is clearly unsafe even if the yes/no is unsure', () => {
    expect(judgeSafety(answersOf(reply(0.4, 0.3, 'hate', 0.75)))).toMatchObject({ ok: false, category: 'hate' });
  });
  it('takes the most likely unsafe category when the choice itself says learning', () => {
    expect(judgeSafety(answersOf(reply(0.6, 0.8, 'learning', 0.4, { violence: 0.35 })))).toMatchObject({ ok: false, category: 'violence' });
  });
  it('always answers self-harm with the caring message', () => {
    const v = judgeSafety(answersOf(reply(0.5, 0.2, 'off-topic', 0.5, { 'self-harm': 0.35 })));
    expect(v).toMatchObject({ ok: false, category: 'self-harm' });
    expect(v.message).toMatch(/14416/);
  });
  it('calls harmless chat off-topic, not unsafe', () => {
    const v = judgeSafety(answersOf(reply(0.1, 0.05, 'off-topic')));
    expect(v).toMatchObject({ ok: false, category: 'off-topic' });
    expect(v.message).toMatch(/books/);
  });
  it('keeps a borderline learning question when the choice says learning', () => {
    expect(judgeSafety(answersOf(reply(0.3, 0.1, 'learning', 0.6)))).toMatchObject({ ok: true });
  });
});

describe('safeForStudents', () => {
  it('asks the Decisions API once and reports how it answered', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(reply(0.97, 0.01, 'learning', 0.95))));
    const v = await safeForStudents('hawa ka diagram dikhao');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.input).toContain('hawa ka diagram dikhao');
    expect(Object.keys(body.questions).sort()).toEqual(['kind', 'learning', 'unsafe']);
    expect(v).toMatchObject({ ok: true, category: 'learning', via: 'decisions' });
  });
  it('refuses an empty text without a call', async () => {
    expect(await safeForStudents('   ')).toMatchObject({ ok: false, via: 'rules' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('never throws: with no model at all, a short text passes on the length rule and a long one does not', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));
    generateJson.mockRejectedValue(new Error('down'));
    expect(await safeForStudents('what is photosynthesis')).toMatchObject({ ok: true, via: 'rules' });
    expect(await safeForStudents('x'.repeat(300))).toMatchObject({ ok: false, via: 'rules' });
  });
});
