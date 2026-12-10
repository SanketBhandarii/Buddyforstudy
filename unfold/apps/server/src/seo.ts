// What search engines and link previews see: a title, a description and a share card for each address, a sitemap and
// robots.txt. The web app is one HTML file drawn in the browser, so the server writes these tags into that file's
// <head> before sending it.
//
//   GET /robots.txt, GET /sitemap.xml (and its parts), GET /og/...   mounted by mountSeo
//   pageHtml(path, html, origin)                                     called for every page the server sends
//
// The pieces are in seo/: meta.ts decides the tags for an address, head.ts writes them, data.ts reads the facts
// (library files, lessons, stories) with in-memory caches, sitemap.ts and cards.ts serve the rest.
//
// What may be indexed: the homepage, the shelves, books, chapters, diagrams, the developer and legal pages, the
// homepage's sample lessons and stories, and lessons made for library pages. Not: other lessons and stories (they are
// made from readers' own photos), search, the scanner, /app and /settings, and the reader's NCERT pages unless
// INDEX_NCERT_PAGES=1. Pages that are not indexed still get their share preview.
import fs from 'node:fs';
import path from 'node:path';
import type { Context, Hono } from 'hono';
import type { Facts } from './seo/data.js';
import { realFacts } from './seo/data.js';
import { describe } from './seo/meta.js';
import { headTags, inject, NOINDEX } from './seo/head.js';
import { TtlCache, within } from './seo/cache.js';
import { robotsTxt, sitemapXml } from './seo/sitemap.js';
import { cardJpeg } from './seo/cards.js';
import { publicOrigin } from './devkeys.js';

export function mountSeo(app: Hono, facts: Facts = realFacts) {
  app.get('/robots.txt', (c) => c.text(robotsTxt(publicOrigin(c)), 200, { 'Cache-Control': 'public, max-age=3600' }));

  app.get('/:file{sitemap[a-z0-9-]*\\.xml}', async (c) => {
    try {
      const xml = await sitemapXml(c.req.param('file'), publicOrigin(c), facts);
      if (xml === null) return c.text('not found', 404);
      return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    } catch (e: any) {
      console.warn('[seo] sitemap failed:', String(e?.message).slice(0, 160));
      return c.text('The sitemap is not ready. Try again in a minute.', 503, { 'Retry-After': '60' });
    }
  });

  // The homepage: index.ts serves the built files before its catch-all page route, and the static server answers "/"
  // with index.html as it is. This route comes first, so the homepage gets its tags too.
  const webDist = process.env.WEB_DIST || path.resolve(process.cwd(), '../web/dist');
  const home = async (c: Context) => {
    let html: string;
    try { html = fs.readFileSync(path.join(webDist, 'index.html'), 'utf8'); } catch { return c.text('not found', 404); }
    const page = await pageHtml('/', html, publicOrigin(c), facts);
    return c.html(page.html, 200, { ...(page.headers ?? {}), 'Content-Security-Policy': "frame-ancestors 'self'" });
  };
  app.get('/', home);
  app.get('/index.html', home);

  app.get('/og/*', async (c) => {
    const rest = c.req.path.slice('/og/'.length);
    try {
      const card = await cardJpeg(rest, facts);
      if (!card) return c.text('not found', 404);
      // the address carries a version of what the card shows (?v=), so a versioned card never changes
      const cache = card.fallback ? 'public, max-age=600' : c.req.query('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
      return c.body(new Uint8Array(card.bytes), 200, { 'Content-Type': 'image/jpeg', 'Content-Length': String(card.bytes.length), 'Cache-Control': cache });
    } catch (e: any) {
      console.warn('[seo] card failed:', rest.slice(0, 120), String(e?.message).slice(0, 160));
      return c.text('This card could not be drawn.', 500, { 'Cache-Control': 'no-store' });
    }
  });
}

// The finished <head> block per address, so a warm page is a map lookup and one string replace. Keyed by origin too:
// without PUBLIC_ORIGIN the origin comes from the request's Host header.
const heads = new TtlCache<{ block: string; index: boolean; status: number }>(3000, 5 * 60_000, 16 * 1024 * 1024);
/** How long a page waits for its facts (a lesson from the database, a chapter file) before it goes out with general tags. */
const WAIT_MS = 1200;

/** The app's HTML with the tags for this address in its <head>, and any headers to send with it. Never throws. */
export async function pageHtml(path: string, html: string, origin: string, facts: Facts = realFacts): Promise<{ html: string; headers?: Record<string, string>; status?: number }> {
  try {
    const key = `${origin}\u0000${path}`;
    let head = heads.get(key);
    if (!head) {
      let failed: unknown = null;
      const meta = await within(describe(path, origin, facts).catch((e) => { failed = e ?? new Error('failed'); return null; }), WAIT_MS, null);
      if (failed) throw failed;
      if (!meta) {
        // too slow this time: the general tags, not kept, and not indexed until the facts arrive
        const general = await describe('/', origin, facts);
        return { html: inject(html, headTags({ ...general, index: false, canonical: general.canonical })), headers: { 'X-Robots-Tag': NOINDEX } };
      }
      head = { block: headTags(meta), index: meta.index, status: meta.status };
      heads.set(key, head, { size: head.block.length });
    }
    return { html: inject(html, head.block), headers: head.index ? {} : { 'X-Robots-Tag': NOINDEX }, ...(head.status !== 200 ? { status: head.status } : {}) };
  } catch (e: any) {
    console.warn('[seo] page tags failed:', String(path).slice(0, 120), String(e?.message).slice(0, 160));
    return { html };
  }
}

/** For tests. */
export function resetPageCache() { heads.clear(); }
