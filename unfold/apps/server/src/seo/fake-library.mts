// Development only: a fake two-book library in the real layout (see library/files.ts), for trying the SEO tags,
// the sitemap and the share cards before the real books exist. Never point it at data/library.
//
//   pnpm exec tsx src/seo/fake-library.mts <empty folder>     then run the server with LIBRARY_DIR=<that folder>
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { LibBook, LibCatalog, LibChapter, LibPage } from '@living-book/scene';
import { pageIdOf } from '@living-book/scene';

const out = process.argv[2];
if (!out || path.resolve(out).includes(`${path.sep}data${path.sep}library`)) {
  console.error('usage: fake-library.mts <empty folder outside data/library>');
  process.exit(1);
}
const url = (rel: string) => `/api/lib/files/${rel}`;
const write = (rel: string, b: Buffer | string) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };

async function picture(w: number, h: number, label: string, colour: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>
    <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 4}" fill="none" stroke="${colour}" stroke-width="8"/>
    <path d="M ${w * 0.15} ${h * 0.8} L ${w * 0.85} ${h * 0.2}" stroke="#2d2d2d" stroke-width="5"/>
    <text x="20" y="40" font-size="28" fill="#2d2d2d">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}

const books: LibBook[] = [
  { id: 'fksc1', source: 'ncert', title: 'Science', spineTitle: 'Science 10', publisher: 'NCERT', classLevel: 10, subject: 'science', subjectLabel: 'Science', language: 'en', chapters: [], pageCount: 0, ready: true, credit: '© NCERT', sourceUrl: 'https://ncert.nic.in/textbook.php' },
  { id: 'fkhv1', source: 'ncert', title: 'वसंत भाग 1', publisher: 'NCERT', classLevel: 6, subject: 'hindi', subjectLabel: 'Hindi', language: 'hi', chapters: [], pageCount: 0, ready: true, credit: '© NCERT' },
];
const chapters: Record<string, { title: string; summary?: string; topics: string[] }[]> = {
  fksc1: [
    { title: 'Light: Reflection and Refraction', summary: 'How light bounces off mirrors and bends when it passes from one material into another.', topics: ['reflection', 'spherical mirrors', 'refraction', 'lenses'] },
    { title: 'Electricity', topics: ['current', 'potential difference', "Ohm's law", 'resistance in series and parallel'] },
    { title: 'Magnetic "Effects" of <Current> & More', topics: ['magnetic field', 'right-hand rule'] },
  ],
  fkhv1: [
    { title: 'वह चिड़िया जो', topics: ['कविता'] },
    { title: 'बचपन', topics: ['संस्मरण'] },
  ],
};

for (const b of books) {
  let total = 0;
  for (const [i, c] of chapters[b.id]!.entries()) {
    const n = i + 1, cc = String(n).padStart(2, '0');
    const pages: LibPage[] = [];
    for (let p = 1; p <= 3; p++) {
      const id = pageIdOf(b.id, n, p), pp = String(p).padStart(3, '0');
      const rel = `books/${b.id}/ch${cc}/p${pp}`;
      write(`${rel}.jpg`, await picture(1400, 1980, `${b.id} ch${n} p${p}`, '#2d5da1'));
      write(`${rel}.t.webp`, await sharp(await picture(320, 452, `p${p}`, '#2d5da1')).webp().toBuffer());
      write(`${rel}-f1.jpg`, await picture(700, 480, `Fig. ${n}.${p}`, '#ff4d4d'));
      pages.push({
        id, bookId: b.id, chapter: n, n: p, printed: String(100 + n * 10 + p), kind: 'content', title: p === 1 ? c.title : undefined,
        summary: `Page ${p} of ${c.title}.`, concepts: c.topics.slice(0, 2), imageUrl: url(`${rel}.jpg`), thumbUrl: url(`${rel}.t.webp`), w: 1400, h: 1980,
        figures: [{ id: `${id}-f1`, pageId: id, bookId: b.id, chapter: n, label: `Fig. ${n}.${p}`, caption: `A ray of light falling on a mirror (${p})`, kind: p === 2 ? 'graph' : 'diagram', shows: 'A ray of light strikes a plane mirror and bounces off at the same angle.', concepts: ['reflection'], box: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, imageUrl: url(`${rel}-f1.jpg`), w: 700, h: 480, simScore: 3 }],
      });
    }
    total += pages.length;
    const ch: LibChapter = { n, title: c.title, summary: c.summary, topics: c.topics, pageCount: pages.length, bookId: b.id, pages };
    write(`books/${b.id}/ch${cc}.json`, JSON.stringify(ch, null, 1));
    b.chapters.push({ n, title: c.title, pageCount: pages.length, summary: c.summary, topics: c.topics });
  }
  b.pageCount = total;
  b.coverUrl = url(`books/${b.id}/cover.jpg`);
  write(`books/${b.id}/cover.jpg`, await picture(900, 1200, `${b.title} cover`, '#3f7f5f'));
  write(`books/${b.id}/book.json`, JSON.stringify(b, null, 1));
}
const cat: LibCatalog = { version: 'fake-1', updatedAt: new Date().toISOString(), books };
write('catalog.json', JSON.stringify(cat, null, 1));
console.log(`fake library with ${books.length} books in ${out}`);
