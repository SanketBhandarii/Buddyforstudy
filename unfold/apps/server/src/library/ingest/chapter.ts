// One chapter, from its PDF to books/<id>/ch<NN>.json with its page images, texts and figure crops.
//
//   1. render      every page: image, thumbnail, PDF text (render.ts)
//   2. text        pages whose PDF text is unusable are read by the quick model (ocr.ts)
//   3. understand  Hydrogen reads the page images, 20 at a time: titles, summaries, concepts, figures (understand.ts)
//   4. boxes       a Flash model finds each figure's box on its single page image; the box is fitted to the ink
//   5. tags        the Decisions API checks each crop (whole? a figure? kind, simulation score); a crop that fails
//                  is located again with Hydrogen, and kept only if it then passes
//   6. write       the chapter JSON, written last, so a chapter with a JSON is a finished chapter
//
// Every model answer is kept under _work/books/<id>/ch<NN>/, so a run that is stopped and started again pays for
// nothing twice.
import fs from 'node:fs';
import path from 'node:path';
import type { LibChapter, LibFigure, LibFigureKind, LibPage, FracBox } from '@living-book/scene';
import { pageIdOf } from '@living-book/scene';
import { libFiles } from '../files.js';
import { Limiter, mapLimit } from './ai.js';
import { boxProblem, cropFigure, fitBox, inkMap, iou, locateFigures, refineBox, trimFragments, type Located } from './boxes.js';
import { readPageText } from './ocr.js';
import { bookWorkDir, chKey, rel, urlOf, WORK } from './paths.js';
import type { PdfInfo } from './pdf.js';
import { hiCrops } from './hires.js';
import { renderChapter } from './render.js';
import { chapterPdfUrl, titleOf, type ScopeBook } from './scope.js';
import { log, readJson, writeJsonAtomic, type ChapterStatus, type StageName } from './status.js';
import { tagFigure, type FigureTags } from './tags.js';
import { checkText } from './text.js';
import { FIGURE_KINDS, PAGE_KINDS, understandPages, type RawChapter, type RawFigure, type RawPage } from './understand.js';

const num = (k: string, d: number) => Number(process.env[k] || d);
/** Calls in flight across the whole run, per kind of call. */
export const limits = {
  understand: new Limiter(num('INGEST_UNDERSTAND_PAR', 6)),
  boxes: new Limiter(num('INGEST_BOXES_PAR', 10)),
  tags: new Limiter(num('INGEST_TAGS_PAR', 10)),
  ocr: new Limiter(num('INGEST_OCR_PAR', 10)),
  render: new Limiter(num('INGEST_RENDER_PAR', 3)),
};

export const MODELS = {
  understand: 'understand' as const,   // Gemini 4 Hydrogen
  boxes: 'extract' as const,           // Gemini 3.6 Flash
  boxesRetry: 'understand' as const,   // Hydrogen, for the boxes that fail the checks
};
const CHUNK = 20;
/** below these the crop is located again (whole) or dropped (figure) */
const WHOLE_MIN = 0.4, FIGURE_MIN = 0.3, STRAY_MAX = 0.6, TRIM_FROM = 0.4;

type FigCache = {
  /** per page n: the boxes the first model gave, and the retry model's if it was asked */
  boxes: Record<string, { first: Located[]; retry?: Located[]; refine?: Record<string, FracBox | null> }>;
  /** per figure "n:k:try": the checks of that crop */
  tags: Record<string, FigureTags>;
};

class Stage extends Error { constructor(readonly stage: StageName, cause: any) { super(String(cause?.message || cause)); this.name = 'Stage'; this.stack = cause?.stack; } }
async function stage<T>(name: StageName, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e: any) { if (e?.name === 'BudgetError' || e?.name === 'StopError') throw e; throw new Stage(name, e); }
}

/** `src`: the chapter is pages first..last of `pdf` (an open book in one file); they are read in place. */
export async function processChapter(book: ScopeBook, n: number, pdf: string, src?: { range: { first: number; last: number }; info: PdfInfo }): Promise<ChapterStatus> {
  const t0 = Date.now();
  const work = path.join(bookWorkDir(book.id), chKey(n));
  fs.mkdirSync(work, { recursive: true });
  let usd = 0;
  const tag = `${book.id} ch${n}`;
  const st: ChapterStatus = { n, state: 'pending', pages: 0, figures: 0, dropped: 0, ocrPages: 0, usd: 0, ms: 0, attempts: 0 };
  try {
    // 1. render
    const { pages, info } = await stage('render', () => limits.render.run(() => renderChapter({
      pdf, tmpDir: path.join(WORK, 'tmp', `${book.id}-${n}`),
      relPage: (p) => rel.page(book.id, n, p), relThumb: (p) => rel.pageThumb(book.id, n, p),
      ...(src ? { range: src.range, info: src.info } : {}),
    })));
    st.pages = pages.length;
    const jpegs = new Map<number, Buffer>();
    const jpegOf = async (p: number) => { let b = jpegs.get(p); if (!b) { b = (await libFiles.read(rel.page(book.id, n, p)))!; jpegs.set(p, b); } return b; };

    // 2. text: the PDF's own where it can be trusted, a model's reading where not
    const checks = pages.map((p) => checkText(p.text, book.language));
    const scanned = checks.every((c) => c.reason === 'empty') && pages.length > 2;
    const ocrFile = path.join(work, 'ocr.json');
    const ocr = readJson<Record<string, string>>(ocrFile) ?? {};
    const needOcr = pages.filter((p, i) => checks[i]!.reason === 'garbage' || (scanned && checks[i]!.reason === 'empty'));
    const ocrJob = stage('text', async () => {
      const res = await mapLimit(needOcr.filter((p) => ocr[p.n] === undefined), 10, (p) => limits.ocr.run(async () => {
        const r = await readPageText(await jpegOf(p.n), book.language, `ocr ${tag} p${p.n}`);
        usd += r.usage.costUsd;
        ocr[p.n] = r.text;
        writeJsonAtomic(ocrFile, ocr);
      }));
      const bad = res.find((r) => !r.ok);
      if (bad && !bad.ok) throw bad.error;
    });

    // 3. understand
    const understandFile = path.join(work, 'understand.json');
    const understandJob = stage('understand', async () => {
      const cached = readJson<RawChapter & { model?: string }>(understandFile);
      if (cached && cached.pages?.length === pages.length) return cached;
      const k = Math.ceil(pages.length / CHUNK), size = Math.ceil(pages.length / k);
      const chunks = Array.from({ length: k }, (_, i) => pages.slice(i * size, (i + 1) * size)).filter((c) => c.length);
      let model = '';
      const parts = await Promise.all(chunks.map((chunk) => limits.understand.run(async () => {
        const input = {
          bookTitle: titleOf(book), classLevel: book.classLevel, subjectLabel: book.subjectLabel, language: book.language,
          publisher: book.publisher ?? 'NCERT', level: book.level,
          chapter: n, totalPages: pages.length,
          pages: await Promise.all(chunk.map(async (p) => ({ n: p.n, jpeg: await jpegOf(p.n), text: checks[p.n - 1]!.ok ? p.text.slice(0, 3000) : undefined }))),
        };
        let r = await understandPages(input, { model: MODELS.understand, mediaResolution: 'medium' });
        usd += r.usage.costUsd;
        // a page the answer skipped: ask once more for this chunk
        if (chunk.some((p) => !r.raw.pages.some((q) => Number(q.n) === p.n))) {
          log(`  ${tag}: the answer skipped pages of ${chunk[0]!.n}-${chunk[chunk.length - 1]!.n}; asking again`);
          const again = await understandPages(input, { model: MODELS.understand, mediaResolution: 'medium' });
          usd += again.usage.costUsd;
          if (again.raw.pages.length > r.raw.pages.length) r = again;
        }
        model = r.usage.model;
        return r.raw;
      })));
      const merged: RawChapter & { model: string } = {
        title: parts[0]!.title, summary: parts[0]!.summary,
        topics: [...new Set(parts.flatMap((p) => p.topics ?? []))].slice(0, 10),
        pages: pages.map((p) => parts.flatMap((x) => x.pages).find((q) => Number(q.n) === p.n) ?? emptyPage(p.n)),
        model,
      };
      writeJsonAtomic(understandFile, merged);
      return merged;
    });
    const [raw] = await Promise.all([understandJob, ocrJob]);
    st.ocrPages = needOcr.length;
    st.model = raw.model;

    // 4 and 5. boxes and checks
    const figFile = path.join(work, 'figures.json');
    const cache: FigCache = readJson<FigCache>(figFile) ?? { boxes: {}, tags: {} };
    const save = () => writeJsonAtomic(figFile, cache);
    const figPages = raw.pages.filter((p) => p.figures?.length);
    const figuresByPage = new Map<number, LibFigure[]>();
    const results = await mapLimit(figPages, 6, async (rp) => {
      const p = Number(rp.n);
      const page = pages.find((x) => x.n === p);
      if (!page) return;
      const jpeg = await jpegOf(p);
      const ink = await inkMap(jpeg);
      const figs = rp.figures.slice(0, 8);
      const key = String(p);
      const entry = cache.boxes[key] ??= { first: [] };
      if (!entry.first.length) {
        const r = await stage('boxes', () => limits.boxes.run(() => locateFigures(jpeg, figs, { model: MODELS.boxes, mediaResolution: 'high', label: `boxes ${tag} p${p}` })));
        usd += r.usage.costUsd; entry.first = r.located; save();
      }
      type Cand = { box: FracBox; tags: FigureTags; crop: Awaited<ReturnType<typeof cropFigure>> } | null;
      const tryBox = async (k: number, b: FracBox | null, attempt: string, fitted = false): Promise<Cand> => {
        if (!b) return null;
        const fit = fitted ? { ...fitBox(ink, b, { maxGrow: 0, pad: 0 }), box: b } : fitBox(ink, b);
        if (boxProblem(fit)) return null;
        const crop = await cropFigure(jpeg, page.w, page.h, fit.box);
        const tkey = `${p}:${k}:${attempt}`;
        let t = cache.tags[tkey];
        if (!t) {
          const f = figs[k - 1]!;
          t = await stage('tags', () => limits.tags.run(() => tagFigure(crop.jpeg, f.shows || f.caption || f.kind, `tags ${tag} p${p} f${k}`)));
          usd += t.usd; cache.tags[tkey] = t; save();
        }
        return { box: crop.box, tags: t, crop };
      };
      const good = (c: Cand) => !!c && c.tags.whole >= WHOLE_MIN && c.tags.figure >= FIGURE_MIN && (c.tags.stray ?? 0) <= STRAY_MAX;
      const score = (c: NonNullable<Cand>) => c.tags.whole + c.tags.figure - (c.tags.stray ?? 0);
      const chosen: Cand[] = [];
      for (let k = 1; k <= figs.length; k++) chosen.push(await tryBox(k, entry.first.find((l) => l.k === k)?.box ?? null, 'a'));
      // the stronger model looks at the page again when a crop failed
      if (chosen.some((c) => !good(c))) {
        if (!entry.retry) {
          const r = await stage('boxes', () => limits.boxes.run(() => locateFigures(jpeg, figs, { model: MODELS.boxesRetry, mediaResolution: 'high', label: `boxes2 ${tag} p${p}` })));
          usd += r.usage.costUsd; entry.retry = r.located; save();
        }
        for (let k = 1; k <= figs.length; k++) {
          const c = chosen[k - 1];
          if (good(c ?? null)) continue;
          const again = await tryBox(k, entry.retry!.find((l) => l.k === k)?.box ?? null, 'b');
          if (again && (!c || score(again) > score(c))) chosen[k - 1] = again;
        }
        // still failing: Hydrogen sees its box drawn on the page and what is wrong with it
        entry.refine ??= {};
        for (let k = 1; k <= figs.length; k++) {
          const c = chosen[k - 1];
          if (!c || good(c) || c.tags.figure < FIGURE_MIN) continue;
          const problems = [
            ...(c.tags.stray > STRAY_MAX ? ['it holds body text (words of a paragraph, a heading or the caption) that is not part of the figure'] : []),
            ...(c.tags.whole < WHOLE_MIN ? ['part of the figure is cut off at an edge'] : []),
          ];
          if (!(String(k) in entry.refine)) {
            const r = await stage('boxes', () => limits.boxes.run(() => refineBox(jpeg, figs[k - 1]!, c.box, problems, { model: MODELS.boxesRetry, label: `refine ${tag} p${p} f${k}` })));
            usd += r.usage.costUsd; entry.refine[String(k)] = r.box; save();
          }
          const again = await tryBox(k, entry.refine[String(k)] ?? null, 'c');
          if (again && score(again) > score(c)) chosen[k - 1] = again;
        }
      }
      // stray text left: cut off thin strips of ink at the edges (a piece of a heading, a caption line)
      for (let k = 1; k <= figs.length; k++) {
        const c = chosen[k - 1];
        if (!c || c.tags.stray <= TRIM_FROM) continue;
        const t = trimFragments(ink, c.box);
        if (iou(t, c.box) > 0.98) continue;
        const again = await tryBox(k, t, 'd', true);
        if (again && score(again) > score(c)) chosen[k - 1] = again;
      }
      // keep the ones that pass; a box that is mostly another kept box is the same figure twice
      const kept: { k: number; c: NonNullable<Cand> }[] = [];
      for (let k = 1; k <= figs.length; k++) {
        const c = chosen[k - 1];
        if (!c || c.tags.figure < FIGURE_MIN || c.tags.whole < WHOLE_MIN * 0.5) { st.dropped++; continue; }
        if (kept.some((x) => iou(x.c.box, c.box) > 0.6)) { st.dropped++; continue; }
        kept.push({ k, c });
      }
      const out: LibFigure[] = [];
      // the crops that are kept are cut again from the page drawn about twice as large, straight from the PDF (the
      // checks above judged the 1400 px crop; the box is the same). A figure the PDF holds no sharper keeps its crop.
      const off = src ? src.range.first - 1 : 0;
      const sharpCrops = kept.length
        ? await limits.render.run(() => hiCrops(pdf, p + off, info.boxes[p + off - 1]!, kept.map(({ c }) => c.box)))
        : [];
      for (const [i, { k, c }] of kept.entries()) {
        const f = figs[k - 1]!;
        const id = `${pageIdOf(book.id, n, p)}-f${i + 1}`;
        const crop = sharpCrops[i] ?? c.crop;
        await libFiles.write(rel.figure(book.id, n, p, i + 1), crop.jpeg);
        await libFiles.write(rel.figureThumb(book.id, n, p, i + 1), crop.thumb);
        out.push(toFigure(book.id, n, p, i + 1, id, f, c.box, crop.w, crop.h, c.tags));
      }
      // crops of an earlier run that are no longer used
      for (let i = kept.length + 1; i <= 8; i++) {
        for (const r of [rel.figure(book.id, n, p, i), rel.figureThumb(book.id, n, p, i)]) await fs.promises.rm(path.join(libFiles.home, r), { force: true });
      }
      figuresByPage.set(p, out);
    });
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) throw failed.error;

    // 6. write
    const libPages: LibPage[] = [];
    for (const p of pages) {
      const rp = raw.pages.find((q) => Number(q.n) === p.n) ?? emptyPage(p.n);
      const text = ocr[p.n] ?? p.text;
      await libFiles.write(rel.pageText(book.id, n, p.n), text);
      const figures = figuresByPage.get(p.n) ?? [];
      libPages.push({
        id: pageIdOf(book.id, n, p.n), bookId: book.id, chapter: n, n: p.n,
        ...(clean(rp.printed) ? { printed: clean(rp.printed) } : {}),
        kind: PAGE_KINDS.includes(rp.kind) ? rp.kind : 'other', ...(clean(rp.heading) ? { title: clean(rp.heading) } : {}),
        ...(clean(rp.summary) ? { summary: clean(rp.summary) } : {}),
        concepts: concepts(rp.concepts, 6),
        imageUrl: urlOf(rel.page(book.id, n, p.n)), thumbUrl: urlOf(rel.pageThumb(book.id, n, p.n)),
        w: p.w, h: p.h, figures,
      });
    }
    const chapter: LibChapter = {
      bookId: book.id, n, title: clean(book.chapterTitles?.[n]) || chapterTitle(raw.title, n), pageCount: pages.length,
      ...(clean(raw.summary) ? { summary: clean(raw.summary) } : {}),
      topics: concepts(raw.topics, 10),
      pages: libPages, pdfUrl: book.pdfUrl ?? chapterPdfUrl(book.id, n),
    };
    await stage('write', () => libFiles.write(rel.chapter(book.id, n), JSON.stringify(chapter)));
    st.figures = libPages.reduce((s, p) => s + p.figures.length, 0);
    st.state = 'done';
    st.finishedAt = new Date().toISOString();
  } catch (e: any) {
    if (e?.name === 'BudgetError' || e?.name === 'StopError') { st.usd = usd; throw e; }
    st.state = 'failed';
    st.error = String(e?.message || e).slice(0, 300);
    st.failedAt = e instanceof Stage ? e.stage : undefined;
  }
  st.usd = Math.round(usd * 1e5) / 1e5;
  st.ms = Date.now() - t0;
  return st;
}

const emptyPage = (n: number): RawPage => ({ n, printed: '', kind: 'other', heading: '', summary: '', concepts: [], figures: [] });
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
function concepts(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const c of list) { const s = clean(c); if (s && s.length <= 80 && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s); }
  return out.slice(0, max);
}
/** "Chapter 4 Carbon and its Compounds" or "4. Carbon ..." loses its number; an empty title becomes "Chapter 4". */
function chapterTitle(t: string, n: number): string {
  const s = clean(t).replace(/^(chapter|unit|lesson|paath|पाठ|अध्याय)\s*[\divxlc०-९]+\s*[:.\-–]?\s*/i, '').replace(/^[\d०-९]+\s*[.:\-–]\s*/, '').trim();
  return s || `Chapter ${n}`;
}

function toFigure(bookId: string, ch: number, p: number, k: number, id: string, f: RawFigure, box: FracBox, w: number, h: number, t: FigureTags): LibFigure {
  // the chapter pass saw the whole page and the text around the figure; the Decisions API only the crop. The chapter
  // pass wins unless the crop check is very sure of another kind.
  const own: LibFigureKind = FIGURE_KINDS.includes(f.kind) ? f.kind : 'other';
  const kind: LibFigureKind = t.kind !== own && t.kindP >= 0.85 ? t.kind : own;
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  return {
    id, pageId: pageIdOf(bookId, ch, p), bookId, chapter: ch,
    ...(clean(f.label) ? { label: clean(f.label) } : {}),
    ...(clean(f.caption) ? { caption: clean(f.caption).slice(0, 300) } : {}),
    kind, shows: clean(f.shows) || clean(f.caption) || 'A figure on this page.', concepts: concepts(f.concepts, 4),
    box: { x: r4(box.x), y: r4(box.y), w: r4(box.w), h: r4(box.h) },
    imageUrl: urlOf(rel.figure(bookId, ch, p, k)), thumbUrl: urlOf(rel.figureThumb(bookId, ch, p, k)),
    w, h, simScore: Math.max(0, Math.min(4, t.sim)),
    ...(clean(f.simIdea) && t.sim >= 1 ? { simIdea: clean(f.simIdea) } : {}),
  };
}

