// The manifest of one open book: everything we need to host a book that is one PDF from any source, and the proof
// that we may. Kept in apps/server/src/library/open/<id>.json and read by scripts/library/ingest-open.mts.
//
// The licence rule (plan 9.1): only licences that allow anyone to share the book with credit, also commercially and
// unchanged or changed: CC BY, CC BY-SA, CC0 and the public domain. Never NC (non-commercial) or ND (no derivatives):
// the library makes lessons from the pages, and the product may one day charge for something. The manifest must say
// where the licence was read and quote it, so anyone can check it again.
import { z } from 'zod';
import type { LibDepartment, LibSubject } from '@living-book/scene';

export const DEPARTMENTS: LibDepartment[] = ['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che'];
export const SUBJECTS: LibSubject[] = [
  'computer-networks', 'operating-systems', 'dbms', 'data-structures', 'computer-architecture', 'artificial-intelligence',
  'software-engineering', 'information-security', 'computer-science',
  'mechanics', 'thermodynamics', 'fluid-mechanics', 'strength-of-materials', 'heat-transfer',
  'circuits', 'electromagnetics', 'signals-systems', 'electronics', 'control-systems', 'power-systems',
  'structural-analysis', 'geotechnical', 'infrastructure',
  'process-control', 'transport-phenomena', 'reaction-engineering',
  'maths', 'science', 'physics', 'chemistry', 'biology', 'evs', 'social-science', 'history', 'geography', 'civics', 'economics', 'english', 'hindi',
];

/** The licences we host under, with the address of each licence's own text. */
export const OPEN_LICENCES: Record<string, RegExp> = {
  'CC BY 4.0': /^https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/?/,
  'CC BY 3.0': /^https:\/\/creativecommons\.org\/licenses\/by\/3\.0\/?/,
  'CC BY 2.0': /^https:\/\/creativecommons\.org\/licenses\/by\/2\.0\/?/,
  'CC BY-SA 4.0': /^https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/?/,
  'CC BY-SA 3.0': /^https:\/\/creativecommons\.org\/licenses\/by-sa\/3\.0\/?/,
  'CC0 1.0': /^https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?/,
  'Public domain': /^https?:\/\//,
};

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase words joined by single hyphens').max(64);
const https = z.string().regex(/^https:\/\/\S+$/, 'an https address');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date like 2026-11-19');
const range = z.strictObject({ title: z.string().min(1).max(160).optional(), from: z.number().int().min(1), to: z.number().int().min(1) })
  .refine((r) => r.from <= r.to, 'from comes after to');

export const manifestSchema = z.strictObject({
  id,
  title: z.string().min(1).max(160),
  spineTitle: z.string().max(40).optional(),
  authors: z.array(z.string().min(1)).default([]),
  publisher: z.string().min(1).max(80),
  collection: id.default('open-textbooks'),
  licence: z.string(),
  licenceUrl: https,
  /** the book's own page at its publisher */
  sourceUrl: https,
  /** the line shown wherever a page of the book is shown */
  credit: z.string().min(3).max(200),
  /** the attribution the licence or the publisher asks for, word for word */
  attribution: z.string().min(3).max(600),
  /** where the licence was read and what it says there */
  licenceEvidence: z.strictObject({ url: https, quote: z.string().min(10).max(400), readOn: day, note: z.string().max(600).optional() }),
  subject: z.enum(SUBJECTS as [LibSubject, ...LibSubject[]]),
  subjectLabel: z.string().min(1).max(60),
  language: z.enum(['en', 'hi']).default('en'),
  /** 1..12 for legacy school classes; 0 with `level` / `department` for engineering books */
  classLevel: z.number().int().min(0).max(12).default(0),
  department: z.enum(DEPARTMENTS as [LibDepartment, ...LibDepartment[]]).optional(),
  departments: z.array(z.enum(DEPARTMENTS as [LibDepartment, ...LibDepartment[]])).optional(),
  level: z.string().min(1).max(40).optional(),
  pdf: z.strictObject({ url: https.optional(), path: z.string().min(1).optional(), sha256: z.string().regex(/^[0-9a-f]{64}$/).optional() })
    .refine((p) => !!p.url !== !!p.path, 'give the PDF as url or as path, one of them'),
  /** the page of the PDF that is the cover; null when the cover may not be shown (some publishers keep their cover
   *  art out of the licence): the shelves then draw one */
  cover: z.strictObject({ page: z.number().int().min(1) }).nullable(),
  /** page ranges of the PDF, in order, or "auto": the PDF's outline, else a model reads the contents */
  chapters: z.union([z.literal('auto'), z.array(range).min(1).max(99)]),
});
export type OpenManifest = z.infer<typeof manifestSchema>;
export type ChapterRange = { n: number; title?: string; from: number; to: number };

/** Checks a manifest. Returns the clean manifest, or every reason it cannot be used. */
export function checkManifest(raw: unknown): { ok: true; manifest: OpenManifest } | { ok: false; errors: string[] } {
  const r = manifestSchema.safeParse(raw);
  if (!r.success) return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || 'manifest'}: ${i.message}`) };
  const m = r.data, errors: string[] = [];
  if (/\b(NC|ND)\b|non-?commercial|no-?deriv|by-nc|by-nd/i.test(`${m.licence} ${m.licenceUrl}`)) errors.push(`licence: ${m.licence} does not allow us to host the book (NC and ND licences are never used)`);
  else if (!(m.licence in OPEN_LICENCES)) errors.push(`licence: "${m.licence}" is not one we host under (${Object.keys(OPEN_LICENCES).join(', ')})`);
  else if (!OPEN_LICENCES[m.licence]!.test(m.licenceUrl)) errors.push(`licenceUrl: ${m.licenceUrl} is not the text of ${m.licence}`);
  if (m.licence !== 'Public domain' && !m.credit.includes(m.licence)) errors.push(`credit: name the licence in the credit line ("${m.licence}")`);
  if (m.classLevel === 0 && !m.level && !m.department) errors.push('level: a book without a class needs a level or department ("Undergraduate", "cse", ...)');
  if (Array.isArray(m.chapters)) errors.push(...rangeProblems(m.chapters.map((c, i) => ({ ...c, n: i + 1 }))));
  return errors.length ? { ok: false, errors } : { ok: true, manifest: m };
}

/** Chapters must be in order and must not overlap; with `pages`, they must lie inside the PDF. */
export function rangeProblems(chapters: ChapterRange[], pages?: number): string[] {
  const out: string[] = [];
  chapters.forEach((c, i) => {
    if (c.from > c.to) out.push(`chapter ${c.n}: from ${c.from} comes after to ${c.to}`);
    if (pages && c.to > pages) out.push(`chapter ${c.n}: page ${c.to} is past the end of the PDF (${pages} pages)`);
    const prev = chapters[i - 1];
    if (prev && c.from <= prev.to) out.push(`chapter ${c.n}: starts on page ${c.from}, inside chapter ${prev.n} (${prev.from}-${prev.to})`);
  });
  return out;
}
