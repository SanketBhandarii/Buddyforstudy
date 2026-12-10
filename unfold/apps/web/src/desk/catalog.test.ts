import { describe, it, expect } from 'vitest';
import { DESK, deskFor, deskForFigure, deskMatch, deskMeta, deskSearch, deskUrl, loadDeskBuild, plainWords } from './catalog';

describe('the desk models', () => {
  it('there are at least ten, each with its own id', () => {
    expect(DESK.length).toBeGreaterThanOrEqual(10);
    expect(new Set(DESK.map((m) => m.id)).size).toBe(DESK.length);
  });

  it.each(DESK.map((m) => [m.id, m] as const))('%s says what it is in a way the page can show', (_id, m) => {
    expect(m.id).toMatch(/^[a-z0-9-]{2,40}$/);
    expect(m.title.length).toBeGreaterThan(3);
    expect(m.title.length).toBeLessThanOrEqual(40);
    expect(m.blurb.length).toBeGreaterThan(20);
    expect(m.blurb.length).toBeLessThanOrEqual(220);
    expect(m.size).toBeGreaterThanOrEqual(0.25);
    expect(m.size).toBeLessThanOrEqual(0.6);
    expect(m.loopSeconds).toBeGreaterThan(1);
    expect(m.loopSeconds).toBeLessThanOrEqual(40);
    expect(m.steps.length).toBeGreaterThanOrEqual(4);
    expect(m.steps.length).toBeLessThanOrEqual(6);
    expect(new Set(m.steps.map((s) => s.id)).size).toBe(m.steps.length);
    for (const s of m.steps) {
      expect(s.title.length, s.id).toBeGreaterThan(1);
      expect(s.title.length, s.id).toBeLessThanOrEqual(32);
      expect(s.say.length, s.id).toBeGreaterThan(20);
      expect(s.say.length, s.id).toBeLessThanOrEqual(200); // it must fit the card on a phone and be read in a breath
    }
    if (m.posterStep !== undefined) expect(m.posterStep).toBeLessThan(m.steps.length);
    for (const c of m.controls ?? []) {
      expect(c.min).toBeLessThan(c.max);
      expect(c.init).toBeGreaterThanOrEqual(c.min);
      expect(c.init).toBeLessThanOrEqual(c.max);
      expect(c.step).toBeGreaterThan(0);
    }
    expect((m.controls ?? []).length).toBeLessThanOrEqual(2);
    if (m.source?.url) expect(m.source.url).toMatch(/^\/(diagrams|books|search)\b/);
    // every model lives in a figure's page of the diagrams, and says which words name its idea
    expect(m.source?.figureId, 'a library figure').toMatch(/^[a-z0-9-]+-\d{2}-\d{3}-f\d+$/);
    expect(m.source?.url).toBe(`/diagrams/${m.source?.figureId}`);
    expect((m.match ?? []).length, 'match words').toBeGreaterThanOrEqual(3);
    for (const w of m.match ?? []) { expect(w, w).toBe(w.toLowerCase()); expect(plainWords(w).trim().length, w).toBeGreaterThanOrEqual(4); }
  });

  it('a library figure finds its model, and so does another figure of the same page', () => {
    const withFigure = DESK.find((m) => m.source?.figureId);
    if (!withFigure) return;
    const fid = withFigure.source!.figureId!;
    expect(deskFor(fid)?.id).toBe(withFigure.id);
    expect(deskFor('no-such-figure', fid.replace(/-f\d+$/, ''))?.id).toBe(withFigure.id);
    expect(deskFor('aaaa1-01-001-f1', 'aaaa1-01-001')).toBeUndefined();
    expect(deskFor(undefined)).toBeUndefined();
  });

  it('knows a model by its id and has nothing for an unknown one', async () => {
    expect(deskMeta('seasons')?.title).toBe('Why we have seasons');
    expect(deskMeta('nope')).toBeUndefined();
    expect(await loadDeskBuild('nope')).toBeUndefined();
  });

  it('no two models claim the same figure or the same match words', () => {
    const figs = DESK.map((m) => m.source?.figureId);
    expect(new Set(figs).size).toBe(figs.length);
    const seen = new Map<string, string>();
    for (const m of DESK) for (const w of m.match ?? []) { const k = plainWords(w); expect(seen.get(k) ?? m.id, `"${w}"`).toBe(m.id); seen.set(k, m.id); }
  });

  it('every model is found by its own title and by each of its match words', () => {
    for (const m of DESK) {
      expect(deskSearch(m.title)[0]?.id, m.title).toBe(m.id);
      for (const w of m.match ?? []) expect(deskMatch(`Figure 3.2 ${w} (schematic)`)?.id, w).toBe(m.id);
    }
  });
});

describe('a diagram, a search or a scan about the same idea', () => {
  it('finds the model by the words of a caption, however they are written', () => {
    expect(deskMatch("Fig. 12.3 Verification of Ohm’s law")?.id).toBe('circuit');
    expect(deskMatch('An ammeter and a VOLTMETER in a circuit')?.id).toBe('circuit');
    expect(deskMatch('Phases of the Moon as seen from the Earth')?.id).toBe('moon-phases');
    expect(deskMatch('जल चक्र का आरेख')?.id).toBe('water-cycle');
    expect(deskMatch('Magnetic field lines around a bar magnet')?.id).toBe('magnet');
    expect(deskMatch(undefined, 'Double circulation in human beings')?.id).toBe('heart');
  });

  it('offers nothing for words that only look alike', () => {
    for (const t of ['A simple electric circuit with a bulb', 'Number of flowers that bloomed across seasons', 'Light travels in a straight line', 'The moon', 'Population of India, 2011', '', 'ohm']) expect(deskMatch(t), t).toBeUndefined();
  });

  it('a search finds a model by part of its name, and a longer match first', () => {
    expect(deskSearch('seasons')[0]?.id).toBe('seasons');
    expect(deskSearch('why do we have phases of the moon')[0]?.id).toBe('moon-phases');
    expect(deskSearch('ohm law circuit diagram')[0]?.id).toBe('circuit');
    expect(deskSearch('dna')[0]?.id).toBe('dna');
    expect(deskSearch('ab')).toEqual([]);
    expect(deskSearch('photosynthesis in the desert')).toEqual([]);
  });

  it('a figure gets its own model, the model of its page, or one about the same idea', () => {
    expect(deskForFigure({ id: 'jesc1-11-005-f2', pageId: 'jesc1-11-005' })).toMatchObject({ meta: { id: 'circuit' }, own: true });
    expect(deskForFigure({ id: 'jesc1-11-005-f1', pageId: 'jesc1-11-005' })).toMatchObject({ meta: { id: 'circuit' }, own: false });
    expect(deskForFigure({ id: 'zzzz1-01-001-f1', pageId: 'zzzz1-01-001', title: 'Circuit diagram for Ohm\'s law', concepts: ['resistance'] })).toMatchObject({ meta: { id: 'circuit' }, own: false });
    expect(deskForFigure({ id: 'zzzz1-01-001-f1', pageId: 'zzzz1-01-001', title: 'A bar chart of rainfall' })).toBeUndefined();
    expect(deskUrl(deskMeta('circuit')!)).toBe('/diagrams/jesc1-11-005-f2?3d=1');
  });
});
