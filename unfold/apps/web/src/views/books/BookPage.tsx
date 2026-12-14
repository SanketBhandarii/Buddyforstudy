// One book, opened: its cover, what it is, its chapters, and the figures in it that work best as a simulation.
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Link, navigate } from '../../lib/nav';
import { NotFound, bookUrl, firstPageUrl, getBook, isListed, pageUrl, peekBook, type BookView } from '../../lib/books';
import { parsePageId } from '@living-book/scene';
import { Cover, Failed, Loading, levelOf, sharedDepartments } from './parts';
import { DEPT_MAP } from '../../lib/books';
import { backToShelf } from './view';

export function BookPage({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<BookView | undefined>(() => peekBook(bookId));
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);
  const load = () => { setError(null); getBook(bookId).then(setBook, (e) => setError({ message: String(e?.message || e), missing: e instanceof NotFound })); };
  useEffect(load, [bookId]);
  useEffect(() => { if (book) document.title = `${book.title}${levelOf(book) ? ` · ${levelOf(book)}` : ''} | Unfold`; }, [book]);
  // Escape puts the book back on its shelf (unless something on top of the page is open and wants the key)
  useEffect(() => {
    if (!book) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (document.querySelector('[aria-modal="true"], [role="listbox"]:not([hidden])') || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      navigate(backToShelf(book).url);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [book]);

  if (error) return (
    <div className="site-page">
      <Failed title={error.missing ? 'We do not have this book' : 'This book did not open'} message={error.missing ? 'It may have moved. The shelves have every book we have.' : 'We could not reach the library. Check the connection and try again.'} retry={error.missing ? undefined : load}>
        <Link to="/books" className="link">Back to the shelves</Link>
      </Failed>
    </div>
  );
  if (!book) return <div className="site-page"><Loading what="Opening the book" /></div>;

  const listed = isListed(book);
  const start = firstPageUrl(book);
  const back = backToShelf(book);
  return (
    <div className="site-page bk-book-page bk-enter">
      <nav className="bk-crumbs" aria-label="Where you are">
        <Link to={back.url} className="link"><Icon name="back" size={18} /> {back.label}</Link>
      </nav>

      <div className="bk-book-workspace">
        <aside className="bk-workspace-aside">
          <div className="bk-book-cover is-studio">
            <Cover book={book} eager />
          </div>
          <div className="bk-book-info">
            <span className="bk-postit">{book.subjectLabel}{levelOf(book) ? <> &middot; {levelOf(book)}</> : null}</span>
            <h1>{book.title}</h1>
            <p className="bk-book-by">{byline(book)}</p>
            {sharedDepartments(book).length > 1 ? <p className="bk-shared-note">Shared textbook · {sharedDepartments(book).map((d) => DEPT_MAP[d].short).join(' / ')}. The same book appears on each branch’s shelf.</p> : null}
            <div className="bk-stat-row">
              <span className="bk-stat-pill">{book.chapters.length} Chapters</span>
              <span className="bk-stat-pill">{book.pageCount} Pages</span>
              {book.lessonCount ? <span className="bk-stat-pill is-accent"><Icon name="spark" size={15} /> {book.lessonCount} Alive</span> : null}
            </div>
            {listed ? null
              : book.ready ? (
                <div className="bk-book-actions">
                  {start ? <Link to={start} className="primary big bk-start-btn"><Icon name="bookOpen" size={24} /> Start from Chapter 1</Link> : null}
                </div>
              ) : (
                <p className="bk-lede bk-soon-note">This textbook is queued for indexing. Pages will open soon.</p>
              )}
            <Credit book={book} />
          </div>
        </aside>

        <div className="bk-workspace-main">
          <section className="bk-chapters-wrap" aria-labelledby="bk-chapters-title">
            <div className="bk-chapters-head">
              <h2 id="bk-chapters-title">Chapters &amp; Syllabus</h2>
              <p className="bk-lede small">Select any chapter to open the two-page textbook reader and inspect diagrams live.</p>
            </div>
            <ol className="bk-chapters bk-chapters-grid">
              {book.chapters.map((c) => {
                const open = book.ready && c.pageCount > 0;
                const body = (
                  <>
                    <span className="bk-ch-n" aria-hidden="true">{c.n}</span>
                    <span className="bk-ch-body">
                      <span className="bk-ch-title">{c.title}</span>
                      {c.summary ? <span className="bk-ch-summary">{c.summary}</span> : null}
                    </span>
                    {open ? <span className="bk-ch-pages">{c.pageCount} pp.</span> : null}
                  </>
                );
                return (
                  <li key={c.n} className={`bk-ch-card ${open ? 'open' : ''}`}>
                    {open ? <Link to={pageUrl(book.id, c.n, 1)} className="bk-ch-link" aria-label={`Chapter ${c.n}: ${c.title}, ${c.pageCount} pages`}>{body}</Link> : <div className="bk-ch-link">{body}</div>}
                    {listed && c.topics?.length ? (
                      <ul className="bk-topics" aria-label={`Topics in ${c.title}`}>
                        {c.topics.map((t) => <li key={t}><Link to={`/search?q=${encodeURIComponent(t)}`} className="bk-topic">{t}</Link></li>)}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>

          {book.bestFigures.length ? <FigureStrip book={book} /> : null}
        </div>
      </div>
    </div>
  );
}

/** Series, authors and publisher, each once ('RD Sharma' and 'R. D. Sharma' are the same name). */
function byline(b: BookView) {
  const seen = new Set<string>();
  return [b.series, b.authors?.join(', '), b.publisher].filter((x): x is string => !!x).filter((x) => { const k = x.toLowerCase().replace(/[^a-z]/g, ''); if (seen.has(k)) return false; seen.add(k); return true; }).join(' · ');
}

/** Whose book this is, the licence it is shown under, and where the original is. All of it comes from the book. */
export function Credit({ book }: { book: Pick<BookView, 'credit' | 'sourceUrl' | 'title' | 'licence' | 'licenceUrl'> }) {
  const host = hostOf(book.sourceUrl);
  if (!book.credit && !book.licence && !book.sourceUrl) return null;
  const dot = <span aria-hidden="true">&middot;</span>;
  return (
    <p className="bk-credit">
      {book.credit ? <span>{book.credit}</span> : null}
      {book.licence ? <>{book.credit ? dot : null}{book.licenceUrl ? <a href={book.licenceUrl} target="_blank" rel="noopener noreferrer license" className="bk-out">{book.licence}<span className="bk-sr"> (the licence, opens in a new tab)</span></a> : <span>{book.licence}</span>}</> : null}
      {book.sourceUrl ? <>{book.credit || book.licence ? dot : null}<a href={book.sourceUrl} target="_blank" rel="noopener noreferrer" className="bk-out">Read the original{host ? ` on ${host}` : ''}<Icon name="open" size={15} /><span className="bk-sr"> (opens in a new tab)</span></a></> : null}
    </p>
  );
}
function hostOf(url: string | undefined): string {
  try { return url ? new URL(url).hostname.replace(/^www\./, '') : ''; } catch { return ''; }
}

function FigureStrip({ book }: { book: BookView }) {
  return (
    <section className="bk-figs-wrap" aria-labelledby="bk-figs-title">
      <div className="bk-figs-head">
        <h2 id="bk-figs-title">Figures to play with</h2>
        <p className="bk-lede small">The pictures in this book that move best: a quantity to change, a ray to turn, a circuit to switch.</p>
      </div>
      <ul className="bk-figs">
        {book.bestFigures.map((f, i) => {
          const at = parsePageId(f.pageId);
          const to = at ? pageUrl(book.id, at.chapter, at.n, `?fig=${encodeURIComponent(f.id)}`) : bookUrl(book.id);
          return (
            <li key={f.id} className="bk-fig" style={{ '--r': `${i % 2 ? 1 : -1.2}deg` } as React.CSSProperties}>
              <Link to={to} className="bk-fig-link">
                <span className="bk-fig-img"><img src={f.thumbUrl || f.imageUrl} alt="" loading="lazy" decoding="async" /></span>
                <span className="bk-fig-label">{f.label || `Chapter ${f.chapter}`}{f.lessonId ? <span className="bk-fig-alive" title="Already alive"><Icon name="spark" size={14} /><span className="bk-sr"> (already alive)</span></span> : null}</span>
                <span className="bk-fig-shows">{f.shows}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
