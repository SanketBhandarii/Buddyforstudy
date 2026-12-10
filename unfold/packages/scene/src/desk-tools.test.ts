import { describe, it, expect } from 'vitest';
import { DESK_TOOL_DECLARATIONS, runDeskTool, type DeskHands } from './desk-tools.js';

function hands() {
  const s = { step: 0, values: { cells: 2 } as Record<string, number>, moving: true, speed: 1, size: 1, turned: 0 };
  const h: DeskHands = {
    title: 'A circuit and Ohm\'s law',
    steps: [{ title: 'A closed loop', say: 'Electrons go round.' }, { title: 'Which way?', say: 'Current flows from plus to minus.' }, { title: 'Add cells', say: 'More cells, more volts.' }],
    controls: [{ id: 'cells', label: 'Cells', min: 1, max: 4, step: 1 }],
    step: () => s.step, values: () => s.values, moving: () => s.moving, speed: () => s.speed, size: () => s.size, onSurface: () => false,
    setStep: (i) => { s.step = i; }, setValue: (id, v) => { s.values[id] = v; }, setMoving: (m) => { s.moving = m; }, setSpeed: (v) => { s.speed = v; }, turn: (d) => { s.turned += d; }, setSize: (v) => { s.size = v; },
  };
  return { h, s };
}

describe('the tutor\'s tools for a desk model', () => {
  it('every declared tool can be run', () => {
    const { h } = hands();
    for (const d of DESK_TOOL_DECLARATIONS) expect(typeof runDeskTool(h, d.name, { step: '1', slider: 'cells', value: 2, moving: true, speed: 1, degrees: 10, size: 1 }).ok, d.name).toBe('boolean');
  });

  it('reads the state the reader sees', () => {
    const r = runDeskTool(hands().h, 'get_model_state') as any;
    expect(r).toMatchObject({ ok: true, step: { number: 1, of: 3, title: 'A closed loop' }, moving: true, speed: 1, size: 1 });
    expect(r.sliders[0]).toMatchObject({ id: 'cells', value: 2, min: 1, max: 4 });
  });

  it('goes to a step by number or by title, and says so when there is none', () => {
    const { h, s } = hands();
    expect(runDeskTool(h, 'go_to_step', { step: 3 })).toMatchObject({ ok: true, step: { number: 3, title: 'Add cells' } });
    expect(s.step).toBe(2);
    expect(runDeskTool(h, 'go_to_step', { step: 'which way?' })).toMatchObject({ ok: true, step: { number: 2 } });
    expect(runDeskTool(h, 'go_to_step', { step: 'which' })).toMatchObject({ ok: true, step: { number: 2 } });
    expect(runDeskTool(h, 'go_to_step', { step: 9 })).toMatchObject({ ok: false });
    expect(s.step).toBe(1);
  });

  it('moves a slider inside its range and reports the value that was set', () => {
    const { h, s } = hands();
    expect(runDeskTool(h, 'set_value', { slider: 'Cells', value: 4 })).toMatchObject({ ok: true, value: 4 });
    expect(runDeskTool(h, 'set_value', { slider: 'cells', value: 9 })).toMatchObject({ ok: true, value: 4 });
    expect(runDeskTool(h, 'set_value', { slider: 'cells', value: 2.6 })).toMatchObject({ ok: true, value: 3 });
    expect(s.values.cells).toBe(3);
    expect(runDeskTool(h, 'set_value', { slider: 'voltage', value: 2 })).toMatchObject({ ok: false });
    expect(runDeskTool(h, 'set_value', { slider: 'cells', value: 'many' })).toMatchObject({ ok: false });
  });

  it('stops, slows, turns and sizes the model within limits', () => {
    const { h, s } = hands();
    expect(runDeskTool(h, 'set_motion', { moving: false })).toMatchObject({ ok: true, moving: false });
    expect(s.moving).toBe(false);
    expect(runDeskTool(h, 'set_speed', { speed: 0.25 })).toMatchObject({ ok: true, speed: 0.25 });
    expect(s.moving).toBe(true); // asking for slow motion starts it again
    expect(runDeskTool(h, 'set_speed', { speed: 50 })).toMatchObject({ ok: true, speed: 3 });
    expect(runDeskTool(h, 'set_speed', { speed: 0 })).toMatchObject({ ok: false });
    expect(runDeskTool(h, 'turn_model', { degrees: 180 })).toMatchObject({ ok: true, turnedBy: 180 });
    expect(s.turned).toBe(180);
    expect(runDeskTool(h, 'set_size', { size: 3 })).toMatchObject({ ok: true, size: 3 });
    expect(runDeskTool(h, 'set_size', { size: 100 })).toMatchObject({ ok: true, size: 5 });
    expect(runDeskTool(h, 'fly_away', {})).toMatchObject({ ok: false });
  });
});
