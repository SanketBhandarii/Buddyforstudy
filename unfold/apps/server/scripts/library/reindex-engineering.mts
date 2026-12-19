// Rebuild the Living Engineering search index from the rendered real textbook library in data/library/.
// Run from apps/server: ./node_modules/.bin/tsx.cmd scripts/library/reindex-engineering.mts
import '../../src/env.js';
import fs from 'node:fs';
import path from 'node:path';
import type { LibBook, LibChapter } from '@living-book/scene';
import { config } from '../../src/config.js';
import { EMBED_DIMS, normalize } from '../../src/embed.js';
import { bookFile, chapterFile, COLLECTIONS, collectionCatalogFile, pageFile } from '../../src/library/catalog.js';
import { libFiles } from '../../src/library/files.js';
import { catalog as catalogSchema, book as bookSchema, chapter as chapterSchema } from '../../src/library/ingest/schema.js';
import { buildDocs } from '../../src/search/builddocs.js';
import { quantize, writeIndex, type IxMeta } from '../../src/search/ixfile.js';
import { indexFiles } from '../../src/search/ixhome.js';

function deterministicVec(text: string, dims = EMBED_DIMS): Float32Array {
  const v = new Float32Array(dims);
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) h = Math.imul(h ^ tok.charCodeAt(i), 16777619);
    for (let k = 0; k < 4; k++) {
      const idx = Math.abs(h + k * 7919) % dims;
      v[idx] = (v[idx] ?? 0) + ((h & 1) ? 1 : -1);
    }
  }
  return normalize(v);
}

async function main() {
  const allBooks: LibBook[] = [];
  const allChapters: LibChapter[] = [];
  const allText = new Map<string, string>();
  const booksRoot = path.join(libFiles.home, 'books');

  const activeIds = new Set<string>();
  for (const col of COLLECTIONS) {
    const rawCat = await libFiles.readJson(collectionCatalogFile(col.id));
    if (rawCat) {
      const parsed = catalogSchema.parse(rawCat);
      for (const b of parsed.books) activeIds.add(b.id);
    }
  }
  const bookDirs = activeIds.size > 0 ? Array.from(activeIds) : fs.readdirSync(booksRoot);

  for (const dir of bookDirs) {
    const rawBook = await libFiles.readJson<LibBook>(bookFile(dir));
    if (!rawBook) continue;
    bookSchema.parse(rawBook);
    allBooks.push(rawBook);
    for (const ref of rawBook.chapters) {
      const ch = await libFiles.readJson<LibChapter>(chapterFile(rawBook.id, ref.n));
      if (!ch) continue;
      chapterSchema.parse(ch);
      allChapters.push(ch);
      for (const p of ch.pages) {
        const txt = (await libFiles.read(pageFile(rawBook.id, ref.n, p.n, '.txt')))?.toString('utf8');
        if (txt) allText.set(p.id, txt);
      }
    }
  }

  const built = buildDocs({ books: allBooks, chapters: allChapters, text: allText, catalogue: [] }, { figures: 'text', pages: 'both' });
  const textJobs = built.jobs.map((j) => j.text ?? built.docs[j.doc]!.title);
  const vectors = textJobs.map((t) => deterministicVec(t));
  const { data, scale } = quantize(vectors, EMBED_DIMS);
  const meta: IxMeta = {
    format: 1,
    version: `eng-${Date.now()}`,
    builtAt: new Date().toISOString(),
    model: config.embedModel,
    dims: EMBED_DIMS,
    scale,
    books: built.books,
    docs: built.docs,
    rowDoc: built.jobs.map((j) => j.doc),
    rowKind: built.jobs.map((j) => j.kind),
    paths: built.paths,
  };
  await writeIndex(indexFiles(), meta, data, built.counts);
  console.log(`[reindex] indexed ${allBooks.length} books, ${allChapters.length} chapters, ${built.docs.length} search docs, ${built.jobs.length} vectors into ${libFiles.home}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
