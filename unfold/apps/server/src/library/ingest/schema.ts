// zod schemas that mirror packages/scene/src/library.ts, for the validator. Strict: a field that the types do not
// have is an error, so the two cannot drift apart without the validator saying so.
import { z } from 'zod';
import type { LibBook, LibCatalog, LibChapter } from '@living-book/scene';

const department = z.enum(['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che']);
const subject = z.enum([
  'computer-networks', 'operating-systems', 'dbms', 'data-structures', 'computer-architecture', 'artificial-intelligence',
  'software-engineering', 'information-security', 'computer-science',
  'mechanics', 'thermodynamics', 'fluid-mechanics', 'strength-of-materials', 'heat-transfer',
  'circuits', 'electromagnetics', 'signals-systems', 'electronics', 'control-systems', 'power-systems',
  'structural-analysis', 'geotechnical', 'infrastructure',
  'process-control', 'transport-phenomena', 'reaction-engineering',
  'maths', 'science', 'physics', 'chemistry', 'biology', 'evs', 'social-science', 'history', 'geography', 'civics', 'economics', 'english', 'hindi',
]);
const frac = z.number().min(0).max(1);
export const fracBox = z.strictObject({ x: frac, y: frac, w: z.number().gt(0).max(1), h: z.number().gt(0).max(1) })
  .refine((b) => b.x + b.w <= 1.0001 && b.y + b.h <= 1.0001, 'box goes past the page');
// a figure's picture may carry the pictures version ('...-f1.jpg?v=2', see ../figureurl.ts)
const url = z.string().regex(/^\/api\/lib\/files\/books\/[A-Za-z0-9._/-]+(\?v=\d+)?$/);
const text = z.string().min(1);

export const chapterRef = z.strictObject({
  publisherUrl: z.string().url().optional(),
  n: z.number().int().min(1), title: text, pageCount: z.number().int().min(0),
  summary: z.string().optional(), topics: z.array(z.string()).optional(),
});

export const book = z.strictObject({
  coverAspect: z.number().positive().optional(),
  id: z.string().regex(/^[a-z0-9-]+$/), source: z.enum(['ncert', 'catalogue', 'open']), title: text, spineTitle: z.string().optional(),
  series: z.string().optional(), authors: z.array(z.string()).optional(), publisher: text,
  classLevel: z.number().int().min(0).max(12), subject, subjectLabel: text, language: z.enum(['en', 'hi']), board: z.string().optional(),
  edition: z.enum(['current', 'previous']).optional(), chapters: z.array(chapterRef), pageCount: z.number().int().min(0), ready: z.boolean(),
  coverUrl: url.optional(), sourceUrl: z.string().url().optional(), credit: z.string().optional(),
  collection: z.string().optional(), licence: z.string().optional(), licenceUrl: z.string().url().optional(), department: department.optional(), departments: z.array(department).optional(), level: z.string().optional(),
  coverThumbUrl: url.optional(), coverColors: z.strictObject({ main: z.string(), dark: z.string(), light: z.string() }).optional(),
});

const figureKind = z.enum(['diagram', 'graph', 'chart', 'table', 'map', 'photo', 'illustration', 'circuit', 'geometry', 'apparatus', 'flowchart', 'timeline', 'other']);
export const figure = z.strictObject({
  id: text, pageId: text, bookId: text, chapter: z.number().int().min(1),
  label: z.string().optional(), caption: z.string().optional(), kind: figureKind, shows: text, concepts: z.array(z.string()),
  box: fracBox, imageUrl: url, thumbUrl: url.optional(), w: z.number().int().min(1), h: z.number().int().min(1),
  simScore: z.number().min(0).max(4), simIdea: z.string().optional(), lessonId: z.string().optional(),
});

export const page = z.strictObject({
  id: z.string().regex(/^.+-\d{2}-\d{3}$/), bookId: text, chapter: z.number().int().min(1), n: z.number().int().min(1),
  printed: z.string().optional(),
  kind: z.enum(['content', 'exercise', 'activity', 'cover', 'contents', 'answers', 'blank', 'other']),
  title: z.string().optional(), summary: z.string().optional(), concepts: z.array(z.string()),
  imageUrl: url, thumbUrl: url, w: z.number().int().min(1), h: z.number().int().min(1), figures: z.array(figure),
  lessonId: z.string().optional(), text: z.string().optional(),
});

export const chapter = chapterRef.extend({ bookId: text, pages: z.array(page), pdfUrl: z.string().url().optional() });

export const collection = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/), title: text, short: z.string().optional(), blurb: z.string(), kind: z.enum(['school', 'listed', 'open']), byClass: z.boolean(),
  credit: z.string().optional(), licence: z.string().optional(), sourceUrl: z.string().url().optional(),
});

export const catalog = z.strictObject({ version: text, updatedAt: z.string().datetime(), books: z.array(book), collections: z.array(collection).optional() });

// the schemas must stay assignable to the shared types
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _book: Same<z.infer<typeof book>, LibBook> = true;
const _chapter: Same<z.infer<typeof chapter>, LibChapter> = true;
const _catalog: Same<z.infer<typeof catalog>, LibCatalog> = true;
void _book; void _chapter; void _catalog;
