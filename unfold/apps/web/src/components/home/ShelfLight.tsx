// The library's walk for a phone (and for a device that cannot draw 3D): the real covers of a few classes stand on a
// drawn shelf; the scroll slides the shelf past the classes, one book (Mathematics, class 10) comes off it, comes
// forward, and opens at its page. Only transforms and opacity move (no canvas, no graphics context), and only while the
// part is on the screen. The parent calls `set(p)` with the run's progress, from 0 to 1.
import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { shelfCover, type Catalog } from '../../lib/books';

export type LightShelfControl = { set(p: number): void; measure(): void };
type Book = Catalog['books'][number];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** how many covers each class shows */
const PER = 6;

export function ShelfLight({ books, tour, take, walk, taking, page, control }: {
  books: Book[]; tour: number[]; take: string; walk: readonly number[]; taking: readonly number[];
  page: { image: string; w: number; h: number }; control: Ref<LightShelfControl>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const flap = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLImageElement>(null);
  const inside = useRef<HTMLSpanElement>(null);
  const slot = useRef<HTMLLIElement>(null);
  const groups = useRef<(HTMLDivElement | null)[]>([]);
  const geo = useRef({ W: 1, H: 1, centres: [] as number[], slot: { x: 0, y: 0, w: 1, h: 1 }, big: { x: 0, y: 0, w: 1, h: 1 } });
  const last = useRef(-1);
  const shift = useRef(0); // how far the shelf is slid now (px)

  const of = (cls: number) => {
    const list = books.filter((b) => (b.classLevel === cls || b.classLevels?.includes(cls)) && shelfCover(b));
    const mine = list.find((b) => b.id === take);
    const rest = list.filter((b) => b !== mine).slice(0, mine ? PER - 1 : PER);
    // the book that is taken stands in the middle of its shelf
    if (mine) rest.splice(Math.floor(rest.length / 2), 0, mine);
    return rest;
  };
  const taken = books.find((b) => b.id === take);

  const measure = () => {
    const b = box.current, s = strip.current, sl = slot.current; if (!b || !s) return;
    const W = b.clientWidth, H = b.clientHeight;
    const centres = groups.current.map((g) => (g ? g.offsetLeft + g.offsetWidth / 2 : 0));
    // the taken book's place on the shelf, in the window, as if the shelf had not slid (the slide is added when drawn)
    const br = b.getBoundingClientRect(), r = sl?.getBoundingClientRect();
    const slotBox = r ? { x: r.left - br.left - shift.current, y: r.top - br.top, w: r.width, h: r.height } : { x: W / 2, y: H / 2, w: 1, h: 1 };
    // the open book: as big as the window allows, the page on the right of the spine
    const h = Math.min(H * 0.84, ((W * 0.92) / 2) * (page.h / page.w)), w = (h * page.w) / page.h;
    geo.current = { W, H, centres, slot: slotBox, big: { x: W / 2, y: (H - h) / 2, w, h } };
    if (hero.current) { hero.current.style.width = `${w}px`; hero.current.style.height = `${h}px`; }
    last.current = -1;
  };
  const set = (p: number) => {
    if (Math.abs(p - last.current) < 0.0004) return;
    last.current = p;
    const { W, centres, slot: sb, big } = geo.current;
    const s = strip.current, hb = hero.current, fl = flap.current; if (!s || !hb || !fl || !centres.length) return;
    // the walk: the shelf glides from one class to the next and rests on each a little
    const t = clamp(p / walk[1]!) * (centres.length - 1);
    const seg = Math.min(centres.length - 2, Math.floor(t));
    const x = lerp(centres[seg]!, centres[seg + 1] ?? centres[seg]!, smooth(0.15, 0.85, t - seg));
    const k = smooth(taking[0]!, taking[1]!, p);
    // the book: up out of its row, forward to the middle, then open
    const up = smooth(0, 0.3, k), forward = smooth(0.18, 0.62, k), open = smooth(0.55, 0.95, k);
    shift.current = W / 2 - x;
    s.style.transform = `translate3d(${shift.current.toFixed(1)}px, 0, 0)`;
    s.style.opacity = (1 - 0.75 * forward).toFixed(3);
    // (the slot's place moves with the shelf: it is measured on the shelf, and the shelf is where it is now)
    const fromX = sb.x + (W / 2 - x), fromY = sb.y - 26 * up;
    const scale = lerp(sb.w / big.w, 1, forward);
    const px = lerp(fromX, big.x, forward), py = lerp(fromY, big.y, forward);
    hb.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
    hb.style.opacity = k > 0 ? '1' : '0';
    hb.classList.toggle('is-out', k > 0);
    slot.current?.classList.toggle('is-gone', k > 0);
    fl.style.transform = `rotateY(${(-172 * open).toFixed(2)}deg)`;
    // which side of the cover is seen is set here, not left to backface-visibility (Safari flattens this 3D and would
    // show the inside in front)
    const past = open > 0.52;
    if (face.current) face.current.style.visibility = past ? 'hidden' : '';
    if (inside.current) inside.current.style.visibility = past ? '' : 'hidden';
  };
  useImperativeHandle(control, () => ({ set, measure }));
  useLayoutEffect(() => { measure(); }, [books.length]);

  return (
    <div ref={box} className="sl2" aria-hidden="true">
      <div ref={strip} className="sl2-strip">
        {tour.map((cls, gi) => (
          <div key={cls} ref={(el) => { groups.current[gi] = el; }} className="sl2-case">
            <span className="postit sl2-tag">Class {cls}</span>
            <ul className="sl2-row">
              {of(cls).map((b) => (
                <li key={b.id} ref={b.id === take && cls === tour[tour.length - 1] ? slot : undefined}>
                  <img src={shelfCover(b)} alt="" width={96} height={132} loading="lazy" decoding="async" draggable={false} />
                </li>
              ))}
            </ul>
            <span className="sl2-board" />
          </div>
        ))}
      </div>
      {/* the taken book: its page inside, its cover on top; the cover opens to the left */}
      <div ref={hero} className="sl2-book">
        <img className="sl2-page" src={page.image} alt="" width={page.w} height={page.h} loading="lazy" decoding="async" draggable={false} />
        <div ref={flap} className="sl2-flap">
          {taken && <img ref={face} className="sl2-cover" src={shelfCover(taken)} alt="" width={160} height={220} decoding="async" draggable={false} />}
          <span ref={inside} className="sl2-inside" style={{ visibility: 'hidden' }} />
        </div>
      </div>
    </div>
  );
}
