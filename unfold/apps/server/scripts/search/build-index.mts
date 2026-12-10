// Builds the search index from the library's files and writes a new version under index/ (see src/search/ixfile.ts).
// Every embedding is cached on disk by the hash of what was embedded, so running this again after more books are
// processed pays only for the new pages, figures and concepts. The server picks up the new version by itself.
//
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local \
//     LIBRARY_DIR=<main>/data/library SPEND_LEDGER=<main>/data/spend/ledger.jsonl SPEND_WHO=search \
//     pnpm exec tsx scripts/search/build-index.mts [--dry] [--figures both|text|image] [--pages both|gist|text]
//                                                 [--concurrency 24] [--no-aliases] [--out <dir>] [--pages-only]
//
// --dry counts the work and prints what it would cost, without calling a model.
// --out writes the version to another folder (a trial) instead of the library's index/.
// --pages-only makes only the page vectors (index/pages/, see src/search/pagevec.ts), not a new search version.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LibCatalog, LibChapter } from '@living-book/scene';
import { config } from '../../src/config.js';
import { embedImage, embedText, withRetry, EMBED_DIMS } from '../../src/embed.js';
import { generateJson } from '../../src/gemini.js';
import { COLLECTIONS, collectionCatalogFile, isListedBook, listedBooksOn } from '../../src/library/catalog.js';
import { libFiles } from '../../src/library/files.js';
import { assertBudget, spentUsd } from '../../src/spend.js';
import { buildDocs, type BuildOptions, type CatalogueBook, type LibrarySnapshot } from '../../src/search/builddocs.js';
import { EmbedCache } from '../../src/search/embcache.js';
import { quantize, writeIndex, type IxMeta } from '../../src/search/ixfile.js';
import { diskIndexFiles, indexFiles } from '../../src/search/ixhome.js';
import { pagePicture, writePageVectors } from '../../src/search/pagevec.js';

const CAP = 30, STOP_AT = 24, WHO = 'search';
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const arg = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] ?? fallback : fallback; };
const DRY = flag('dry');
const opts: BuildOptions = { figures: arg('figures', 'both') as BuildOptions['figures'], pages: arg('pages', 'both') as BuildOptions['pages'] };
const CONC = Number(arg('concurrency', '24'));
const OUT = arg('out', '');
const PAGES_ONLY = flag('pages-only');
if (process.env.SPEND_WHO !== WHO && !PAGES_ONLY) console.warn(`SPEND_WHO is "${process.env.SPEND_WHO ?? ''}", expected "${WHO}"`);
if (libFiles.home.startsWith('gs://')) throw new Error('build the index from a library on disk (set LIBRARY_DIR)');
const CACHE_DIR = process.env.SEARCH_CACHE_DIR || path.join(libFiles.home, '_work', 'embed-cache');
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s] ${s}`);
const pad = (n: number, w: number) => String(n).padStart(w, '0');

async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { for (;;) { const i = next++; if (i >= items.length) return; await fn(items[i]!, i); } }));
}

// ---------------------------------------------------------------- 1. read the library
async function readLibrary(): Promise<LibrarySnapshot> {
  // the school books (catalog.json) and every other hosted collection (catalogs/<collection>.json); a library of open
  // books alone (a trial folder) has no catalog.json
  const school = await libFiles.readJson<LibCatalog>('catalog.json');
  const others = await Promise.all(COLLECTIONS.filter((c) => c.kind === 'open').map((c) => libFiles.readJson<LibCatalog>(collectionCatalogFile(c.id))));
  if (!school && !others.some(Boolean)) throw new Error(`no catalog.json and no catalogs/*.json in ${libFiles.home}`);
  const seen = new Set<string>();
  // listed-only books are left out unless LISTED_BOOKS=1 (the server takes them out of an older index on load too)
  const listed = listedBooksOn();
  const books = [school, ...others].flatMap((c) => c?.books ?? []).filter((b) => (listed || !isListedBook(b)) && !seen.has(b.id) && !!seen.add(b.id));
  const chapters: LibChapter[] = [];
  const text = new Map<string, string>();
  // only books the reader can open: a book still being processed is listed by its chapter titles alone
  for (const b of books.filter((x) => x.ready && x.source !== 'catalogue')) {
    const files = (await libFiles.list(`books/${b.id}`)).filter((f) => /\/ch\d{2}\.json$/.test(f));
    for (const f of files) { const c = await libFiles.readJson<LibChapter>(f); if (c?.pages?.length) chapters.push(c); }
  }
  const pages = chapters.flatMap((c) => c.pages.map((p) => ({ c, p })));
  await pool(pages, 32, async ({ c, p }) => {
    const t = p.text ?? (await libFiles.read(`books/${c.bookId}/ch${pad(c.n, 2)}/p${pad(p.n, 3)}.txt`))?.toString('utf8');
    if (t) text.set(p.id, t);
  });
  const here = path.dirname(fileURLToPath(import.meta.url));
  const catFile = path.resolve(here, '../../src/library/catalogue/books.json');
  const catalogue: CatalogueBook[] = listed && fs.existsSync(catFile) ? JSON.parse(fs.readFileSync(catFile, 'utf8')) : [];
  return { books, chapters, text, catalogue };
}

// ---------------------------------------------------------------- 2. other names for concepts (Hindi, Hinglish)
type AliasFile = Record<string, string[]>;
const ALIAS_FILE = path.join(CACHE_DIR, 'aliases-v2.json');
async function aliasesFor(names: Map<string, string>): Promise<Map<string, string[]>> {
  const have: AliasFile = fs.existsSync(ALIAS_FILE) ? JSON.parse(fs.readFileSync(ALIAS_FILE, 'utf8')) : {};
  const todo = [...names].filter(([k]) => !(k in have));
  fs.mkdirSync(CACHE_DIR, { recursive: true }); // a new library has no cache folder yet
  log(`aliases: ${names.size - todo.length} cached, ${todo.length} to ask for`);
  if (todo.length && !DRY && !flag('no-aliases')) {
    const batches: [string, string][][] = [];
    for (let i = 0; i < todo.length; i += 60) batches.push(todo.slice(i, i + 60));
    let done = 0;
    await pool(batches, 6, async (batch) => {
      if (spentUsd(WHO) >= STOP_AT) return;
      try {
        const r = await withRetry(() => generateJson<{ items: { i: number; hi: string[]; hl: string[] }[] }>({
          model: 'quick', label: 'search-aliases', thinking: 'minimal', temperature: 0, maxTokens: 60 * batch.length + 200,
          system: 'You help a search engine for Indian school textbooks understand students who type in Hindi or Hinglish (Hindi written in Latin letters). For each English concept name give the names a student would type for it. "hl": Hinglish in Latin letters: first the everyday spoken word if there is one (dil for heart, dimag for brain, aankh for eye, bijli for electricity, chumbak for magnet, hawa for wind, paani for water, khoon for blood, gurda for kidney, paudha for plant, suraj for sun), then the textbook Hindi term written in Latin letters (hriday, prakash ka apvartan). "hi": the Hindi term in Devanagari as in Hindi-medium NCERT books, and the everyday word in Devanagari if it differs (हृदय, दिल). Up to three names in each list. Leave a list empty when students would only use the English word (names of people, places, formulas, English grammar terms). Answer with JSON only.',
          parts: [{ text: batch.map(([, n], i) => `${i}. ${n}`).join('\n') }],
          schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, hi: { type: 'array', items: { type: 'string' } }, hl: { type: 'array', items: { type: 'string' } } }, required: ['i', 'hi', 'hl'] } } }, required: ['items'] },
        }));
        const got = new Map((r.json.items ?? []).map((x) => [x.i, x]));
        batch.forEach(([k, n], i) => {
          const x = got.get(i);
          const clean = (xs: unknown) => (Array.isArray(xs) ? xs : []).map((s) => String(s).trim()).filter((s) => s && s.length <= 48 && s.toLowerCase() !== n.toLowerCase());
          have[k] = [...new Set([...clean(x?.hl), ...clean(x?.hi)])].slice(0, 6);
        });
      } catch (e: any) { log(`aliases: a batch failed (${String(e?.message || e).slice(0, 120)})`); }
      done += batch.length;
      if (done % 600 < 60) log(`aliases: ${done}/${todo.length}`);
      fs.writeFileSync(`${ALIAS_FILE}.tmp`, JSON.stringify(have)); fs.renameSync(`${ALIAS_FILE}.tmp`, ALIAS_FILE);
    });
  }
  return new Map(Object.entries(have).filter(([k, v]) => names.has(k) && v.length));
}

// ---------------------------------------------------------------- page vectors
// Every page that can have a lesson, as one picture embedding, for recognising a photo of a printed page
// (library/match.ts). Cached by the bytes of the page image, so a rebuild pays only for new pages.
const NO_LESSON = new Set(['cover', 'blank']);
// Pages for notes ("Notes", "Noodles", lined or dotted sheets, graph paper) have almost no words and no figure: they
// look alike in every book, so a photo of one would be confirmed as another (measured: a Notes page of one book against
// another's, 0.94 and 0.69). Pages that are nearly the same picture as another page (a tangram sheet printed in two
// books) cannot be told apart either. Both are left out: such a page is never named.
const wordsOn = (text: string | undefined) => (text ?? '').replace(/Reprint\s*\d{4}-\d{2}/gi, '').replace(/\b(notes|graph paper)\b/gi, '').replace(/\s+/g, '').length;
const forNotes = (p: LibChapter['pages'][number]) => p.kind === 'other' && !p.figures.length && /\b(blank|lined|dot grid|notes page|doodles)\b/i.test(p.summary ?? '');
const TWIN = 0.985;
async function buildPageVectors(lib: LibrarySnapshot) {
  // a sheet to cut out or draw on (an activity or other page with almost no words) is confirmed against blank pages
  // too (measured: a doodle page against a cone's net, 0.71), so a page with a figure must be a page of the lesson
  const pages = lib.chapters.flatMap((c) => c.pages.filter((p) => !NO_LESSON.has(p.kind) && !forNotes(p) && (wordsOn(lib.text.get(p.id)) >= 40 || (p.figures.length > 0 && p.kind !== 'activity' && p.kind !== 'other'))).map((p) => ({ id: p.id, subject: lib.books.find((b) => b.id === c.bookId)?.subject ?? '', rel: `books/${c.bookId}/ch${pad(c.n, 2)}/p${pad(p.n, 3)}.jpg` })));
  const pcache = new EmbedCache(path.join(CACHE_DIR, 'pages'), config.embedModel, EMBED_DIMS);
  const keys = new Map<string, string>();
  await pool(pages, 32, async (p) => { const b = await libFiles.read(p.rel); if (b) keys.set(p.id, pcache.key('image', b)); });
  const todo = pages.filter((p) => keys.has(p.id) && !pcache.get(keys.get(p.id)!));
  log(`page vectors: ${pages.length} pages, ${keys.size} with an image, ${todo.length} to embed, about $${(todo.length * config.embedImageUsd).toFixed(3)}`);
  if (DRY) { pcache.close(); return; }
  let made = 0, failed = 0;
  await pool(todo, CONC, async (p) => {
    try {
      const b = await libFiles.read(p.rel);
      if (!b) return;
      pcache.put(keys.get(p.id)!, await withRetry(async () => embedImage(await pagePicture(b), { label: 'page-vectors' }), 6));
    } catch (e: any) { failed++; if (failed < 6) log(`a page failed: ${String(e?.message || e).slice(0, 140)}`); }
    if (++made % 500 === 0) log(`page vectors: ${made}/${todo.length}`);
  });
  pcache.close();
  const have = pages.map((p) => ({ ...p, v: keys.has(p.id) ? pcache.get(keys.get(p.id)!) : undefined })).filter((p): p is typeof p & { v: Float32Array } => !!p.v);
  // twins: compared within a subject (templates repeat between the books of one subject), every pair once
  const twins = new Set<string>();
  for (const subject of new Set(have.map((p) => p.subject))) {
    const g = have.filter((p) => p.subject === subject);
    for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) {
      const x = g[a]!.v, y = g[b]!.v;
      let s = 0;
      for (let j = 0; j < EMBED_DIMS; j++) s += x[j]! * y[j]!;
      if (s >= TWIN) { twins.add(g[a]!.id); twins.add(g[b]!.id); }
    }
  }
  if (twins.size) log(`page vectors: ${twins.size} pages left out that look the same as another page (${[...twins].slice(0, 8).join(', ')}${twins.size > 8 ? ', ...' : ''})`);
  const ids: string[] = [], vecs: Float32Array[] = [];
  for (const p of have) if (!twins.has(p.id)) { ids.push(p.id); vecs.push(p.v); }
  const { data, scale } = quantize(vecs, EMBED_DIMS);
  const now = new Date();
  const version = `p${now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`;
  const files = OUT ? diskIndexFiles(OUT) : indexFiles();
  await writePageVectors(files, { format: 1, version, builtAt: now.toISOString(), model: config.embedModel, dims: EMBED_DIMS, scale, ids }, data);
  log(`wrote ${files.home}/pages/${version}: ${ids.length} pages (${failed} failed)`);
  // keep the live version and the one before it
  const dir = path.join(files.home, 'pages');
  if (!files.home.startsWith('gs://') && fs.existsSync(dir)) {
    const versions = [...new Set(fs.readdirSync(dir).map((f) => /^(p\d{8}-\d{6})\.(json|bin)$/.exec(f)?.[1]).filter((v): v is string => !!v))].sort();
    for (const old of versions.slice(0, -2)) for (const ext of ['json', 'bin']) fs.rmSync(path.join(dir, `${old}.${ext}`), { force: true });
  }
}

// ---------------------------------------------------------------- main
assertBudget(CAP, WHO);
log(`library ${libFiles.home}; cache ${CACHE_DIR}; figures=${opts.figures} pages=${opts.pages}`);
const lib = await readLibrary();
log(`read ${lib.books.filter((b) => b.ready).length} ready books, ${lib.chapters.length} chapters, ${lib.chapters.reduce((s, c) => s + c.pages.length, 0)} pages, ${lib.text.size} page texts, ${lib.catalogue.filter((b) => b.verified).length} catalogue books`);

if (PAGES_ONLY) { await buildPageVectors(lib); process.exit(0); }

const first = buildDocs(lib, opts);
const names = new Map<string, string>();
for (const d of first.docs) if (d.t === 'concept') names.set(d.key, d.title);
opts.aliases = await aliasesFor(names);
const built = buildDocs(lib, opts);
log(`documents: ${Object.entries(built.counts).map(([k, v]) => `${v} ${k}`).join(', ')}`);

const cache = new EmbedCache(CACHE_DIR, config.embedModel, EMBED_DIMS);
const keys: string[] = [];
let newText = 0, newChars = 0, newImages = 0;
for (let i = 0; i < built.jobs.length; i++) {
  const j = built.jobs[i]!;
  let key: string;
  if (j.image) {
    const b = await libFiles.read(j.image);
    if (!b) { keys.push(''); continue; }
    key = cache.key('image', b);
    if (!cache.get(key)) newImages++;
  } else {
    key = cache.key('text', j.text ?? '');
    if (!cache.get(key)) { newText++; newChars += (j.text ?? '').length; }
  }
  keys.push(key);
}
const estUsd = (newChars / 4) * (config.prices[config.embedModel]?.in ?? 0.2) / 1e6 + newImages * config.embedImageUsd;
log(`embeddings: ${built.jobs.length} rows, ${cache.size} in the cache; to make: ${newText} texts (${(newChars / 1e6).toFixed(2)}M characters) and ${newImages} pictures, about $${estUsd.toFixed(3)}; search has spent $${spentUsd(WHO).toFixed(3)}`);
if (DRY) { cache.close(); await buildPageVectors(lib); process.exit(0); }

// ---------------------------------------------------------------- 3. embed what the cache does not have
const todo = built.jobs.map((j, i) => i).filter((i) => keys[i] && !cache.get(keys[i]!));
let made = 0, failed = 0, stopped = false;
await pool(todo, CONC, async (i) => {
  if (stopped) return;
  if (made % 400 === 0 && spentUsd(WHO) >= STOP_AT) { stopped = true; log(`stopping: search spend reached $${STOP_AT}`); return; }
  const j = built.jobs[i]!;
  try {
    const img = j.image ? await libFiles.read(j.image) : null; // read again rather than hold every picture in memory
    const v = await withRetry(() => (img ? embedImage(img, { label: 'search-index' }) : embedText(j.text ?? '', { label: 'search-index' })), 6);
    cache.put(keys[i]!, v);
  } catch (e: any) { failed++; if (failed < 6) log(`a row failed: ${String(e?.message || e).slice(0, 140)}`); }
  if (++made % 500 === 0) log(`embedded ${made}/${todo.length}`);
});
cache.close();
log(`embedded ${made - failed} new rows (${failed} failed)${stopped ? ', stopped early' : ''}`);
if (stopped) throw new Error('budget stop: the index was not written');

// ---------------------------------------------------------------- 4. write the version
const rowDoc: number[] = [], rowKind: number[] = [], vecs: Float32Array[] = [];
built.jobs.forEach((j, i) => { const v = keys[i] ? cache.get(keys[i]!) : undefined; if (v) { rowDoc.push(j.doc); rowKind.push(j.kind); vecs.push(v); } });
const { data, scale } = quantize(vecs, EMBED_DIMS);
const now = new Date();
const version = `v${now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`;
const meta: IxMeta = { format: 1, version, builtAt: now.toISOString(), model: config.embedModel, dims: EMBED_DIMS, scale, books: built.books, docs: built.docs, rowDoc, rowKind, paths: built.paths };
const files = OUT ? diskIndexFiles(OUT) : indexFiles();
const pointer = await writeIndex(files, meta, data, { ...built.counts, rows: rowDoc.length });
log(`wrote ${files.home}/${version}: ${pointer.docs} documents, ${pointer.rows} rows, ${(pointer.bytes / 1e6).toFixed(1)} MB of vectors`);

// keep the live version and the two before it; older ones are removed (only on disk, and only our own folders)
const home = files.home;
if (!home.startsWith('gs://') && fs.existsSync(home)) {
  const versions = fs.readdirSync(home).filter((d) => /^v\d{8}-\d{6}$/.test(d)).sort();
  for (const old of versions.slice(0, -3)) if (old !== version) fs.rmSync(path.join(home, old), { recursive: true, force: true });
}
await buildPageVectors(lib);
log(`done; search has spent $${spentUsd(WHO).toFixed(3)} in all`);
