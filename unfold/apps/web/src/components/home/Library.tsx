// From one page to every page: the library, played by the scroll. The numbers are counted from the live site (the books
// from the catalogue, the lessons from /api/showcase, the figures from /api/figures, the 3D models from the build) and
// count up when they come into view. Then, where the device can draw it, a window on the real 3D library
// (views/books, through ShelfWorld) walks past the bookcases of a few classes, takes the class 10 Mathematics book off
// its shelf, opens it and turns its pages; the book's page then lies on the desk, and the phone held over it wakes it
// (the page's real lesson). Nothing is chosen: the scroll does all of it, and scrolling back puts the book back.
// On a phone (the light homepage), and where 3D cannot be drawn, the same walk is made of the real covers on a drawn
// shelf, moved by transforms only (ShelfLight), and the page under the phone plays a short recording of its real
// lesson. With less motion, the covers lie on a shelf and the page is a still picture.
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Link } from '../../lib/nav';
import { getCatalog, peekCatalog, shelfCover, type Catalog } from '../../lib/books';
import { Icon } from '../Icon';
import { useMotionOK, playFilm, filmsAtOnce } from './motion';
import { Numbers } from './Numbers';
import { useHomeTier } from './tier';
import { ShelfLight, type LightShelfControl } from './ShelfLight';
import { Clip } from './AnyBook';
import { useA11y } from '../../lib/a11y';
import { useHome3d, useNear } from './use3d';
import { LESSONS_READY_FALLBACK, MODEL_COUNT } from './data';
import { PageLesson } from './lesson';
import { PAGES } from './pages';
import { DeskWorld, Phone, FoundMarks, StillLens, camCss, phoneCss, lensCss, phoneSize, screenRect, fitCam, mixCam, type Cam, type Pose, type PhoneSize } from './phone';
import type { ShelfControl } from './ShelfWorld';

const ShelfWorld = lazy(() => import('./ShelfWorld'));
/** the classes the window walks past, then the book it takes (Mathematics, class 10) and the page it opens at */
const TOUR = [4, 6, 8, 10];
const TAKE = { book: 'jemh1', cls: 10 };
const PAGE = PAGES.parabola;
/** what the words say at each part of the run */
const SAYS = [
  { h: 'Every department has its shelf.', p: 'CSE, IT, Mechanical, Electrical, ECE, Civil, and Chemical Engineering.' },
  { h: 'Take a textbook.', p: 'Open-license engineering textbooks, ready to read.' },
  { h: 'Open it at any diagram.', p: 'Algorithms, circuits, thermodynamics, and structures.' },
  { h: 'Hold your phone over it.', p: 'The diagram animates on paper, and the AI tutor explains it.' },
];
/** the run, from 0 (its top reaches the top of the screen) to 1 */
const WALK = [0, 0.3], TAKING = [0.32, 0.6], TO_DESK = [0.52, 0.6], PHONE_IN = [0.62, 0.76], WAKE = 0.78;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const partAt = (p: number) => (p < WALK[1]! ? 0 : p < TAKING[0]! + 0.12 ? 1 : p < PHONE_IN[0]! ? 2 : 3);

export function Library({ scroller, lessons }: { scroller: RefObject<HTMLElement | null>; lessons?: number }) {
  const [catalog, setCatalog] = useState<Catalog | undefined>(peekCatalog);
  const [figures, setFigures] = useState<number | null>(null);
  const [cls, setCls] = useState(TOUR[0]!);
  const [tier, fail] = useHome3d();
  const [ready, setReady] = useState(false);
  const motionOK = useMotionOK();
  const bigText = useA11y((st) => st.profile.textScale >= 1.4);
  const lightHome = useHomeTier() === 'light';
  // the run is played by the scroll whenever motion is wanted; the 3D library only on a computer that draws it well
  const live = motionOK && !bigText && (lightHome || tier !== 'deciding');
  const kind: 'light' | '3d' = lightHome || tier === 'plain' ? 'light' : '3d';
  const run = useRef<HTMLDivElement>(null);
  const near = useNear(run, scroller, live, 1.2, 1.8);
  const lightShelf = useRef<LightShelfControl | null>(null);
  const clip = useRef<HTMLVideoElement | null>(null);
  const [part, setPart] = useState(0);
  const [awake, setAwake] = useState(false);
  const [inside, setInside] = useState(false); // the run fills the screen (the lesson draws only then)
  const [alive, setAlive] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const shelfBox = useRef<HTMLDivElement>(null);
  const deskBox = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement | null>(null);
  const lens = useRef<HTMLDivElement | null>(null);
  const phone = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const control = useRef<ShelfControl | null>(null);
  const lesson = useRef<PageLesson | null>(null);
  const awakeRef = useRef(false); awakeRef.current = awake;
  const [wantLesson, setWantLesson] = useState(false);
  const tick = useRef<(() => void) | null>(null);
  // when the 3D window is ready, it is shown where the scroll is (a book may already be in the reader's hands)
  useEffect(() => { if (ready) tick.current?.(); }, [ready]);

  useEffect(() => { if (!catalog) getCatalog().then(setCatalog, () => {}); }, [catalog]);
  useEffect(() => {
    fetch('/api/figures?limit=1').then((r) => (r.ok ? r.json() : null)).then((j: { total?: number } | null) => { if (typeof j?.total === 'number') setFigures(j.total); }).catch(() => {});
  }, []);

  // the page's lesson: made when the book is being opened, dropped when the run is far from the screen (on a phone, its
  // recording plays instead)
  useEffect(() => {
    const c = canvas.current;
    if (!live || kind !== '3d' || !near || !wantLesson || !c) return;
    const l = new PageLesson(c, { lesson: PAGE.lesson, image: PAGE.image, resolution: 0.75, maxFps: 45, onAlive: () => setAlive(true), onFail: () => {} });
    l.set({ step: 0, asked: false, running: awakeRef.current });
    lesson.current = l;
    return () => { l.dispose(); lesson.current = null; setAlive(false); };
  }, [live, kind, near, wantLesson]);
  useEffect(() => { lesson.current?.set({ step: 0, asked: false, running: awake && inside }); }, [awake, alive, inside]);
  useEffect(() => {
    const v = clip.current; if (!v) return;
    if (kind === 'light' && awake && inside) playFilm(v, filmsAtOnce()); else if (!v.paused) v.pause();
  }, [kind, awake, inside, wantLesson]);

  // the scroll walks the window past the bookcases, takes the book, and brings the page and the phone
  useLayoutEffect(() => {
    const sc = scroller.current, el = run.current, st = stage.current;
    if (!sc || !el || !st || !live) return;
    let W = 1, H = 1, wide = false, topBar = 64, cardH = 200, bw = 1, bh = 1, size: PhoneSize = phoneSize(480), frame = 0, sNow = -1, last = 0, lastP = -1;
    // what the words and the lesson were last told (React hears only of changes)
    let was = { cls: -1, part: -1, awake: false, inside: null as boolean | null, want: false, take: -1, hidden: null as boolean | null };
    const measure = () => {
      W = st.clientWidth; H = st.clientHeight; wide = W >= 900;
      topBar = sc.querySelector<HTMLElement>('.hm-top')?.offsetHeight ?? 64;
      cardH = card.current?.offsetHeight ?? 200;
      // the 3D window and the desk take the room the words leave (beside them on a computer, above them on a phone)
      const side = Math.max(24, (W - 1280) / 2) + Math.min(460, W * 0.4) + 40;
      const area = wide ? { left: side, top: topBar + 24, width: W - side - Math.max(24, (W - 1280) / 2), height: H - topBar - 48 } : { left: 10, top: topBar + 10, width: W - 20, height: H - topBar - cardH - 34 };
      for (const b of [shelfBox.current, deskBox.current]) if (b) Object.assign(b.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
      bw = area.width; bh = area.height;
      size = phoneSize(Math.max(260, Math.min(area.height - 16, wide ? 660 : W * 1.9)));
      const ph = phone.current;
      if (ph) { ph.style.width = `${size.w}px`; ph.style.height = `${size.h}px`; ph.style.setProperty('--bx', `${size.bx}px`); ph.style.setProperty('--by', `${size.by}px`); ph.style.setProperty('--sw', `${size.sw}px`); ph.style.setProperty('--sh', `${size.sh}px`); }
      lightShelf.current?.measure();
      lastP = -1; was.hidden = null; was.take = -1;
    };
    const progress = () => { const r = el.getBoundingClientRect(), top = sc.getBoundingClientRect().top; return clamp((top - r.top) / Math.max(1, r.height - H)); };
    const apply = (p: number) => {
      // the walk past the classes, then the book taken off its shelf and opened (its pages turn, the reader goes in)
      const n = Math.min(TOUR.length - 1, Math.floor((p / WALK[1]!) * TOUR.length));
      if (n !== was.cls) { was.cls = n; setCls(TOUR[n]!); }
      const take = smooth(TAKING[0]!, TAKING[1]!, p);
      if (lightShelf.current) lightShelf.current.set(p);
      else if (Math.abs(take - was.take) > 1e-4 || (take === 0) !== (was.take === 0)) { was.take = take; control.current?.take(p >= TAKING[0]! ? TAKE.book : null, TAKE.cls, take); }
      // (the light shelf opens its book a little later: the desk comes once the book is open)
      const desk = kind === 'light' ? smooth(0.6, 0.665, p) : smooth(TO_DESK[0]!, TO_DESK[1]!, p);
      st.style.setProperty('--to-desk', desk.toFixed(3));
      // one thing draws at a time: the library window rests while the desk covers it
      const hidden = desk > 0.995;
      if (hidden !== was.hidden) { was.hidden = hidden; control.current?.rest(hidden); }
      // the page on the desk, and the phone that comes in over it
      {
        const rest: Pose = { cx: bw / 2, cy: bh / 2, s: 1, a: 2 };
        const k = smooth(PHONE_IN[0]!, PHONE_IN[1]!, p);
        const pose: Pose = { cx: rest.cx + (1 - k) * bw * 0.25, cy: rest.cy + (1 - k) * bh * 0.95, s: 1, a: rest.a + (1 - k) * 12 };
        const scr = screenRect(rest, size);
        const whole: Cam = fitCam([-60, -60, PAGE.w + 60, PAGE.h + 60], { cx: bw / 2, cy: bh / 2, w: bw, h: bh }, 0.96, 2);
        const close = fitCam(PAGE.figure, scr, 0.95, 1.2);
        const cam = mixCam(whole, close, smooth(PHONE_IN[0]! + 0.04, WAKE, p));
        if (world.current) world.current.style.transform = camCss(cam);
        if (phone.current) phone.current.style.transform = phoneCss(pose, size);
        if (lens.current) lens.current.style.transform = lensCss(pose, size, cam);
      }
      st.dataset.at = p.toFixed(3);
      const pa = partAt(p), aw = p >= WAKE - 0.02, ins = p > 0 && p < 1;
      if (pa !== was.part) { was.part = pa; setPart(pa); }
      if (aw !== was.awake) { was.awake = aw; setAwake(aw); }
      if (ins !== was.inside) { was.inside = ins; setInside(ins); st.toggleAttribute('data-off', !ins); }
      if (p > TAKING[0]! && !was.want) { was.want = true; setWantLesson(true); }
    };
    const loop = (ms: number) => {
      frame = 0;
      const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0; last = ms;
      const want = progress();
      if (sNow < 0 || Math.abs(want - sNow) > 0.3) sNow = want; else sNow += (want - sNow) * (1 - Math.exp(-dt * 5));
      if (Math.abs(want - sNow) < 0.0005) sNow = want;
      // (far from the screen the progress stays at 0 or 1: nothing is written again)
      if (sNow !== lastP) { lastP = sNow; apply(sNow); }
      if (sNow !== want) frame = requestAnimationFrame(loop); else last = 0;
    };
    const kick = () => { if (!frame) frame = requestAnimationFrame(loop); };
    const ro = new ResizeObserver(() => { measure(); kick(); });
    ro.observe(st); if (card.current) ro.observe(card.current);
    measure(); apply(progress());
    sc.addEventListener('scroll', kick, { passive: true });
    tick.current = () => { measure(); kick(); };
    return () => { sc.removeEventListener('scroll', kick); ro.disconnect(); tick.current = null; if (frame) cancelAnimationFrame(frame); };
  }, [scroller, live, kind]);
  // the covers arrive after the run is set up: the light shelf measures itself again, and is placed where the scroll is
  useEffect(() => { if (kind === 'light' && catalog && near) tick.current?.(); }, [kind, catalog, near]);

  const books = catalog?.books.filter((b) => b.ready) ?? [];
  const covers = books.filter((b) => (b.classLevel === 10 || b.classLevels?.includes(10)) && shelfCover(b)).slice(0, 7);
  const numbers: { n: number | null; label: string }[] = [
    { n: books.length || null, label: 'books, every page' },
    { n: lessons ?? LESSONS_READY_FALLBACK, label: 'pages with their lesson ready' },
    { n: figures, label: 'figures, graphs and diagrams' },
    { n: MODEL_COUNT, label: 'ideas in 3D' },
  ];
  const say = SAYS[part]!;

  return (
    <section className="hm-library" id="library" aria-labelledby="hm-library-title">
      <div className="hm-section hm-library-top">
        <header className="hm-head reveal">
          <span className="postit hm-kicker">The library</span>
          <h2 id="hm-library-title">One page. Then every page<span className="marker-dot">.</span></h2>
          <p className="hm-head-line">Department-wise engineering textbooks are here, page by page. Any other printed engineering page works through the camera.</p>
        </header>
        <Numbers items={numbers} />
      </div>

      {live ? (
        <div ref={run} className="lr">
          <div ref={stage} className={`lr-stage ${ready || kind === 'light' ? 'is-ready' : ''} ${awake ? 'is-found' : ''} ${alive ? 'is-alive' : ''} is-${kind}`}>
            <div ref={shelfBox} className="lr-shelf" aria-hidden="true">
              {near && kind === 'light' && <ShelfLight books={books} tour={TOUR} take={TAKE.book} walk={WALK} taking={TAKING} page={PAGE} control={lightShelf} />}
              {near && kind === '3d' && (
                <Suspense fallback={null}>
                  <ShelfWorld cls={cls} tier={tier as 'full' | 'light'} onClass={setCls} onReady={() => setReady(true)} onFail={fail} control={control} early={[TAKE.cls, ...TOUR.slice(1)]} />
                </Suspense>
              )}
            </div>
            <div ref={deskBox} className="lr-desk" aria-hidden="true">
              <DeskWorld page={PAGE} worldRef={(el) => { world.current = el; }} className="lw-still" props={false}>
                <span className="postit lw-tag">{PAGE.tag}</span>
              </DeskWorld>
              <Phone phoneRef={(el) => { phone.current = el; }}>
                <div className="ph-undrift">
                  <DeskWorld page={PAGE} worldRef={(el) => { lens.current = el; }} className="lw-live" props={false}>
                    {kind === 'light' && PAGE.clip
                      ? <Clip page={PAGE} load={near && wantLesson} onAlive={() => setAlive(true)} videoRef={(el) => { clip.current = el; }} />
                      : <canvas ref={canvas} className="lw-canvas" width={PAGE.w} height={PAGE.h} />}
                    <FoundMarks box={PAGE.figure} label="Found it" />
                  </DeskWorld>
                </div>
                <span className="ph-glass" />
                <span className="ph-chip"><span className="live-dot" /> {awake ? 'Mathematics, page 13' : 'Looking for a page'}</span>
              </Phone>
            </div>
            <div ref={card} className="lr-card" aria-live="off">
              <ol className="lr-says">
                {SAYS.map((s, i) => <li key={s.h} className={i === part ? 'is-on' : ''}><b>{s.h}</b> <span>{s.p}</span></li>)}
              </ol>
              <span className="hm-sr">{say.h}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="hm-section hm-library-still">
          <div className="hm-covers">
            <ul aria-label="Some class 10 books">
              {covers.map((b, i) => (
                <li key={b.id} style={{ '--i': i } as CSSProperties}>
                  <Link to={`/books/${encodeURIComponent(b.id)}`}><img src={shelfCover(b)} alt={`${b.title}, class 10`} loading="lazy" decoding="async" width={160} height={220} /></Link>
                </li>
              ))}
            </ul>
            <span className="hm-covers-board" aria-hidden="true" />
          </div>
          <ol className="lr-says is-still">
            {SAYS.map((s) => <li key={s.h}><b>{s.h}</b> <span>{s.p}</span></li>)}
          </ol>
          <StillLens page={PAGE} alt={`A phone held over page 13 of a class 10 Mathematics book. ${PAGE.about}`} chip="Mathematics, page 13" />
        </div>
      )}
      <div className="hm-section hm-library-foot">
        <Link to="/books" className="primary"><Icon name="bookOpen" size={22} /> Open the library</Link>
        <p className="muted">Every book shown here carries its publisher's credit and a link to where it comes from.</p>
      </div>
    </section>
  );
}
