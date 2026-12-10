// The book library: a hall of bookcases (or, plainly, shelves), a book that comes off its shelf and opens, a reader
// for its pages. Everything under /books is routed here:
//   /books (?class=N, ?wing=<collection>)  the library, standing at one bookcase
//   /books/<bookId>                        one book, opened: cover, chapters, figures
//   /books/<bookId>/<chapter>              the reader at the chapter's first page
//   /books/<bookId>/<chapter>/<page>       the reader at one page (?alive=1 brings it alive at once; ?fig=<id> picks a figure)
//
// The screens are layers of one frame. In 3D the library stays alive under a book's page and under the reader (it
// draws nothing there), so that coming back puts the book back on the shelf it was taken from.
import { useEffect, useRef, useState } from 'react';
import { SiteFooter, SiteShell } from '../../components/SiteShell';
import { navigate } from '../../lib/nav';
import { bookUrl, getBook, pageUrl, reducedMotion, type ShelfBook } from '../../lib/books';
import { Library } from './Library';
import { BookPage } from './BookPage';
import { Reader } from './Reader';
import { Flight, type FlightRequest } from './Flight';
import { useLibraryView } from './view';
import '../../books.css';

type View = { kind: 'shelves' } | { kind: 'book'; bookId: string } | { kind: 'page'; bookId: string; chapter: number; n: number };

function parse(path: string): View {
  const parts = path.replace(/^\/books\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const num = (s: string | undefined) => (s && /^\d{1,3}$/.test(s) && Number(s) >= 1 ? Number(s) : null);
  if (!parts.length) return { kind: 'shelves' };
  const [bookId, ch, pg] = parts;
  const chapter = num(ch);
  if (!chapter) return { kind: 'book', bookId: bookId! };
  return { kind: 'page', bookId: bookId!, chapter, n: num(pg) ?? 1 };
}

let flights = 0;

export function BooksApp({ path }: { path: string }) {
  const view = parse(path);
  const mode = useLibraryView().mode;
  const [flight, setFlight] = useState<FlightRequest | null>(null);
  const [landed, setLanded] = useState(false);

  // /books/<id>/<chapter> is the chapter's first page
  useEffect(() => { if (view.kind === 'page' && !/\/\d+\/\d+\/?$/.test(path)) navigate(pageUrl(view.bookId, view.chapter, view.n) + location.search, true); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (view.kind === 'shelves') document.title = 'Studio Library | Unfold'; }, [view.kind]);

  // the hall is kept once it has been shown, while the reader stays under /books
  const [hallShown, setHallShown] = useState(false);
  useEffect(() => { if (mode === '3d' && view.kind === 'shelves') setHallShown(true); else if (mode !== '3d') setHallShown(false); }, [mode, view.kind]);
  const keepLibrary = view.kind === 'shelves' || (mode === '3d' && hallShown);

  // coming back to the shelves from a book: that book goes back to its place
  const lastBook = useRef<string | null>(null);
  const [returning, setReturning] = useState<{ bookId: string; n: number } | null>(null);
  const bookId = view.kind === 'shelves' ? null : view.bookId;
  useEffect(() => {
    if (bookId) { lastBook.current = bookId; return; }
    if (lastBook.current) { setReturning({ bookId: lastBook.current, n: Date.now() }); lastBook.current = null; }
  }, [bookId]);

  // the plain shelves: the pressed spine flies to the middle of the screen as a small drawn book and opens
  const take = (book: ShelfBook, el: HTMLElement) => {
    void getBook(book.id).catch(() => {}); // the book's page loads while it flies
    if (reducedMotion()) { navigate(bookUrl(book.id)); return; }
    setLanded(false);
    setFlight({ book, from: el.getBoundingClientRect(), id: ++flights });
  };

  return (
    <>
      <SiteShell place="books" bare>
        <div className={`bk-layers is-${view.kind} ${mode === '3d' ? 'has-hall' : ''}`}>
          {keepLibrary ? <Library active={view.kind === 'shelves'} returning={returning} onOpen={(book) => navigate(bookUrl(book.id))} onTake={take} taking={flight && !landed ? flight.book.id : undefined} /> : null}
          {view.kind === 'book' ? (
            <div key={view.bookId} className={`bk-sheet paper ${keepLibrary ? 'from-hall' : ''}`}>
              <BookPage bookId={view.bookId} />
              <SiteFooter />
            </div>
          ) : view.kind === 'page' ? <div className="bk-reader-layer paper"><Reader bookId={view.bookId} chapter={view.chapter} n={view.n} /></div> : null}
        </div>
      </SiteShell>
      {flight ? <Flight req={flight} landed={landed} onLand={() => { navigate(bookUrl(flight.book.id)); setLanded(true); }} onGone={() => setFlight(null)} /> : null}
    </>
  );
}
