// Puts a book that we drew ourselves (the demo book, booth/src/book) into the library ON DISK, and adds its pages to
// the page vectors, so a photo of one of its printed pages is recognised like a page of any other book.
//
//   LIBRARY_DIR=<repo>/data/library LB_USE_GCLOUD_TOKEN=1 pnpm exec tsx scripts/library/add-own-book.mts <manifest.json> [--no-vectors]
//
// The manifest (booth/book/library.json, written by `node booth/src/book/tool.mjs library`):
//   { book: { id, title, spineTitle, publisher, subject, subjectLabel, level, credit, sourceUrl?, chapterTitle, summary, topics },
//     cover: "<jpg>", pages: [{ n, title, summary, concepts, text, image: "<jpg>", figure?: { box: {x,y,w,h} (0..1), caption, shows, kind, simIdea } }] }
//
// It writes books/<id>/** and the book's line in catalogs/open-textbooks.json, then a NEW version of index/pages
// that is the live one plus these pages (rows of the same page ids are replaced). Nothing is uploaded: the last
// lines print the commands that copy the files to the bucket. The page vectors' pointer (current.json) goes last.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { pageIdOf, type LibBook, type LibChapter, type LibPage, type LibFigure } from '@living-book/scene';
import { libFiles } from '../../src/library/files.js';
import { pickCoverColors, coverThumbRel, coverColorsRel, COVER_THUMB_WIDTH } from '../../src/library/covers.js';
import { embedImage, EMBED_DIMS } from '../../src/embed.js';
import { pagePicture, readPageVectors, writePageVectors } from '../../src/search/pagevec.js';
import { indexFiles } from '../../src/search/ixhome.js';
import { config } from '../../src/config.js';

const [manifestPath, ...flags] = process.argv.slice(2);
if (!manifestPath) { console.error('usage: add-own-book.mts <manifest.json> [--no-vectors]'); process.exit(1); }
if (!process.env.LIBRARY_DIR) { console.error('LIBRARY_DIR must point at the library on disk: this script never writes to the bucket.'); process.exit(1); }
const m = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const base = path.dirname(path.resolve(manifestPath));
const at = (f: string) => (path.isAbsolute(f) ? f : path.resolve(base, f));
const id: string = m.book.id, CH = 1, cc = '01';
const url = (rel: string) => `/api/lib/files/${rel}`;
const PAGE_W = 1400, THUMB_W = 320;

const pages: LibPage[] = [];
for (const p of m.pages) {
  const n: number = p.n, ppp = String(n).padStart(3, '0'), pageId = pageIdOf(id, CH, n), rel = `books/${id}/ch${cc}/p${ppp}`;
  const jpg = await sharp(await fs.readFile(at(p.image))).resize({ width: PAGE_W }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
  await libFiles.write(`${rel}.jpg`, jpg.data);
  await libFiles.write(`${rel}.t.webp`, await sharp(jpg.data).resize({ width: THUMB_W }).webp({ quality: 78 }).toBuffer());
  await libFiles.write(`${rel}.txt`, String(p.text).trim() + '\n');
  const figures: LibFigure[] = [];
  if (p.figure) {
    const b = p.figure.box, W = jpg.info.width, H = jpg.info.height;
    const cut = { left: Math.round(b.x * W), top: Math.round(b.y * H), width: Math.round(b.w * W), height: Math.round(b.h * H) };
    const crop = await sharp(jpg.data).extract(cut).jpeg({ quality: 88 }).toBuffer();
    await libFiles.write(`${rel}-f1.jpg`, crop);
    await libFiles.write(`${rel}-f1.t.webp`, await sharp(crop).resize({ width: THUMB_W }).webp({ quality: 78 }).toBuffer());
    figures.push({ id: `${pageId}-f1`, pageId, bookId: id, chapter: CH, label: `Figure ${n}.1`, caption: p.figure.caption, kind: p.figure.kind ?? 'diagram', shows: p.figure.shows, concepts: p.concepts ?? [], box: b, imageUrl: url(`${rel}-f1.jpg`), thumbUrl: url(`${rel}-f1.t.webp`), w: cut.width, h: cut.height, simScore: 4, simIdea: p.figure.simIdea });
  }
  pages.push({ id: pageId, bookId: id, chapter: CH, n, printed: String(n), kind: 'content', title: p.title, summary: p.summary, concepts: p.concepts ?? [], imageUrl: url(`${rel}.jpg`), thumbUrl: url(`${rel}.t.webp`), w: jpg.info.width, h: jpg.info.height, figures });
}
pages.sort((a, b) => a.n - b.n);

// cover, with the small texture and the colours the 3D shelves use
let cover: Partial<LibBook> = {};
if (m.cover) {
  const c = await sharp(await fs.readFile(at(m.cover))).resize({ width: PAGE_W }).jpeg({ quality: 88 }).toBuffer();
  await libFiles.write(`books/${id}/cover.jpg`, c);
  await libFiles.write(coverThumbRel(id), await sharp(c).resize({ width: COVER_THUMB_WIDTH }).webp({ quality: 80 }).toBuffer());
  const small = await sharp(c).resize({ width: 96 }).removeAlpha().raw().toBuffer();
  const colors = pickCoverColors(small, 3);
  await libFiles.write(coverColorsRel(id), JSON.stringify(colors));
  cover = { coverUrl: url(`books/${id}/cover.jpg`), coverThumbUrl: url(coverThumbRel(id)), coverColors: colors };
}

const ref = { n: CH, title: m.book.chapterTitle ?? 'The pages', pageCount: pages.length, summary: m.book.summary, topics: m.book.topics ?? [] };
const chapter: LibChapter = { ...ref, bookId: id, pages };
const book: LibBook = {
  id, source: 'open', collection: 'open-textbooks', title: m.book.title, spineTitle: m.book.spineTitle, publisher: m.book.publisher, classLevel: 0, level: m.book.level ?? 'General',
  subject: m.book.subject, subjectLabel: m.book.subjectLabel, language: 'en', chapters: [ref], pageCount: pages.length, ready: true,
  credit: m.book.credit, ...(m.book.sourceUrl ? { sourceUrl: m.book.sourceUrl } : {}), ...cover,
};
await libFiles.write(`books/${id}/ch${cc}.json`, JSON.stringify(chapter));
await libFiles.write(`books/${id}/book.json`, JSON.stringify(book));
const catRel = 'catalogs/open-textbooks.json';
const cat = JSON.parse((await libFiles.read(catRel))?.toString('utf8') ?? '{"version":"1","books":[]}');
cat.books = [...cat.books.filter((b: LibBook) => b.id !== id), book];
cat.updatedAt = new Date().toISOString();
await libFiles.write(catRel, JSON.stringify(cat));
console.log(`book ${id}: ${pages.length} pages written under ${libFiles.home}/books/${id}`);

if (!flags.includes('--no-vectors')) {
  const files = indexFiles();
  const live = await readPageVectors(files);
  if (!live) { console.error('no page vectors on disk: build or fetch them first'); process.exit(1); }
  const raw = await files.read(live.pointer.vectors);
  const meta = live.vectors.meta, d = meta.dims;
  if (d !== EMBED_DIMS || !raw) { console.error('the page vectors on disk do not have the expected size'); process.exit(1); }
  const mine = new Set(pages.map((p) => p.id));
  const keepIds: string[] = [], keepRows: Int8Array[] = [];
  const old = new Int8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  // rows of this book's pages are all replaced: a page that left the book leaves the vectors too
  meta.ids.forEach((pid, r) => { if (!mine.has(pid) && !pid.startsWith(`${id}-`)) { keepIds.push(pid); keepRows.push(old.subarray(r * d, (r + 1) * d)); } });
  const data = new Int8Array((keepIds.length + pages.length) * d);
  keepRows.forEach((row, r) => data.set(row, r * d));
  let clipped = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!, rel = `books/${id}/ch${cc}/p${String(p.n).padStart(3, '0')}.jpg`;
    const v = await embedImage(await pagePicture((await libFiles.read(rel))!), { label: 'page-vectors' });
    // the same scale as the rows that are already there: one scale serves the whole file
    for (let j = 0; j < d; j++) { const q = Math.round(v[j]! * meta.scale); if (Math.abs(q) > 127) clipped++; data[(keepIds.length + i) * d + j] = Math.max(-127, Math.min(127, q)); }
    // how close is the nearest page that is already in the library? (a page of ours must not look like another)
    const near = live.vectors.nearest(v, 2).filter((x) => !mine.has(x.id))[0];
    console.log(`  ${p.id}  nearest other page: ${near ? `${near.id} ${near.score.toFixed(3)}` : 'none'}`);
  }
  const now = new Date();
  const version = `p${now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`;
  const pointer = await writePageVectors(files, { format: 1, version, builtAt: now.toISOString(), model: config.embedModel, dims: d, scale: meta.scale, ids: [...keepIds, ...pages.map((p) => p.id)] }, data);
  console.log(`page vectors ${version}: ${pointer.rows} rows (${keepIds.length} kept + ${pages.length} of this book)${clipped ? `, ${clipped} numbers clipped` : ''}; before: ${live.pointer.version} with ${live.pointer.rows}`);
  const B = 'gs://cheerio-app-living-book/library', L = libFiles.home;
  console.log(`\nTo put it live (the pointer last):\n  gcloud storage rsync -r ${L}/books/${id} ${B}/books/${id}\n  gcloud storage cp ${L}/${catRel} ${B}/${catRel}\n  gcloud storage cp ${L}/index/${pointer.vectors} ${L}/index/${pointer.meta} ${B}/index/pages/\n  gcloud storage cp ${L}/index/pages/current.json ${B}/index/pages/current.json\nTo go back: copy the old pointer again (version ${live.pointer.version}).`);
}
