// A small stand-in library in the real layout (see src/library/files.ts), for building the search before the real
// books are processed. It uses the fourteen NCERT sample pages in eval/pages-ncert: a model reads each page once
// (title, summary, concepts, text, figures with boxes) and the answer is kept, so a second run costs nothing.
// The output holds NCERT pages: write it to a folder that git ignores (the default is <worktree>/data/fake-library).
//
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local SPEND_LEDGER=<ledger> SPEND_WHO=search \
//     pnpm exec tsx scripts/search/fake-library.mts --pages <main>/eval/pages-ncert [--out <dir>]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { generateJson, imagePart } from '../../src/gemini.js';
import { assertBudget } from '../../src/spend.js';
import { pageIdOf, type LibBook, type LibCatalog, type LibChapter, type LibFigure, type LibFigureKind, type LibPage, type LibPageKind, type LibSubject } from '@living-book/scene';

const arg = (name: string, fallback = '') => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] ?? fallback : fallback; };
const OUT = path.resolve(arg('out', '../../data/fake-library'));
const PAGES = path.resolve(arg('pages', '../../eval/pages-ncert'));
if (!fs.existsSync(PAGES)) throw new Error(`no page images at ${PAGES}: pass --pages <main checkout>/eval/pages-ncert`);

type BookSpec = { id: string; title: string; classLevel: number; subject: LibSubject; subjectLabel: string; language: 'en' | 'hi'; chapters: string[]; pages: Record<number, string[]> };
// Chapter lists are the real ones; only the chapters named in `pages` have pages here (as in a book half processed).
const BOOKS: BookSpec[] = [
  { id: 'jesc1', title: 'Science', classLevel: 10, subject: 'science', subjectLabel: 'Science', language: 'en',
    chapters: ['Chemical Reactions and Equations', 'Acids, Bases and Salts', 'Metals and Non-metals', 'Carbon and its Compounds', 'Life Processes', 'Control and Coordination', 'How do Organisms Reproduce?', 'Heredity', 'Light: Reflection and Refraction', 'The Human Eye and the Colourful World', 'Electricity', 'Magnetic Effects of Electric Current', 'Our Environment'],
    pages: { 9: ['ncert-c10-science-refraction-slab'], 11: ['ncert-c10-science-ohms-law', 'ncert-c10-science-resistors-series'] } },
  { id: 'jemh1', title: 'Mathematics', classLevel: 10, subject: 'maths', subjectLabel: 'Mathematics', language: 'en',
    chapters: ['Real Numbers', 'Polynomials', 'Pair of Linear Equations in Two Variables', 'Quadratic Equations', 'Arithmetic Progressions', 'Triangles', 'Coordinate Geometry', 'Introduction to Trigonometry', 'Some Applications of Trigonometry', 'Circles', 'Areas Related to Circles', 'Surface Areas and Volumes', 'Statistics', 'Probability'],
    pages: { 6: ['ncert-c10-maths-proportionality', 'ncert-c10-maths-lamppost-shadow'] } },
  { id: 'gecu1', title: 'Curiosity', classLevel: 7, subject: 'science', subjectLabel: 'Science', language: 'en',
    chapters: ['The Ever-Evolving World of Science', 'Exploring Substances: Acidic, Basic and Neutral', 'Electricity: Circuits and their Components', 'The World of Metals and Non-metals', 'Changes Around Us: Physical and Chemical', 'Adolescence: A Stage of Growth and Change', 'Heat Transfer in Nature', 'Measurement of Time and Motion', 'Life Processes in Animals', 'Life Processes in Plants', 'Light: Shadows and Reflections', 'Earth, Moon and the Sun'],
    pages: { 8: ['ncert-c7-science-pendulum', 'ncert-c7-science-distance-time-graph'] } },
  { id: 'jeff1', title: 'First Flight', classLevel: 10, subject: 'english', subjectLabel: 'English', language: 'en',
    chapters: ['A Letter to God', 'Nelson Mandela: Long Walk to Freedom', 'Two Stories about Flying', 'From the Diary of Anne Frank', 'Glimpses of India', 'Mijbil the Otter', 'Madam Rides the Bus', 'The Sermon at Benares', 'The Proposal'],
    pages: { 1: ['ncert-c10-english-letter-to-god'] } },
  { id: 'cesa1', title: 'Santoor', classLevel: 3, subject: 'english', subjectLabel: 'English', language: 'en',
    chapters: ['Colours', 'Badal and Moti', 'Best Friends', 'Out in the Garden', 'Talking Toys', 'Paper Boats', 'The Big Laddoo', 'Thank God', 'Madhu\'s Wish', 'Night', 'Chanda Mama Counts the Stars', 'Chandrayaan'],
    pages: { 2: ['ncert-c3-english-picture-story-1', 'ncert-c3-english-picture-story-2'] } },
  { id: 'aemr1', title: 'Mridang', classLevel: 1, subject: 'english', subjectLabel: 'English', language: 'en',
    chapters: ['Two Little Hands', 'Greetings', 'Picture Time', 'The Cap-seller and the Monkeys', 'A Farm', 'Fun with Pictures', 'The Food We Eat', 'The Four Seasons', 'Anandi\'s Rainbow'],
    pages: { 1: ['ncert-c1-english-two-little-hands'] } },
  { id: 'ahsr1', title: 'Sarangi', classLevel: 1, subject: 'hindi', subjectLabel: 'Hindi', language: 'hi',
    chapters: ['मीना का परिवार', 'दादा-दादी', 'रीना का दिन', 'रानी भी', 'मिठाई', 'तीन साथी', 'वाह, मेरे घोड़े!', 'खतरे में साँप', 'आलू की सड़क', 'झूलम-झूली', 'भुट्टे', 'फूली रोटी', 'मेला', 'बरखा और मेघा', 'होली', 'जन्मदिन पर पेड़ लगाओ', 'हवा', 'कितनी प्यारी है ये दुनिया', 'चंदा मामा'],
    pages: { 1: ['ncert-c1-hindi-meena-family'], 19: ['ncert-c1-hindi-chanda-mama'] } },
  { id: 'chve1', title: 'Veena', classLevel: 3, subject: 'hindi', subjectLabel: 'Hindi', language: 'hi',
    chapters: ['सीखो', 'चींटी', 'कितने पैर?', 'बया हमारी चिड़िया रानी!', 'आम का पेड़', 'बीरबल की खिचड़ी', 'मित्र को पत्र', 'चतुर गीदड़', 'प्रकृति पर्व: फूलदेई', 'रस्साकशी', 'एक जादुई पिटारा', 'अपना-अपना काम', 'पेड़ों की अम्मा: थिमक्का', 'किसान की होशियारी', 'भारत', 'चंद्रयान', 'बोलने वाली माँद', 'हम अनेक किंतु एक'],
    pages: { 1: ['ncert-c3-hindi-seekho-poem'] } },
  // listed on the shelves, not processed yet
  { id: 'fees1', title: 'Exploring Society: India and Beyond', classLevel: 6, subject: 'social-science', subjectLabel: 'Social Science', language: 'en',
    chapters: ['Locating Places on the Earth', 'Oceans and Continents', 'Landforms and Life', 'Timeline and Sources of History', 'India, That Is Bharat', 'The Beginnings of Indian Civilisation', 'India\'s Cultural Roots', 'Unity in Diversity, or Many in the One', 'Family and Community', 'Grassroots Democracy: Governance', 'Grassroots Democracy: Local Government in Rural Areas', 'Grassroots Democracy: Local Government in Urban Areas', 'The Value of Work', 'Economic Activities Around Us'], pages: {} },
  { id: 'aejm1', title: 'Joyful Mathematics', classLevel: 1, subject: 'maths', subjectLabel: 'Mathematics', language: 'en',
    chapters: ['Finding the Furry Cat!', 'What is Long? What is Round?', 'Mango Treat', 'Making 10', 'How Many?', 'Vegetable Farm', 'Lina\'s Family', 'Fun with Numbers', 'Utsav', 'How do I Spend my Day?', 'How Many Times?', 'How Much Can We Spend?', 'So Many Toys'], pages: {} },
];

type Extract = {
  title?: string; printed?: string; kind?: LibPageKind; summary?: string; concepts?: string[]; text?: string;
  figures?: { label?: string; caption?: string; kind?: LibFigureKind; shows?: string; concepts?: string[]; box_2d?: number[]; simScore?: number; simIdea?: string }[];
};
const KINDS: LibFigureKind[] = ['diagram', 'graph', 'chart', 'table', 'map', 'photo', 'illustration', 'circuit', 'geometry', 'apparatus', 'flowchart', 'timeline', 'other'];
const schema = { type: 'object', required: ['kind', 'summary', 'concepts', 'text', 'figures'], properties: {
  title: { type: 'string' }, printed: { type: 'string' }, kind: { type: 'string', enum: ['content', 'exercise', 'activity', 'cover', 'contents', 'answers', 'blank', 'other'] },
  summary: { type: 'string' }, concepts: { type: 'array', items: { type: 'string' } }, text: { type: 'string' },
  figures: { type: 'array', items: { type: 'object', required: ['kind', 'shows', 'box_2d', 'simScore'], properties: {
    label: { type: 'string' }, caption: { type: 'string' }, kind: { type: 'string', enum: KINDS }, shows: { type: 'string' }, concepts: { type: 'array', items: { type: 'string' } },
    box_2d: { type: 'array', items: { type: 'integer' } }, simScore: { type: 'integer' }, simIdea: { type: 'string' } } } },
} };
const SYSTEM = `You read one page of an Indian school textbook and describe it for a library. Answer with JSON only.
- title: the main heading on the page, or "" if it has none. printed: the page number printed on the page, or "".
- summary: one or two plain sentences, in English and in your own words, saying what the page teaches.
- concepts: 3 to 6 names of the concepts taught, in English, lower case, short ("ohm's law", "refraction of light").
- text: the page's text in reading order, in the page's own language.
- figures: every diagram, graph, chart, table, map, photo or illustration on the page. For each: label as printed ("Fig. 11.2"), caption as printed, kind, shows (one sentence in English, your own words), concepts (1 to 3), box_2d as [ymin, xmin, ymax, xmax] on a 0-1000 scale tightly around the figure without its caption, simScore from 0 (a static picture) to 4 (a quantity you could vary and watch, like a circuit or a graph), simIdea (one sentence: what could move or be varied; "" when simScore is 0).`;

async function readPage(name: string, bytes: Buffer): Promise<Extract> {
  const keep = path.join(OUT, '_work', 'extract', `${name}.json`);
  if (fs.existsSync(keep)) return JSON.parse(fs.readFileSync(keep, 'utf8')) as Extract;
  assertBudget(30, 'search');
  const r = await generateJson<Extract>({ model: 'understand', label: 'fake-library', thinking: 'low', temperature: 0.2, maxTokens: 6000, system: SYSTEM, schema, parts: [imagePart(bytes), { text: 'Describe this page.' }] });
  fs.mkdirSync(path.dirname(keep), { recursive: true });
  fs.writeFileSync(keep, JSON.stringify(r.json, null, 1));
  console.log(`  read ${name}: ${r.json.figures?.length ?? 0} figures, $${r.usage.costUsd.toFixed(4)}, ${r.usage.ms} ms`);
  return r.json;
}

const url = (rel: string) => `/api/lib/files/${rel}`;
const put = (rel: string, bytes: Buffer | string) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const catalog: LibCatalog = { version: `fake-${Date.now()}`, updatedAt: new Date().toISOString(), books: [] };
for (const spec of BOOKS) {
  const ready = Object.keys(spec.pages).length > 0;
  const book: LibBook = {
    id: spec.id, source: 'ncert', title: spec.title, spineTitle: `${spec.title} ${spec.classLevel}`.slice(0, 28), publisher: 'NCERT', classLevel: spec.classLevel, subject: spec.subject,
    subjectLabel: spec.subjectLabel, language: spec.language, board: 'CBSE', edition: 'current', chapters: [], pageCount: 0, ready,
    sourceUrl: `https://ncert.nic.in/textbook.php?${spec.id}=0-${spec.chapters.length}`, credit: '© NCERT',
  };
  for (let ci = 0; ci < spec.chapters.length; ci++) {
    const n = ci + 1, cc = String(n).padStart(2, '0');
    const names = spec.pages[n] ?? [];
    const pages: LibPage[] = [];
    const topics = new Set<string>();
    for (let pi = 0; pi < names.length; pi++) {
      const name = names[pi]!, ppp = String(pi + 1).padStart(3, '0');
      const src = fs.readFileSync(path.join(PAGES, `${name}.jpg`));
      const meta = await sharp(src).metadata();
      const W = meta.width!, H = meta.height!;
      const ex = await readPage(name, src);
      const base = `books/${spec.id}/ch${cc}/p${ppp}`;
      const pageId = pageIdOf(spec.id, n, pi + 1);
      put(`${base}.jpg`, src);
      put(`${base}.t.webp`, await sharp(src).resize({ width: 320 }).webp({ quality: 72 }).toBuffer());
      put(`${base}.txt`, ex.text ?? '');
      const figures: LibFigure[] = [];
      for (const f of ex.figures ?? []) {
        const b = f.box_2d ?? [];
        if (b.length !== 4) continue;
        const x = clamp01(b[1]! / 1000), y = clamp01(b[0]! / 1000), w = clamp01(b[3]! / 1000) - x, h = clamp01(b[2]! / 1000) - y;
        if (w < 0.06 || h < 0.04) continue;
        const k = figures.length + 1;
        const px = { left: Math.round(x * W), top: Math.round(y * H), width: Math.max(8, Math.min(W - Math.round(x * W), Math.round(w * W))), height: Math.max(8, Math.min(H - Math.round(y * H), Math.round(h * H))) };
        const crop = await sharp(src).extract(px).jpeg({ quality: 88 }).toBuffer();
        put(`${base}-f${k}.jpg`, crop);
        put(`${base}-f${k}.t.webp`, await sharp(crop).resize({ width: 320, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer());
        figures.push({
          id: `${pageId}-f${k}`, pageId, bookId: spec.id, chapter: n, label: f.label || undefined, caption: f.caption || undefined, kind: KINDS.includes(f.kind as LibFigureKind) ? (f.kind as LibFigureKind) : 'other',
          shows: f.shows ?? '', concepts: (f.concepts ?? []).slice(0, 4), box: { x, y, w, h }, imageUrl: url(`${base}-f${k}.jpg`), thumbUrl: url(`${base}-f${k}.t.webp`), w: px.width, h: px.height,
          simScore: Math.min(4, Math.max(0, Math.round(f.simScore ?? 0))), simIdea: f.simIdea || undefined,
        });
      }
      for (const c of ex.concepts ?? []) topics.add(c);
      pages.push({ id: pageId, bookId: spec.id, chapter: n, n: pi + 1, printed: ex.printed || undefined, kind: ex.kind ?? 'content', title: ex.title || undefined, summary: ex.summary, concepts: ex.concepts ?? [], imageUrl: url(`${base}.jpg`), thumbUrl: url(`${base}.t.webp`), w: W, h: H, figures });
    }
    const ref = { n, title: spec.chapters[ci]!, pageCount: pages.length, ...(pages.length ? { summary: pages[0]!.summary, topics: [...topics].slice(0, 8) } : {}) };
    book.chapters.push(ref);
    book.pageCount += pages.length;
    if (pages.length) put(`books/${spec.id}/ch${cc}.json`, JSON.stringify({ ...ref, bookId: spec.id, pages } satisfies LibChapter));
  }
  if (ready) {
    const first = Object.values(spec.pages)[0]![0]!;
    put(`books/${spec.id}/cover.jpg`, fs.readFileSync(path.join(PAGES, `${first}.jpg`)));
    book.coverUrl = url(`books/${spec.id}/cover.jpg`);
  }
  put(`books/${spec.id}/book.json`, JSON.stringify(book));
  catalog.books.push(book);
  console.log(`${spec.id}: ${book.chapters.length} chapters, ${book.pageCount} pages${ready ? '' : ' (listed only)'}`);
}
put('catalog.json', JSON.stringify(catalog));
console.log(`wrote ${OUT}`);
