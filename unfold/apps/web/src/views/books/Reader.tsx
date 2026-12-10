// The reader: the pages of a book, large and sharp, with a way to bring any page alive.
//   - one page on a phone, two side by side on a wide screen; a page turns like paper (a fade when motion is reduced)
//   - turn with the arrows, the arrow keys, a swipe or the thumbnail strip; zoom with the buttons, +/-, a pinch, a
//     double tap or ctrl+wheel, and drag to move around a zoomed page
//   - figures are outlined with a dashed marker; choosing one offers its lesson and its place in the Diagrams gallery
//   - "Bring this page alive" opens the page's one shared lesson (made now if nobody has asked before) at /x/<id>;
//     "On my book" opens the same lesson with the camera on, sitting on the reader's own printed page
//   - the text of the page is always there for a screen reader, and can be shown on screen
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { pageIdOf, type LibChapter, type LibFigure, type LibPage } from '@living-book/scene';
import { Icon } from '../../components/Icon';
import { SignInSheet } from '../../components/SignInSheet';
import { GeminiSpark } from '../../components/GeminiSpark';
import { ApiError } from '../../lib/api';
import { Link, navigate } from '../../lib/nav';
import {
  NotFound, bookUrl, bringPageAlive, cleanPageText, getBook, getChapter, getPage, pageUrl, peekBook, peekChapter, peekPage,
  reducedMotion, warmImage, type BookView, type PageView,
} from '../../lib/books';
import { camera, loadCamera } from '../../ar/current';
import { mixer } from '../../audio/mixer';
import { Credit } from './BookPage';
import { Failed, Loading } from './parts';

const WIDE_QUERY = '(min-width: 1100px) and (min-aspect-ratio: 5/4)';
const MAX_ZOOM = 4;

function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return on;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pageName = (p: Pick<LibPage, 'printed' | 'n'>) => (p.printed ? `page ${p.printed}` : `page ${p.n} of the chapter`);

type Turn = { key: number; dir: 1 | -1; old: LibPage[] };

export function Reader({ bookId, chapter, n }: { bookId: string; chapter: number; n: number }) {
  const pageId = pageIdOf(bookId, chapter, n);
  const [book, setBook] = useState<BookView | undefined>(() => peekBook(bookId));
  const [chap, setChap] = useState<LibChapter | undefined>(() => peekChapter(bookId, chapter));
  const [views, setViews] = useState<Record<string, PageView>>(() => { const v = peekPage(pageId); return v ? { [pageId]: v } : {}; });
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);
  const wide = useMedia(WIDE_QUERY);

  const load = useCallback(() => {
    setError(null);
    const fail = (e: any) => setError({ message: String(e?.message || e), missing: e instanceof NotFound });
    getBook(bookId).then(setBook, fail);
    getChapter(bookId, chapter).then(setChap, fail);
  }, [bookId, chapter]);
  useEffect(() => { if (chap?.bookId !== bookId || chap?.n !== chapter) setChap(peekChapter(bookId, chapter)); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = chap && chap.bookId === bookId && chap.n === chapter ? chap.pages : undefined;
  const idx = pages ? pages.findIndex((p) => p.n === n) : -1;
  const cur = idx >= 0 ? pages![idx] : undefined;
  const right = wide && cur && idx + 1 < pages!.length ? pages![idx + 1] : undefined;
  const shown = useMemo(() => [cur, right].filter((p): p is LibPage => !!p), [cur, right]);

  const [activeSide, setActiveSide] = useState<'left' | 'right'>('left');
  useEffect(() => {
    setActiveSide(cur && (cur.kind === 'cover' || cur.kind === 'blank') && right && right.kind !== 'cover' && right.kind !== 'blank' ? 'right' : 'left');
  }, [pageId, cur?.id, right?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the text and the neighbours of the pages on screen
  useEffect(() => {
    for (const p of shown) if (!views[p.id]) getPage(p.id).then((v) => setViews((m) => ({ ...m, [p.id]: v })), () => {});
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // where the arrows go: within the chapter, or on to the next or previous chapter that has pages
  const chapters = useMemo(() => (book?.chapters ?? []).filter((c) => c.pageCount > 0).map((c) => c), [book]);
  const ci = chapters.findIndex((c) => c.n === chapter);
  const nextUrl = useMemo(() => {
    if (!pages || idx < 0) return null;
    const j = idx + shown.length;
    if (j < pages.length) return pageUrl(bookId, chapter, pages[j]!.n);
    const nc = chapters[ci + 1];
    return nc ? pageUrl(bookId, nc.n, 1) : null;
  }, [pages, idx, shown.length, chapters, ci, bookId, chapter]);
  const prevUrl = useMemo(() => {
    if (!pages || idx < 0) return null;
    if (idx > 0) return pageUrl(bookId, chapter, pages[Math.max(0, idx - (wide ? 2 : 1))]!.n);
    const pc = chapters[ci - 1];
    return pc ? pageUrl(bookId, pc.n, Math.max(1, pc.pageCount - (wide && pc.pageCount > 1 ? 1 : 0))) : null;
  }, [pages, idx, wide, chapters, ci, bookId, chapter]);

  // the next pages are fetched before they are needed; a chapter's edge fetches the chapter next to it
  useEffect(() => {
    if (!pages || idx < 0) return;
    for (const k of [idx + shown.length, idx + shown.length + 1, idx - 1]) warmImage(pages[k]?.imageUrl);
    if (idx + shown.length + 2 >= pages.length && chapters[ci + 1]) void getChapter(bookId, chapters[ci + 1]!.n).then((c) => warmImage(c.pages[0]?.imageUrl)).catch(() => {});
    if (idx <= 1 && chapters[ci - 1]) void getChapter(bookId, chapters[ci - 1]!.n).catch(() => {});
  }, [pages, idx, shown.length, chapters, ci, bookId]);

  // ---- turning pages
  const [turn, setTurn] = useState<Turn | null>(null);
  const turnKey = useRef(0);
  const go = useCallback((dir: 1 | -1) => {
    const to = dir === 1 ? nextUrl : prevUrl;
    if (!to) return;
    if (shown.length) setTurn({ key: ++turnKey.current, dir, old: shown });
    navigate(to, true);
  }, [nextUrl, prevUrl, shown]);
  const jump = (to: string) => {
    const m = /\/(\d+)\/(\d+)(?:[?#]|$)/.exec(to);
    if (m && Number(m[1]) === chapter && shown.length && Number(m[2]) !== cur?.n) {
      setTurn({ key: ++turnKey.current, dir: Number(m[2]) > (cur?.n ?? 0) ? 1 : -1, old: shown });
    } else {
      setTurn(null);
    }
    navigate(to, true);
  };

  // ---- zoom and pan
  const stage = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const zr = useRef(z); zr.current = z;
  const fit = useCallback((s: number, x: number, y: number) => {
    const r = stage.current?.getBoundingClientRect();
    s = clamp(s, 1, MAX_ZOOM);
    if (!r || s <= 1.001) return { s: 1, x: 0, y: 0 };
    return { s, x: clamp(x, r.width * (1 - s), 0), y: clamp(y, r.height * (1 - s), 0) };
  }, []);
  const zoomAt = useCallback((s2: number, px?: number, py?: number) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r) return;
    const { s, x, y } = zr.current;
    const ax = px ?? r.width / 2, ay = py ?? r.height / 2;
    const cx = (ax - x) / s, cy = (ay - y) / s;
    setZ(fit(s2, ax - cx * s2, ay - cy * s2));
  }, [fit]);
  useEffect(() => { setZ({ s: 1, x: 0, y: 0 }); }, [pageId, wide]);

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x0: number; y0: number; t0: number; z0: typeof z; d0: number; mx: number; my: number; moved: boolean } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => { const r = stage.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const startGesture = () => {
    const pts = [...ptrs.current.values()];
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const d0 = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
    gesture.current = { x0: mx, y0: my, t0: performance.now(), z0: zr.current, d0, mx, my, moved: gesture.current?.moved ?? false };
  };
  const onDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ptrs.current.set(e.pointerId, local(e));
    if (ptrs.current.size === 1) gesture.current = null;
    startGesture();
  };
  const onMove = (e: RPointerEvent) => {
    if (!ptrs.current.has(e.pointerId) || !gesture.current) return;
    ptrs.current.set(e.pointerId, local(e));
    const g = gesture.current, pts = [...ptrs.current.values()];
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    if (!g.moved && Math.hypot(mx - g.x0, my - g.y0) > 8) { g.moved = true; stage.current?.setPointerCapture?.(e.pointerId); }
    if (!g.moved && pts.length < 2) return;
    if (pts.length >= 2 && g.d0 > 0) {
      const d = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      const s2 = clamp(g.z0.s * (d / g.d0), 1, MAX_ZOOM);
      const cx = (g.x0 - g.z0.x) / g.z0.s, cy = (g.y0 - g.z0.y) / g.z0.s;
      setZ(fit(s2, mx - cx * s2, my - cy * s2));
    } else if (g.z0.s > 1) {
      setZ(fit(g.z0.s, g.z0.x + (mx - g.x0), g.z0.y + (my - g.y0)));
    }
    g.mx = mx; g.my = my;
  };
  const onUp = (e: RPointerEvent) => {
    const g = gesture.current;
    const many = ptrs.current.size;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) { startGesture(); return; }
    gesture.current = null;
    // a double tap with a finger: phones do not all send dblclick for it (touch-action is none here)
    if (g && many === 1 && !g.moved && e.pointerType !== 'mouse' && !(e.target as HTMLElement).closest('button, a')) {
      const now = performance.now(), last = lastTap.current, p = local(e);
      if (last && now - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 40) { lastTap.current = null; touchDoubleAt.current = now; if (zr.current.s > 1) setZ({ s: 1, x: 0, y: 0 }); else zoomAt(2.4, p.x, p.y); return; }
      lastTap.current = { t: now, x: p.x, y: p.y };
    }
    // a quick sideways stroke on an unzoomed page turns it
    if (g && many === 1 && g.z0.s === 1 && g.moved) {
      const dx = g.mx - g.x0, dy = g.my - g.y0;
      if (Math.abs(dx) > 50 && Math.abs(dy) < Math.abs(dx) * 0.6 && performance.now() - g.t0 < 800) go(dx < 0 ? 1 : -1);
    }
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const r = el.getBoundingClientRect();
      if (e.ctrlKey) { e.preventDefault(); zoomAt(zr.current.s * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); }
      else if (zr.current.s > 1) { e.preventDefault(); const { s, x, y } = zr.current; setZ(fit(s, x - e.deltaX, y - e.deltaY)); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt, fit, !!cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const touchDoubleAt = useRef(0);
  const onDouble = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    if (performance.now() - touchDoubleAt.current < 600) return; // the finger's double tap was handled on pointerup
    const p = local(e);
    if (zr.current.s > 1) setZ({ s: 1, x: 0, y: 0 }); else zoomAt(2.4, p.x, p.y);
  };

  // ---- figures
  const [showFigs, setShowFigs] = useState(true);
  const [fig, setFig] = useState<string | null>(() => new URLSearchParams(location.search).get('fig'));
  const figure: LibFigure | undefined = useMemo(() => shown.flatMap((p) => p.figures).find((f) => f.id === fig), [shown, fig]);
  useEffect(() => { if (fig && shown.length && !figure) setFig(null); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (figure && right) setActiveSide(figure.pageId === right.id ? 'right' : 'left'); }, [figure, right]);

  // ---- the text panel, the chapter drawer
  const [textOpen, setTextOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const drawerBtn = useRef<HTMLButtonElement>(null);

  // ---- bringing the page alive
  const [alive, setAlive] = useState<{ state: 'idle' | 'opening' | 'error'; message?: string; pageId?: string; onBook?: boolean }>({ state: 'idle' });
  const [signin, setSignin] = useState('');
  const bring = useCallback(async (p: LibPage, ar = false) => {
    mixer.unlock();
    setAlive({ state: 'opening', pageId: p.id, onBook: ar });
    try { await bringPageAlive(p, { ar, from: location.pathname }); }
    catch (e: any) {
      if (ar) camera.current?.stop();
      if (e instanceof ApiError) { setAlive({ state: 'idle' }); setSignin(e.message); return; }
      setAlive({ state: 'error', pageId: p.id, message: e instanceof NotFound ? e.message : 'The lesson did not start. Please try again.' });
    }
  }, []);
  /** "On my book": the camera opens now (this tap lets the browser ask for it) and the lesson sits on the printed page.
   *  `?sim=0.3` on the page URL shows this page to a simulated camera instead (testing on a computer). */
  const onBook = useCallback(async (p: LibPage) => {
    mixer.unlock();
    setAlive({ state: 'opening', pageId: p.id, onBook: true });
    const q = new URLSearchParams(location.search), sim = Number(q.get('sim')) || 0;
    try { await (await loadCamera()).forPage({ sim, simPage: q.get('simpage') ?? (sim ? p.imageUrl : null) }); }
    catch (e: any) {
      setAlive({ state: 'error', pageId: p.id, message: e?.name === 'NotAllowedError' ? 'The camera is not allowed. Allow it in the browser settings, or bring the page alive on the screen.' : 'There is no camera here. Bring the page alive on the screen instead.' });
      return;
    }
    await bring(p, true);
  }, [bring]);
  const askedAlive = useRef(false);
  useEffect(() => {
    if (!cur || askedAlive.current) return;
    const q = new URLSearchParams(location.search);
    if (q.get('alive') !== '1') return;
    askedAlive.current = true;
    q.delete('alive');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`);
    void bring(cur);
  }, [cur, bring]);
  useEffect(() => { setAlive((a) => (a.state === 'opening' ? a : { state: 'idle' })); }, [pageId]);

  // ---- keys
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.altKey || e.metaKey || e.ctrlKey || t.closest('input, textarea, select, [contenteditable="true"]') || drawer || signin) return;
      if (e.key === 'ArrowRight' && !t.closest('.rd-strip')) { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft' && !t.closest('.rd-strip')) { e.preventDefault(); go(-1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(zr.current.s * 1.4); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomAt(zr.current.s / 1.4); }
      else if (e.key === '0') setZ({ s: 1, x: 0, y: 0 });
      else if (e.key === 'Escape') { if (fig) setFig(null); else if (textOpen) setTextOpen(false); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go, zoomAt, drawer, signin, fig, textOpen]);

  useEffect(() => { if (book && cur) document.title = `${book.title}, ${pageName(cur)} | Unfold`; }, [book, cur]);

  // the current thumbnail stays in view
  const strip = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && strip.current) strip.current.scrollTo({ left: el.offsetLeft - strip.current.clientWidth / 2 + el.clientWidth / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [pageId, !!pages]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return (
    <div className="site-page">
      <Failed title={error.missing ? 'We do not have this page' : 'This page did not open'} message={error.missing ? 'This book or page is not in the library. The book itself may still be here.' : 'We could not reach the library. Check the connection and try again.'} retry={error.missing ? undefined : load}>
        <Link to={bookUrl(bookId)} className="link">Open the book</Link>
      </Failed>
    </div>
  );
  if (!book || !pages) return <div className="site-page"><Loading what="Turning to the page" /></div>;
  if (!cur) return (
    <div className="site-page">
      <Failed title="We do not have this page" message={`Chapter ${chapter} has ${pages.length} pages.`}>
        <Link to={pageUrl(bookId, chapter, 1)} className="link">Go to its first page</Link>
      </Failed>
    </div>
  );

  const targetPage = right && activeSide === 'right' ? right : cur;
  const view = views[targetPage.id] ?? views[cur.id];
  const lessonId = targetPage.lessonId;
  const nothing = (targetPage.kind === 'cover' || targetPage.kind === 'blank') && (!right || right.kind === 'cover' || right.kind === 'blank');
  const where = `${shown.map(pageName).join(' and ')}, chapter ${chapter}: ${pages[0] ? chap!.title : ''}`;
  const targetLabel = (p: LibPage) => (p.printed ? `p. ${p.printed}` : `p. ${p.n}`);

  return (
    <div className={`rd ${wide ? 'is-wide' : ''} ${textOpen ? 'text-open' : ''}`}>
      <div className="rd-bar">
        <Link to={bookUrl(bookId)} className="round small" aria-label={`Back to ${book.title}`}><Icon name="back" size={22} /></Link>
        <div className="rd-where">
          <h1 className="rd-title"><span className="rd-book">{book.title}</span><span className="rd-chap">{chapter}. {chap!.title}</span></h1>
          <span className="rd-pageno">{shown.map((p) => (p.printed ? `p. ${p.printed}` : `${p.n}/${pages.length}`)).join(' – ')}</span>
        </div>
        <div className="rd-tools">
          <button className="round small" onClick={() => zoomAt(zr.current.s / 1.4)} disabled={z.s <= 1} aria-label="Zoom out"><Icon name="zoomOut" size={22} /></button>
          <button className="round small" onClick={() => zoomAt(zr.current.s * 1.4)} disabled={z.s >= MAX_ZOOM} aria-label="Zoom in"><Icon name="zoomIn" size={22} /></button>
          <button ref={drawerBtn} className="round small" onClick={() => setDrawer(true)} aria-label="Chapters" aria-haspopup="dialog" aria-expanded={drawer}><Icon name="menu" size={22} /></button>
        </div>
      </div>
      <p className="bk-sr" aria-live="polite">{where}</p>

      <div className="rd-main">
        <div
          ref={stage} className={`rd-stage ${z.s > 1 ? 'is-zoomed' : ''}`}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}
        >
          <div className="rd-zoom" style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})` }}>
            <div className="rd-spread" style={{ '--n': wide ? 2 : 1, '--ar': Math.max(cur.w / cur.h, right ? right.w / right.h : 0) } as CSSProperties}>
              {shown.map((p, i) => {
                const side = wide ? (i === 0 ? 'left' : 'right') : 'single';
                const active = wide && !!right && p.id === targetPage.id;
                return <Sheet key={p.id} page={p} side={side} active={active} canSelect={wide && !!right} onSelect={wide && right ? () => setActiveSide(i === 0 ? 'left' : 'right') : undefined} showFigs={showFigs} fig={fig} onFig={setFig} />;
              })}
              {wide && shown.length === 1 ? <div className="rd-sheet rd-sheet-end" aria-hidden="true"><span>End of the chapter</span></div> : null}
              {turn ? <TurnLayer key={turn.key} turn={turn} now={shown} wide={wide} onDone={() => setTurn(null)} /> : null}
            </div>
          </div>
          <button className="rd-edge prev" onClick={() => go(-1)} disabled={!prevUrl} aria-label="Previous page"><Icon name="back" size={26} /></button>
          <button className="rd-edge next" onClick={() => go(1)} disabled={!nextUrl} aria-label="Next page"><Icon name="next" size={26} /></button>
          {figure ? <FigureCard figure={figure} page={shown.find((p) => p.id === figure.pageId)!} busy={alive.state === 'opening'} onAlive={bring} onClose={() => setFig(null)} z={z} /> : null}
        </div>

        <section className={`rd-text ${textOpen ? 'is-open' : 'bk-sr'}`} aria-label={`Text of ${shown.map(pageName).join(' and ')}`}>
          {textOpen ? <div className="rd-text-head"><h2>The text of this page</h2><button className="round small" onClick={() => setTextOpen(false)} aria-label="Hide the text"><Icon name="close" size={20} /></button></div> : null}
          {shown.map((p) => {
            const t = cleanPageText(views[p.id]?.text);
            return (
              <article key={p.id} className="rd-text-page" lang={book.language === 'hi' ? 'hi' : 'en'}>
                {shown.length > 1 || textOpen ? <h3>{pageName(p)[0]!.toUpperCase() + pageName(p).slice(1)}</h3> : null}
                {p.summary ? <p className="rd-text-summary"><b>In short:</b> {p.summary}</p> : null}
                {views[p.id] ? (t ? t.split(/\n{2,}/).map((para, k) => <p key={k}>{para.replace(/\n/g, ' ')}</p>) : <p className="muted">This page has no text we could read.</p>) : <p className="muted">Loading the text.</p>}
                {p.figures.length ? <ul className="rd-text-figs">{p.figures.map((f) => <li key={f.id}><b>{f.label || 'Figure'}:</b> {f.shows}</li>)}</ul> : null}
              </article>
            );
          })}
        </section>
      </div>

      <div className="rd-dock">
        <div className="rd-actions">
          {wide && right ? (
            <div className="rd-side-pick" role="group" aria-label="Choose left or right page">
              <button type="button" className={`pill rd-side-btn ${targetPage.id === cur.id ? 'on' : ''}`} aria-pressed={targetPage.id === cur.id} onClick={() => setActiveSide('left')}>Left {targetLabel(cur)}</button>
              <button type="button" className={`pill rd-side-btn ${targetPage.id === right.id ? 'on' : ''}`} aria-pressed={targetPage.id === right.id} onClick={() => setActiveSide('right')}>Right {targetLabel(right)}</button>
            </div>
          ) : null}
          {nothing ? <span className="rd-nothing">Nothing to bring alive on this page. Turn to a page of the lesson.</span> : (
            <button className="primary rd-alive" onClick={() => bring(targetPage)} disabled={alive.state === 'opening'} aria-describedby={alive.state === 'error' ? 'rd-alive-error' : undefined}>
              {alive.state === 'opening' && !alive.onBook ? <><GeminiSpark state="thinking" size={22} /> Opening</> : <><Icon name="spark" size={24} /> {lessonId ? <>Open {right ? `${targetLabel(targetPage)} ` : 'its '}<span className="rd-long">living </span>lesson</> : <>Bring {right ? targetLabel(targetPage) : <><span className="rd-long">this page</span><span className="rd-short">it</span></>} alive</>}</>}
            </button>
          )}
          {nothing ? null : (
            <button className="pill rd-onbook" onClick={() => void onBook(targetPage)} disabled={alive.state === 'opening'} title="Point your phone at this page of your printed book: the lesson sits on the paper">
              {alive.state === 'opening' && alive.onBook ? <><GeminiSpark state="thinking" size={18} /> Opening</> : <><Icon name="camera" size={18} /> On my book</>}
            </button>
          )}
          <button className={`pill ${showFigs ? 'on' : ''}`} aria-pressed={showFigs} onClick={() => setShowFigs((v) => !v)} disabled={!shown.some((p) => p.figures.length)}><Icon name="shapes" size={18} /> Figures</button>
          <button className={`pill ${textOpen ? 'on' : ''}`} aria-pressed={textOpen} onClick={() => setTextOpen((v) => !v)}><Icon name="text" size={18} /> Text</button>
        </div>
        {alive.state === 'error' ? <p id="rd-alive-error" className="rd-alive-error" role="alert">{alive.message}</p> : null}
        <Credit book={{ ...book, credit: view?.book.credit ?? book.credit, sourceUrl: view?.book.sourceUrl ?? book.sourceUrl }} />
      </div>

        <ol ref={strip} className="rd-strip" aria-label={`Pages of chapter ${chapter}`}>
          {pages.map((p) => {
            const on = shown.some((s) => s.id === p.id);
            return (
              <li key={p.id}>
                <Link to={pageUrl(bookId, chapter, p.n)} onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); jump(pageUrl(bookId, chapter, p.n)); } }} className={`rd-thumb ${on ? 'on' : ''}`} aria-current={p.id === cur.id ? 'page' : undefined} aria-label={`${pageName(p)}${p.title ? `: ${p.title}` : ''}${p.lessonId ? ', already alive' : ''}`}>
                  <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" width={56} height={Math.round((56 * p.h) / p.w)} />
                  <span>{p.printed ?? p.n}</span>
                  {p.lessonId ? <i className="rd-thumb-alive" aria-hidden="true"><Icon name="spark" size={12} /></i> : null}
                </Link>
              </li>
            );
          })}
        </ol>

      {drawer ? <ChapterDrawer book={book} chapter={chapter} onClose={() => { setDrawer(false); drawerBtn.current?.focus(); }} onPick={(to) => { setDrawer(false); jump(to); }} /> : null}
      {signin ? <SignInSheet message={signin} onClose={() => setSignin('')} /> : null}
    </div>
  );
}

/** One page: the thumbnail at once, the sharp image over it when it has loaded, the figures outlined on top. */
function Sheet({ page, side, active, canSelect, onSelect, showFigs, fig, onFig }: { page: LibPage; side: 'left' | 'right' | 'single'; active?: boolean; canSelect?: boolean; onSelect?: () => void; showFigs: boolean; fig: string | null; onFig: (id: string | null) => void }) {
  const [sharp, setSharp] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => { setSharp(!!img.current?.complete && img.current.naturalWidth > 0); }, [page.imageUrl]);
  return (
    <div
      className={`rd-sheet ${side} ${sharp ? 'is-sharp' : ''} ${active ? 'is-active' : ''} ${canSelect ? 'is-pickable' : ''}`}
      style={{ '--sheet-ar': page.w / page.h, backgroundImage: `url("${page.thumbUrl}")` } as CSSProperties}
      onClick={onSelect}
    >
      <img ref={img} className="rd-page-img lt-recolour" src={page.imageUrl} alt="" decoding="async" draggable={false} onLoad={() => setSharp(true)} />
      {canSelect && active ? <span className="rd-active-badge">Active · {page.printed ? `p. ${page.printed}` : `p. ${page.n}`}</span> : null}
      {showFigs ? page.figures.map((f) => (
        <button
          key={f.id} className={`rd-fig ${fig === f.id ? 'on' : ''}`}
          style={{ left: `${f.box.x * 100}%`, top: `${f.box.y * 100}%`, width: `${f.box.w * 100}%`, height: `${f.box.h * 100}%` }}
          onClick={(e) => { e.stopPropagation(); onFig(fig === f.id ? null : f.id); }}
          aria-pressed={fig === f.id} aria-label={`${f.label || 'Figure'}: ${f.shows}`}
        ><span className="rd-fig-tag" aria-hidden="true">{f.label ? f.label.replace(/^Fig(ure|\.)\s*/i, 'Fig. ') : 'Figure'}</span></button>
      )) : null}
    </div>
  );
}

/** The pages that were on screen, turning away like paper over the new ones. With two pages, the right page turns
 *  over the spine and lands as the new left page (and the other way round going back). */
function TurnLayer({ turn, now, wide, onDone }: { turn: Turn; now: LibPage[]; wide: boolean; onDone: () => void }) {
  const leaf = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const still = reducedMotion();
  const spread = wide && now.length >= 1 && (turn.old.length >= 2 || now.length >= 2) && !still;
  useLayoutEffect(() => {
    const done = () => onDone();
    if (still || !leaf.current) {
      const a = layer.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
      if (a) a.onfinish = done; else done();
      return;
    }
    const sign = turn.dir === 1 ? -1 : 1;
    const frames = spread
      ? [
          { transform: 'translateZ(2px) rotateY(0deg)', boxShadow: '0 4px 16px rgba(26,26,26,0.12)' },
          { transform: `translateZ(8px) rotateY(${sign * 90}deg)`, boxShadow: '0 18px 36px rgba(26,26,26,0.28)', offset: 0.5 },
          { transform: `translateZ(2px) rotateY(${sign * 180}deg)`, boxShadow: '0 4px 16px rgba(26,26,26,0.12)' },
        ]
      : turn.dir === 1
        ? [{ transform: 'translateZ(2px) rotateY(0deg)', opacity: 1 }, { transform: 'translateZ(2px) rotateY(-95deg)', opacity: 0.25 }]
        : [{ transform: 'translateZ(2px) rotateY(-95deg)', opacity: 0.25 }, { transform: 'translateZ(2px) rotateY(0deg)', opacity: 1 }];
    const a = leaf.current.animate(frames, { duration: spread ? 620 : 440, easing: 'cubic-bezier(0.32, 0.08, 0.22, 1)', fill: 'forwards' });
    a.onfinish = done;
    return () => a.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const face = (p: LibPage | undefined) => (p ? <div className="rd-leaf-face" style={{ backgroundImage: `url("${p.imageUrl}"), url("${p.thumbUrl}")` }} /> : <div className="rd-leaf-face blank" />);
  if (still) {
    return <div ref={layer} className="rd-turn" aria-hidden="true">{turn.old.map((p, i) => <div key={p.id} className={`rd-turn-slot ${i ? 'right' : 'left'}`}>{face(p)}</div>)}</div>;
  }
  if (spread) {
    const fwd = turn.dir === 1;
    // forward: the old left page stays put; the old right page (or fold) turns cleanly over the spine
    return (
      <div ref={layer} className="rd-turn is-spread" aria-hidden="true">
        <div className={`rd-turn-slot left ${!fwd ? 'is-turning' : ''}`}>{fwd ? face(turn.old[0]) : null}{!fwd ? <div ref={leaf} className="rd-leaf from-left"><div className="rd-leaf-front">{face(turn.old[0])}</div><div className="rd-leaf-back">{face(now[1] ?? now[0])}</div></div> : null}</div>
        <div className={`rd-turn-slot right ${fwd ? 'is-turning' : ''}`}>{!fwd ? face(turn.old[1]) : null}{fwd ? <div ref={leaf} className="rd-leaf from-right"><div className="rd-leaf-front">{face(turn.old[1] ?? turn.old[0])}</div><div className="rd-leaf-back">{face(now[0])}</div></div> : null}</div>
      </div>
    );
  }
  // one page: forward, the old page turns away; back, the earlier page turns back in over the old one
  return (
    <div ref={layer} className="rd-turn" aria-hidden="true">
      <div className="rd-turn-slot single is-turning">
        {turn.dir === -1 ? face(turn.old[0]) : null}
        <div ref={leaf} className="rd-leaf from-right single">{face(turn.dir === 1 ? turn.old[0] : now[0])}</div>
      </div>
    </div>
  );
}

/** Where the card of a chosen figure goes: beside the pages when there is room on the figure's side (so it does not
 *  cover the figure), else pinned at the foot of the desk. */
function useCardPlace(card: React.RefObject<HTMLDivElement | null>, key: string, z: unknown) {
  const [place, setPlace] = useState<{ side: 'left' | 'right' | 'foot' | 'top'; top: number }>({ side: 'foot', top: 0 });
  useLayoutEffect(() => {
    const el = card.current, stage = el?.closest('.rd-stage');
    const spread = stage?.querySelector('.rd-spread'), mark = stage?.querySelector('.rd-fig.on');
    if (!el || !stage || !spread) return;
    const s = stage.getBoundingClientRect(), p = spread.getBoundingClientRect(), m = mark?.getBoundingClientRect();
    const need = Math.min(340, el.offsetWidth) + 80;
    const left = p.left - s.left, right = s.right - p.right;
    const prefer: 'left' | 'right' = m && m.left + m.width / 2 < p.left + p.width / 2 ? 'left' : 'right';
    // no room beside the pages: the card goes to the half of the desk the figure is not in
    const low = !!m && m.top + m.height / 2 > s.top + s.height / 2;
    const side = (prefer === 'left' ? left : right) >= need ? prefer : Math.max(left, right) >= need ? (left > right ? 'left' : 'right') : low ? 'top' : 'foot';
    const top = m ? Math.max(12, Math.min(m.top - s.top, s.height - el.offsetHeight - 12)) : 12;
    setPlace({ side, top });
  }, [key, z]); // eslint-disable-line react-hooks/exhaustive-deps
  return place;
}

function FigureCard({ figure, page, busy, onAlive, onClose, z }: { figure: LibFigure; page: LibPage; busy: boolean; onAlive: (p: LibPage) => void; onClose: () => void; z: unknown }) {
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const place = useCardPlace(box, figure.id, z);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, [figure.id]);
  return (
    <div ref={box} className={`rd-figcard at-${place.side}`} style={place.side === 'left' || place.side === 'right' ? { top: place.top } : undefined} role="dialog" aria-label={figure.label || 'Figure'} onPointerDown={(e) => e.stopPropagation()}>
      <span className="bk-tack" aria-hidden="true" />
      <div className="rd-figcard-head">
        <b>{figure.label || 'Figure'}</b>
        <span className="rd-kind">{figure.kind}</span>
        <button className="round small" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
      </div>
      <p>{figure.shows}</p>
      {figure.simIdea ? <p className="rd-simidea"><Icon name="knob" size={18} /> {figure.simIdea}</p> : null}
      <div className="rd-figcard-actions">
        <button ref={first} className="primary" onClick={() => onAlive(page)} disabled={busy}><Icon name="spark" size={20} /> {page.lessonId ? 'Open it alive' : 'Bring it alive'}</button>
        <Link to={`/diagrams/${encodeURIComponent(figure.id)}`} className="secondary"><Icon name="graph" size={18} /> <span className="rd-long">See it in </span>Diagrams</Link>
      </div>
    </div>
  );
}

function ChapterDrawer({ book, chapter, onClose, onPick }: { book: BookView; chapter: number; onClose: () => void; onPick: (to: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (box.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? box.current?.querySelector<HTMLElement>('a'))?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>('a, button')];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="rd-drawer-back" onClick={onClose}>
      <div ref={box} className="rd-drawer" role="dialog" aria-modal="true" aria-labelledby="rd-drawer-title" onClick={(e) => e.stopPropagation()}>
        <div className="rd-drawer-head">
          <h2 id="rd-drawer-title">Chapters</h2>
          <button className="round small" onClick={onClose} aria-label="Close the chapters"><Icon name="close" size={20} /></button>
        </div>
        <ol className="rd-drawer-list">
          {book.chapters.map((c) => (
            <li key={c.n}>
              {c.pageCount > 0 ? (
                <a href={pageUrl(book.id, c.n, 1)} aria-current={c.n === chapter ? 'true' : undefined} className={c.n === chapter ? 'on' : ''} onClick={(e) => { e.preventDefault(); onPick(pageUrl(book.id, c.n, 1)); }}>
                  <span className="bk-ch-n" aria-hidden="true">{c.n}</span><span className="rd-drawer-t">{c.title}</span><span className="rd-drawer-p">{c.pageCount} pages</span>
                </a>
              ) : <span className="rd-drawer-off"><span className="bk-ch-n" aria-hidden="true">{c.n}</span><span className="rd-drawer-t">{c.title}</span></span>}
            </li>
          ))}
        </ol>
        <Link to={bookUrl(book.id)} className="link">About this book</Link>
      </div>
    </div>
  );
}
