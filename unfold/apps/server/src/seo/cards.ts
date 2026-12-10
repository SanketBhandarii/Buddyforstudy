// Share cards: the 1200 x 630 picture a link preview shows (WhatsApp, X, Slack...). Drawn like the app: warm paper
// with a dot grid, a wobbly pencil border, a post-it with what it is, the title in Kalam, a red marker stroke, the
// picture pinned on with tape, and the wordmark.
//
//   /og/home.jpg  /og/s/<name>.jpg  /og/b/<bookId>.jpg  /og/c/<bookId>/<n>.jpg  /og/p/<pageId>.jpg
//   /og/d/<figureId>.jpg  /og/x/<lessonId>.jpg  /og/st/<storyId>.jpg
//
// Cards are made from ids only (never from text in the address), kept in memory by size, and made two at a time.
import './fonts.js';
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { parsePageId } from '@living-book/scene';
import type { BookFacts, Facts } from './data.js';
import { ID_RE, visibleCatalog } from './data.js';
import { plain } from './escape.js';
import { bookName, STATIC_CARDS } from './meta.js';
import { TtlCache } from './cache.js';
import { fontsDir } from './fonts.js';

export const W = 1200, H = 630;
const C = { paper: '#fdfbf7', paperDeep: '#e5e0d8', pencil: '#2d2d2d', pencilSoft: '#6b6967', marker: '#ff4d4d', pen: '#2d5da1', postit: '#fff9c4', white: '#ffffff' };

export type CardSpec = {
  tag: string;              // on the post-it: "Class 10 Science"
  title: string;
  sub?: string;
  picture?: Buffer | null;  // pinned on the right
  pictureNote?: string;     // under the picture: the book's own credit ("© NCERT", "© OpenStax, CC BY 4.0")
  drawnCover?: { title: string; top?: string; bottom?: string; colour: string };
  seed: string;
};

// ---- small drawing helpers

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
}

// The app's wobbly borders are CSS border-radius with uneven elliptical corners (see --wobbly in index.css). The same
// shapes as SVG paths, so the cards look like the site.
const RADII: number[][] = [
  [255, 15, 225, 15, 15, 225, 15, 255],   // --wobbly
  [15, 255, 15, 225, 225, 15, 255, 15],   // --wobbly-md
  [18, 120, 14, 110, 110, 14, 120, 18],   // --wobbly-sm
];

/** A box with the app's wobbly corners. `kind` picks the variant (by default, from the seed). */
export function wobblyRect(x: number, y: number, w: number, h: number, seed: string, _amp = 0, kind?: 0 | 1 | 2): string {
  const [tlx, trx, brx, blx, tly, try_, bry, bly] = RADII[kind ?? Math.floor(rng(seed)() * 3)]!;
  // as CSS does: when the corners would overlap, all radii shrink by the same factor
  const f = Math.min(1, w / (tlx! + trx!), w / (blx! + brx!), h / (tly! + bly!), h / (try_! + bry!));
  const r = (v: number) => (v * f).toFixed(1);
  const n = (v: number) => v.toFixed(1);
  return [
    `M ${n(x + tlx! * f)} ${n(y)}`, `L ${n(x + w - trx! * f)} ${n(y)}`, `A ${r(trx!)} ${r(try_!)} 0 0 1 ${n(x + w)} ${n(y + try_! * f)}`,
    `L ${n(x + w)} ${n(y + h - bry! * f)}`, `A ${r(brx!)} ${r(bry!)} 0 0 1 ${n(x + w - brx! * f)} ${n(y + h)}`,
    `L ${n(x + blx! * f)} ${n(y + h)}`, `A ${r(blx!)} ${r(bly!)} 0 0 1 ${n(x)} ${n(y + h - bly! * f)}`,
    `L ${n(x)} ${n(y + tly! * f)}`, `A ${r(tlx!)} ${r(tly!)} 0 0 1 ${n(x + tlx! * f)} ${n(y)}`, 'Z',
  ].join(' ');
}

const svg = (w: number, h: number, body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const markup = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

type Txt = { data: Buffer; w: number; h: number };
async function text(s: string, opts: { family: 'Kalam Bold' | 'Patrick Hand'; size: number; width: number; colour: string; align?: 'left' | 'centre' }): Promise<Txt> {
  // Patrick Hand has no Devanagari: Hindi goes in Kalam, which has both scripts
  // a number stays on the line of the word before it: "Class 10", never "Class" and then "10"
  s = s.replace(/\b(Class|Chapter|Page|Fig\.|Figure) (\d)/g, '$1\u00a0$2');
  const family = /[ऀ-ॿ]/.test(s) ? 'Kalam Bold' : opts.family;
  const dir = fontsDir();
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${opts.colour}">${markup(s)}</span>`, font: `${family} ${opts.size}`, width: opts.width, rgba: true, wrap: 'word-char', dpi: 72,
      align: opts.align === 'centre' ? 'centre' : 'left', spacing: 0,
      ...(dir ? { fontfile: path.join(dir, family === 'Kalam Bold' ? 'Kalam-Bold.ttf' : 'PatrickHand-Regular.ttf') } : {}),
    },
  }).png().toBuffer({ resolveWithObject: true });
  // never wider than asked, whatever the text: a layer larger than its base cannot be drawn
  if (info.width > opts.width) {
    const cut = await sharp(data).extract({ left: 0, top: 0, width: opts.width, height: info.height }).png().toBuffer();
    return { data: cut, w: opts.width, h: info.height };
  }
  return { data, w: info.width, h: info.height };
}

/** The largest size from `sizes` at which `s` fits in the box; cut at a word when even the smallest does not. */
async function fit(s: string, family: 'Kalam Bold' | 'Patrick Hand', sizes: number[], width: number, maxH: number, colour: string): Promise<Txt> {
  let t: Txt | null = null;
  for (const size of sizes) { t = await text(s, { family, size, width, colour }); if (t.h <= maxH) return t; }
  let words = s.split(' ');
  while (words.length > 2) {
    words = words.slice(0, -1);
    t = await text(`${words.join(' ').replace(/[,;:.\-]+$/, '')}…`, { family, size: sizes[sizes.length - 1]!, width, colour });
    if (t.h <= maxH) return t;
  }
  return t!;
}

async function rotate(img: Buffer, deg: number): Promise<{ data: Buffer; w: number; h: number }> {
  const { data, info } = await sharp(img).rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** A cover we draw ourselves (books we only list, and books whose cover is not in yet): never the publisher's art. */
async function drawnCover(c: NonNullable<CardSpec['drawnCover']>, seed: string): Promise<Buffer> {
  const w = 330, h = 440;
  const title = await fit(c.title, 'Kalam Bold', [44, 38, 32, 28], w - 70, 220, C.white);
  const top = c.top ? await text(c.top, { family: 'Patrick Hand', size: 26, width: w - 70, colour: C.white }) : null;
  const bottom = c.bottom ? await text(c.bottom, { family: 'Kalam Bold', size: 30, width: w - 70, colour: C.pencil }) : null;
  const layers: OverlayOptions[] = [];
  if (top) layers.push({ input: top.data, left: 44, top: 40 });
  layers.push({ input: title.data, left: 44, top: 90 });
  if (bottom) layers.push({ input: bottom.data, left: 44 + Math.round((w - 88 - bottom.w) / 2), top: h - 92 + Math.round((60 - bottom.h) / 2) });
  return sharp(svg(w, h, `
    <rect x="0" y="0" width="${w}" height="${h}" fill="${c.colour}"/>
    <rect x="0" y="0" width="22" height="${h}" fill="rgba(0,0,0,0.18)"/>
    <path d="${wobblyRect(40, h - 96, w - 80, 64, seed, 0, 2)}" fill="${C.postit}" stroke="${C.pencil}" stroke-width="2.5"/>
    <path d="M 40 ${h - 120} q 60 -8 120 0 t 120 0" stroke="rgba(255,255,255,0.7)" stroke-width="3" fill="none" stroke-linecap="round"/>
  `)).composite(layers).png().toBuffer();
}

/** The picture in a white frame with a hard pencil shadow and a strip of tape, tilted a little. */
async function pinned(pic: Buffer, maxW: number, maxH: number, seed: string, tilt: number): Promise<{ data: Buffer; w: number; h: number }> {
  const kind = Math.floor(rng(`${seed}f`)() * 3) as 0 | 1 | 2;
  const sized = await sharp(pic).rotate().resize({ width: maxW - 40, height: maxH - 40, fit: 'inside', withoutEnlargement: false }).flatten({ background: C.white }).png().toBuffer({ resolveWithObject: true });
  const iw = sized.info.width, ih = sized.info.height;
  // the picture is cut to the frame's own corners, as the app's rounded cards do
  const img = await sharp(sized.data).ensureAlpha().composite([{ input: svg(iw, ih, `<path d="${wobblyRect(0, 0, iw, ih, seed, 0, kind)}" fill="#fff"/>`), blend: 'dest-in' }]).png().toBuffer();
  const pad = 12, fw = iw + pad * 2, fh = ih + pad * 2, sh = 8;
  const frame = await sharp(svg(fw + sh + 6, fh + sh + 6, `
    <path d="${wobblyRect(3 + sh, 3 + sh, fw, fh, seed, 0, kind)}" fill="${C.pencil}"/>
    <path d="${wobblyRect(3, 3, fw, fh, seed, 0, kind)}" fill="${C.white}" stroke="${C.pencil}" stroke-width="3"/>
  `)).composite([{ input: img, left: 3 + pad, top: 3 + pad }]).png().toBuffer();
  const tape = svg(150, 44, `<rect x="0" y="0" width="150" height="44" fill="${C.postit}" fill-opacity="0.85" stroke="${C.pencil}" stroke-opacity="0.25" stroke-width="1.5"/>`);
  const tapeR = await rotate(tape, -4);
  const withTape = await sharp({ create: { width: fw + sh + 6, height: fh + sh + 6 + 24, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: frame, left: 0, top: 24 }, { input: tapeR.data, left: Math.round((fw - tapeR.w) / 2), top: 0 }]).png().toBuffer();
  return rotate(withTape, tilt);
}

/** An open book with a red star over it: the picture for pages that have none of their own. */
function doodle(seed: string): Buffer {
  const r = rng(seed);
  const wob = (n: number) => (r() - 0.5) * n;
  return svg(440, 420, `
    <g fill="none" stroke="${C.pencil}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 220 330 C 170 300 90 296 30 316 L 40 120 C 100 100 170 104 220 134 Z" fill="${C.white}"/>
      <path d="M 220 330 C 270 300 350 296 410 316 L 400 120 C 340 100 270 104 220 134 Z" fill="${C.white}"/>
      <path d="M 70 160 C 110 150 150 152 190 168 M 70 200 C 110 190 150 192 190 208 M 70 240 C 110 230 150 232 190 248" stroke-width="3" stroke="${C.pencilSoft}"/>
      <path d="M 250 168 C 290 152 330 150 370 160" stroke-width="3" stroke="${C.pencilSoft}"/>
      <path d="M 262 260 L 300 200 L 330 236 L 368 182" stroke="${C.pen}" stroke-width="5"/>
    </g>
    <path d="M ${330 + wob(6)} 40 l 14 30 l 32 4 l -24 22 l 7 32 l -29 -16 l -29 16 l 7 -32 l -24 -22 l 32 -4 Z" fill="${C.marker}" stroke="${C.pencil}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M 120 80 q 10 -30 40 -36 M 104 60 l -14 -20" fill="none" stroke="${C.marker}" stroke-width="4" stroke-linecap="round"/>
  `);
}

export async function renderCard(spec: CardSpec): Promise<Buffer> {
  const seed = spec.seed;
  let picture: { data: Buffer; w: number; h: number } | null = null;
  const tilt = (rng(seed)() - 0.5) * 5 || 2;
  let src = spec.picture ?? null;
  if (!src && spec.drawnCover) src = await drawnCover(spec.drawnCover, seed);
  if (src) {
    try { picture = await pinned(src, 470, spec.pictureNote ? 470 : 520, seed, tilt); } catch { picture = null; }
  }
  const art = picture ?? await rotate(doodle(seed), -2);
  const textW = 600;

  const tag = await text(plain(spec.tag, 40), { family: 'Kalam Bold', size: 30, width: 420, colour: C.pencil });
  const title = await fit(plain(spec.title, 140), 'Kalam Bold', [70, 62, 56, 50, 44], textW, 250, C.pencil);
  const sub = spec.sub ? await fit(plain(spec.sub, 180), 'Patrick Hand', [36, 32, 30], textW - 20, 118, C.pencilSoft) : null;
  const word = await text('Unfold', { family: 'Kalam Bold', size: 38, width: 500, colour: C.pencil });
  const wordR = await rotate(await sharp(svg(word.w + 50, word.h + 6, `<path d="${wobblyRect(4, 6, 24, 32, seed, 0, 2)}" fill="${C.postit}" stroke="${C.pencil}" stroke-width="3"/>`)).composite([{ input: word.data, left: 44, top: 0 }]).png().toBuffer(), -2);

  const x0 = 78;
  const tagW = tag.w + 44, tagH = tag.h + 20;
  const tagNote = await rotate(await sharp(svg(tagW + 8, tagH + 8, `
    <path d="${wobblyRect(6, 6, tagW, tagH, seed, 0, 2)}" fill="${C.pencil}"/>
    <path d="${wobblyRect(2, 2, tagW, tagH, seed, 0, 2)}" fill="${C.postit}" stroke="${C.pencil}" stroke-width="2.5"/>
  `)).composite([{ input: tag.data, left: 24, top: 12 }]).png().toBuffer(), -3);

  const yTag = 70;
  const yTitle = yTag + tagNote.h + 22;
  const yMark = yTitle + title.h + 10;
  const markW = Math.min(title.w, 300);
  const ySub = yMark + 30;

  const layers: OverlayOptions[] = [
    { input: tagNote.data, left: x0 - 6, top: yTag },
    { input: title.data, left: x0, top: yTitle },
    { input: svg(markW + 20, 26, `<path d="M 6 16 C ${markW * 0.3} 6, ${markW * 0.6} 22, ${markW + 10} 10" stroke="${C.marker}" stroke-width="7" fill="none" stroke-linecap="round"/>`), left: x0 - 4, top: yMark },
  ];
  if (sub && ySub + sub.h < H - 110) layers.push({ input: sub.data, left: x0, top: ySub });
  layers.push({ input: wordR.data, left: x0 - 8, top: H - 66 - wordR.h / 2 | 0 });

  // the picture on the right, centred in its column
  const colX = 700, colW = W - colX - 50;
  const ax = colX + Math.max(0, Math.round((colW - art.w) / 2)), ay = Math.max(30, Math.round((H - art.h - (spec.pictureNote ? 40 : 0)) / 2));
  layers.push({ input: art.data, left: Math.min(ax, W - art.w - 20), top: ay });
  if (spec.pictureNote && picture) {
    const note = await text(spec.pictureNote, { family: 'Patrick Hand', size: 28, width: colW, colour: C.pencil });
    layers.push({ input: note.data, left: colX + Math.round((colW - note.w) / 2), top: Math.min(H - note.h - 34, ay + art.h + 4) });
  }

  const dots = `<pattern id="d" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="${C.paperDeep}"/></pattern>`;
  const base = svg(W, H, `<defs>${dots}</defs><rect width="${W}" height="${H}" fill="${C.paper}"/><rect width="${W}" height="${H}" fill="url(#d)"/>
    <path d="${wobblyRect(22, 22, W - 44, H - 44, seed, 0, 0)}" fill="none" stroke="${C.pencil}" stroke-width="4"/>`);
  return sharp(base).composite(layers).flatten({ background: C.paper }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

// ---- which card for which address

const homePicture = (() => {
  let cached: Buffer | null | undefined;
  return () => {
    if (cached !== undefined) return cached;
    const dirs = [path.resolve('assets/og'), path.resolve('apps/server/assets/og')];
    const dir = fontsDir(); if (dir) dirs.push(path.resolve(dir, '../og'));
    for (const d of dirs) { try { cached = fs.readFileSync(path.join(d, 'home.jpg')); return cached; } catch { /* next */ } }
    cached = null; return cached;
  };
})();

const SUBJECT_COLOURS: Record<string, string> = { maths: C.pen, physics: C.pen, chemistry: '#3f7f5f', biology: '#3f7f5f', science: '#3f7f5f', evs: '#3f7f5f', english: C.marker, hindi: C.marker };
/** The book's name without its class (the post-it says the class). */
const cardBookTitle = (b: BookFacts) => `${b.series && !b.title.includes(b.series) ? `${b.series} ` : ''}${b.title}`.replace(/[\s,]*(for\s+)?class\s*\d+\s*$/i, '') || b.title;
const classTag = (b: BookFacts) => `${b.classLevel ? `Class ${b.classLevel} ` : b.level ? `${b.level} ` : ''}${b.subjectLabel || ''}`.trim() || 'A book';
function coverOf(b: BookFacts) {
  return { title: b.title, top: b.series || b.publisher, bottom: b.classLevel ? `Class ${b.classLevel}` : b.level || undefined, colour: SUBJECT_COLOURS[b.subject] ?? '#8a5a2b' };
}
/** The line under a picture from a book: the book's own credit, else its publisher. */
const creditOf = (b: BookFacts) => b.credit || (b.publisher ? `© ${b.publisher}` : '');

/** What a card address shows, or null when the address is not one of ours (the route then answers 404). */
export async function cardSpecFor(rest: string, facts: Facts): Promise<{ spec: CardSpec; fallback: boolean } | null> {
  const m = /^(home|s\/([a-z0-9-]{1,30})|b\/([A-Za-z0-9_-]{1,80})|c\/([A-Za-z0-9_-]{1,80})\/(\d{1,2})|p\/([A-Za-z0-9_-]{1,100})|d\/([A-Za-z0-9_-]{1,110})|x\/([A-Za-z0-9_-]{1,80})|st\/([A-Za-z0-9_-]{1,80}))\.jpg$/.exec(rest);
  if (!m) return null;
  const home = (): { spec: CardSpec; fallback: boolean } => ({ spec: { ...staticSpec('home'), picture: homePicture() }, fallback: true });
  const staticSpec = (name: string): CardSpec => { const s = STATIC_CARDS[name] ?? STATIC_CARDS.home!; return { tag: s.tag, title: s.title, sub: s.sub, seed: name }; };

  if (m[1] === 'home') return { spec: { ...staticSpec('home'), picture: homePicture() }, fallback: false };
  if (m[2]) return STATIC_CARDS[m[2]] ? { spec: staticSpec(m[2]), fallback: false } : null;

  const bookId = m[3] ?? m[4];
  if (bookId) {
    const book = (await visibleCatalog(facts)).books.get(bookId);
    if (!book) return home();
    // a hosted book shows its own cover; a listed book never shows its publisher's
    const cover = book.source !== 'catalogue' ? await facts.cover(book.id) : null;
    if (m[3]) {
      const k = book.chapters.length;
      return { spec: { tag: classTag(book), title: cardBookTitle(book), sub: book.source === 'catalogue' ? `${k} chapters. Scan a page of your own copy to bring it alive.` : `${k ? `${k} chapters. ` : ''}Open any page and it becomes a lesson.`, picture: cover, drawnCover: cover ? undefined : coverOf(book), seed: book.id }, fallback: false };
    }
    const ch = await facts.chapter(book.id, Number(m[5]));
    if (!ch) return home();
    return { spec: { tag: `Chapter ${ch.n} · ${classTag(book)}`, title: ch.title, sub: ch.topics.length ? ch.topics.slice(0, 4).join(', ') : bookName(book), picture: cover, drawnCover: cover ? undefined : coverOf(book), seed: `${book.id}-${ch.n}` }, fallback: false };
  }

  const pageOrFig = m[6] ?? m[7];
  if (pageOrFig) {
    const fm = m[7] ? /^(.+)-f(\d{1,3})$/.exec(m[7]) : null;
    const pid = parsePageId(fm ? fm[1]! : pageOrFig);
    if (!pid || !ID_RE.test(pid.bookId)) return home();
    const [cat, ch] = await Promise.all([visibleCatalog(facts), facts.chapter(pid.bookId, pid.chapter)]);
    const book = cat.books.get(pid.bookId);
    const page = ch?.pages.find((p) => p.n === pid.n);
    if (!book || !ch || !page) return home();
    const credit = creditOf(book);
    if (m[6]) {
      const pic = await facts.image(page.thumbUrl && !page.imageUrl ? page.thumbUrl : page.imageUrl);
      return { spec: { tag: `Page ${page.printed || page.n} · ${classTag(book)}`, title: page.title || `Chapter ${ch.n}: ${ch.title}`, sub: page.summary || bookName(book), picture: pic, pictureNote: credit, seed: page.id }, fallback: !pic };
    }
    const fig = page.figures.find((f) => f.id === m[7]);
    if (!fig) return home();
    const pic = await facts.image(fig.imageUrl);
    const kind = fig.kind === 'graph' || fig.kind === 'chart' || fig.kind === 'map' || fig.kind === 'table' ? fig.kind : 'diagram';
    const title = fig.caption ? `${fig.label ? `${fig.label} ` : ''}${fig.caption}` : fig.label || fig.shows;
    return { spec: { tag: `${kind[0]!.toUpperCase()}${kind.slice(1)} · ${classTag(book)}`, title, sub: fig.caption ? fig.shows : `Chapter ${ch.n}: ${ch.title}`, picture: pic, pictureNote: credit, seed: fig.id }, fallback: !pic };
  }

  if (m[8]) {
    const rec = await facts.lesson(m[8]);
    if (!rec) return home();
    const pic = rec.imageUrl ? await facts.image(rec.imageUrl) : null;
    const story = rec.kind === 'story' || rec.kind === 'picture-book';
    const subject = plain(rec.subject.split(/[:;,(]/)[0], 20);
    return { spec: { tag: story ? 'A story page' : subject ? `Lesson · ${subject[0]!.toUpperCase()}${subject.slice(1)}` : 'A lesson', title: rec.title || 'A lesson', sub: story ? 'The page comes alive on the paper.' : 'It moves on the page. A tutor explains it.', picture: pic, seed: rec.id }, fallback: !pic };
  }
  if (m[9]) {
    const s = await facts.story(m[9]);
    if (!s) return home();
    const pic = s.poster ? await facts.image(s.poster) : null;
    return { spec: { tag: 'A story, made alive', title: s.title, sub: s.book ? `From ${s.book}. Watch it, and choose what happens next.` : 'Watch it, and choose what happens next.', picture: pic, seed: s.id }, fallback: !pic };
  }
  return null;
}

// ---- the cache in front of it all

const cards = new TtlCache<Buffer>(300, 24 * 60 * 60_000, 48 * 1024 * 1024);
const inflight = new Map<string, Promise<{ bytes: Buffer; fallback: boolean } | null>>();
let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(f: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((res) => queue.push(res));
  running++;
  try { return await f(); } finally { running--; queue.shift()?.(); }
}

/** The JPEG for a card address (the part after /og/), from memory when it was made before. */
export async function cardJpeg(rest: string, facts: Facts): Promise<{ bytes: Buffer; fallback: boolean } | null> {
  const hit = cards.get(rest);
  if (hit) return { bytes: hit, fallback: false };
  const running = inflight.get(rest);
  if (running) return running;
  const p = (async () => {
    const found = await cardSpecFor(rest, facts);
    if (!found) return null;
    const bytes = await slot(() => renderCard(found.spec));
    // a card drawn without its data (a lesson not found, an image that did not load) is not kept: next time may work
    if (!found.fallback) cards.set(rest, bytes, { size: bytes.length });
    return { bytes, fallback: found.fallback };
  })().finally(() => inflight.delete(rest));
  inflight.set(rest, p);
  return p;
}
