// Taking a book off the shelf. The spine that was pressed becomes a small 3D book: it slides out towards the reader,
// turns to show its cover while it travels to the middle of the screen, and its cover swings open on the contents.
// Under a second in all. Then the book's own page is shown under it and the 3D book fades away.
//
// The book is a box drawn with CSS 3D: back cover at z = 0, front cover at z = depth, the spine on the left edge
// between them, the page edges on the right. It turns about the middle of its spine, so a book seen from its spine
// (turned 90 degrees) sits exactly where the spine stood on the shelf.
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { ShelfBook } from '../../lib/books';
import { Cover, SpineFace, lookOf } from './parts';

export type FlightRequest = { book: ShelfBook; from: DOMRect; id: number };

const TOTAL = 920; // ms, from the press to the open book
const OUT = 0.22, TURNED = 0.62; // when it is clear of the shelf, when it faces the reader

export function Flight({ req, landed, onLand, onGone }: { req: FlightRequest; landed: boolean; onLand: () => void; onGone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const { book, from } = req;

  // the size of the open book: as tall as fits, two covers wide at most the width of the screen
  const vw = window.innerWidth, vh = window.innerHeight;
  let H = Math.min(vh * 0.58, 440), W = H * 0.72;
  if (2 * W > vw - 40) { W = (vw - 40) / 2; H = W / 0.72; }
  const s = from.height / H;
  const D = Math.max(14, Math.min(64, from.width / s));

  useLayoutEffect(() => {
    const el = box.current, lid = cover.current;
    if (!el || !lid) return;
    const dx = from.left + from.width / 2 - vw / 2, dy = from.top + from.height / 2 - vh / 2;
    const out = el.animate([
      { offset: 0, transform: `translate(${dx}px, ${dy}px) scale(${s}) rotateY(90deg)`, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
      { offset: OUT, transform: `translate(${dx}px, ${dy - 14}px) translateZ(90px) scale(${s * 1.04}) rotateY(84deg)`, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
      { offset: TURNED, transform: `translate(${-W / 2}px, 0px) translateZ(0px) scale(1) rotateY(-6deg)`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { offset: 1, transform: 'translate(0px, 0px) translateZ(0px) scale(1) rotateY(0deg)' },
    ], { duration: TOTAL, fill: 'forwards' });
    lid.animate([
      { offset: 0, transform: `translateZ(${D}px) rotateY(0deg)` },
      { offset: TURNED, transform: `translateZ(${D}px) rotateY(0deg)`, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
      { offset: 1, transform: `translateZ(${D}px) rotateY(-172deg)` },
    ], { duration: TOTAL, fill: 'forwards' });
    root.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' });
    out.onfinish = () => onLand();
    return () => out.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req.id]);

  // once the book's own page is under it, the 3D book fades
  useLayoutEffect(() => {
    if (!landed || !root.current) return;
    const a = root.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
    a.onfinish = () => onGone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  const look = lookOf(book).look;
  const chapters = book.chapters.slice(0, 7);
  return (
    <div ref={root} className="bk-flight" aria-hidden="true">
      <div ref={box} className="bk-fbook" style={{ left: vw / 2, top: vh / 2 - H / 2, width: W, height: H, '--d': `${D}px` } as CSSProperties}>
        <div className="bk-fface bk-fback" />
        <div className="bk-fface bk-fedge" />
        <div className="bk-fface bk-fpage">
          <span className="bk-fpage-head">Contents</span>
          <ol>{chapters.map((c) => <li key={c.n}><span>{c.n}</span>{c.title}</li>)}</ol>
        </div>
        <div className={`bk-fface bk-fspine bk-spine look-${look}`}><SpineFace book={book} /></div>
        <div ref={cover} className="bk-fcover">
          <div className="bk-fcover-front"><Cover book={book} eager /></div>
          <div className="bk-fcover-inside"><span>From the class {book.classLevel} shelf</span></div>
        </div>
      </div>
    </div>
  );
}
