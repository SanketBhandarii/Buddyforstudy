import { describe, it, expect } from 'vitest';
import {
  parseColour, formatColour, colourNumber, contrastRatio, relativeLuminance, readableOn, over, colourDistance, simulate, seenDistance,
  feColorMatrixValues, CVD_MATRICES, CVD_TYPES, SAFE_PALETTE, createColourMapper, leastSeenDistance, daltonize, daltonizeMatrix, daltonizeValues, type Rgb,
} from './colour.js';

const c = (s: string) => parseColour(s)!;

describe('reading and writing colours', () => {
  it('reads the forms a scene may use', () => {
    expect(parseColour('#f00')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColour('#FF4D4D')).toEqual({ r: 255, g: 77, b: 77, a: 1 });
    expect(parseColour('#ffbe0b33')!.a).toBeCloseTo(0.2, 2);
    expect(parseColour('rgba(45, 45, 45, 0.62)')).toEqual({ r: 45, g: 45, b: 45, a: 0.62 });
    expect(parseColour('rgb(100% 0% 0% / 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 0.5 });
    expect(parseColour('hsl(120, 100%, 25%)')).toEqual({ r: 0, g: 128, b: 0, a: 1 });
    expect(parseColour('Tomato')).toEqual({ r: 255, g: 99, b: 71, a: 1 });
    expect(parseColour(0x2d5da1)).toEqual({ r: 45, g: 93, b: 161, a: 1 });
  });
  it('gives null for what is not one colour', () => {
    for (const s of ['none', 'transparent', '', 'linear-gradient(red, blue)', '#12', 'rgb(1,2)']) expect(parseColour(s)).toBeNull();
    expect(parseColour(undefined)).toBeNull();
  });
  it('writes hex, with alpha only when it is needed', () => {
    expect(formatColour(c('#2d5da1'))).toBe('#2d5da1');
    expect(formatColour(c('rgba(255, 0, 0, 0.5)'))).toBe('#ff000080');
    expect(colourNumber(c('#ff4d4d'))).toBe(0xff4d4d);
  });
});

describe('contrast', () => {
  it('matches the WCAG numbers', () => {
    expect(contrastRatio(c('#000'), c('#fff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(c('#777'), c('#fff'))).toBeCloseTo(4.48, 2);
    expect(relativeLuminance(c('#fff'))).toBeCloseTo(1, 5);
  });
  it('draws a transparent colour over the background first', () => {
    expect(over(c('rgba(0,0,0,0.5)'), c('#fff'))).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
    expect(contrastRatio(c('rgba(45,45,45,0.62)'), c('#fdfbf7'))).toBeLessThan(4.5);   // the old muted text: too faint
    expect(contrastRatio(c('rgba(45,45,45,0.74)'), c('#fdfbf7'))).toBeGreaterThan(4.5);
  });
  it('picks the text colour that reads best on a fill', () => {
    expect(formatColour(readableOn(c('#fff9c4')))).toBe('#1a1a1a');
    expect(formatColour(readableOn(c('#2d5da1')))).toBe('#ffffff');
  });
});

describe('colour-vision simulation', () => {
  it('leaves greys alone and keeps alpha', () => {
    for (const t of CVD_TYPES) {
      for (const g of ['#000000', '#808080', '#ffffff', '#2d2d2d']) expect(colourDistance(simulate(c(g), t), c(g))).toBeLessThan(0.004);
      expect(simulate(c('#ff000080'), t).a).toBeCloseTo(0.5, 2);
      const m = CVD_MATRICES[t];
      for (let row = 0; row < 3; row++) expect(m[row * 3]! + m[row * 3 + 1]! + m[row * 3 + 2]!).toBeCloseTo(1, 4);
    }
    expect(simulate(c('#ff0000'), 'default')).toEqual(c('#ff0000'));
  });
  it('shows the classic confusions', () => {
    const red = c('#e63946'), green = c('#3a9d3a'), blue = c('#2a6cdf'), purple = c('#7b3fd0');
    // red against green: clear to most people, close together without red or green cones
    expect(colourDistance(red, green)).toBeGreaterThan(0.25);
    expect(seenDistance(red, green, 'deuteranopia')).toBeLessThan(colourDistance(red, green) * 0.55);
    expect(seenDistance(red, green, 'protanopia')).toBeLessThan(colourDistance(red, green) * 0.55);
    // blue against purple differ mostly by red, which a protanope does not see
    expect(seenDistance(blue, purple, 'protanopia')).toBeLessThan(colourDistance(blue, purple) * 0.6);
    // without colour only lightness is left
    const grey = simulate(red, 'achromatopsia');
    expect(Math.max(grey.r, grey.g, grey.b) - Math.min(grey.r, grey.g, grey.b)).toBeLessThanOrEqual(1);
  });
  it('gives the values of an SVG colour matrix', () => {
    const v = feColorMatrixValues('deuteranopia').split(' ').map(Number);
    expect(v).toHaveLength(20);
    expect(v.slice(0, 3)).toEqual([0.367322, 0.860646, -0.227968]);
    expect(v.slice(15)).toEqual([0, 0, 0, 1, 0]);
  });
});

describe('the safe palette', () => {
  it('is told apart with every kind of colour vision', () => {
    const hexes = SAFE_PALETTE.map((p) => p.hex);
    for (const t of ['protanopia', 'deuteranopia', 'tritanopia'] as const) expect(leastSeenDistance(hexes, t), t).toBeGreaterThan(0.07);
  });
});

describe('moving a scene to colours the reader can tell apart', () => {
  // colours of real lessons, and pairs that are well known to be confused
  const scenes: Record<string, string[]> = {
    ohm: ['#0284c7', '#e11d48', '#ffffff', '#f59e0b', '#0f172a'],
    triangles: ['#2a6cdf', '#e63946', '#ffb703', '#1d3557', '#ffffff'],
    series: ['#00f5d4', '#ffffff', '#7b2cbf', '#ff007f', '#1a1a1a', '#ffbe0b', '#ffbe0b33'],
    bus: ['#e63946', '#f4a261', '#ffffff', '#2b5c8f', '#457b9d'],
    redGreen: ['#ff0000', '#00a000', '#2d2d2d'],
    greenBrown: ['#3a7d44', '#8d5a2b'],
    bluePurple: ['#0000ff', '#800080'],
    pinkGrey: ['#ff69b4', '#808080', '#40e0d0'],
    trafficLights: ['#e63946', '#ffd166', '#2a9d8f', '#457b9d'],
    six: ['#e63946', '#f4a261', '#ffd166', '#2a9d8f', '#457b9d', '#7b2cbf'],
  };
  const chromatic = (list: string[]) => list.filter((s) => { const x = c(s); return Math.max(x.r, x.g, x.b) - Math.min(x.r, x.g, x.b) > 24; });

  for (const type of CVD_TYPES) {
    it(`keeps every scene's colours apart for ${type}`, () => {
      for (const [name, colours] of Object.entries(scenes)) {
        const mapper = createColourMapper(type, colours);
        const out = [...new Set(colours.map((x) => formatColour({ ...c(mapper.map(x)), a: 1 })))];
        expect(leastSeenDistance(out, type), `${name}: ${out.join(' ')}`).toBeGreaterThanOrEqual(0.085);
      }
    });
  }
  it('is better than the original colours where those are confused', () => {
    const before = leastSeenDistance(scenes.redGreen!, 'deuteranopia');
    const m = createColourMapper('deuteranopia', scenes.redGreen!);
    expect(leastSeenDistance(scenes.redGreen!.map((x) => m.map(x)), 'deuteranopia')).toBeGreaterThan(before + 0.03);
  });
  it('never changes black, grey or white, and keeps transparency', () => {
    for (const type of CVD_TYPES) {
      const m = createColourMapper(type, scenes.series!);
      for (const g of ['#ffffff', '#1a1a1a', '#808080', 'rgba(0,0,0,0.5)']) { expect(m.map(g)).toBe(g); expect(m.group(g)).toBe(-1); }
      expect(c(m.map('#ffbe0b33')).a).toBeCloseTo(0.2, 2);
      // the wash and the solid colour are one colour of the scene
      expect(m.group('#ffbe0b33')).toBe(m.group('#ffbe0b'));
      expect(m.map('#ffbe0b33').slice(0, 7)).toBe(m.map('#ffbe0b'));
    }
  });
  it('leaves what it cannot read as it is', () => {
    const m = createColourMapper('protanopia', []);
    for (const s of ['none', 'transparent', 'url(#x)']) { expect(m.map(s)).toBe(s); expect(m.group(s)).toBe(-1); }
  });
  it('changes nothing for default colour vision, but still counts the colours', () => {
    const m = createColourMapper('default', scenes.triangles!);
    for (const s of scenes.triangles!) expect(m.map(s)).toBe(s);
    expect(m.groups()).toBe(chromatic(scenes.triangles!).length);
    expect(m.group('#2a6cdf')).toBe(0);
    expect(m.group('#e63946')).toBe(1);
    expect(m.group('#ffb703')).toBe(2);
  });
  it('gives the same answer whatever is asked first', () => {
    const a = createColourMapper('deuteranopia', scenes.six!), b = createColourMapper('deuteranopia', scenes.six!);
    const forward = scenes.six!.map((x) => a.map(x)), backward = [...scenes.six!].reverse().map((x) => b.map(x)).reverse();
    expect(forward).toEqual(backward);
  });
  it('keeps pale colours pale and dark colours dark', () => {
    const lum = (x: Rgb) => relativeLuminance(x);
    for (const type of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
      const m = createColourMapper(type, ['#ffe1e1', '#7a1020', '#dbe7f7']);
      expect(lum(c(m.map('#ffe1e1')))).toBeGreaterThan(0.6);
      expect(lum(c(m.map('#7a1020')))).toBeLessThan(0.15);
      expect(lum(c(m.map('#dbe7f7')))).toBeGreaterThan(0.6);
    }
  });
  it('keeps warm colours warm and cool colours cool', () => {
    const m = createColourMapper('deuteranopia', ['#e63946', '#2a6cdf']);
    const warm = c(m.map('#e63946')), cool = c(m.map('#2a6cdf'));
    expect(warm.r).toBeGreaterThan(warm.b);
    expect(cool.b).toBeGreaterThan(cool.r);
  });
});

// The app's own colours (apps/web/src/index.css): for each colour vision, the inks that mark states must stay apart as
// that reader sees them. Read from the stylesheet itself, so a change there that breaks this fails here.
// @ts-ignore the tests run in Node; this package is typed for the browser and has no Node types
import { readFileSync } from 'node:fs';
// @ts-ignore as above
import { fileURLToPath } from 'node:url';
describe('the app colour sets in index.css', () => {
  const css = readFileSync(fileURLToPath(new (globalThis as any).URL('../../../apps/web/src/index.css', (import.meta as any).url)), 'utf8') as string;
  const block = (selector: string) => { const i = css.indexOf(`${selector} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  const tokens = (text: string) => Object.fromEntries([...text.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1]!, m[2]!]));
  const base = tokens(block(':root'));
  const STATES = ['pencil', 'marker', 'pen', 'warn', 'white'] as const;
  for (const type of ['default', ...CVD_TYPES] as const) {
    it(`keeps marker, pen, warning and pencil apart for ${type}`, () => {
      const set = { ...base, ...(type === 'default' ? {} : tokens(block(`:root[data-cvd="${type}"]`))) };
      let least = 1;
      for (let i = 0; i < STATES.length; i++) for (let j = i + 1; j < STATES.length; j++) least = Math.min(least, seenDistance(c(set[STATES[i]!]!), c(set[STATES[j]!]!), type));
      expect(least).toBeGreaterThan(type === 'achromatopsia' ? 0.09 : 0.15);
      // the post-it (an "on" state) stands out from white paper
      expect(seenDistance(c(set.postit!), c('#ffffff'), type)).toBeGreaterThan(type === 'default' ? 0.06 : 0.1);
      // the pen is used for text: it stays readable on white
      expect(contrastRatio(c(set.pen!), c('#ffffff'))).toBeGreaterThan(4.5);
    });
  }
  it('the default set is the brand set, so a reader who changes nothing sees nothing new', () => {
    expect(base).toMatchObject({ paper: '#FFFFEB', pencil: '#1A1A1A', marker: '#FF6C4C', pen: '#0041CA', postit: '#F0D7FF' });
  });
});

describe('recolouring pictures', () => {
  it('leaves greys alone and does nothing for typical vision or no colour', () => {
    for (const t of ['protanopia', 'deuteranopia', 'tritanopia'] as const) for (const g of ['#000000', '#808080', '#ffffff']) expect(formatColour(daltonize(c(g), t))).toBe(g);
    expect(daltonizeMatrix('default')).toBeNull();
    expect(daltonizeMatrix('achromatopsia')).toBeNull();
  });
  it('pulls apart the colours each reader confuses', () => {
    const pairs = { protanopia: ['#e63946', '#2a9d8f'], deuteranopia: ['#d62728', '#2ca02c'], tritanopia: ['#1f77b4', '#2ca02c'] } as const;
    for (const [t, [a, b]] of Object.entries(pairs) as [keyof typeof pairs, readonly [string, string]][]) {
      const before = seenDistance(c(a), c(b), t), after = seenDistance(daltonize(c(a), t), daltonize(c(b), t), t);
      expect(after).toBeGreaterThan(before);
    }
  });
  it('gives the 20 values a colour-matrix filter takes', () => {
    expect(daltonizeValues('deuteranopia')).toHaveLength(20);
    expect(daltonizeValues('deuteranopia')!.slice(15)).toEqual([0, 0, 0, 1, 0]);
  });
});
