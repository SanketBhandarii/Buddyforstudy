// Finding the chapters of a book that is one PDF. First the PDF's own outline (the bookmarks most publishers put in);
// when it has none that names chapters, a quick model reads the first lines of every page and the contents pages.
// The PDF is untrusted data: it is only ever passed to poppler's programs as an argument (see pdf.ts).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { generateJson } from '../../gemini.js';
import type { ChapterRange } from './manifest.js';

const execFileP = promisify(execFile);

export type OutlineItem = { title: string; page: number | null; depth: number };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTITIES[e.toLowerCase()] ?? m;
}).replace(/\s+/g, ' ').trim();

/** The outline from pdftohtml's XML: every <item> with its page and how deep it is nested. */
export function parseOutlineXml(xml: string): OutlineItem[] {
  const out: OutlineItem[] = [];
  let depth = -1;
  const re = /<outline>|<\/outline>|<item(?:\s+page="(\d+)")?\s*>([\s\S]*?)<\/item>/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[0] === '<outline>') depth++;
    else if (m[0] === '</outline>') depth--;
    else if (depth >= 0) out.push({ title: decode(m[2] ?? ''), page: m[1] ? Number(m[1]) : null, depth });
  }
  return out;
}

export async function readOutline(pdf: string): Promise<OutlineItem[]> {
  // the outline is written whatever pages are asked for; one page keeps the rest of the XML small
  const { stdout } = await execFileP('pdftohtml', ['-xml', '-i', '-q', '-f', '1', '-l', '1', '-stdout', pdf], { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });
  return parseOutlineXml(stdout);
}

/** "Chapter 4 Carbon", "Unit 2: ...", "4. Waves", "4 Waves": an entry that starts a chapter. */
const CHAPTER = /^(chapter|unit|lesson|module|part)\s+([0-9]+|[ivxlc]+)\b|^[0-9]{1,2}(\s*[.:\-–]\s*|\s+)(?=\p{L})/iu;
/** Front and back matter: never a chapter, and where the last chapter ends. */
const MATTER = /^(contents|table of contents|preface|foreword|acknowledg|about|introduction to the book|index|glossary|references|bibliography|appendix|appendices|answer|solutions|credits|copyright|title page|cover)/i;
/** "Chapter 4 Carbon and Its Compounds" -> "Carbon and Its Compounds". */
export const chapterName = (t: string) => t.replace(/^(chapter|unit|lesson|module)\s+([0-9]+|[ivxlc]+)\s*[:.\-–]?\s*/i, '').replace(/^[0-9]{1,2}\s*[.:\-–]?\s+/, '').trim() || t.trim();

/** The chapters from an outline: the depth whose entries look most like chapters (at least two), each running to the
 *  page before the next chapter, the last one to the page before the back matter (or the end of the PDF). Returns []
 *  when the outline does not name chapters. */
export function chaptersFromOutline(items: OutlineItem[], pageCount: number): ChapterRange[] {
  const withPage = items.filter((i): i is OutlineItem & { page: number } => i.page !== null && i.page >= 1 && i.page <= pageCount);
  let best: { depth: number; list: (OutlineItem & { page: number })[] } | null = null;
  for (const depth of [0, 1, 2]) {
    const list = withPage.filter((i) => i.depth === depth && CHAPTER.test(i.title));
    if (list.length >= 2 && (!best || list.length > best.list.length)) best = { depth, list };
  }
  // no numbered chapters: the top level without front and back matter, when it has enough entries to be chapters
  if (!best) {
    const list = withPage.filter((i) => i.depth === 0 && !MATTER.test(i.title));
    if (list.length >= 3) best = { depth: 0, list };
  }
  if (!best) return [];
  const starts = best.list.filter((c, i, a) => i === 0 || c.page > a[i - 1]!.page); // two entries on one page: the first
  return starts.map((c, i) => {
    const next = starts[i + 1];
    let to = next ? next.page - 1 : pageCount;
    if (!next) {
      // the back matter after the last chapter, at its depth or above
      const after = withPage.find((x) => x.page > c.page && x.depth <= best!.depth && MATTER.test(x.title));
      if (after) to = after.page - 1;
    }
    return { n: i + 1, title: chapterName(c.title), from: c.page, to: Math.max(c.page, to) };
  });
}

/** When the outline does not help: a quick model reads the first two lines of every page (where the chapter titles
 *  and running heads are) and says on which PDF page each chapter starts. */
export async function chaptersByModel(pageTexts: string[], label: string): Promise<{ chapters: ChapterRange[]; usd: number }> {
  // loaded here so the outline code stays free of the run's files and budget (its tests need no library folder)
  const { aiCall } = await import('./ai.js');
  const lines = pageTexts.map((t, i) => `[${i + 1}] ${t.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' | ').slice(0, 120)}`);
  const r = await aiCall(() => generateJson<{ chapters: { title: string; startPage: number }[] }>({
    model: 'quick', label: 'ingest-chapters', thinking: 'low', temperature: 0, maxTokens: 4000,
    system: 'You find the chapters of a textbook. You get the first lines of every page of its PDF, as "[pdf page number] first lines". Give every chapter of the book in order, with its title as printed (without "Chapter 4") and the PDF page on which it starts. Leave out the cover, contents, preface, appendices, answers, glossary and index. JSON only.',
    parts: [{ text: lines.join('\n').slice(0, 400_000) }],
    schema: { type: 'object', properties: { chapters: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, startPage: { type: 'integer' } }, required: ['title', 'startPage'] } } }, required: ['chapters'] },
  }), { label });
  const list = (r.json?.chapters ?? []).filter((c) => Number.isInteger(c.startPage) && c.startPage >= 1 && c.startPage <= pageTexts.length).sort((a, b) => a.startPage - b.startPage)
    .filter((c, i, a) => i === 0 || c.startPage > a[i - 1]!.startPage);
  return {
    chapters: list.map((c, i) => ({ n: i + 1, title: chapterName(String(c.title ?? '')), from: c.startPage, to: (list[i + 1]?.startPage ?? pageTexts.length + 1) - 1 })),
    usd: r.usage.costUsd,
  };
}
