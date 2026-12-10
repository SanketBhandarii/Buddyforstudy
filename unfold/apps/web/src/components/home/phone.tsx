// The homepage's way of showing AR: a drawn phone held over a drawn desk with a real printed page on it. The page
// outside the phone stays as printed; inside the phone the same page is alive, and it lines up with the paper under
// it, so moving the phone looks like moving a window over the book.
//
// How it is built: the desk, the book and its page are drawn twice, once as the still world and once inside the
// phone's screen (the lens). Both copies have the same camera transform; the copy inside the screen is also moved by
// the inverse of the phone's own transform, so it stays glued to the paper whatever the phone does. Only the copy in
// the lens carries the live lesson. Everything moves with transforms (no layout while scrolling).
//
// World units are the page's own units (a page is about 1000 wide). The page lies at (0, 0); the desk runs far round it,
// with its top edge above the page; a bare spot on the desk to the right of the book (DESK_SPOT) is where models stand.
import type { CSSProperties, ReactNode } from 'react';

export type Cam = { x: number; y: number; k: number };
/** The phone: its centre on the stage (px), its scale and its turn (degrees). */
export type Pose = { cx: number; cy: number; s: number; a: number };
/** The phone's own size in px before its scale, and where its screen sits in it. */
export type PhoneSize = { w: number; h: number; bx: number; by: number; sw: number; sh: number };
export type Box = readonly [number, number, number, number];

/** A bare piece of desk beside the book, where a model stands (world units). */
export const DESK_SPOT: Box = [1500, 320, 2400, 1150];

export const camCss = (c: Cam) => `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${c.k.toFixed(5)})`;
export const phoneCss = (p: Pose, z: PhoneSize) =>
  `translate3d(${p.cx.toFixed(2)}px, ${p.cy.toFixed(2)}px, 0) rotate(${p.a.toFixed(3)}deg) scale(${p.s.toFixed(4)}) translate(${-z.w / 2}px, ${-z.h / 2}px)`;
/** What the world inside the screen needs, so that it lines up with the world outside the phone. */
export const lensCss = (p: Pose, z: PhoneSize, c: Cam) =>
  `translate(${(z.w / 2 - z.bx).toFixed(2)}px, ${(z.h / 2 - z.by).toFixed(2)}px) scale(${(1 / p.s).toFixed(5)}) rotate(${(-p.a).toFixed(3)}deg) translate(${(-p.cx).toFixed(2)}px, ${(-p.cy).toFixed(2)}px) ${camCss(c)}`;

/** The phone's size for a given height (px): a modern phone's shape, its screen inset by the drawn bezel. */
export function phoneSize(h: number): PhoneSize {
  const w = Math.round(h / 2.02), bx = Math.max(9, Math.round(w * 0.045)), by = Math.max(18, Math.round(h * 0.05));
  return { w, h: Math.round(h), bx, by, sw: w - 2 * bx, sh: Math.round(h) - by - Math.max(14, Math.round(h * 0.035)) };
}
/** The phone's screen on the stage (its centre and size; the small turn is left out). */
export function screenRect(p: Pose, z: PhoneSize) {
  const ox = (z.bx + z.sw / 2 - z.w / 2) * p.s, oy = (z.by + z.sh / 2 - z.h / 2) * p.s, r = (p.a * Math.PI) / 180;
  const cx = p.cx + ox * Math.cos(r) - oy * Math.sin(r), cy = p.cy + ox * Math.sin(r) + oy * Math.cos(r);
  return { cx, cy, w: z.sw * p.s, h: z.sh * p.s };
}
/** The camera that puts a box of the world at the middle of a place on the stage, as large as `fill` of it allows. */
export function fitCam(f: Box, place: { cx: number; cy: number; w: number; h: number }, fill = 0.9, kMax = 1.4): Cam {
  const k = Math.min((place.w * fill) / (f[2] - f[0]), (place.h * fill) / (f[3] - f[1]), kMax);
  return { k, x: place.cx - ((f[0] + f[2]) / 2) * k, y: place.cy - ((f[1] + f[3]) / 2) * k };
}
export const mixCam = (a: Cam, b: Cam, t: number): Cam => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k: a.k + (b.k - a.k) * t });
export const mixPose = (a: Pose, b: Pose, t: number): Pose => ({ cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, s: a.s + (b.s - a.s) * t, a: a.a + (b.a - a.a) * t });

/** The desk, the open book and the page on it. `children` go on the page (in its units): the live lesson, the marks. */
export function DeskWorld({ page, children, className = '', worldRef, props = true }: {
  page: { image: string; w: number; h: number; tag?: string }; children?: ReactNode; className?: string;
  worldRef?: (el: HTMLDivElement | null) => void; props?: boolean;
}) {
  return (
    <div ref={worldRef} className={`lw ${className}`} aria-hidden="true">
      <div className="lw-desk" />
      {props && <DeskThings />}
      <div className="lw-book" style={{ width: page.w, height: page.h } as CSSProperties}>
        <span className="lw-under" />
        <span className="lw-left"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
        <img className="lw-print" src={page.image} width={page.w} height={page.h} alt="" decoding="async" draggable={false} />
        <span className="lw-gutter" />
        {children}
      </div>
    </div>
  );
}

/** A pencil, an eraser and a ruler on the desk, drawn: they make the bare desk read as a desk, and give a model its size. */
function DeskThings() {
  return (
    <svg className="lw-things" viewBox="0 0 1400 1500" width="1400" height="1500" aria-hidden="true">
      <g transform="translate(1180 120) rotate(64)">
        <path d="M0 0 L520 0 L560 22 L520 44 L0 44 Z" fill="#f6c94c" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" />
        <path d="M520 0 L560 22 L520 44 Z" fill="#e8c9a0" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" />
        <path d="M546 15 L560 22 L546 29 Z" fill="currentColor" />
        <path d="M-70 2 L0 2 L0 42 L-70 42 Q-86 22 -70 2 Z" fill="#f4a0a8" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" />
        <path d="M20 22 L500 22" stroke="currentColor" strokeWidth="4" opacity="0.35" />
      </g>
      <g transform="translate(860 1290) rotate(-14)">
        <rect x="0" y="0" width="190" height="96" rx="20" fill="#fdfbf7" stroke="currentColor" strokeWidth="9" />
        <path d="M120 2 L120 94" stroke="currentColor" strokeWidth="6" />
        <rect x="120" y="0" width="70" height="96" rx="16" fill="#9cc3e6" stroke="currentColor" strokeWidth="9" />
      </g>
      <g transform="translate(140 1380) rotate(-3)">
        <rect x="0" y="0" width="1150" height="96" rx="10" fill="#fff9c4" stroke="currentColor" strokeWidth="9" />
        {Array.from({ length: 23 }, (_, i) => <path key={i} d={`M${30 + i * 48} 0 L${30 + i * 48} ${i % 2 ? 26 : 44}`} stroke="currentColor" strokeWidth="5" />)}
      </g>
    </svg>
  );
}

/** The drawn phone. Its screen holds the lens (the world inside) and whatever the app shows on top. */
export function Phone({ phoneRef, children, className = '', style }: { phoneRef?: (el: HTMLDivElement | null) => void; children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className="ph-drift">
      <div ref={phoneRef} className={`ph ${className}`} style={style} aria-hidden="true">
        <span className="ph-dot" />
        <span className="ph-button" />
        <div className="ph-screen">{children}</div>
      </div>
    </div>
  );
}

/** The same idea as one still picture (less motion, or the plain pages): the page, and the drawn phone over its figure
 *  with the figure marked on its screen. Everything is placed in shares of the page, so it scales with the column. */
export function StillLens({ page, alt, chip = 'Found the picture' }: { page: { image: string; w: number; h: number; figure: Box }; alt: string; chip?: string }) {
  const { w, h, figure: f } = page;
  const pw = w * 0.5, phh = Math.min(h * 0.86, pw * 2.02), pwFinal = phh / 2.02;
  const cx = Math.min(w - pwFinal / 2 - w * 0.03, Math.max(pwFinal / 2 + w * 0.03, (f[0] + f[2]) / 2));
  const cy = Math.min(h - phh / 2 - h * 0.02, Math.max(phh / 2 + h * 0.02, (f[1] + f[3]) / 2));
  const px = cx - pwFinal / 2, py = cy - phh / 2, bx = pwFinal * 0.05, by = phh * 0.05;
  const sx = px + bx, sy = py + by, sw = pwFinal - 2 * bx, sh = phh - by - phh * 0.035;
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  const [x0, y0, x1, y1] = f;
  return (
    <figure className="sl">
      <img className="sl-page" src={page.image} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
      <span className="sl-phone" style={{ left: pct(px, w), top: pct(py, h), width: pct(pwFinal, w), height: pct(phh, h) }} aria-hidden="true">
        <span className="sl-screen" style={{ left: pct(bx, pwFinal), top: pct(by, phh), width: pct(sw, pwFinal), height: pct(sh, phh) }}>
          <img src={page.image} alt="" loading="lazy" decoding="async" style={{ left: pct(-sx, sw), top: pct(-sy, sh), width: pct(w, sw), height: pct(h, sh) }} />
          <svg viewBox={`0 0 ${sw} ${sh}`} preserveAspectRatio="none">
            <rect x={x0 - sx - 12} y={y0 - sy - 12} width={x1 - x0 + 24} height={y1 - y0 + 24} rx="8" />
          </svg>
          <span className="ph-chip">{chip}</span>
        </span>
      </span>
    </figure>
  );
}

/** Corner marks round the figure the camera found (in page units, on the page inside the lens). */
export function FoundMarks({ box, label = 'Found the picture' }: { box: Box; label?: string }) {
  const [x0, y0, x1, y1] = box, p = 16, L = Math.min(70, (x1 - x0) / 4, (y1 - y0) / 4);
  const a = x0 - p, b = y0 - p, c = x1 + p, d = y1 + p;
  return (
    <>
      <svg className="lw-found" viewBox={`${a - 10} ${b - 10} ${c - a + 20} ${d - b + 20}`} style={{ left: a - 10, top: b - 10, width: c - a + 20, height: d - b + 20 }}>
        {[`M${a} ${b + L} L${a} ${b} L${a + L} ${b}`, `M${c - L} ${b} L${c} ${b} L${c} ${b + L}`, `M${c} ${d - L} L${c} ${d} L${c - L} ${d}`, `M${a + L} ${d} L${a} ${d} L${a} ${d - L}`].map((dd) => <path key={dd} pathLength={1} d={dd} />)}
      </svg>
      <span className="postit lw-found-note" style={{ left: a, top: b - 64 }}>{label}</span>
    </>
  );
}
