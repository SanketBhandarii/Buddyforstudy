// The listed-only books (other publishers' books we list with their chapters, never their pages) are off unless the
// server runs with LISTED_BOOKS=1 (see library/catalog.ts). An index built while they were on still holds them: their
// book and chapter documents, and concepts named only by their chapter topics. This takes them out when the index is
// loaded, so turning the switch off needs no rebuild.
import { isListedBook } from '../library/catalog.js';
import type { IxDoc, IxMeta } from './ixfile.js';

/** The index without the listed-only books, their chapters, and the concepts that exist only because of them.
 *  A concept also taught in a hosted book stays, with only its hosted places. Returns the same objects when there
 *  is nothing to take out. */
export function withoutListed(meta: IxMeta, vectors: Int8Array): { meta: IxMeta; vectors: Int8Array; removed: number } {
  const gone = new Set(meta.books.filter((b) => isListedBook(b)).map((b) => b.id));
  if (!gone.size) return { meta, vectors, removed: 0 };
  const newIndex = new Int32Array(meta.docs.length).fill(-1);
  const docs: IxDoc[] = [];
  meta.docs.forEach((d, i) => {
    let kept: IxDoc | null = d;
    if (d.t === 'concept') {
      const occ = d.occ.filter((o) => !gone.has(o[0]));
      kept = !occ.length ? null : occ.length === d.occ.length ? d : { ...d, occ };
    } else if (gone.has(d.b)) kept = null;
    if (kept) { newIndex[i] = docs.length; docs.push(kept); }
  });
  const keys = new Set(docs.flatMap((d) => (d.t === 'concept' ? [d.key] : [])));
  // tags and "learn next" paths only name concepts that are still there
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i]!;
    if ((d.t === 'figure' || d.t === 'page' || d.t === 'chapter') && d.tags.some((k) => !keys.has(k))) docs[i] = { ...d, tags: d.tags.filter((k) => keys.has(k)) };
  }
  const paths: Record<string, string[]> = {};
  for (const [chapter, list] of Object.entries(meta.paths ?? {})) {
    const book = chapter.replace(/-\d{2}$/, '');
    if (gone.has(book)) continue;
    const left = list.filter((k) => keys.has(k));
    if (left.length) paths[chapter] = left;
  }
  // the rows of the documents that stay, in the same order
  const dims = meta.dims, rowDoc: number[] = [], rowKind: number[] = [];
  const keep: number[] = [];
  meta.rowDoc.forEach((doc, r) => { const to = newIndex[doc]!; if (to >= 0) { rowDoc.push(to); rowKind.push(meta.rowKind[r]!); keep.push(r); } });
  const out = new Int8Array(keep.length * dims);
  keep.forEach((r, j) => out.set(vectors.subarray(r * dims, (r + 1) * dims), j * dims));
  return {
    meta: { ...meta, books: meta.books.filter((b) => !gone.has(b.id)), docs, rowDoc, rowKind, paths },
    vectors: out, removed: meta.docs.length - docs.length,
  };
}
