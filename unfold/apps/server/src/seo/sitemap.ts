// robots.txt and the sitemap. The sitemap is an index of parts: the fixed pages, the books, the chapters and the
// diagrams (in files of at most 40,000 addresses). The parts are built from the library files once and kept for a few
// hours; only the figure ids stay in memory between builds, not the chapters.
import type { Facts } from './data.js';
import { listFigureIds, visibleCatalog } from './data.js';
import { escXml } from './escape.js';
import { TtlCache } from './cache.js';
import { canonicalOrigin, pagesIndexable } from './meta.js';
import { SHOWCASE_LESSONS, showcaseStories } from './showcase-ids.js';

export const PER_FILE = 40_000;
const BUILD_TTL = 3 * 60 * 60_000;

export function robotsTxt(origin: string): string {
  const o = canonicalOrigin(origin);
  return [
    '# Unfold. Crawlers are welcome on the public pages.',
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /app',
    'Disallow: /embed/',
    'Disallow: /settings',
    'Disallow: /search',
    // share cards must stay reachable: link previews fetch them
    'Allow: /og/',
    '',
    `Sitemap: ${o}/sitemap.xml`,
    '',
  ].join('\n');
}

type Url = { loc: string; lastmod?: string; priority?: number };
const day = (iso?: string) => (iso && !iso.startsWith('1970') && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined);

export function urlset(urls: Url[]): string {
  const rows = urls.map((u) => `<url><loc>${escXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.priority !== undefined ? `<priority>${u.priority.toFixed(1)}</priority>` : ''}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}
export function sitemapIndex(locs: { loc: string; lastmod?: string }[]): string {
  const rows = locs.map((u) => `<sitemap><loc>${escXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</sitemapindex>\n`;
}

/** What the sitemap lists, as paths. Built once per few hours; the XML is made per request from these (cheap). */
type Plan = { at: number; n: number; lastmod?: string; staticPaths: string[]; books: string[]; chapters: string[]; figures: string[]; pages: string[] };
let plan: Plan | null = null;
let builds = 0;
let building: Promise<Plan> | null = null;

async function build(facts: Facts): Promise<Plan> {
  const cat = await visibleCatalog(facts);
  const books = [...cat.books.values()].sort((a, b) => a.classLevel - b.classLevel || a.id.localeCompare(b.id));
  const classes = [...new Set(books.map((b) => b.classLevel).filter((n) => n >= 1 && n <= 12))].sort((a, b) => a - b);
  const staticPaths = ['/', '/books', ...classes.map((n) => `/books?class=${n}`), '/diagrams', '/developers', '/privacy', '/terms', '/parents',
    ...[...SHOWCASE_LESSONS].map((id) => `/x/${id}`), ...[...showcaseStories()].map((id) => `/story/${id}`)];
  const bookPaths = books.map((b) => `/books/${encodeURIComponent(b.id)}`);
  const chapters = books.flatMap((b) => b.chapters.map((c) => `/books/${encodeURIComponent(b.id)}/${c.n}`));
  const pages = books.filter((b) => b.ready && pagesIndexable(b)).flatMap((b) => b.chapters.flatMap((c) => Array.from({ length: c.pageCount }, (_, i) => `/books/${encodeURIComponent(b.id)}/${c.n}/${i + 1}`)));
  const figs = await listFigureIds(books, (id, n) => (facts.chapterUncached ? facts.chapterUncached(id, n) : facts.chapter(id, n)));
  const figures = figs.flatMap((f) => f.ids.map((id) => `/diagrams/${encodeURIComponent(id)}`));
  return { at: Date.now(), n: ++builds, lastmod: day(cat.updatedAt), staticPaths, books: bookPaths, chapters, figures, pages };
}

/** The current plan; a stale one is answered at once while a new one is built behind it. */
async function current(facts: Facts): Promise<Plan> {
  const fresh = plan && Date.now() - plan.at < BUILD_TTL;
  if (!fresh && !building) {
    building = build(facts).then((p) => { plan = p; return p; }).finally(() => { building = null; });
  }
  if (plan) return plan;
  return building!;
}
export function resetSitemap() { plan = null; building = null; xmlCache.clear(); }

const chunks = (n: number) => Math.max(1, Math.ceil(n / PER_FILE));

// a part of 40,000 addresses is about 4 MB of XML: keep a few, by size
const xmlCache = new TtlCache<string | null>(40, 60 * 60_000, 24 * 1024 * 1024);

/** The XML for /sitemap.xml or one of its parts, or null for a part that does not exist. */
export async function sitemapXml(name: string, origin: string, facts: Facts): Promise<string | null> {
  const o = canonicalOrigin(origin);
  const p = await current(facts);
  const key = `${p.n}|${o}|${name}`;
  const hit = xmlCache.get(key);
  if (hit !== undefined) return hit;
  const xml = makeXml(name, o, p);
  xmlCache.set(key, xml, { size: xml?.length ?? 0 });
  return xml;
}

function makeXml(name: string, o: string, p: Plan): string | null {
  const abs = (path: string) => `${o}${path}`;
  if (name === 'sitemap.xml') {
    const parts = ['sitemap-static.xml', 'sitemap-books.xml'];
    if (p.chapters.length) for (let i = 1; i <= chunks(p.chapters.length); i++) parts.push(`sitemap-chapters-${i}.xml`);
    if (p.figures.length) for (let i = 1; i <= chunks(p.figures.length); i++) parts.push(`sitemap-diagrams-${i}.xml`);
    if (p.pages.length) for (let i = 1; i <= chunks(p.pages.length); i++) parts.push(`sitemap-pages-${i}.xml`);
    return sitemapIndex(parts.map((f) => ({ loc: abs(`/${f}`), lastmod: p.lastmod })));
  }
  if (name === 'sitemap-static.xml') return urlset(p.staticPaths.map((path) => ({ loc: abs(path), priority: path === '/' ? 1 : 0.8 })));
  if (name === 'sitemap-books.xml') return urlset(p.books.map((path) => ({ loc: abs(path), lastmod: p.lastmod, priority: 0.8 })));
  const m = /^sitemap-(chapters|diagrams|pages)-(\d{1,4})\.xml$/.exec(name);
  if (!m) return null;
  const list = m[1] === 'chapters' ? p.chapters : m[1] === 'diagrams' ? p.figures : p.pages;
  const i = Number(m[2]);
  if (i < 1 || (i - 1) * PER_FILE >= list.length) return null;
  return urlset(list.slice((i - 1) * PER_FILE, i * PER_FILE).map((path) => ({ loc: abs(path), lastmod: p.lastmod })));
}
