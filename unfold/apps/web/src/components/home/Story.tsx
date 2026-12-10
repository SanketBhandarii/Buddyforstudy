// The homepage's story: one real page of a school book lies on a desk, and a phone held over it shows the page alive.
// The stage stays in place while the reader scrolls; the phone is the lens all the way through.
//
//   start        the page lies still on the desk; the phone comes in over it by itself, finds the figure, and inside
//                its screen the same page moves (the real lesson, real renderer). Outside the phone the paper is still.
//   alive        scrolling walks the lesson's steps; the phone follows the step's figure
//   ask          a question is typed, the tutor's tool changes the circuit (four cells), and the answer is shown
//   stands-up    the printed circuit stands up off the page in the phone (the real 3D desk model); then the phone
//                moves to the bare desk beside the book, and the model stands there, seen only through the phone
//   on-your-desk other desk models take its place, one after another
//
// Every part is a real <section> with a heading and the words of what the stage shows, so a link or a screen reader
// meets the same story; the stage itself is a picture (aria-hidden). Where motion is not wanted, or the reader has made
// the text large, the parts are read as still pictures in the flow of the page; on a device that cannot draw 3D the
// models are their stored pictures.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Link } from '../../lib/nav';
import { Icon } from '../Icon';
import { MarkerUnderline } from './Doodles';
import { useMotionOK } from './motion';
import { useA11y } from '../../lib/a11y';
import { useHome3d } from './use3d';
import { useHomeTier, isLight, probeFrames, homeReady } from './tier';
import { OHM, STEPS, ASK_STEP, QUESTION, answerFor, ohmRecord, loadRenderer, PageLesson, type Step } from './lesson';
import { DeskWorld, Phone, FoundMarks, StillLens, DESK_SPOT, camCss, phoneCss, lensCss, phoneSize, screenRect, fitCam, mixCam, mixPose, type Cam, type Pose, type PhoneSize, type Box } from './phone';
import { deskPoster, deskUrl } from '../../desk/links';
import type { DeskMeta } from '../../desk/types';
import type { DeskView } from './desk3d';
import { meta as circuit } from '../../desk/models/circuit.meta';
import { meta as seasons } from '../../desk/models/seasons.meta';
import { meta as heart } from '../../desk/models/heart.meta';
import { meta as dna } from '../../desk/models/dna.meta';
import { meta as solar } from '../../desk/models/solar-system.meta';
import { meta as volcano } from '../../desk/models/volcano.meta';

/** The circuit of the page first, then the parade. */
const MODELS: DeskMeta[] = [circuit, seasons, heart, dna, solar, volcano];
const PARADE = MODELS.slice(1);
const NAME: Record<string, string> = { seasons: 'seasons', heart: 'heart', dna: 'DNA', 'solar-system': 'solar system', volcano: 'volcano', circuit: 'circuit' };
import { MODEL_COUNT } from './data';
export { MODEL_COUNT };

/** The parts of the story and how long each one lasts, in screens of scrolling. */
const BEATS = [
  { id: 'start', len: 1 },
  { id: 'alive', len: 3.6 },
  { id: 'ask', len: 2.2 },
  { id: 'stands-up', len: 2.4 },
  { id: 'on-your-desk', len: 3.4 },
] as const;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const backOut = (k: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

/** What the words of the story show at a point of the scroll (changes only now and then: React state). */
type View = { beat: number; step: number; typed: number; phase: 'none' | 'typing' | 'thinking' | 'answer'; said: number; model: number; onDesk: boolean };
const SAME = (a: View, b: View) => a.beat === b.beat && a.step === b.step && a.typed === b.typed && a.phase === b.phase && a.said === b.said && a.model === b.model && a.onDesk === b.onDesk;

/** The share of a part during which its card is alone on the screen (after it, the next card comes up): what the part
 *  shows happens in this share. */
const SHOWN = 0.84;
/** where the lesson's steps change, and where the models change, in the story's progress */
const stepAt = (s: number) => Math.min(STEPS.length - 1, Math.floor(((s - 1) / SHOWN) * STEPS.length));
const modelAt = (s: number) => ((s - 4) / SHOWN) * PARADE.length;
const ANSWERED = 0.34;
/** the stands-up part: up off the page, back down, the phone moves to the desk, up on the desk */
const UP = [3.0, 3.3], DOWN = [3.44, 3.52], PAN = [3.46, 3.72], ON_DESK = [3.55, 3.72];
/** where the page's lesson stops drawing and the 3D model starts (never both at once) */
const HAND_OVER = UP[0]! - 0.04;

function viewAt(s: number, answerLen: number): View {
  const beat = clamp(Math.floor(s), 0, BEATS.length - 1), p = s - beat;
  const step = s < 1 ? 0 : s < 2 ? stepAt(s) : ASK_STEP;
  let phase: View['phase'] = 'none', typed = 0, said = 0;
  if (beat === 2) {
    if (p >= ANSWERED) { phase = 'answer'; typed = QUESTION.length; said = Math.round(answerLen * clamp((p - ANSWERED) / 0.26)); }
    else if (p >= 0.24) { phase = 'thinking'; typed = QUESTION.length; }
    else if (p >= 0.03) { phase = 'typing'; typed = Math.round(QUESTION.length * clamp((p - 0.03) / 0.2)); }
  }
  const model = s < 4 ? 0 : 1 + Math.min(PARADE.length - 1, Math.floor(modelAt(s)));
  return { beat, step, typed, phase, said, model, onDesk: s >= PAN[0]! + 0.12 };
}

/** How long the phone takes to come in over the page when the homepage opens, and when it has found the figure (ms). */
const ARRIVE_MS = 800, FOUND_MS = 850;

type Props = { scroller: RefObject<HTMLElement | null>; onScan: () => void };

export function Story({ scroller, onScan }: Props) {
  const motionOK = useMotionOK();
  const [tier, fail3d] = useHome3d();
  // on a phone (the light homepage) one model is drawn live, the circuit; the others are their stored pictures
  const light = useHomeTier() === 'light';
  // with large text the words need the whole screen: the story is read as still pictures beside its words
  const bigText = useA11y((st) => st.profile.textScale >= 1.4);
  const still = !motionOK || bigText;
  const [steps, setSteps] = useState<Step[]>(STEPS);
  const [volts, setVolts] = useState(6);
  const answer = answerFor(volts);
  const [view, setView] = useState<View>(() => viewAt(0, answer.length));
  const [alive, setAlive] = useState(false);
  const [found, setFound] = useState(false);
  const [lessonFailed, setLessonFailed] = useState(false);
  const [deskReady, setDeskReady] = useState(false);
  const [deskWanted, setDeskWanted] = useState(false);
  const wantDesk = useRef(false);

  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement | null>(null);
  const lens = useRef<HTMLDivElement | null>(null);
  const phone = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const deskHost = useRef<HTMLDivElement>(null);
  const answerEl = useRef<HTMLParagraphElement>(null);
  const heroCopy = useRef<HTMLDivElement>(null);
  const beats = useRef<(HTMLElement | null)[]>([]);
  const lesson = useRef<PageLesson | null>(null);
  const desk = useRef<DeskView | null>(null);
  const answerLen = useRef(answer.length); answerLen.current = answer.length;

  // the stored lesson's own words replace the built-in copy when the record comes
  useEffect(() => {
    let gone = false;
    ohmRecord().then((rec) => { if (!gone && rec.scene.steps.length === STEPS.length) setSteps(rec.scene.steps.map((st) => ({ title: st.title ?? '', say: st.narration ?? '' }))); }).catch(() => {});
    return () => { gone = true; };
  }, []);
  // the phone finds the figure a moment after it has come in
  useEffect(() => { if (still) return; const t = window.setTimeout(() => setFound(true), FOUND_MS); return () => clearTimeout(t); }, [still]);

  // the lesson in the phone: started right after the first paint, unless the reader wants things still
  const drawLesson = !still && tier !== 'plain' && !lessonFailed;
  useEffect(() => {
    const c = canvas.current;
    if (!drawLesson || !c) return;
    // a phone draws the page at three quarters of its size and 30 frames a second (it is seen smaller than that)
    const lite = isLight();
    const l = new PageLesson(c, {
      lesson: OHM.lesson, image: OHM.image, resolution: lite ? 0.75 : 1, maxFps: lite ? 30 : 60,
      onAlive: () => { setAlive(true); setVolts(l.volts); homeReady(); if ((scroller.current?.scrollTop ?? 0) < 40) window.setTimeout(probeFrames, 600); },
      onFail: () => setLessonFailed(true),
    });
    lesson.current = l;
    tick.current?.();
    return () => { l.dispose(); if (lesson.current === l) lesson.current = null; setAlive(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawLesson]);
  // with motion wanted, the renderer's code is fetched at once (it is the first picture)
  useEffect(() => { if (!still) void loadRenderer().catch(() => {}); }, [still]);

  // the 3D models: fetched when the reader comes near them, drawn only on a device that can, and let go (with their
  // graphics context) when the reader has gone on
  const draw3d = !still && (tier === 'full' || tier === 'light') && deskWanted;
  const liveModels = light ? MODELS.slice(0, 1) : MODELS;
  useEffect(() => {
    const host = deskHost.current;
    if (!draw3d || !host) return;
    let gone = false, v: DeskView | null = null;
    import('./desk3d').then(({ mountDesk }) => {
      if (gone) return;
      try {
        v = mountDesk(host, liveModels, {
          tier: light ? 'light' : tier, fps: light ? 30 : 60, onReady: () => setDeskReady(true), onLost: () => { setDeskReady(false); fail3d(); },
          values: { circuit: { cells: 4 } }, steps: { circuit: 4 },
        });
        desk.current = v;
        tick.current?.();
      } catch (e) { console.warn('[home] the desk models did not start; showing their pictures', e); fail3d(); }
    }).catch(() => fail3d());
    return () => { gone = true; v?.dispose(); if (desk.current === v) desk.current = null; setDeskReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw3d, tier, light]);

  // the 3D code is fetched and run in a quiet moment a little after the page is alive (not in the middle of a scroll);
  // it draws nothing until the circuit stands up
  useEffect(() => {
    if (still || !alive || (tier !== 'full' && tier !== 'light')) return;
    let idleId = 0;
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const t = window.setTimeout(() => {
      // (and the 3D window is made then too: building the model is one short piece of work that should not fall in
      // the middle of a scroll)
      const go = () => { void import('./desk3d').then((m) => { m.prefetchDesk(liveModels.map((x) => x.id)); if ((scroller.current?.scrollTop ?? 0) < innerHeight * 2) { wantDesk.current = true; setDeskWanted(true); } }).catch(() => {}); };
      if (ric) idleId = ric(go, { timeout: 4000 }); else go();
    }, 2500);
    return () => { clearTimeout(t); if (idleId) (window as unknown as { cancelIdleCallback?: (n: number) => void }).cancelIdleCallback?.(idleId); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, alive, tier]);

  // ---- the scroll (and, on the first screen, the clock) drives the stage
  const tick = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    // (the scroller's own ref is set after this part's layout effects have run: find it from here)
    const st = stage.current, rt = root.current, sc = scroller.current ?? rt?.closest<HTMLElement>('.hm') ?? null;
    if (still || !sc || !st || !rt) { tick.current = null; return; }
    let cardEls: (HTMLElement | null)[] = [], cardHs: number[] = [];
    let starts: number[] = [], end = 1, W = 1, H = 1, wide = false, heroBottom = 260, topBar = 64, cardMax = 300;
    let size: PhoneSize = phoneSize(500), heroSize: PhoneSize = size, answerH = 140;
    let sNow = -1, sWant = 0, frame = 0, last = 0, spin = 0, onScreen = true;
    const t0 = performance.now();
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const measure = () => {
      const top = sc.getBoundingClientRect().top - sc.scrollTop;
      W = st.clientWidth; H = st.clientHeight; wide = W >= 900;
      const bar = sc.querySelector<HTMLElement>('.hm-top'); topBar = bar ? bar.offsetHeight : 64;
      // on a phone each part's card rests at the bottom of the screen: the stage uses the room above the cards
      const cards = beats.current.map((b) => b?.querySelector<HTMLElement>('.st-card') ?? null);
      const cardH = cards.map((c) => { if (!c) return 0; const h = c.offsetHeight; c.style.setProperty('--card-h', `${h}px`); return h; });
      cardEls = cards; cardHs = cardH;
      cardMax = Math.max(cardH[1] ?? 0, cardH[2] ?? 0, cardH[3] ?? 0, cardH[4] ?? 0);
      const tops = beats.current.map((b) => (b ? b.getBoundingClientRect().top - top : 0));
      const lastBeat = beats.current[beats.current.length - 1];
      // a part begins when its card comes to rest (the middle of the screen on a computer, its place at the bottom on a phone)
      // (a card is the first thing in its part, under the part's top padding; its own offsetTop moves while it is stuck)
      const pads = beats.current.map((b) => (b ? parseFloat(getComputedStyle(b).paddingTop) || 0 : 0));
      starts = tops.map((t, i) => (i === 0 ? 0 : t + pads[i]! - (wide ? H * 0.5 : H - cardH[i]! - 10)));
      end = lastBeat ? lastBeat.getBoundingClientRect().top - top + lastBeat.offsetHeight - H : starts[starts.length - 1]! + H;
      const hc = heroCopy.current;
      heroBottom = hc ? hc.offsetTop + hc.offsetHeight : 260;
      // the phone: as tall as the room for it allows (the room beside the words on a computer, above the cards on a phone)
      const readH = wide ? Math.min(H - topBar - 70, 700) : Math.min(H - topBar - cardMax - 34, W * 1.9);
      size = phoneSize(Math.max(300, readH));
      // (on the first screen the stage starts under the header: its lower part is still below the screen)
      const heroH = wide ? Math.min(readH, H - 2 * topBar - 40) : Math.min(H - topBar - heroBottom - 22, W * 1.75);
      heroSize = phoneSize(Math.max(280, heroH));
      const ph = phone.current;
      if (ph) { ph.style.width = `${size.w}px`; ph.style.height = `${size.h}px`; ph.style.setProperty('--bx', `${size.bx}px`); ph.style.setProperty('--by', `${size.by}px`); ph.style.setProperty('--sw', `${size.sw}px`); ph.style.setProperty('--sh', `${size.sh}px`); }
      if (deskHost.current) Object.assign(deskHost.current.style, { width: `${size.sw}px`, height: `${size.sh}px` });
      answerH = answerEl.current?.offsetHeight ?? 140;
    };
    const progress = () => {
      const y = sc.scrollTop;
      for (let i = starts.length - 1; i >= 0; i--) {
        if (y >= starts[i]!) {
          const next = i + 1 < starts.length ? starts[i + 1]! : end;
          return i + clamp((y - starts[i]!) / Math.max(1, next - starts[i]!), 0, i + 1 < starts.length ? 0.9999 : 1);
        }
      }
      return 0;
    };
    // where the phone is held: beside the words on a computer, above the cards on a phone, under the headline at first
    const sideX = () => { const margin = Math.max(24, (W - 1280) / 2); const col = Math.min(460, W * 0.4); return margin + col + 40; };
    const readPose = (): Pose => wide
      ? { cx: sideX() + (W - sideX() - Math.max(24, (W - 1280) / 2)) / 2, cy: topBar + (H - topBar) / 2 + 6, s: 1, a: 2.2 }
      : { cx: W / 2, cy: topBar + (H - topBar - cardMax - 14) / 2 + 2, s: 1, a: 1.6 };
    // on a phone's first screen the whole width of the page shows, and the phone is held over its figure
    const heroK = () => (W - 18) / OHM.w;
    const heroPose = (): Pose => {
      if (wide) return { cx: readPose().cx + 60, cy: (H - topBar) / 2 + 4, s: heroSize.h / size.h, a: 3 };
      const fx = 9 + ((OHM.figure[0] + OHM.figure[2]) / 2) * heroK();
      return { cx: Math.min(W - heroSize.w / 2 - 4, Math.max(heroSize.w / 2 + 4, fx)), cy: heroBottom + 8 + heroSize.h / 2, s: heroSize.h / size.h, a: 2.4 };
    };

    const apply = (s: number, dt: number, now: number) => {
      // (everything that is read from the page is read first; then only transforms, opacities and variables are written)
      // on a phone a card that has done its part fades as it goes up over the picture
      if (!wide) {
        const top0 = sc.getBoundingClientRect().top;
        const tops = cardEls.map((c, i) => (i > 0 && c ? c.getBoundingClientRect().top : 0));
        for (let i = 1; i < cardEls.length; i++) {
          const c = cardEls[i]; if (!c) continue;
          const rest = top0 + H - cardHs[i]! - 10, t = tops[i]!;
          const o = t < rest - 1 ? clamp(1 - (rest - t) / (cardHs[i]! * 0.6)).toFixed(2) : '';
          if (c.style.opacity !== o) c.style.opacity = o;
        }
      }
      const hero = 1 - smooth(0.2, 0.95, s);
      const pose = mixPose(readPose(), heroPose(), hero);
      // the phone comes in by itself when the page opens: from below, turned, then it settles over the figure
      const arrive = clamp((now - t0 - 120) / ARRIVE_MS);
      const ea = arrive >= 1 ? 1 : backOut(arrive) * 0.94 + arrive * 0.06;
      if (ea < 1) { pose.cy += (1 - ea) * (H * 0.85); pose.cx += (1 - ea) * W * 0.18; pose.a += (1 - ea) * 14; }
      const scr = screenRect(pose, size);

      // the camera on the desk: the whole page with the phone over its figure at first; then the step's figure (the
      // circuit; the table for the last step; the circuit and its notes while the question is asked) fills the screen;
      // then the bare desk beside the book
      const toTable = smooth(1 + (SHOWN * 3.55) / STEPS.length, 1 + (SHOWN * 4.1) / STEPS.length, s) * (1 - smooth(1.97, 2.12, s));
      const toAsk = smooth(1.97, 2.12, s) * (1 - smooth(2.9, 3.05, s));
      const f = OHM.figure.map((v, i) => lerp(lerp(v, OHM.table[i]!, toTable), OHM.ask[i]!, toAsk)) as unknown as Box;
      // while the question and its answer are on the screen, the picture keeps to the room between them
      const qTop = 64 * toAsk, aBottom = (answerH + 18) * toAsk;
      const place = { cx: scr.cx, cy: scr.cy + (qTop - aBottom) / 2, w: scr.w, h: Math.max(80, scr.h - qTop - aBottom) };
      const reading = fitCam(f, place, wide ? 0.82 : 0.9, wide ? 1.3 : 1.15);
      const pan = smooth(PAN[0]!, PAN[1]!, s);
      const deskCam = fitCam(DESK_SPOT, scr, 0.95, 1.3);
      // first screen: the page large round the phone (on a computer, all of it), the figure in the middle of the screen
      const heroCam: Cam = (() => {
        const fc = fitCam(OHM.figure, scr, 0.62, 2);
        if (!wide) { const k = heroK(); return { k, x: 9, y: scr.cy - ((OHM.figure[1] + OHM.figure[3]) / 2) * k }; }
        const k = Math.min(fc.k, (H - 2 * topBar - 40) / OHM.h * 1.04);
        return { k, x: scr.cx - ((OHM.figure[0] + OHM.figure[2]) / 2) * k, y: scr.cy - ((OHM.figure[1] + OHM.figure[3]) / 2) * k };
      })();
      const cam = mixCam(mixCam(reading, deskCam, pan), heroCam, hero);
      if (world.current) world.current.style.transform = camCss(cam);
      if (phone.current) phone.current.style.transform = phoneCss(pose, size);
      if (lens.current) lens.current.style.transform = lensCss(pose, size, cam);
      st.dataset.at = s.toFixed(3); // where the story is (for checks and recordings)
      st.style.setProperty('--hero', hero.toFixed(3));

      // the models: up off the page, back into it, then up on the desk; then the others take their turn
      let index = 0, grow = 0, up = 0;
      if (s < 4) {
        if (s < PAN[0]! + 0.075) { grow = smooth(UP[0]!, UP[1]!, s) * (1 - smooth(DOWN[0]!, DOWN[1]!, s)); up = smooth(UP[0]! + 0.05, UP[1]! + 0.1, s) * (1 - smooth(DOWN[0]! - 0.04, DOWN[1]!, s)); }
        else { grow = backOut(smooth(ON_DESK[0]!, ON_DESK[1]!, s)) * (1 - smooth(3.9, 3.99, s)); up = 1; }
      } else {
        const k5 = modelAt(s), n = Math.min(PARADE.length - 1, Math.floor(k5)), local = k5 - n;
        index = 1 + n; up = 1;
        grow = backOut(smooth(0, 0.16, local)) * (n === PARADE.length - 1 ? 1 : 1 - smooth(0.9, 0.985, local));
      }
      spin += dt * 0.16;
      // (a phone draws only the circuit live: past it, the 3D window rests)
      // one canvas draws at a time: the page's lesson rests (its last picture stays) while the model stands up
      const awake = onScreen && s > HAND_OVER && (light ? s < 4.0 : s < 5.05);
      desk.current?.set({ index: light ? 0 : index, grow: light && index > 0 ? 0 : grow, lift: up, yaw: (s - 3) * 1.2 + spin, awake });
      // the 3D window sits on the screen; it stays with the paper (the circuit) or with the desk (the models) as they move
      const anchor = s < PAN[0]! + 0.075 ? [(OHM.figure[0] + OHM.figure[2]) / 2, (OHM.figure[1] + OHM.figure[3]) / 2] : [(DESK_SPOT[0] + DESK_SPOT[2]) / 2, (DESK_SPOT[1] + DESK_SPOT[3]) / 2 - 60];
      const ax = anchor[0]! * cam.k + cam.x - scr.cx, ay = anchor[1]! * cam.k + cam.y - scr.cy;
      if (deskHost.current) deskHost.current.style.transform = `translate3d(${(ax / pose.s).toFixed(1)}px, ${(ay / pose.s).toFixed(1)}px, 0)`;
      st.style.setProperty('--grow', clamp(grow).toFixed(3));
      st.style.setProperty('--d3', smooth(2.9, 3.0, s).toFixed(3));

      // the lesson: the step, the question, and whether it needs to draw at all (not once the phone has left the page)
      const v = viewAt(s, answerLen.current);
      lesson.current?.set({ step: v.step, asked: s >= 2 + ANSWERED && s < 3.7, running: onScreen && s < HAND_OVER });
      setView((old) => (SAME(old, v) ? old : v));
      // the 3D window is made a little before the circuit stands up, and let go once the reader has gone well past it
      // (on a phone, once the circuit has had its turn), or back up to the first steps
      // (it is made in a quiet moment while the steps are read: building the model takes a moment)
      const near3d = onScreen && s > 1.4 && s < (light ? 4.15 : 5.1);
      const far3d = !onScreen || s > (light ? 4.4 : 5.2);
      if (near3d && !wantDesk.current) {
        wantDesk.current = true;
        const go = () => { if (wantDesk.current) setDeskWanted(true); };
        if (s > 2.2 || !ric) go(); else ric(go, { timeout: 2500 });
      } else if (far3d && wantDesk.current) { wantDesk.current = false; setDeskWanted(false); }
      return arrive < 1 || (awake && !!desk.current);
    };

    const loop = (ms: number) => {
      frame = 0;
      const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0;
      last = ms;
      sWant = progress();
      // the stage is on the screen until the story has scrolled a whole screen past its end; off it, nothing is drawn
      const was = onScreen;
      onScreen = sc.scrollTop < end + H;
      if (was !== onScreen) st.toggleAttribute('data-off', !onScreen);
      // a big jump (a link, the End key) is not played through: the stage goes straight there; otherwise it follows
      // the finger a little behind, so a flick does not jerk it
      if (sNow < 0 || Math.abs(sWant - sNow) > 1.2) sNow = sWant;
      else sNow += (sWant - sNow) * (1 - Math.exp(-dt * 5));
      if (Math.abs(sWant - sNow) < 0.0005) sNow = sWant;
      const busy = onScreen || was ? apply(sNow, dt, ms) : false;
      // keep going while the phone comes in, while the stage is catching up, or while a model turns by itself
      if (busy || (onScreen && sNow !== sWant)) frame = requestAnimationFrame(loop); else last = 0;
    };
    const kick = () => { if (!frame) frame = requestAnimationFrame(loop); };
    tick.current = kick;
    const ro = new ResizeObserver(() => { measure(); kick(); });
    ro.observe(st); ro.observe(rt);
    for (const b of beats.current) { const c = b?.querySelector('.st-card'); if (c) ro.observe(c); }
    if (answerEl.current) ro.observe(answerEl.current);
    measure();
    // placed before the first paint, so the page never shows anywhere else first
    sNow = progress(); onScreen = sc.scrollTop < end + H; apply(sNow, 0, performance.now());
    sc.addEventListener('scroll', kick, { passive: true });
    kick();
    return () => { sc.removeEventListener('scroll', kick); ro.disconnect(); if (frame) cancelAnimationFrame(frame); tick.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, scroller, light]);

  const cur = steps[view.step] ?? STEPS[view.step]!;
  const model = MODELS[view.model]!;
  const plainModels = tier === 'plain' || !deskReady;
  /** a model shown as its stored picture: all of them while the 3D cannot be drawn, and on a phone all but the circuit */
  const poster = (i: number) => plainModels || (light && i > 0);
  const chip = view.beat >= 3 ? (view.onDesk ? model.title : 'Off the page') : view.beat === 2 ? 'You asked' : found ? (view.beat === 0 ? '' : `Step ${view.step + 1} of ${steps.length}`) : 'Looking for a page';
  const caption = view.beat <= 1 && found ? cur.say : '';

  return (
    <div ref={root} className={`st ${still ? 'is-still' : ''} beat-${view.beat}`} style={{ '--beats': BEATS.reduce((a, b) => a + b.len, 0) } as CSSProperties}>
      {!still && (
        <div ref={stage} className={`st-stage ${alive ? 'is-alive' : ''} ${found ? 'is-found' : ''} ${view.onDesk ? 'is-desk' : ''}`} aria-hidden="true">
          <DeskWorld page={OHM} worldRef={(el) => { world.current = el; }} className="lw-still lw-ohm">
            <span className="postit lw-tag">{OHM.tag}</span>
          </DeskWorld>
          <Phone phoneRef={(el) => { phone.current = el; }}>
            <div className="ph-undrift">
              <DeskWorld page={OHM} worldRef={(el) => { lens.current = el; }} className="lw-live lw-ohm">
                <canvas ref={canvas} className="lw-canvas" width={OHM.w} height={OHM.h} />
                <FoundMarks box={OHM.figure} />
              </DeskWorld>
            </div>
            <div ref={deskHost} className={`st-desk3d ${deskReady ? 'is-3d' : ''}`}>
              {MODELS.map((m, i) => poster(i) && (
                <img key={m.id} className={`st-poster ${i === view.model ? 'is-on' : ''}`} src={deskPoster(m.id)} alt="" loading="lazy" decoding="async" width={960} height={720} />
              ))}
            </div>
            <span className="ph-glass" />
            {chip && <span key={chip} className="ph-chip"><span className="live-dot" /> {chip}</span>}
            {caption && <p className="ph-caption"><span className="ph-caption-who"><Icon name="sound" size={16} /> Tutor</span> <span key={caption} className="ph-caption-line">{caption}</span></p>}
            <div className={`ph-talk phase-${view.phase}`}>
              <p className="st-bubble you">{QUESTION.slice(0, view.typed)}{view.phase === 'typing' && <span className="caret" />}</p>
              <p ref={answerEl} className="st-bubble tutor"><span className="st-bubble-room">{answer}</span><span className="st-bubble-ink">{view.phase === 'thinking' ? <span className="st-dots"><i /><i /><i /></span> : answer.slice(0, view.said)}</span></p>
            </div>
          </Phone>
          <span className="st-cue"><Icon name="down" size={22} /> Scroll</span>
        </div>
      )}

      <div className="st-beats">
        <section id="start" ref={(el) => { beats.current[0] = el; }} className="st-beat st-hero" style={{ '--len': BEATS[0].len } as CSSProperties} aria-labelledby="st-title">
          <div ref={heroCopy} className="st-hero-copy">
            <span className="postit st-kicker"><Icon name="camera" size={18} /> AR on your own book</span>
            <h1 id="st-title">Point your phone at your book. It comes <span className="st-alive">alive<MarkerUnderline /></span>.</h1>
            <p className="st-lede">The picture on the paper starts to move. A tutor explains it out loud and answers your questions.</p>
            <div className="st-hero-actions">
              <button type="button" className="primary" onClick={onScan}><Icon name="camera" size={24} /> Scan a page</button>
              <Link to="/books" className="secondary"><Icon name="library" size={20} /> Browse the books</Link>
            </div>
          </div>
          {still && <StillLens page={OHM} alt={`A phone held over page 175 of a class 10 Science book. On the phone's screen the page's circuit is found and marked. ${OHM.about}`} />}
        </section>

        <section id="alive" ref={(el) => { beats.current[1] = el; }} className="st-beat" style={{ '--len': BEATS[1].len } as CSSProperties} aria-labelledby="st-alive-title">
          <div className="st-card">
            <h2 id="st-alive-title">It moves on the paper<span className="marker-dot">.</span></h2>
            <p>The book stays as it is. Only your phone shows it moving, right on the printed picture. The tutor explains one step at a time.</p>
            <ol className="st-steps">
              {steps.map((st, i) => (
                <li key={i} className={i === view.step && view.beat === 1 ? 'is-on' : ''}>
                  <b><span className="st-stepno">Step {i + 1} of {steps.length}:</span> {st.title}</b>
                  <span className="st-say"><Icon name="sound" size={18} /> {st.say}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="ask" ref={(el) => { beats.current[2] = el; }} className="st-beat" style={{ '--len': BEATS[2].len } as CSSProperties} aria-labelledby="st-ask-title">
          <div className="st-card">
            <h2 id="st-ask-title">Ask it anything<span className="marker-dot">.</span></h2>
            <p>Stop the tutor and ask your own question. It answers from your page, and changes the picture to show you.</p>
            <div className="st-qa">
              <p><b>A student asks:</b> {QUESTION}</p>
              <p><b>The tutor adds a cell and says:</b> {answer}</p>
            </div>
            <p className="fineprint muted">In the app you ask out loud, and the tutor answers in a voice.</p>
          </div>
        </section>

        <section id="stands-up" ref={(el) => { beats.current[3] = el; }} className="st-beat" style={{ '--len': BEATS[3].len } as CSSProperties} aria-labelledby="st-up-title">
          <div className="st-card">
            <h2 id="st-up-title">Then it stands up<span className="marker-dot">.</span></h2>
            <p>The same circuit, in 3D, rises off the page. Point your phone at the desk beside your book, and it stands there. Walk round it.</p>
          </div>
          {still && <Still kind="model" model={circuit} />}
        </section>

        <section id="on-your-desk" ref={(el) => { beats.current[4] = el; }} className="st-beat" style={{ '--len': BEATS[4].len } as CSSProperties} aria-labelledby="st-desk-title">
          <div className="st-card">
            <h2 id="st-desk-title">{MODEL_COUNT} ideas you can put on your desk<span className="marker-dot">.</span></h2>
            <p>Each one moves and has a short lesson. The tutor can turn it and point at its parts while it explains.</p>
            <ul className="st-models">
              {PARADE.map((m, i) => (
                <li key={m.id} className={view.beat === 4 && view.model === i + 1 ? 'is-on' : ''}>
                  <b>{m.title}</b> <span>{m.blurb}</span>
                </li>
              ))}
            </ul>
            <p className="st-ar"><Icon name="camera" size={20} /> Point your phone at a desk or the floor and tap. The model stands there, and you can walk round it.</p>
            <a className="primary st-try" href={deskUrl(view.model > 0 ? model : solar)}><Icon name="shapes" size={22} /> Put the {NAME[view.model > 0 ? model.id : 'solar-system']} on my desk</a>
          </div>
          {still && <Still kind="parade" />}
        </section>
      </div>
    </div>
  );
}

/** The story as still pictures: what the stage shows at each part, for a reader who wants nothing to move. */
function Still({ kind, model }: { kind: 'model' | 'parade'; model?: DeskMeta }) {
  if (kind === 'model' && model) {
    return <figure className="st-still"><img src={deskPoster(model.id)} width={960} height={720} alt={`The 3D model: ${model.title}. ${model.blurb}`} loading="lazy" decoding="async" /></figure>;
  }
  return (
    <ul className="st-still st-still-grid">
      {PARADE.map((m) => (
        <li key={m.id}><a href={deskUrl(m)}><img src={deskPoster(m.id)} width={960} height={720} alt="" loading="lazy" decoding="async" /><span>{m.title}</span></a></li>
      ))}
    </ul>
  );
}

export default Story;
