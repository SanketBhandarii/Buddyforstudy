// Which pages already have their lesson. The index is built from the library's files, which never hold lesson ids
// (they live in the database, lib_lessons), so the answers of the search carry them only when they are added here:
// a hit or a figure whose page has its lesson opens /x/<lessonId> at once instead of the page with ?alive=1.
import { parsePageId } from '@living-book/scene';

/** page id -> lesson id for the pages of one book (library/lessons.ts, PageLessons.ofBook) */
export type LessonLookup = (bookId: string) => Promise<Map<string, string>>;
type WithPage = { pageId?: string; lessonId?: string; aliveUrl?: string };

export async function addLessons<T extends WithPage>(items: T[], lookup: LessonLookup): Promise<T[]> {
  const books = [...new Set(items.map((i) => (i.pageId ? parsePageId(i.pageId)?.bookId : undefined)).filter((b): b is string => !!b))];
  if (!books.length) return items;
  const maps = new Map(await Promise.all(books.map(async (b) => [b, await lookup(b).catch(() => new Map<string, string>())] as const)));
  return items.map((i) => {
    const lessonId = i.pageId ? maps.get(parsePageId(i.pageId)?.bookId ?? '')?.get(i.pageId) : undefined;
    return lessonId ? { ...i, lessonId, aliveUrl: `/x/${encodeURIComponent(lessonId)}` } : i;
  });
}
