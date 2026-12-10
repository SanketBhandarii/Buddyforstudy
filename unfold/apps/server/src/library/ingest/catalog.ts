// catalog.json: every NCERT book in scope. A processed book comes from its book.json; the others are listed with
// their real facts and placeholder chapters, and ready: false. Commercial catalogue books are merged in by the
// library API, not here.
import type { LibBook, LibCatalog } from '@living-book/scene';
import { libFiles } from '../files.js';
import { rel } from './paths.js';
import { placeholderBook, readScope } from './scope.js';

export async function writeCatalog(): Promise<LibCatalog> {
  const books: LibBook[] = [];
  for (const b of readScope()) books.push((await libFiles.readJson<LibBook>(rel.book(b.id))) ?? placeholderBook(b));
  books.sort((a, b) => a.classLevel - b.classLevel || a.subject.localeCompare(b.subject) || Number(a.edition === 'previous') - Number(b.edition === 'previous') || a.id.localeCompare(b.id));
  const now = new Date().toISOString();
  const cat: LibCatalog = { version: `ncert-${now.slice(0, 19).replace(/[-:T]/g, '')}-${books.filter((b) => b.ready).length}`, updatedAt: now, books };
  await libFiles.write(rel.catalog, JSON.stringify(cat));
  return cat;
}
