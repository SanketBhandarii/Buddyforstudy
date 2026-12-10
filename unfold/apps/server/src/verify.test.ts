import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

process.env.GEMINI_API_KEY = 'test-key-not-real';
delete process.env.SPEND_LEDGER;
const { gradeItems, gradeLesson, gradeChecks, doubtedUnits, statusOf, GRADE_AT, answerTolerance, sameAnswer, settleVerdict, refreshVerdict, isForTheReader, isReadout, sentences } = await import('./verify.js');

// a small scene: enough of the shape for the grading helpers (the runtime is not needed: labels have no templates)
const scene: any = {
  vars: [], derived: [],
  elements: [
    { id: 'lbl1', type: 'label', text: 'Current I = 3 A' },
    { id: 'arrow', type: 'arrow' },
    { id: 'b1', type: 'bubble', text: 'Caw!' },
    { id: 'dot', type: 'label', text: '•' },
  ],
  steps: [
    { id: 's1', narration: 'The battery gives 12 V. The resistor is 4 ohms!', say: [{ speaker: 'crow', text: 'Look at me.' }] },
    { id: 's2', narration: '' },
  ],
  audio: { lines: [{ id: 'l1', speaker: 'fox', text: 'What a lovely voice.' }], speakers: {} },
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe('gradeItems', () => {
  it('splits narration into sentences and keeps every label, bubble and line that says something', () => {
    const items = gradeItems(scene);
    expect(items.map((i) => [i.unit, i.kind, i.text])).toEqual([
      ['step:s1', 'narration', 'The battery gives 12 V.'],
      ['step:s1', 'narration', 'The resistor is 4 ohms!'],
      ['el:lbl1', 'label', 'Current I = 3 A'],
      ['el:b1', 'label', 'Caw!'],
      ['line:l1', 'line', 'fox: What a lovely voice.'],
      ['step:s1', 'line', 'crow: Look at me.'],
    ]);
    // keys are valid question ids for the Decisions API, and unique
    for (const i of items) expect(i.key).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('leaves out what is only for the reader: what to do with the lesson, and questions', () => {
    for (const t of ['Use the slider to change the number of cells and watch the flow.', 'Try the sliders!', 'Watch it spin slowly.', 'Notice the faster flow.',
      'Now watch the blue dot travel along its direction.', 'Use the Weight slider to see how far the pointer moves for different loads.', 'Can you count all of them?', 'स्लाइडर से सेलों की संख्या बदलो।', 'अब देखो।']) expect(isForTheReader(t), t).toBe(true);
    // a number is a fact, and so is a sentence that says what is so, however it starts
    for (const t of ['Use 4 cells to get 6 V.', 'Notice that light bends towards the normal.', 'Watch the ball fall faster because it is heavier than the feather.',
      'Plants make most of their food at night, using nitrogen from the air.', 'Then a shark chased the little boat into a storm.', 'Can you see all 10 of them?', 'The current doubles.',
      'See how the current through the nichrome wire rises as more cells are added to the circuit.']) expect(isForTheReader(t), t).toBe(false);
  });

  it('leaves out a label that is only a live readout, and keeps a label with a number of its own', () => {
    for (const t of ['Spin speed = {w:0.1} rev/s', 'Work = {W:0.1} J', 'ab={a*b:0}  an={a*n:0}\nmb={m*b:0}  mn={m*n:0}', '{T:0} K']) expect(isReadout(t), t).toBe(true);
    for (const t of ['Cells = {cells:0} (1.5 V each)', 'Current I = 3 A', 'Heat flows from the hot end to the cold end at {H:0.1} J/s', 'Resistor']) expect(isReadout(t), t).toBe(false);
    const sc: any = { page: { w: 1000, h: 1300 }, vars: [{ id: 'w', init: 1, min: 0, max: 5, role: 'param' }], derived: [], audio: { lines: [], speakers: {} },
      elements: [{ id: 'r', type: 'label', text: 'Spin speed = {w:0.1} rev/s' }, { id: 'hint', type: 'label', text: 'Try the slider' }, { id: 'f', type: 'label', text: 'One day = 24 hours' }],
      steps: [{ id: 's1', narration: 'The Earth spins once in 24 hours. Use the slider to change the spin speed.' }] };
    expect(gradeItems(sc).map((i) => i.text)).toEqual(['The Earth spins once in 24 hours.', 'One day = 24 hours']);
  });

  it('does not end a sentence after an initial, and does after a unit', () => {
    expect(sentences('The words P. tigris name only the tiger. It lives in Asia.')).toEqual(['The words P. tigris name only the tiger.', 'It lives in Asia.']);
    expect(sentences('The battery gives 12 V. The resistor is 4 ohms!')).toEqual(['The battery gives 12 V.', 'The resistor is 4 ohms!']);
    expect(sentences('गेंद गिरती है। समय 2 s है।')).toEqual(['गेंद गिरती है।', 'समय 2 s है।']);
  });
});

describe('gradeLesson', () => {
  it('asks one question per item in one call, with the page, and keeps each probability', async () => {
    const items = gradeItems(scene);
    fetchMock.mockImplementation(async (_u: string, init: any) => {
      const body = JSON.parse(init.body);
      expect(body.input[0]).toMatchObject({ type: 'text' });
      expect(body.input[0].text).toContain('Ohm');
      expect(Object.keys(body.questions)).toEqual(items.map((i) => i.key));
      // the second sentence is the doubtful one
      return new Response(JSON.stringify({ answers: Object.fromEntries(items.map((it, i) => [it.key, { noul: i === 1 ? 0.08 : 0.9, confidence: 0.9 }])), usage: { total_input_tokens: 900 } }));
    });
    const g = await gradeLesson(scene, { text: "Ohm's law. 12 V across 4 ohms." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(g.grades).toHaveLength(items.length);
    expect(g.grades[1]!.supported).toBeCloseTo(0.08);
    const doubted = doubtedUnits(g.grades, GRADE_AT);
    expect([...doubted.keys()]).toEqual(['step:s1']);
    expect(doubted.get('step:s1')!.item.text).toBe('The resistor is 4 ohms!');
    const checks = gradeChecks(g.grades, GRADE_AT);
    expect(checks.filter((c) => !c.pass)).toHaveLength(1);
    expect(checks.every((c) => typeof c.confidence === 'number' && c.method === 'faithfulness')).toBe(true);
    expect(statusOf(checks)).toBe('failed');
    expect(statusOf(checks.filter((c) => c.pass))).toBe('faithful');
  });
  it('needs a page', async () => {
    await expect(gradeLesson(scene, {})).rejects.toThrow(/no page/);
  });
});

describe('a calculated value against the answer the page prints', () => {
  const agrees = (answer: number, got: number) => Math.abs(got - answer) / Math.abs(answer) <= answerTolerance(answer) + 1e-9;

  it('agrees when the page only rounded: 1.2 for 1.1547, 1.4 W for 1.44 W', () => {
    expect(agrees(1.2, 1.1547)).toBe(true);
    expect(agrees(1.4, 1.44)).toBe(true);
    expect(agrees(12, 12.4)).toBe(true);
    expect(agrees(4e-7, 4.1e-7)).toBe(true);
    expect(agrees(0.08, 0.0756)).toBe(true);
  });

  it('still fails a wrong value', () => {
    expect(agrees(-248, 0)).toBe(false);
    expect(agrees(1.2, 1.3)).toBe(false);
    expect(agrees(248, 255)).toBe(false);
    expect(agrees(5, 5.4)).toBe(false);
    expect(agrees(0.44, 0.46)).toBe(false);
    expect(agrees(0.44, 0.4289)).toBe(false);
    expect(agrees(0.1, 0.14)).toBe(false);
    expect(agrees(2, 2.4)).toBe(false);
  });

  it('is 2 % at least, and at most 5 % for a whole number and 10 % for an answer with decimals', () => {
    for (const a of [1, 5, 1.2, 0.44, 248, 6500, 4e-7, 1e9, -3.25, 0.08, 0.1]) { expect(answerTolerance(a)).toBeGreaterThanOrEqual(0.02); expect(answerTolerance(a)).toBeLessThanOrEqual(0.1); }
    for (const a of [1, 2, 5, 12, 248, 6500, 1e9]) expect(answerTolerance(a)).toBeLessThanOrEqual(0.05);
    expect(answerTolerance(248)).toBe(0.02);
    expect(answerTolerance(0)).toBe(0.02);
  });
});

describe('a worked example mapped onto the lesson', () => {
  const lesson = (derived: any[]): any => ({
    page: { w: 1000, h: 1400 }, anchors: {}, elements: [], steps: [], audio: { lines: [], speakers: {}, sfx: [] },
    vars: [{ id: 'a', init: 6, min: 1, max: 10, unit: 'units', role: 'param' }], derived,
  });
  const ex: any = { text: 'A page.', values: [], worked: [{ question: 'find the side', inputs: [], answer: 6, unit: null }], claims: [], equations: [] };
  const settle = (sc: any, mapping: any[]) => settleVerdict({ checks: [], mapping, summary: 'ok' }, ex, sc, (x: any) => ({ scene: x, issues: [] }) as any).v;

  it('is compared with the value the lesson calculates', () => {
    const right = settle(lesson([{ id: 'c2', expr: '2*a^2' }]), [{ worked: 0, assign: { a: 6 }, derived: 'c2', answer: 72 }]);
    expect(right.status).toBe('verified-page');
    const wrong = settle(lesson([{ id: 'c2', expr: '3*a^2' }]), [{ worked: 0, assign: { a: 6 }, derived: 'c2', answer: 72 }]);
    expect(wrong.status).toBe('failed');
  });

  it('is a note, not a failure, when the verifier maps it onto a slider or a name the lesson does not have', () => {
    for (const name of ['a', 'side']) {
      const v = settle(lesson([{ id: 'c2', expr: '2*a^2' }]), [{ worked: 0, assign: {}, derived: name, answer: 6 }]);
      expect(v.status, name).toBe('faithful'); // nothing was compared, so the seal is not the stronger "verified-page"
      expect(v.checks.find((c) => c.name === 'worked example 1')).toMatchObject({ pass: true, method: 'faithfulness' });
    }
  });
});

describe("a stored verdict judged again by today's rules", () => {
  const lesson = (vars: any[], derived: any[]): any => ({ page: { w: 1000, h: 1294 }, anchors: {}, elements: [], steps: [], audio: { lines: [], speakers: {}, sfx: [] }, vars, derived });
  const v = (checks: any[]): any => ({ status: 'failed', checks, repaired: false, summary: 'as stored' });
  const ok = { name: 'faithfulness', method: 'faithfulness', pass: true, detail: 'the labels, dialogue and narration all come from the page' };
  const plain = lesson([], []);

  it('passes a check whose expected and got are the same', () => {
    const r = refreshVerdict(v([{ name: 'faithfulness-s1', method: 'faithfulness', expected: true, got: true, pass: false, detail: 'Each garland has 10 flowers matches text.' }, ok]), plain)!;
    expect(r.status).toBe('faithful');
    expect(r.checks[0]).toMatchObject({ pass: true });
    expect(r.summary).toBe('as stored');
  });

  it('turns a worked example that was mapped onto a slider into a note', () => {
    const r = refreshVerdict(v([{ name: 'worked example 1', method: 'page-answer', expected: '6', got: 'not computed', pass: false, detail: 'the lesson does not calculate "a", so there is nothing to compare' }, ok]), plain)!;
    expect(r.status).toBe('faithful');
    expect(r.checks[0]).toMatchObject({ pass: true, method: 'faithfulness', detail: 'the lesson does not calculate "a", so this answer was not compared' });
  });

  it("calculates a worked answer again with today's player and today's rounding", () => {
    // the old player replaced the lesson's "dt" by its own zero: 5 / 0 was shown as 0 A
    const current = lesson([{ id: 't', init: 0, min: 0, max: 3, role: 'time' }, { id: 'dQ', init: 5, min: 1, max: 10, role: 'param' }, { id: 'dt', init: 1, min: 0.5, max: 5, role: 'param' }], [{ id: 'I', expr: 'dQ / dt' }]);
    const r = refreshVerdict(v([{ name: 'worked example 1: I', method: 'page-answer', expected: '5 A', got: '0 A', pass: false, detail: 'calculated with the lesson\'s formula and the page\'s numbers {"dQ":5,"dt":1}. Difference: 100.0%' }, ok]), current)!;
    expect(r.status).toBe('verified-page');
    expect(r.checks[0]).toMatchObject({ pass: true, got: '5 A' });
    // the page prints 0.08 for 0.0756
    const lift = lesson([{ id: 'A', init: 500, min: 1, max: 1000, role: 'param' }], [{ id: 'frac', expr: '0.0756 * A / 500' }]);
    expect(refreshVerdict(v([{ name: 'worked example 2: frac', method: 'page-answer', expected: '0.08', got: '0.0756', pass: false, detail: 'calculated with the lesson\'s formula and the page\'s numbers {"A":500}. Difference: 5.5%' }]), lift)!.status).toBe('verified-page');
  });

  it('leaves a real failure as it is', () => {
    const wrong = lesson([{ id: 'm2', init: 352, min: 1, max: 400, role: 'param' }], [{ id: 'diff', expr: '0.4289 * m2 / 352' }]);
    expect(refreshVerdict(v([{ name: 'worked example 1: diff', method: 'page-answer', expected: '0.44 %', got: '0.4289 %', pass: false, detail: 'calculated with the lesson\'s formula and the page\'s numbers {"m2":352}. Difference: 2.5%' }]), wrong)).toBeNull();
    expect(refreshVerdict(v([{ name: 'Saturday book count', method: 'independent', expected: 7, got: 8, pass: false, detail: 'the scene uses 8' }]), plain)).toBeNull();
    expect(refreshVerdict(v([{ name: 'faithfulness', method: 'faithfulness', pass: false, detail: 'not on the page: Found: Dog & Cat' }]), plain)).toBeNull();
    // one healed, one real: the lesson is still failed, but the healed check is recorded
    const mixed = refreshVerdict(v([{ name: 'a', method: 'faithfulness', expected: 'True', got: 'True', pass: false, detail: '' }, { name: 'b', method: 'independent', expected: 7, got: 8, pass: false, detail: '' }]), plain)!;
    expect(mixed.status).toBe('failed');
    expect(mixed.checks.map((c) => c.pass)).toEqual([true, false]);
  });

  it('changes nothing in a verdict that has no failed check', () => {
    expect(refreshVerdict({ status: 'faithful', checks: [ok], repaired: false, summary: '' } as any, plain)).toBeNull();
  });
});

describe("the verifier's own checks", () => {
  it('are not failures when what was expected is what was got', () => {
    expect(sameAnswer('True', 'True')).toBe(true);
    expect(sameAnswer(' 5 units', '5 Units ')).toBe(true);
    expect(sameAnswer('5 units', '6 units')).toBe(false);
    expect(sameAnswer(undefined, undefined)).toBe(false);
    expect(sameAnswer('', '')).toBe(false);
  });

  it('settle as passed in the verdict, and a real difference still fails', () => {
    const sc: any = { vars: [], derived: [], elements: [], steps: [{ id: 's1', narration: '' }], audio: { lines: [], speakers: {}, sfx: [] } };
    const ex: any = { text: 'A page.', values: [], worked: [], claims: [], equations: [] };
    const settle = (checks: any[]) => settleVerdict({ checks, summary: 'ok' }, ex, sc, (x: any) => ({ scene: x, issues: [] }) as any).v;
    const slip = settle([{ name: 'Faithfulness of the narration', method: 'faithfulness', expected: 'True', got: 'True', pass: false, detail: 'The steps accurately reflect the text.' }]);
    expect(slip.status).toBe('faithful');
    const real = settle([{ name: 'angle', method: 'independent', expected: '33.2', got: '33.6', pass: false, detail: 'the step says 33.6' }]);
    expect(real.status).toBe('failed');
  });
});
