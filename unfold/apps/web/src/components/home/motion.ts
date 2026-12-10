// Motion on the homepage, in one place: whether things may move at all, and when a part of the page comes into view.
// CSS follows :root[data-motion="reduced"] and prefers-reduced-motion by itself; the hooks here are for what
// JavaScript drives (typing, clips that play on their own, the pencil that follows the scroll).
import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { isLight } from './tier';
/** how many films may play at once on this device */
export const filmsAtOnce = () => (isLight() ? 1 : 2);

const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

function motionOK(): boolean {
  return !query?.matches && document.documentElement.dataset.motion !== 'reduced';
}
function onMotionChange(fn: () => void) {
  query?.addEventListener?.('change', fn);
  // the accessibility settings write data-motion on <html>; reading it there also covers a value set by hand
  const mo = new MutationObserver(fn);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => { query?.removeEventListener?.('change', fn); mo.disconnect(); };
}

/** Films playing on the page at once: a phone decodes one at a time (the light tier), a computer two. Starting one
 *  past the limit pauses the one that started first. Every homepage video plays through `playFilm`. */
const films: HTMLVideoElement[] = [];
export function playFilm(v: HTMLVideoElement, most: number) {
  const i = films.indexOf(v); if (i >= 0) films.splice(i, 1);
  while (films.length >= Math.max(1, most)) films.shift()?.pause();
  films.push(v);
  const off = () => { const k = films.indexOf(v); if (k >= 0) films.splice(k, 1); };
  v.addEventListener('pause', off, { once: true });
  v.addEventListener('ended', off, { once: true });
  v.play().catch(off);
}

/** A film that has gone off the screen: paused, and on a phone its file let go too (the decoder and its frames are
 *  given back; the poster shows again). `wakeFilm` brings it back. */
export function sleepFilm(v: HTMLVideoElement) {
  if (!v.paused) v.pause();
  if (isLight() && v.getAttribute('src')) { v.removeAttribute('src'); v.load(); }
}
/** Gives a film its file (if it was let go) and plays it, within the limit of films at once. */
export function wakeFilm(v: HTMLVideoElement, src: string) {
  if (v.getAttribute('src') !== src) { v.preload = 'auto'; v.src = src; }
  playFilm(v, filmsAtOnce());
}

/** False when the system or the reader asks for less motion: then nothing moves on its own. */
export function useMotionOK(): boolean {
  return useSyncExternalStore(onMotionChange, motionOK, () => true);
}

/** True while the element is on screen (or, with `once`, from the first time it was). */
export function useInView(ref: RefObject<Element | null>, opts: { once?: boolean; rootMargin?: string; threshold?: number } = {}): boolean {
  const { once = false, rootMargin = '0px', threshold = 0.2 } = opts;
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const io = new IntersectionObserver((es) => {
      const on = es.some((e) => e.isIntersecting);
      if (on) { setInView(true); if (once) io.disconnect(); } else if (!once) setInView(false);
    }, { rootMargin, threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, once, rootMargin, threshold]);
  return inView;
}

/** Elements marked .reveal get .in the first time they scroll into view (the stylesheet fades them in). Parts that
 *  arrive later are picked up too. When motion is off the stylesheet shows them at once, so this only marks them. */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current; if (!el) return;
    const waiting = () => Array.from(el.querySelectorAll<HTMLElement>('.reveal:not(.in)'));
    if (typeof IntersectionObserver === 'undefined') {
      const mark = () => waiting().forEach((i) => i.classList.add('in'));
      mark(); const mo = new MutationObserver(mark); mo.observe(el, { childList: true, subtree: true });
      return () => mo.disconnect();
    }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    waiting().forEach((i) => io.observe(i));
    // many small changes (a line being typed, a card changing) are looked at together a moment later, not once each
    // (a timer, not an animation frame: nothing here asks the browser for frames)
    let timer = 0;
    const mo = new MutationObserver(() => { if (!timer) timer = window.setTimeout(() => { timer = 0; waiting().forEach((i) => io.observe(i)); }, 120); });
    mo.observe(el, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); if (timer) clearTimeout(timer); };
  }, [root]);
}
