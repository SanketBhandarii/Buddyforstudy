// The plain shelves: one bookcase of the library drawn flat, its books standing spine out on drawn wooden shelves, one
// run per group of subjects. This is the library without 3D: the same plan, the same books in the same order, the
// same actions. It is what a reader gets who asked for stillness or for the simple view, or whose device cannot
// draw the hall. Books we host open; books not processed yet are pencilled in and do not open.
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link } from '../../lib/nav';
import { DEPT_MAP, bookUrl, type ShelfBook } from '../../lib/books';
import { wingOf, type Group, type Place, type Wing } from './plan';
import { NARROW, SpineFace, isOpenable, lookOf, spineShape, spineWidth, useMedia } from './parts';

export function Shelves({ place, wings, onTake, taking, onPlace }: { place: Place; wings: Wing[]; onTake: (book: ShelfBook, el: HTMLElement) => void; taking?: string; onPlace: (p: Place) => void }) {
  const wing = wingOf(wings, place);
  // other wings that are arranged by class have books for this class too: they stand below, in a case of their own
  const also = place.cls
    ? wings.filter((w) => w.id !== place.wing && w.byClass).flatMap((w) => { const p = w.places.find((x) => x.cls === place.cls); return p ? [{ wing: w, place: p }] : []; })
    : [];
  return (
    <div className="bk-case">
      <Case label={`${place.label}, ${wing?.title ?? 'books'}`} groups={place.groups} onTake={onTake} taking={taking} />
      {also.map(({ wing: w, place: p }) => (
        <section key={w.id} className="bk-also-wrap" aria-labelledby={`bk-also-${w.id}`}>
          <div className="bk-shelf-label">
            <h2 id={`bk-also-${w.id}`}>{w.title}</h2>
            <button type="button" className="link" onClick={() => onPlace(p)}>Go to this wing</button>
          </div>
          {w.blurb ? <p className="bk-also-note">{w.blurb}</p> : null}
          <Case label={`${p.label}, ${w.title}`} groups={p.groups} onTake={onTake} taking={taking} />
        </section>
      ))}
    </div>
  );
}

/** What stands on a shelf: a bookend with the subject's name, or a book. */
type Item = { kind: 'end'; key: string; label: string; count: number } | { kind: 'book'; key: string; book: ShelfBook; last: boolean; i: number };

const GAP = 6, END_W = 46, ROW_PAD = 24;
/** Puts the books on shelves the way a person would: subject after subject, a bookend before each, a new shelf when
 *  one is full. A bookend never stands alone at the end of a shelf. */
function pack(groups: Group[], width: number, narrow: boolean): Item[][] {
  const k = narrow ? NARROW : 1;
  const room = Math.max(160, width - ROW_PAD);
  const rows: Item[][] = [[]];
  let used = 0, i = 0;
  const put = (item: Item, w: number) => {
    if (used > 0 && used + w > room) { rows.push([]); used = 0; }
    rows[rows.length - 1]!.push(item); used += w + GAP;
  };
  for (const g of groups) {
    const first = g.books[0];
    const endW = (narrow ? END_W - 8 : END_W) + GAP + (first ? spineWidth(first) * k : 0);
    if (used > 0 && used + endW > room) { rows.push([]); used = 0; }
    put({ kind: 'end', key: `end-${g.key}`, label: g.label, count: g.books.length }, narrow ? END_W - 8 : END_W);
    g.books.forEach((b, j) => put({ kind: 'book', key: b.id, book: b, last: j === g.books.length - 1 && g.books.length > 2, i: i++ }, spineWidth(b) * k));
  }
  return rows.filter((r) => r.length);
}

function Case({ label, groups, onTake, taking }: { label: string; groups: Group[]; onTake: (b: ShelfBook, el: HTMLElement) => void; taking?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const narrow = useMedia('(max-width: 600px)');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rows = useMemo(() => (width ? pack(groups, width, narrow) : []), [groups, width, narrow]);
  return (
    <div ref={box} className="bk-bookcase" role="group" aria-label={label}>
      <span className="bk-crown" aria-hidden="true" />
      {rows.map((row, r) => (
        <div key={r} className="bk-shelf">
          <ul className="bk-row">
            {row.map((it) => it.kind === 'end'
              ? <li key={it.key} className="bk-slot bk-end-slot"><h3 className="bk-end"><span>{it.label}</span><span className="bk-sr">, {it.count} {it.count === 1 ? 'book' : 'books'}</span></h3></li>
              : <li key={it.key} className="bk-slot" style={spineShape(it.book, it.last)}><Spine book={it.book} onTake={onTake} gone={taking === it.book.id} i={it.i} /></li>)}
          </ul>
          <span className="bk-board" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

function Spine({ book, onTake, gone, i }: { book: ShelfBook; onTake: (b: ShelfBook, el: HTMLElement) => void; gone: boolean; i: number }) {
  const look = lookOf(book).look;
  const cls = `bk-spine look-${look} ${gone ? 'is-gone' : ''}`;
  const style = { '--i': i } as React.CSSProperties;
  const where = book.department ? DEPT_MAP[book.department]?.label || book.department.toUpperCase() : book.classLevel >= 1 ? `class ${book.classLevel}` : book.level || '';
  if (!isOpenable(book)) {
    return (
      <span className={`${cls} is-soon`} style={style}>
        <SpineFace book={book} />
        <span className="bk-sr">{`${book.title}, ${book.subjectLabel}. Coming soon.`}</span>
        <span className="bk-soon-tag" aria-hidden="true">soon</span>
      </span>
    );
  }
  const take = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onTake(book, e.currentTarget);
  };
  const label = `${book.title}${book.series ? `, ${book.series}` : ''}, ${book.subjectLabel}${where ? `, ${where}` : ''}. Open the book.`;
  return (
    <Link to={bookUrl(book.id)} className={cls} style={style} onClick={take} aria-label={label} title={book.title}>
      <SpineFace book={book} />
    </Link>
  );
}
