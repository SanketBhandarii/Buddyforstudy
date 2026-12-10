// The list of desk models. Each model is two files in models/: `<id>.meta.ts` (what it is: small, loaded with the
// gallery) and `<id>.ts` (how it is built: loaded, with three.js, only when the model is opened).
import type { DeskMeta, DeskModel } from './types';
import type { Kit } from './kit';

const metas = import.meta.glob<{ meta: DeskMeta }>('./models/*.meta.ts', { eager: true });
const builds = import.meta.glob<{ build: (kit: Kit) => DeskModel }>(['./models/*.ts', '!./models/*.meta.ts']);

/** Engineering-relevant 3D models ordered first for the Unfold diagrams gallery. */
const ORDER = ['circuit', 'electric-motor', 'ac-generator', 'solenoid', 'magnet', 'em-wave', 'wave-types', 'hydraulic-lift', 'distillation', 'electrolysis', 'galvanic-cell',
  'pendulum', 'projectile', 'convex-lens', 'concave-mirror', 'prism', 'refraction-slab', 'satellite-orbit', 'atom', 'ionic-bond', 'molecule-shapes', 'diamond-graphite', 'salt-crystal', 'states-of-matter',
  'conic-sections', 'cone-volume', 'sphere-volume', 'pythagoras', 'cube-net',
  'seasons', 'solar-system', 'moon-phases', 'eclipses', 'day-night', 'water-cycle', 'volcano', 'earthquake', 'plant-cell', 'heart',
  'human-eye', 'human-ear', 'digestive-system', 'dna', 'mitosis', 'neuron', 'breathing', 'joints', 'stomata', 'flower-pollination',
  'earth-layers', 'plate-tectonics', 'tides', 'sea-breeze', 'globe-grid'];
const rank = (id: string) => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };

/** Engineering 3D desk models with department/subject display tags (filters out K-12 geography/biology clutter on the engineering gallery). */
const ENG_DESK_TAGS: Record<string, { subject: string; level: string }> = {
  circuit: { subject: 'Circuits & Ohm’s Law', level: 'EE / ECE' },
  'electric-motor': { subject: 'Electromechanics', level: 'EE' },
  'ac-generator': { subject: 'AC Machines', level: 'EE' },
  solenoid: { subject: 'Electromagnetics', level: 'EE / ECE' },
  magnet: { subject: 'Magnetostatics', level: 'EE / ECE' },
  'em-wave': { subject: 'EM Wave Propagation', level: 'ECE / EE' },
  'wave-types': { subject: 'Waves & Signals', level: 'ECE / ME' },
  'hydraulic-lift': { subject: 'Fluid Mechanics', level: 'ME / CE' },
  distillation: { subject: 'Separation Processes', level: 'ChE' },
  electrolysis: { subject: 'Electrochemistry', level: 'ChE / EE' },
  'galvanic-cell': { subject: 'Electrochemical Cells', level: 'ChE / EE' },
  pendulum: { subject: 'Dynamics & Oscillations', level: 'ME' },
  projectile: { subject: 'Kinematics', level: 'ME / CE' },
  'convex-lens': { subject: 'Photonics & Optics', level: 'ECE / Core' },
  'concave-mirror': { subject: 'Optics & Reflectors', level: 'ECE / Core' },
  prism: { subject: 'Optics & Dispersion', level: 'ECE / Core' },
  'refraction-slab': { subject: 'Wave Optics', level: 'ECE / Core' },
  'satellite-orbit': { subject: 'Orbital Mechanics', level: 'ME / ECE' },
  atom: { subject: 'Solid-State Physics', level: 'ECE / ChE' },
  'ionic-bond': { subject: 'Materials Chemistry', level: 'ChE' },
  'molecule-shapes': { subject: 'Molecular Structure', level: 'ChE' },
  'diamond-graphite': { subject: 'Materials Science', level: 'ME / ChE' },
  'salt-crystal': { subject: 'Crystallography', level: 'ME / ChE' },
  'states-of-matter': { subject: 'Thermodynamics', level: 'ME / ChE' },
  'conic-sections': { subject: 'Engineering Math', level: 'Core' },
  'cone-volume': { subject: 'Solid Geometry', level: 'ME / CE' },
  'sphere-volume': { subject: 'Solid Geometry', level: 'ME / CE' },
  pythagoras: { subject: 'Vector Geometry', level: 'CE / ME' },
  'cube-net': { subject: 'Spatial Projection', level: 'ME / CE' },
};

export const DESK: DeskMeta[] = Object.values(metas).map((m) => m.meta).sort((a, b) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title));
export const ENGINEERING_DESK: (DeskMeta & { topic: string })[] = DESK
  .filter((m) => m.id in ENG_DESK_TAGS)
  .map((m) => ({ ...m, topic: ENG_DESK_TAGS[m.id]!.subject, level: ENG_DESK_TAGS[m.id]!.level }));
export const deskMeta = (id: string): DeskMeta | undefined => DESK.find((m) => m.id === id);
export const loadDeskBuild = async (id: string) => (await builds[`./models/${id}.ts`]?.())?.build;

export { deskPoster, deskUsdz, deskUrl } from './links';
/** The same words, however they were written: lower case, no apostrophes ("Ohm's" is "ohms"), marks and signs as
 *  spaces, one space between words, and a space at each end so that only whole words are found. */
export function plainWords(text: string): string {
  return ` ${text.normalize('NFKC').toLowerCase().replace(/['\u2019\u02bc`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
}
const WORDS = DESK.map((m) => ({ m, phrases: (m.match ?? []).map(plainWords).filter((p) => p.trim().length >= 3) }));

/** The model that is about the same idea as these words (a diagram's title and caption, what a scanned page is about):
 *  the one whose match words appear, whole and in order. The longest match wins: "phases of the moon" beats "moon". */
export function deskMatch(...texts: (string | undefined | null)[]): DeskMeta | undefined {
  const hay = plainWords(texts.filter(Boolean).join(' . '));
  if (hay.length < 5) return undefined;
  let best: DeskMeta | undefined, score = 0;
  for (const { m, phrases } of WORDS) {
    let got = 0;
    for (const p of phrases) if (hay.includes(p)) got += p.length;
    if (got > score) { score = got; best = m; }
  }
  return best;
}

/** The models a search may be looking for: the search words hold a model's match words, or are themselves part of
 *  its title or match words ("seasons" finds "Why we have seasons"). Best first. */
export function deskSearch(query: string): DeskMeta[] {
  const q = plainWords(query);
  if (q.trim().length < 3) return [];
  const out: { m: DeskMeta; score: number }[] = [];
  for (const { m, phrases } of WORDS) {
    let score = 0;
    for (const p of phrases) if (q.includes(p)) score += p.length * 2;
    if ([plainWords(m.title), ...phrases].some((p) => p.includes(q))) score += q.length;
    if (score) out.push({ m, score });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.m);
}

/** A figure of the library and the model that goes with it: its own model (`own`), the model of its page, or a model
 *  about the same idea, found by the figure's words. */
export function deskForFigure(f: { id?: string; pageId?: string; title?: string; label?: string; caption?: string; concepts?: string[] }): { meta: DeskMeta; own: boolean } | undefined {
  const exact = deskFor(f.id, f.pageId);
  if (exact) return { meta: exact, own: exact.source?.figureId === f.id };
  const alike = deskMatch(f.title, f.caption, (f.concepts ?? []).join(' . '));
  return alike ? { meta: alike, own: false } : undefined;
}

/** the model that shows what a library figure or page is about, when there is one */
export const deskFor = (figureId: string | undefined, pageId?: string): DeskMeta | undefined =>
  DESK.find((m) => !!m.source?.figureId && (m.source.figureId === figureId || (!!pageId && m.source.figureId.startsWith(`${pageId}-`))));
