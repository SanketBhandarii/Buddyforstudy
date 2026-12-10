// Any book: the same drawn phone passes over three real pages from three different books lying on the desk (a college
// physics book, a class 6 social science book, a class 7 science book), and each page comes alive in the phone as it
// passes. Three short beats in words say what to do: open the camera, hold it over a page, watch, listen and ask.
//
// The scroll drives it; nothing is chosen. Each page's lesson is fetched only when the phone comes near that page, and
// only the page under the phone draws (on a computer at most two lessons are kept, the page under the phone and the
// next). On a phone (the light homepage) each page plays a short recording of its real lesson instead, one at a time.
// With less motion (or large text) the three pages are still pictures beside the words.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Icon } from '../Icon';
import { useMotionOK, playFilm, filmsAtOnce } from './motion';
import { useHomeTier } from './tier';
import { useA11y } from '../../lib/a11y';
import { useHome3d, useNear } from './use3d';
import { PageLesson, lessonRecord, type LessonPage } from './lesson';
import { PAGES } from './pages';
import { Phone, FoundMarks, StillLens, camCss, phoneCss, lensCss, phoneSize, screenRect, fitCam, mixCam, type Cam, type Pose, type PhoneSize, type Box } from './phone';

const LIST: LessonPage[] = [PAGES.physics, PAGES.timezones, PAGES.eclipse];
/** where each page lies on the desk (world units): side by side, a little out of line, as books put down */
const AT = [[0, 60], [1240, -40], [2480, 90]] as const;
/** the desk where the phone starts, before the first book (the camera has just opened) */
const START: Box = [-1500, 200, -700, 900];
const BEATS = ['Open the camera.', 'Hold it over a page.', 'Watch, listen and ask.'];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const figOf = (i: number): Box => { const f = LIST[i]!.figure, [x, y] = AT[i]!; return [f[0] + x, f[1] + y, f[2] + x, f[3] + y]; };
/** the scroll, from 0 (the part's top reaches the top of the screen) to 1: where the phone moves and where it rests */
const MOVES = [[0.06, 0.18], [0.36, 0.46], [0.64, 0.74]] as const;
const restOn = (p: number) => (p < MOVES[0]![1] - 0.02 ? -1 : p < MOVES[1]![1] - 0.02 ? 0 : p < MOVES[2]![1] - 0.02 ? 1 : 2);

export function AnyBook({ scroller }: { scroller: RefObject<HTMLElement | null> }) {
  const motionOK = useMotionOK();
  const bigText = useA11y((st) => st.profile.textScale >= 1.4);
  const still = !motionOK || bigText;
  const [tier] = useHome3d();
  const light = useHomeTier() === 'light';
  const sec = useRef<HTMLElement>(null);
  const clips = useRef<(HTMLVideoElement | null)[]>([]);
  const near = useNear(sec, scroller, !still, 0.8, 1.6);
  const [on, setOn] = useState(-1);     // the page under the phone (-1: none yet)
  const [inside, setInside] = useState(false); // the part fills the screen (its lessons draw only then)
  const [want, setWant] = useState(-1); // the furthest page whose lesson is wanted now
  const [reach, setReach] = useState(-1); // the furthest page the phone has come near (its recording is fetched)
  const [alive, setAlive] = useState<boolean[]>([false, false, false]);
  const [says, setSays] = useState<string[]>(['', '', '']);
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const lessons = useRef<(PageLesson | null)[]>([null, null, null]);
  const onRef = useRef(-1); onRef.current = on;

  // each page's lesson: made when the phone comes near its page, while this part is near the screen; a page the phone
  // has left behind lets its lesson go (a computer keeps two at most)
  const drawLessons = !light && !still && near && tier !== 'plain' && tier !== 'deciding';
  useEffect(() => {
    if (!drawLessons) return;
    const made: PageLesson[] = [];
    for (let i = 0; i < LIST.length; i++) {
      const keep = i <= want && i >= want - 1;
      if (!keep) { if (lessons.current[i]) { lessons.current[i]!.dispose(); lessons.current[i] = null; setAlive((a) => a.map((v, j) => (j === i ? false : v))); } continue; }
      if (lessons.current[i]) continue;
      const c = canvases.current[i]; if (!c) continue;
      const pg = LIST[i]!, idx = i;
      const l = new PageLesson(c, { lesson: pg.lesson, image: pg.image, resolution: 0.75, maxFps: 45, onAlive: () => setAlive((a) => a.map((v, j) => (j === idx ? true : v))), onFail: () => {} });
      l.set({ step: 0, asked: false, running: onRef.current === idx });
      lessons.current[i] = l; made.push(l);
    }
  }, [drawLessons, want]);
  // what the tutor says first on each page the phone has come near (the lesson's own words)
  useEffect(() => {
    if (still || reach < 0) return;
    let gone = false;
    for (let i = 0; i <= reach; i++) {
      lessonRecord(LIST[i]!.lesson).then((rec) => { const say = rec.scene.steps[0]?.narration ?? ''; if (!gone) setSays((s) => (s[i] === say ? s : s.map((v, j) => (j === i ? say : v)))); }).catch(() => {});
    }
    return () => { gone = true; };
  }, [still, reach]);
  // all of them go when this part is far from the screen
  useEffect(() => {
    if (drawLessons) return;
    lessons.current.forEach((l) => l?.dispose());
    lessons.current = [null, null, null];
    setAlive([false, false, false]);
  }, [drawLessons]);
  useEffect(() => () => { lessons.current.forEach((l) => l?.dispose()); }, []);
  // only the page under the phone draws
  useEffect(() => { lessons.current.forEach((l, i) => l?.set({ step: 0, asked: false, running: inside && i === on })); }, [on, alive, inside]);
  // a phone: only the recording under the phone plays (and none while this part is off the screen)
  useEffect(() => {
    if (!light) return;
    clips.current.forEach((v, i) => { if (!v) return; if (motionOK && inside && i === on) playFilm(v, filmsAtOnce()); else if (!v.paused) v.pause(); });
  }, [light, on, inside, reach, motionOK]);

  useLayoutEffect(() => {
    const st = stage.current, el = sec.current, sc = scroller.current;
    if (still || !st || !el || !sc) return;
    let W = 1, H = 1, wide = false, topBar = 64, cardH = 240, size: PhoneSize = phoneSize(480), frame = 0, sNow = -1, last = 0, lastP = -1, wasInside: boolean | null = null, wanted = -1, reached = -1;
    const measure = () => {
      W = st.clientWidth; H = st.clientHeight; wide = W >= 900;
      topBar = sc.querySelector<HTMLElement>('.hm-top')?.offsetHeight ?? 64;
      cardH = card.current?.offsetHeight ?? 240;
      const room = wide ? Math.min(H - topBar - 70, 680) : Math.min(H - topBar - cardH - 34, W * 1.9);
      size = phoneSize(Math.max(280, room));
      const ph = phone.current;
      if (ph) { ph.style.width = `${size.w}px`; ph.style.height = `${size.h}px`; ph.style.setProperty('--bx', `${size.bx}px`); ph.style.setProperty('--by', `${size.by}px`); ph.style.setProperty('--sw', `${size.sw}px`); ph.style.setProperty('--sh', `${size.sh}px`); }

      lastP = -1;
    };
    const progress = () => { const r = el.getBoundingClientRect(), top = sc.getBoundingClientRect().top; return clamp((top - r.top) / Math.max(1, r.height - H)); };
    const apply = (p: number) => {
      const side = Math.max(24, (W - 1280) / 2) + Math.min(460, W * 0.4) + 40;
      const pose: Pose = wide
        ? { cx: side + (W - side - Math.max(24, (W - 1280) / 2)) / 2, cy: topBar + (H - topBar) / 2 + 6, s: 1, a: 2 + Math.sin(p * 9) * 1.2 }
        : { cx: W / 2, cy: topBar + (H - topBar - cardH - 14) / 2 + 2, s: 1, a: 1.5 + Math.sin(p * 9) * 1.2 };
      const scr = screenRect(pose, size);
      // from the bare desk, over each page in turn: the phone rests over a page's figure, then moves on
      const stops = [START, figOf(0), figOf(1), figOf(2)].map((f) => fitCam(f, scr, 0.9, 1.1));
      let cam: Cam = stops[0]!;
      MOVES.forEach(([a, b], i) => { cam = mixCam(cam, stops[i + 1]!, smooth(a, b, p)); });
      // the page under the phone is seen a little from further away while the phone moves (it lifts as it goes)
      const moving = MOVES.reduce((m, [a, b]) => Math.max(m, Math.sin(Math.PI * clamp((p - a) / (b - a)))), 0);
      const k = cam.k * (1 - 0.22 * moving);
      cam = { k, x: scr.cx - (scr.cx - cam.x) * (k / cam.k), y: scr.cy - (scr.cy - cam.y) * (k / cam.k) };
      if (world.current) world.current.style.transform = camCss(cam);
      if (phone.current) phone.current.style.transform = phoneCss(pose, size);
      if (lens.current) lens.current.style.transform = lensCss(pose, size, cam);
      st.dataset.at = p.toFixed(3);
      const r = restOn(p);
      if (r !== onRef.current) setOn(r);
      const ins = p > 0 && p < 1;
      if (ins !== wasInside) { wasInside = ins; setInside(ins); st.toggleAttribute('data-off', !ins); }
      // a page's lesson is wanted a little before the phone gets there
      const w = p > MOVES[2]![0] - 0.1 ? 2 : p > MOVES[1]![0] - 0.1 ? 1 : p > MOVES[0]![0] - 0.05 ? 0 : -1;
      if (w !== wanted) { wanted = w; setWant(w); }
      if (w > reached) { reached = w; setReach(w); }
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
    return () => { sc.removeEventListener('scroll', kick); ro.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [still, scroller]);

  const beat = on < 0 ? 0 : on < 2 ? 1 : 2;
  const page = on >= 0 ? LIST[on]! : null;
  const chip = !page ? 'Looking for a page' : alive[on] ? page.short ?? page.tag : 'Found a page';

  if (still) {
    return (
      <section className="hm-section hm-any is-still" id="any-book" aria-labelledby="hm-any-title">
        <Words beat={-1} />
        <ul className="ab-stills">
          {LIST.map((pg) => <li key={pg.pageId}><StillLens page={pg} alt={`A phone held over a page: ${pg.tag}. ${pg.about}`} chip={pg.tag} /></li>)}
        </ul>
      </section>
    );
  }
  return (
    <section ref={sec} className="hm-any" id="any-book" aria-labelledby="hm-any-title">
      <div ref={stage} className="ab-stage">
        <div className="ab-view" aria-hidden="true">
          <Books worldRef={world} />
          <Phone phoneRef={(el) => { phone.current = el; }} className={on >= 0 ? 'is-on' : ''}>
            <div className="ph-undrift">
              <Books worldRef={lens} live>
                {(i) => (
                  <div className={`ab-live ${alive[i] ? 'is-alive' : ''} ${on === i ? 'is-found' : ''}`}>
                    {light && LIST[i]!.clip
                      ? <Clip page={LIST[i]!} load={reach >= i} onAlive={() => setAlive((a) => (a[i] ? a : a.map((v, j) => (j === i ? true : v))))} videoRef={(el) => { clips.current[i] = el; }} />
                      : <canvas ref={(el) => { canvases.current[i] = el; }} className="lw-canvas" width={LIST[i]!.w} height={LIST[i]!.h} />}
                    <FoundMarks box={LIST[i]!.figure} label="Found it" />
                  </div>
                )}
              </Books>
            </div>
            <span className="ph-glass" />
            <span key={chip} className="ph-chip"><span className="live-dot" /> {chip}</span>
            {page && says[on] && beat === 2 && <p className="ph-caption"><span className="ph-caption-who"><Icon name="sound" size={16} /> Tutor</span> <span key={says[on]} className="ph-caption-line">{says[on]}</span></p>}
            {beat === 2 && <span className="ab-mic"><Icon name="mic" size={20} /> Ask</span>}
          </Phone>
        </div>
        <div ref={card} className="ab-card">
          <Words beat={beat} />
        </div>
      </div>
    </section>
  );
}

/** A recording of the page's real lesson, laid exactly over the printed page (it takes the live lesson's place). */
export function Clip({ page, load, onAlive, videoRef }: { page: LessonPage; load: boolean; onAlive: () => void; videoRef: (el: HTMLVideoElement | null) => void }) {
  const c = page.clip!;
  return (
    <video ref={videoRef} className="lw-clip" width={page.w} height={page.h} src={load ? c.src : undefined}
      muted loop playsInline preload={load ? 'auto' : 'none'} disablePictureInPicture aria-hidden="true" tabIndex={-1} onPlaying={onAlive} />
  );
}

function Words({ beat }: { beat: number }) {
  return (
    <div className="ab-words">
      <span className="postit hm-kicker">Any book</span>
      <h2 id="hm-any-title">Any book. Any page<span className="marker-dot">.</span></h2>
      <p className="ab-line">School books, college books, story books. If it is printed, it works.</p>
      <ol className="ab-beats">
        {BEATS.map((b, i) => <li key={b} className={beat === i ? 'is-on' : beat > i ? 'is-done' : ''}><b>{i + 1}</b> {b}</li>)}
      </ol>
      <p className="hm-sr">Shown here: {LIST.map((p) => `${p.tag}: ${p.about}`).join(' ')}</p>
    </div>
  );
}

/** The desk with the three books on it. Inside the phone each page also carries its live layer. */
function Books({ worldRef, live = false, children }: { worldRef: RefObject<HTMLDivElement | null>; live?: boolean; children?: (i: number) => React.ReactNode }) {
  return (
    <div ref={worldRef} className={`lw ${live ? 'lw-live' : 'lw-still'}`} aria-hidden="true">
      <div className="lw-desk" />
      {LIST.map((pg, i) => (
        <div key={pg.pageId} className="lw-book" style={{ left: AT[i]![0], top: AT[i]![1], width: pg.w, height: pg.h } as CSSProperties}>
          <span className="lw-under ab-under" />
          <img className="lw-print" src={pg.image} width={pg.w} height={pg.h} alt="" loading="lazy" decoding="async" draggable={false} />
          <span className="lw-gutter" />
          {!live && <span className="postit lw-tag">{pg.tag}</span>}
          {live && children?.(i)}
        </div>
      ))}
    </div>
  );
}
