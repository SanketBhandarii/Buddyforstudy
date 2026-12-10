// One small scene of the light homepage (phones): a real printed page on the desk (or the bare desk), the drawn phone
// held over it, and inside the phone's screen a recording from our own renderer, cut to exactly the part of the world
// the screen covers. It plays once when it comes into view, at its own pace: the phone comes in over the page (the page
// in its screen stays glued to the paper), the camera finds the figure, then the picture wakes (the recording plays).
//
// Built to be cheap on a phone's GPU: no canvas, no WebGL, nothing positioned from the scroll position. The scroll only
// switches states (IntersectionObserver); every movement is a CSS transition of transform or opacity, which the
// compositor runs even while the main thread is busy. Everything is placed in shares of the scene, so it fits any width
// without measuring. One film plays on the page at a time; off the screen it is paused and its file let go.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { sleepFilm, wakeFilm } from './motion';
import { homeReady } from './tier';
import type { Box, ScenePage } from './scenes';

export type Phase = 'wait' | 'on' | 'found' | 'awake';

type Props = {
  /** the part of the world the scene shows (page units); the scene has its shape */
  view: Box;
  /** the printed page on the desk, and where it lies (page units); none: the bare desk */
  page?: ScenePage; at?: readonly [number, number];
  /** the phone's screen on the world (page units) */
  screen: Box;
  /** the recording played in the screen (it covers exactly `screen`) */
  clip?: string;
  /** what the screen shows before the recording plays, when it is not the page under it (a picture of the same size) */
  poster?: string;
  /** the figure the camera finds (page units), and the note it puts on it */
  found?: Box; foundLabel?: string;
  /** the words in the chip at the top of the screen */
  chip?: (p: Phase) => string;
  /** more on the screen, over the recording (the tutor's caption, the question and the answer) */
  children?: (p: Phase, playing: boolean) => ReactNode;
  /** the recording's time, while it plays (a few times a second) */
  onTime?: (t: number) => void;
  /** the recording rises into the screen (a model standing up) instead of being there at once */
  rise?: boolean;
  /** the first screen: the page is fetched at once, and the scene starts as soon as its page is there */
  first?: boolean;
  /** nothing moves and nothing plays (less motion): the phone is simply over the page */
  still?: boolean;
  /** what is on the desk besides the page (drawn things) */
  props?: ReactNode;
  className?: string;
  sizes?: string;
};

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

export function LightScene({ view, page, at = [0, 0], screen, clip, poster, found, foundLabel = 'Found the picture', chip, children, onTime, rise = false, first = false, still = false, props, className = '', sizes }: Props) {
  const box = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<Phase>(still ? 'found' : 'wait');
  const [seen, setSeen] = useState(false);       // the scene is (mostly) on the screen now
  const [playing, setPlaying] = useState(false);
  const [pageIn, setPageIn] = useState(!first);  // the first screen waits for its page (or a moment) before it starts
  const timers = useRef<number[]>([]);

  // the scroll only switches states: the scene starts once when most of it is in view; the film plays only while it is
  useEffect(() => {
    const el = box.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver((es) => { for (const e of es) setSeen(e.isIntersecting && e.intersectionRatio >= 0.4); }, { threshold: [0, 0.4, 0.6] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (!first || pageIn) return; const t = window.setTimeout(() => setPageIn(true), 700); return () => clearTimeout(t); }, [first, pageIn]);
  useEffect(() => {
    if (still || phase !== 'wait' || !seen || !pageIn) return;
    setPhase('on');
    // the phone takes 1.3 s to come in; the camera finds the figure, and a moment later the picture wakes
    timers.current.push(window.setTimeout(() => setPhase('found'), 1300), window.setTimeout(() => setPhase('awake'), clip ? 2000 : 1300));
  }, [still, phase, seen, pageIn, clip]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  useEffect(() => {
    const v = video.current; if (!v || !clip) return;
    if (!still && phase === 'awake' && seen) wakeFilm(v, clip); else sleepFilm(v);
  }, [phase, seen, clip, still]);
  useEffect(() => { const v = video.current; return () => { if (v) sleepFilm(v); }; }, []);

  const [vx0, vy0, vx1, vy1] = view, vw = vx1 - vx0, vh = vy1 - vy0;
  const [s0, s1, s2, s3] = screen, sw = s2 - s0, sh = s3 - s1;
  // the drawn phone round its screen: a bezel at the sides, a deeper one at the top (its camera) and the bottom
  const b = sw * 0.06, top = sw * 0.12, bottom = sw * 0.09;
  const P = [s0 - b, s1 - top, s2 + b, s3 + bottom] as const, pw = P[2] - P[0], ph = P[3] - P[1];
  const world = (x0: number, y0: number, w: number, h: number): CSSProperties => ({ left: pct((x0 - vx0) / vw), top: pct((y0 - vy0) / vh), width: pct(w / vw), height: pct(h / vh) });
  const inScreen = (x0: number, y0: number, w: number, h: number): CSSProperties => ({ left: pct((x0 - s0) / sw), top: pct((y0 - s1) / sh), width: pct(w / sw), height: pct(h / sh) });
  const img = page && { src: page.image2x, srcSet: `${page.image} 640w, ${page.image2x} 1000w`, sizes: sizes ?? `${Math.round((100 * page.w) / vw)}vw`, width: page.w, height: page.h };
  const c = chip?.(phase) ?? '';

  return (
    <figure ref={box} className={`ls is-${phase} ${seen ? 'is-seen' : 'is-off'} ${playing ? 'is-playing' : ''} ${page ? '' : 'is-desk'} ${rise ? 'is-rise' : ''} ${className}`} style={{ aspectRatio: `${vw} / ${vh}` }} aria-hidden="true">
      {props}
      {page && img && (
        <div className="ls-book" style={world(at[0], at[1], page.w, page.h)}>
          <span className="ls-under" />
          <img className="ls-page" {...img} alt="" decoding="async" draggable={false} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'auto'} onLoad={first ? () => { setPageIn(true); homeReady(); } : undefined} />
          <span className="postit ls-tag">{page.tag}</span>
        </div>
      )}
      <div className="ls-phone" style={world(P[0], P[1], pw, ph)}>
        <div className="ls-screen" style={{ left: pct(b / pw), top: pct(top / ph), width: pct(sw / pw), height: pct(sh / ph) }}>
          {/* the world seen through the phone: it stays where it is while the phone moves */}
          <div className="ls-glue">
            {page && img && <img className="ls-page-in" {...img} alt="" decoding="async" draggable={false} loading={first ? 'eager' : 'lazy'} style={inScreen(at[0], at[1], page.w, page.h)} />}
          </div>
          <div className="ls-media">
            {poster && <img className="ls-poster" src={poster} alt="" decoding="async" loading="lazy" width={360} height={720} />}
            {clip && <video ref={video} className="ls-clip" muted loop playsInline preload="none" disablePictureInPicture aria-hidden="true" tabIndex={-1} width={360} height={720}
              onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onEmptied={() => setPlaying(false)}
              onTimeUpdate={onTime ? (e) => onTime(e.currentTarget.currentTime) : undefined} />}
          </div>
          {found && (
            <svg className="ls-found" viewBox={`${s0} ${s1} ${sw} ${sh}`} preserveAspectRatio="none">
              {corners(found).map((d) => <path key={d} d={d} vectorEffect="non-scaling-stroke" />)}
            </svg>
          )}
          {found && <span className="postit ls-found-note" style={{ left: pct((found[0] - s0) / sw), top: `calc(${pct((found[1] - s1) / sh)} - 34px)` }}>{foundLabel}</span>}
          <span className="ls-glass" />
          {c && <span key={c} className="ph-chip"><span className="live-dot" /> {c}</span>}
          {children?.(phase, playing)}
        </div>
      </div>
    </figure>
  );
}

/** Corner marks round a figure (page units). */
function corners([x0, y0, x1, y1]: Box) {
  const p = 14, L = Math.min(70, (x1 - x0) / 4, (y1 - y0) / 4);
  const a = x0 - p, b = y0 - p, c = x1 + p, d = y1 + p;
  return [`M${a} ${b + L} L${a} ${b} L${a + L} ${b}`, `M${c - L} ${b} L${c} ${b} L${c} ${b + L}`, `M${c} ${d - L} L${c} ${d} L${c - L} ${d}`, `M${a + L} ${d} L${a} ${d} L${a} ${d - L}`];
}

/** A pencil and an eraser on the desk, drawn (they make the bare desk read as a desk). Placed in shares of the scene. */
export function DeskBits() {
  return (
    <svg className="ls-bits" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g transform="translate(70 820) rotate(-18)">
        <path d="M0 0 L300 0 L326 14 L300 28 L0 28 Z" fill="#f6c94c" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        <path d="M300 0 L326 14 L300 28 Z" fill="#e8c9a0" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        <path d="M-44 1 L0 1 L0 27 L-44 27 Q-54 14 -44 1 Z" fill="#f4a0a8" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
      </g>
      <g transform="translate(760 880) rotate(-12)">
        <rect x="0" y="0" width="130" height="64" rx="14" fill="#fdfbf7" stroke="currentColor" strokeWidth="6" />
        <rect x="82" y="0" width="48" height="64" rx="12" fill="#9cc3e6" stroke="currentColor" strokeWidth="6" />
      </g>
    </svg>
  );
}
