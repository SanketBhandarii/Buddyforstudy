import { describe, it, expect } from 'vitest';
import { readerInstruction } from './live.js';
import { DEFAULT_A11Y } from '@living-book/scene';

describe('the tutor adapts to the reader', () => {
  it('adds nothing for a reader with the default settings, or none at all', () => {
    expect(readerInstruction(DEFAULT_A11Y)).toBe('');
    expect(readerInstruction(undefined)).toBe('');
    expect(readerInstruction({ colourVision: 'not a type', patterns: 'yes' })).toBe('');
  });
  it('never names a part by its colour alone when colour vision is not the default', () => {
    const s = readerInstruction({ ...DEFAULT_A11Y, colourVision: 'deuteranopia' });
    expect(s).toMatch(/Never name a part only by its colour/);
    expect(s).toMatch(/red and green/);
  });
  it('describes pictures, slows down and simplifies when asked', () => {
    const s = readerInstruction({ ...DEFAULT_A11Y, describeVisuals: true, tutorPace: 'slow', simpleLanguage: true, motion: 'reduced', typeToAsk: true });
    expect(s).toMatch(/Describe in words what is drawn/);
    expect(s).toMatch(/at most twelve words/);
    expect(s).toMatch(/simple, everyday words/);
    expect(s).toMatch(/nothing moves on its own/);
    expect(s).toMatch(/THE READER TYPED/);
  });
});

describe('the tutor beside a desk model', () => {
  it('is told the model, its lesson and its sliders, and to act only through the tools', async () => {
    const { deskInstruction } = await import('./live.js');
    const text = deskInstruction({ id: 'circuit', title: 'A circuit and Ohm\'s law', blurb: 'Cells push electrons round a loop.', subject: 'Physics', level: 'Class 10',
      steps: [{ title: 'A closed loop', say: 'Electrons go round the loop.' }, { title: 'Add cells', say: 'More cells, more volts.' }], controls: [{ id: 'cells', label: 'Cells', min: 1, max: 4, step: 1 }] });
    expect(text).toContain('A circuit and Ohm\'s law');
    expect(text).toContain('1. A closed loop: Electrons go round the loop.');
    expect(text).toContain('cells ("Cells", no unit, 1..4)');
    for (const tool of ['get_model_state', 'go_to_step']) expect(text).toContain(tool);
    expect(text).toContain('LESSON STEP n OF N');
    expect(text).toMatch(/undergraduate engineering/);
  });
});
