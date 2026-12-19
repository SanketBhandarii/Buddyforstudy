// Small pieces the library's screens share: a book's spine, its cover (its own cover, or one we draw), and the
// loading and failure notes, all in the hand-drawn language.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '../../components/Icon';
import { DEPT_MAP, bookHash, isListed, SUBJECT_LOOK, type ShelfBook } from '../../lib/books';

export const lookOf = (b: Pick<ShelfBook, 'subject'>) => SUBJECT_LOOK[b.subject] ?? SUBJECT_LOOK.science;
/** What a book is called on its spine: its short title. */
export const spineTitle = (b: ShelfBook) => b.spineTitle || b.title;
export { isOpenable } from './plan';

/** A spine's width in pixels on a wide screen (books.css narrows every spine by NARROW on a phone). Thicker books
 *  (more chapters) have wider spines. */
export const spineWidth = (b: ShelfBook) => Math.round(Math.min(78, 46 + Math.max(1, b.chapters.length) * 1.6 + bookHash(b.id, 1) * 8));
export const NARROW = 0.86;

/** The spine's size and lean, the same on every visit. */
export function spineShape(b: ShelfBook, lastInGroup: boolean): CSSProperties {
  const tall = 0.8 + bookHash(b.id, 2) * 0.2;
  // most books stand straight; one now and then leans a little, and the last of a subject leans on its neighbour
  const lean = lastInGroup ? -4 : bookHash(b.id, 3) > 0.82 ? (bookHash(b.id, 4) > 0.5 ? 1.5 : -1.5) : 0;
  return { '--w': `${spineWidth(b)}px`, '--tall': tall.toFixed(3), '--lean': `${lean}deg` } as CSSProperties;
}

export function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return on;
}

/** The face of a spine: the subject's colour and pattern, a glyph, the title in marker, the class at the foot. */
export function SpineFace({ book }: { book: ShelfBook }) {
  const look = lookOf(book), title = spineTitle(book);
  // long titles get a smaller marker and may take two lines, so a spine never cuts a title short
  const fs = title.length <= 9 ? 19 : title.length <= 14 ? 17 : 15;
  return (
    <>
      <span className="bk-spine-top" aria-hidden="true"><Icon d={look.glyph} size={18} /></span>
      <span className="bk-spine-title" style={{ '--fs': `${fs}px` } as CSSProperties}>{title}</span>
      <span className="bk-spine-foot" aria-hidden="true">{imprint(book)}</span>
    </>
  );
}
const initials = (s: string) => s.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
/** The few letters at the foot of a spine: the publisher. */
const imprint = (b: ShelfBook) => (!b.publisher ? '' : b.publisher.length <= 7 ? b.publisher : initials(b.publisher));
/** Where a book belongs, in words: its department, class, or level. */
export const levelOf = (b: Pick<ShelfBook, 'classLevel' | 'level' | 'department'>) =>
  (b.department ? DEPT_MAP[b.department]?.label || b.department.toUpperCase() : b.classLevel >= 1 ? `Class ${b.classLevel}` : b.level || '');

/** One textbook can serve several branches; its original cover stays the same on every shelf. */
export const sharedDepartments = (b: Pick<ShelfBook, 'department' | 'departments'>) =>
  [...new Set([b.department, ...(b.departments ?? [])])].filter((d): d is NonNullable<ShelfBook['department']> => !!d);

const bBadge = (b: Pick<ShelfBook, 'classLevel' | 'department'>) =>
  b.department ? (DEPT_MAP[b.department]?.short ?? b.department.toUpperCase()) : b.classLevel >= 1 ? String(b.classLevel) : '';

/** A cover we draw ourselves: the subject's paper and pattern, the title and the department/class. Used for a book whose cover
 *  we do not have, or whose picture did not load. */
export function DrawnCover({ book, small = false }: { book: ShelfBook; small?: boolean }) {
  const look = lookOf(book);
  return (
    <div className={`bk-drawn-cover look-${look.look} ${small ? 'small' : ''}`} role="img" aria-label={`Cover of ${book.title}${book.series ? ` by ${book.series}` : ''}${levelOf(book) ? `, ${levelOf(book).toLowerCase()}` : ''}, drawn by us`}>
      <span className="bk-dc-band" aria-hidden="true" />
      <span className="bk-dc-series">{book.series || book.publisher}</span>
      <span className="bk-dc-title">{book.title}</span>
      <span className="bk-dc-glyph" aria-hidden="true"><Icon d={look.glyph} size={small ? 40 : 64} /></span>
      {bBadge(book) ? <span className="bk-dc-class" aria-hidden="true"><small>{book.department ? 'Dept' : 'Class'}</small>{bBadge(book)}</span> : null}
      <span className="bk-dc-subject">{book.subjectLabel}</span>
    </div>
  );
}

/** The book's own cover when we host it, else a drawn one. While the picture is on its way the frame (the cover's
 *  own shape, so nothing moves when it comes) holds a pencil sketch of a book; the picture fades in over it. A picture
 *  that does not come gives way to the drawn cover: never an empty box or a broken-image icon. */
export function Cover({ book, small = false, eager = false }: { book: ShelfBook; small?: boolean; eager?: boolean }) {
  const [state, setState] = useState<'waiting' | 'shown' | 'broken'>('waiting');
  const img = useRef<HTMLImageElement>(null);
  // a picture the browser already has may be complete before React listens for its load
  useLayoutEffect(() => { const el = img.current; setState(el?.complete && el.naturalWidth > 0 ? 'shown' : 'waiting'); }, [book.id, book.coverUrl]);
  if (!book.coverUrl || isListed(book) || state === 'broken') return <DrawnCover book={book} small={small} />;
  return (
    <span className={`bk-cover-frame ${state === 'shown' ? 'is-shown' : ''}`} style={{ aspectRatio: book.coverAspect }}>
      <CoverSketch />
      <img ref={img} className="bk-cover-img" src={book.coverUrl} alt={`Cover of ${book.title}${levelOf(book) ? `, ${levelOf(book).toLowerCase()}` : ''}`} loading={eager ? 'eager' : 'lazy'} decoding="async" onLoad={() => setState('shown')} onError={() => setState('broken')} />
    </span>
  );
}

/** A book pencilled in: an outline, a spine line, a title line and a few strokes. It stands where a cover will be. */
export function CoverSketch() {
  return (
    <svg className="bk-cover-sketch" viewBox="0 0 72 100" preserveAspectRatio="none" aria-hidden="true">
      <path className="bk-cs-hatch" d="M14 92 L64 42 M14 78 L64 28 M14 64 L60 18 M24 92 L64 52 M38 92 L64 66" />
      <path className="bk-cs-line" d="M6 5 Q36 3 66 6 L67 95 Q36 97 5 94 Z M13 5 L12 95 M20 22 Q38 20 58 22 M20 30 Q34 29 48 30" />
    </svg>
  );
}

/** A pencil sketch of a book being looked for, with a line saying what is happening. */
export function Loading({ what }: { what: string }) {
  return (
    <div className="bk-state" role="status" aria-live="polite">
      <svg className="bk-sketch" viewBox="0 0 120 90" aria-hidden="true">
        <path className="bk-sketch-line" d="M10 70 Q60 60 110 70 M14 70 L14 22 Q36 14 58 22 L58 66 M62 66 L62 22 Q84 14 106 22 L106 70 M60 22 L60 68" />
      </svg>
      <p className="bk-state-words">{what}</p>
    </div>
  );
}

export function Failed({ title = 'This did not open', message, retry, children }: { title?: string; message: string; retry?: () => void; children?: React.ReactNode }) {
  return (
    <div className="bk-state bk-failed" role="alert">
      <span className="bk-failed-mark" aria-hidden="true"><Icon name="cross" size={34} /></span>
      <h2>{title}</h2>
      <p>{message}</p>
      <div className="bk-state-actions">
        {retry ? <button className="secondary" onClick={retry}>Try again</button> : null}
        {children}
      </div>
    </div>
  );
}
