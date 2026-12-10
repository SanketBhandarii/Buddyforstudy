// Titles and descriptions come from books, from model output and from readers' own pages. Everything written into
// the HTML goes through one of these.

/** Text for an HTML element or a quoted attribute. */
export function escHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"'`]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[ch]!);
}

/** Text for XML (the sitemap). */
export function escXml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]!);
}

/** JSON for a <script type="application/ld+json"> block: nothing in it can close the script or open a comment. */
export function jsonForScript(v: unknown): string {
  return JSON.stringify(v)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** One line of plain text: no tags, no control characters, single spaces, at most `max` characters, cut at a word. */
export function plain(s: unknown, max = 160): string {
  const t = String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    // control characters and the invisible marks that can reorder text
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-]+$/, '')}…`;
}
