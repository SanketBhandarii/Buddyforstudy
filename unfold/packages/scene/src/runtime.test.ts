import { describe, it, expect } from 'vitest';
import { SceneRuntime } from './runtime.js';
import { SceneSchema } from './schema.js';

const base = { v: 1, page: { w: 1000, h: 1294 }, lang: 'en', kind: 'simulation', anchors: {} };
const time = { id: 't', label: 'time', min: 0, max: 10, init: 0, role: 'time', unit: 's' };
const param = (id: string, init: number, unit = '') => ({ id, label: id, min: -1000, max: 1000, init, role: 'param', unit });
const run = (vars: unknown[], derived: unknown[], elements: unknown[] = []) => new SceneRuntime(SceneSchema.parse({ ...base, vars, derived, elements }));

describe('step navigation', () => {
  it('restores visibility, values and animation clock on replay and direct jumps', () => {
    const scene = SceneSchema.parse({ ...base, vars: [time, param('heat', 0)], elements: [
      { id: 'first', type: 'label', text: 'Hot body', x: 100, y: 100 },
      { id: 'second', type: 'label', text: 'Heat flow', x: 200, y: 100, hidden: true },
    ], steps: [
      { id: 'start', show: ['first'], play: true },
      { id: 'flow', show: ['second'], hide: ['first'], set: { heat: 10 } },
      { id: 'end', set: { heat: 20 }, play: false },
    ] });
    const runtime = new SceneRuntime(scene);
    runtime.goToStep(2); runtime.tick(4); runtime.goToStep(0);
    expect(runtime.frame().map((r) => r.el.id)).toEqual(['first']);
    expect(runtime.getVar('heat')).toBe(0); expect(runtime.clock).toBe(0);
    runtime.goToStep(2);
    expect(runtime.frame().map((r) => r.el.id)).toEqual(['second']);
    expect(runtime.getVar('heat')).toBe(20); expect(runtime.playing).toBe(false);
  });
});

describe('names in a formula', () => {
  it('W, H, t and dt are the page size, the time and zero when the scene does not declare them', () => {
    const rt = run([time], [{ id: 'mid', expr: 'W / 2' }, { id: 'low', expr: 'H - 94' }, { id: 'step', expr: 'dt' }]);
    expect(rt.values()).toMatchObject({ W: 1000, H: 1294, t: 0, dt: 0, mid: 500, low: 1200, step: 0 });
  });

  it("a variable the scene calls W, H or dt keeps the scene's value (the built-in used to replace it)", () => {
    // first law of thermodynamics: the lesson showed dU = 50 - 1000 = -950 J
    expect(run([param('Q', 50, 'J'), param('W', 20, 'J'), time], [{ id: 'dU', expr: 'Q - W' }]).values().dU).toBe(30);
    // free fall from a height H: the fall took 16 s instead of 2
    expect(run([param('g', 9.8), param('H', 20, 'm'), time], [{ id: 'tfall', expr: 'sqrt(2*H/g)' }]).values().tfall).toBeCloseTo(2.02, 2);
    // current: 5 nC in 1 ns was 5 / 0
    expect(run([time, param('dQ', 5, 'nC'), param('dt', 1, 'ns')], [{ id: 'I', expr: 'dQ / dt' }]).values().I).toBe(5);
  });

  it('a calculated value called W or H is that value everywhere, in geometry too', () => {
    const rt = run([time, param('F', 10, 'N'), param('s', 4, 'm')], [{ id: 'W', expr: 'F * s' }, { id: 'half', expr: 'W / 2' }],
      [{ id: 'bar', type: 'shape', shape: 'rect', x: 100, y: 200, w: 'W * 3', h: 20 }]);
    expect(rt.values()).toMatchObject({ W: 40, half: 20 });
    expect(rt.frame()[0]!.w).toBe(120);
  });

  it('the page numbers of a worked example can be given to such a variable', () => {
    const rt = run([time, param('dQ', 5), param('dt', 1)], [{ id: 'I', expr: 'dQ / dt' }]);
    expect(rt.evaluateWith({ dQ: 12, dt: 4 }).I).toBe(3);
    expect(rt.values().I).toBe(5); // and the lesson's own values are back afterwards
  });

  it('t is the time variable, whatever it is called, and follows it while the lesson plays', () => {
    const rt = run([{ ...time, id: 'clock' }], [{ id: 'x', expr: '10 * t' }]);
    rt.setPlaying(true);
    rt.tick(0.5);
    expect(rt.values()).toMatchObject({ t: 0.5, clock: 0.5, x: 5 });
  });
});
