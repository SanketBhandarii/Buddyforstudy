// A small live piece of the library on the homepage: the real hall of views/books (the same World, the same books
// and covers), seen through a window. A sideways drag turns to the next class's bookcase, a vertical swipe scrolls
// the page, and a book leads to that class's shelves. The homepage's scroll can also take a book off a shelf (control). Loaded with lazy() only when the section is near the screen.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { getCatalog, peekCatalog, type Catalog } from '../../lib/books';
import { navigate } from '../../lib/nav';
import { rememberTier, type Tier } from '../../three/support';
import { planOf, type Wing } from '../../views/books/plan';
import { World } from '../../views/books/world/World';

/** What the homepage's scroll can do with the window: take a book of a class off its shelf, k from 0 to 1. */
export type ShelfControl = { take(bookId: string | null, cls: number | null, k: number): void; rest(on: boolean): void };
type Props = { cls: number; tier: Tier; onClass(n: number): void; onReady(): void; onFail(): void; control?: RefObject<ShelfControl | null>; early?: number[] };

/** The school books' wing: the one arranged by class. */
const schoolWing = (c: Catalog): Wing | undefined => planOf(c).find((w) => w.byClass && w.places.some((p) => p.cls && p.books.length));

export default function ShelfWorld({ cls, tier, onClass, onReady, onFail, control, early }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [wing, setWing] = useState<Wing | undefined>(() => { const c = peekCatalog(); return c ? schoolWing(c) : undefined; });
  const latest = useRef({ cls, onClass, onReady, onFail }); latest.current = { cls, onClass, onReady, onFail };

  useEffect(() => { if (!wing) getCatalog().then((c) => { const w = schoolWing(c); if (w) setWing(w); else latest.current.onFail(); }, () => latest.current.onFail()); }, [wing]);

  useEffect(() => {
    const el = host.current;
    if (!el || !wing) return;
    const keyOf = (n: number) => wing.places.find((p) => p.cls === n)?.key ?? wing.places[0]?.key ?? null;
    let w: World, lighter = tier !== 'full';
    try {
      w = new World(el, {
        tier, wings: [wing], start: keyOf(latest.current.cls), insets: { top: 0, right: 0, bottom: 0, left: 0 }, calm: false, intro: true, inPage: true,
        onPlace: (key) => { const p = wing.places.find((q) => q.key === key); if (p?.cls && p.cls !== latest.current.cls) latest.current.onClass(p.cls); },
        onPress: (p) => navigate(`/books?class=${p.place.cls ?? latest.current.cls}`),
        onReady: () => latest.current.onReady(),
        onLost: () => latest.current.onFail(),
        // slow frames do not take the live window away (a visitor would see it turn into a drawing): it gives up
        // pixels once, and stays
        onSlow: () => { if (!lighter) { lighter = true; rememberTier('light'); w.setTier('light'); } },
      });
    } catch (e) { console.warn('[home] the library window did not start; showing the drawn shelf', e); latest.current.onFail(); return; }
    world.current = w;
    // the bookcases the scroll is going to walk to: their covers are asked for at once
    for (const n of early ?? []) w.prefetchClass(n);
    // (rest: the window is hidden behind the desk, and draws nothing until it shows again)
    if (control) control.current = { take: (id, c, k) => { if (world.current === w) w.scrubTake(id, c, k); }, rest: (on) => { if (world.current === w) w.setActive(!on); } };
    return () => { w.dispose(); world.current = null; if (control) control.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wing, tier]);

  // the class picked above the window: walk to its bookcase
  useEffect(() => {
    const w = world.current, key = wing?.places.find((p) => p.cls === cls)?.key;
    if (w && key && w.place?.key !== key) w.goTo(key);
  }, [cls, wing]);

  return <div ref={host} className="hm-shelf3d-canvas" aria-hidden="true" />;
}
