// The tags themselves, and where they go in the app's HTML.
import { escHtml, jsonForScript } from './escape.js';
import type { PageMeta } from './meta.js';
import { SITE } from './meta.js';

export const NOINDEX = 'noindex, follow';

export function headTags(m: PageMeta): string {
  const a = escHtml;
  const lines = [
    `<title>${a(m.title)}</title>`,
    `<meta name="description" content="${a(m.description)}" />`,
    `<link rel="canonical" href="${a(m.canonical)}" />`,
    `<meta name="robots" content="${m.index ? 'index, follow, max-image-preview:large' : NOINDEX}" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="${a(m.type)}" />`,
    `<meta property="og:title" content="${a(m.ogTitle)}" />`,
    `<meta property="og:description" content="${a(m.description)}" />`,
    `<meta property="og:url" content="${a(m.canonical)}" />`,
    `<meta property="og:image" content="${a(m.image)}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${a(m.imageAlt)}" />`,
    `<meta property="og:locale" content="${a(m.locale ?? 'en_IN')}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${a(m.ogTitle)}" />`,
    `<meta name="twitter:description" content="${a(m.description)}" />`,
    `<meta name="twitter:image" content="${a(m.image)}" />`,
    `<meta name="twitter:image:alt" content="${a(m.imageAlt)}" />`,
    ...m.jsonLd.map((j) => `<script type="application/ld+json">${jsonForScript(j)}</script>`),
  ];
  return `<!-- seo -->\n    ${lines.join('\n    ')}\n    <!-- /seo -->`;
}

/** The HTML with the block in place of its <title> (or before </head> when it has none). */
export function inject(html: string, block: string): string {
  const title = /<title\b[^>]*>[\s\S]*?<\/title>/i;
  if (title.test(html)) return html.replace(title, () => block);
  const head = html.search(/<\/head>/i);
  return head >= 0 ? `${html.slice(0, head)}${block}\n${html.slice(head)}` : html;
}
