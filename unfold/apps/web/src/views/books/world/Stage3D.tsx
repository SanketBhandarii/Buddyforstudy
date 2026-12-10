// The 3D hall on the page, and everything in it as real elements. The canvas is a picture; a reader who cannot see
// it, or who uses a keyboard, gets the same books and the same actions from the list this component keeps over it:
// one link per book of the bookcase in front, placed exactly over that book, so a pointer, a keyboard, a screen
// reader's touch and "open in a new tab" all land on the same thing.
//
// This file and what it imports (three.js, the toolkit, the world) are loaded only when the hall is shown.
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from 'react';
import { announce } from '../../../lib/a11y';
import { bookUrl, getBook, isListed, type ShelfBook } from '../../../lib/books';
import type { Tier } from '../../../three/support';
import { allPlaces, describeBook, type Place, type Wing } from '../plan';
import { PROBE, markIntroSeen, introSeen } from '../view';
import { World, type Insets } from './World';

export type Stage3DHandle = {
  /** put this book back on its shelf (the reader comes back from its page) */
  bringBack(bookId: string, placeKey: string | null): void;
  skip(): void;
  stats(): unknown;
};
export type Stage3DProps = {
  wings: Wing[];
  /** the bookcase the reader should stand at; null: the hall, to choose one */
  place: Place | null;
  /** false while a book's page or the reader covers the hall */
  active: boolean;
  /** true: stepped back to see the hall */
  around: boolean;
  tier: Tier;
  calm: boolean;
  insets: Insets;
  handle: Ref<Stage3DHandle>;
  /** the reader turned to another bookcase by hand */
  onPlace(key: string): void;
  onAround(on: boolean): void;
  /** the book has come to the reader: show its page */
  onOpen(book: ShelfBook, placeKey: string): void;
  onReady(): void;
  onLost(): void;
  onSlow(): void;
  onGesture(): void;
};

const opensHere = (b: ShelfBook) => b.ready || isListed(b);
const pid = (place: Place, b: ShelfBook) => `${place.key}/${b.id}`;

export default function Stage3D(props: Stage3DProps) {
  const { wings, place, active, around, tier, calm, insets } = props;
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const latest = useRef(props); latest.current = props;
  const hits = useRef(new Map<string, HTMLElement>());
  const tipEl = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ id: string; note?: string } | null>(null);
  const tipRef = useRef(tip); tipRef.current = tip;
  const [focusId, setFocusId] = useState<string | null>(null);
  const focusRef = useRef(focusId); focusRef.current = focusId;
  const [roving, setRoving] = useState<string | null>(null);
  const pendingFocus = useRef<'first' | 'last' | null>(null);

  // ---- where the links and the label sit: read from the scene when it comes to rest, and each frame for the one that moves
  const placeOne = useCallback((id: string, el: HTMLElement) => {
    const r = world.current?.rectOf(id);
    if (!r || r.w < 4) { el.style.visibility = 'hidden'; return null; }
    el.style.visibility = '';
    el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
    el.style.width = `${r.w.toFixed(1)}px`; el.style.height = `${r.h.toFixed(1)}px`;
    return r;
  }, []);
  const placeTip = useCallback(() => {
    const el = tipEl.current, t = tipRef.current, w = world.current;
    if (!el || !t || !w || !host.current) return;
    const r = w.rectOf(t.id);
    if (!r) { el.style.visibility = 'hidden'; return; }
    const W = host.current.clientWidth, half = el.offsetWidth / 2;
    const x = Math.min(W - half - 8, Math.max(half + 8, r.x + r.w / 2));
    // above the book when there is room, else under it
    const above = r.y - el.offsetHeight - 12 > latest.current.insets.top - 6;
    el.style.visibility = '';
    el.style.transform = `translate(${(x - half).toFixed(1)}px, ${(above ? r.y - el.offsetHeight - 12 : r.y + r.h + 10).toFixed(1)}px)`;
  }, []);
  const layout = useCallback(() => {
    const w = world.current;
    if (!w) return;
    w.sync();
    for (const [id, el] of hits.current) placeOne(id, el);
    placeTip();
  }, [placeOne, placeTip]);
  const track = useCallback(() => {
    const w = world.current;
    if (!w) return;
    const ids = new Set([tipRef.current?.id, focusRef.current].filter((x): x is string => !!x));
    if (!ids.size) return;
    w.sync();
    for (const id of ids) { const el = hits.current.get(id); if (el) placeOne(id, el); }
    placeTip();
  }, [placeOne, placeTip]);

  // ---- taking a book
  const press = useCallback((id: string) => {
    const w = world.current, p = w?.shelves.byId.get(id);
    if (!w || !p) return;
    const book = p.book;
    if (!opensHere(book)) {
      announce(`${book.title} is not here yet. It is coming soon.`);
      setTip({ id, note: 'Coming soon' });
      return;
    }
    void getBook(book.id).catch(() => {}); // its page loads while it travels
    setTip(null);
    announce(`${book.title}. Opening the book.`);
    latest.current.onGesture();
    w.take(id, () => latest.current.onOpen(book, p.place.key));
  }, []);

  // ---- the world: made once, told about every change after that
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const p = latest.current;
    const w = new World(el, {
      tier: p.tier, wings: p.wings, start: p.place?.key ?? null, insets: p.insets, calm: p.calm, intro: !introSeen(),
      onPlace: (key) => latest.current.onPlace(key),
      onHover: (h) => setTip(h ? { id: h.id } : null),
      onPress: (h) => press(h.id),
      onSettle: () => layout(),
      onFrame: () => track(),
      onView: (v) => latest.current.onAround(v === 'hall'),
      onLost: () => latest.current.onLost(),
      onSlow: () => latest.current.onSlow(),
      onReady: () => { markIntroSeen(); try { performance.mark('lb-hall-ready'); } catch { /* an old browser */ } latest.current.onReady(); },
    });
    world.current = w;
    if (PROBE) (window as unknown as { __lb3d?: World }).__lb3d = w; // ?probe in the address: a handle for measuring
    const key = (e: globalThis.KeyboardEvent) => { if (w.busy && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== 'Tab') w.skip(); };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); w.dispose(); world.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useEffect(() => { if (!first.current) world.current?.setWings(wings); }, [wings]);
  useEffect(() => { if (!first.current) world.current?.setTier(tier); }, [tier]);
  useEffect(() => { world.current?.setCalm(calm); }, [calm]);
  useEffect(() => { world.current?.setInsets(insets); }, [insets.top, insets.right, insets.bottom, insets.left]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const w = world.current;
    if (!w || first.current || !place) return;
    if (w.place?.key !== place.key || w.lookingAround) w.goTo(place.key);
  }, [place?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const w = world.current; if (w && !first.current && w.lookingAround !== around) w.lookAround(around); }, [around]);
  useEffect(() => { world.current?.setActive(active); }, [active]);
  useEffect(() => { first.current = false; }, []);

  useImperativeHandle(props.handle, () => ({
    bringBack: (bookId, placeKey) => {
      const w = world.current;
      if (!w) return;
      const held = w.hero.book && w.hero.book.book.id === bookId ? w.hero.book.id : null;
      const here = placeKey ? `${placeKey}/${bookId}` : null;
      const id = held ?? (here && w.shelves.byId.has(here) ? here : w.shelves.list.find((p) => p.book.id === bookId)?.id ?? null);
      w.setActive(true);
      w.bringBack(id, () => layout());
    },
    skip: () => world.current?.skip(),
    stats: () => world.current?.stats(),
  }), [layout]);

  // ---- the list over the picture
  const books = useMemo(() => place?.books ?? [], [place]);
  useLayoutEffect(() => { layout(); }, [place?.key, books, layout]);
  useEffect(() => { placeTip(); }, [tip, placeTip]);
  useEffect(() => { world.current?.focus(focusId); }, [focusId]);
  // the keyboard came from the bookcase next door: its first (or last) book takes the focus
  useEffect(() => {
    if (!place || !pendingFocus.current) return;
    const b = pendingFocus.current === 'first' ? books[0] : books[books.length - 1];
    pendingFocus.current = null;
    if (b) hits.current.get(pid(place, b))?.focus({ preventScroll: true });
  }, [place, books]);
  useEffect(() => { if (place) announce(`${place.label}. ${place.books.length} ${place.books.length === 1 ? 'book' : 'books'}, ${place.opens} open here.`); }, [place?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const places = useMemo(() => allPlaces(wings), [wings]);
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!place || e.altKey || e.metaKey || e.ctrlKey) return;
    const id = (e.target as HTMLElement).dataset?.book;
    const at = books.findIndex((b) => b.id === id);
    if (at < 0) return;
    const go = (b: ShelfBook | undefined) => { if (b) hits.current.get(pid(place, b))?.focus({ preventScroll: true }); };
    const next = (dir: 1 | -1) => {
      const b = books[at + dir];
      if (b) { go(b); return; }
      // past the last book: on to the bookcase next door
      const i = places.findIndex((p) => p.key === place.key), other = places[i + dir];
      if (other) { pendingFocus.current = dir === 1 ? 'first' : 'last'; latest.current.onPlace(other.key); }
    };
    const rows = world.current?.rowsOf(place.key) ?? [];
    const upDown = (dir: 1 | -1) => {
      const r = rows.findIndex((row) => row.some((s) => s.id === id)), row = rows[r + dir];
      const me = rows[r]?.find((s) => s.id === id);
      if (!row || !me) return;
      const nearest = row.reduce((best, s) => (Math.abs(s.x - me.x) < Math.abs(best.x - me.x) ? s : best));
      go(books.find((b) => b.id === nearest.id));
    };
    if (e.key === 'ArrowRight') next(1);
    else if (e.key === 'ArrowLeft') next(-1);
    else if (e.key === 'ArrowDown') upDown(1);
    else if (e.key === 'ArrowUp') upDown(-1);
    else if (e.key === 'Home') go(books[0]);
    else if (e.key === 'End') go(books[books.length - 1]);
    else if (e.key === 'PageDown' || e.key === 'PageUp') { const i = places.findIndex((p) => p.key === place.key), other = places[i + (e.key === 'PageDown' ? 1 : -1)]; if (other) { pendingFocus.current = 'first'; latest.current.onPlace(other.key); } else return; }
    else if (e.key === ' ' ) { (e.target as HTMLElement).click(); }
    else return;
    e.preventDefault();
  };
  const click = (e: MouseEvent<HTMLAnchorElement>, b: ShelfBook) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // the browser opens the link its own way
    e.preventDefault();
    if (world.current?.tappedJustNow() || !place) return; // the scene already took this press
    press(pid(place, b));
  };

  const tipBook = tip ? world.current?.shelves.byId.get(tip.id)?.book : undefined;
  const firstId = books[0]?.id;
  return (
    <div ref={host} className={`bk-world ${active ? '' : 'is-covered'}`} onPointerDown={() => latest.current.onGesture()}>
      {place && !around ? (
        <div className="bk-mirror" role="group" aria-label={`${place.label}: books on the shelves`} onKeyDown={keys}>
          <h2 className="bk-sr">{place.label}: {place.books.length} books</h2>
          {place.groups.map((g) => (
            <section key={g.key} aria-label={`${g.label}, ${g.books.length} ${g.books.length === 1 ? 'book' : 'books'}`}>
              <h3 className="bk-sr">{g.label}</h3>
              <ul>
                {g.books.map((b) => {
                  const id = pid(place, b), open = opensHere(b);
                  const tab = (roving ?? firstId) === b.id ? 0 : -1;
                  const common = {
                    'data-book': b.id, className: `bk-hit ${open ? '' : 'is-soon'}`, tabIndex: tab, draggable: false,
                    ref: (el: HTMLAnchorElement | null) => { if (el) hits.current.set(id, el); else hits.current.delete(id); },
                    // a tap focuses the link after the scene took the book: no label rides along on the flying book
                    onFocus: () => { setRoving(b.id); setFocusId(id); if (!world.current?.busy && !world.current?.tappedJustNow()) setTip({ id }); },
                    onBlur: () => { setFocusId((f) => (f === id ? null : f)); setTip((t) => (t?.id === id ? null : t)); },
                  };
                  return (
                    <li key={b.id}>
                      {open
                        ? <a {...common} href={bookUrl(b.id)} aria-label={`${describeBook(b)} Open the book.`} onClick={(e) => click(e, b)} />
                        : <a {...common} role="link" aria-disabled="true" aria-label={describeBook(b)} onClick={(e) => { e.preventDefault(); if (!world.current?.tappedJustNow()) press(id); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); press(id); } }} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
      {tip && tipBook ? (
        <div ref={tipEl} className={`bk-tip ${tip.note ? 'is-note' : ''}`} aria-hidden="true">
          <b>{tipBook.title}</b>
          <span>{tip.note ?? (!opensHere(tipBook) ? 'Coming soon' : tipBook.subjectLabel.toLowerCase() === tipBook.title.toLowerCase() ? (tipBook.classLevel >= 1 ? `Class ${tipBook.classLevel}` : tipBook.level || 'Open the book') : tipBook.subjectLabel)}</span>
        </div>
      ) : null}
    </div>
  );
}
