// Whether the homepage shows its 3D pictures, decided after the first paint (asking the device makes a graphics
// context: the first paint must not wait for it). No three.js here.
import { useEffect, useState, type RefObject } from 'react';
import { detectTier, type Tier } from '../../three/support';
import { useMotionOK } from './motion';

let decided: Tier | null = null;
const waiting = new Set<(t: Tier) => void>();
let asked = false;
function ask() {
  if (asked) return;
  asked = true;
  const go = () => { decided = detectTier(); for (const fn of waiting) fn(decided); waiting.clear(); };
  // after the page has loaded and the browser has a quiet moment
  const idle = () => ((window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1)))(go, { timeout: 600 });
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
}

/** 'deciding' until the device has been asked; 'plain' when the plain pictures should show (less motion asked for,
 *  no WebGL, a weak device, or the 3D failed); else the step to draw at. */
export function useHome3d(): [Tier | 'deciding', () => void] {
  const motionOK = useMotionOK();
  const [tier, setTier] = useState<Tier | null>(decided);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!motionOK || decided) return;
    waiting.add(setTier); ask();
    return () => { waiting.delete(setTier); };
  }, [motionOK]);
  if (!motionOK || failed) return ['plain', () => {}];
  return [tier ?? 'deciding', () => setFailed(true)];
}

/** True while the element is within `near` screens of the viewport; it becomes false again only beyond `far`
 *  screens, so a 3D picture is not made and thrown away while the reader scrolls back and forth near it. `root`
 *  is the scrolling element (the homepage scrolls inside its own element, and margins count only against the root). */
export function useNear(ref: RefObject<Element | null>, root: RefObject<Element | null>, enabled = true, near = 0.6, far = 1.6): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) { setOn(false); return; }
    if (typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const vh = () => window.innerHeight || 800;
    const a = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setOn(true); }, { root: root.current, rootMargin: `${Math.round(vh() * near)}px 0px` });
    const b = new IntersectionObserver((es) => { if (es.every((e) => !e.isIntersecting)) setOn(false); }, { root: root.current, rootMargin: `${Math.round(vh() * far)}px 0px` });
    a.observe(el); b.observe(el);
    return () => { a.disconnect(); b.disconnect(); };
  }, [ref, root, enabled, near, far]);
  return on;
}
