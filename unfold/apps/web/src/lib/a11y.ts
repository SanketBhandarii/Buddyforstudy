// The reader's accessibility settings on this device. One store for the whole app:
//   - React code reads them with useA11y(); other code (the scene renderer, the tutor) with getA11y() / onA11yChange().
//   - Every change is written to <html> as data attributes and CSS variables, so styles react to them with
//     selectors such as :root[data-contrast="high"] or :root[data-motion="reduced"], and never read the store.
// Only what the reader changed is kept (localStorage). Everything else follows the system: a device set to reduce
// motion or to raise contrast gets calm mode or high contrast here without asking.
// Settings change how things are drawn and spoken on this device; a lesson itself is made once and shared, so nothing
// from this profile may be baked into a lesson.
import { create } from 'zustand';
import { DEFAULT_A11Y, daltonizeValues, CVD_TYPES, type A11yProfile } from '@living-book/scene';
import '../a11y.css';

/** The shared profile, plus what this device keeps beside it (see the note in the accessibility report: these fields
 *  belong in A11yProfile once the shared type is opened for additions). */
export type ReaderA11y = A11yProfile & {
  interfaceSounds: boolean;          // soft sound effects inside interactive lessons (off by default)
  typeToAsk: boolean;                // questions to the tutor are typed, and the microphone stays off until asked for
  tutorVoice: 'natural' | 'live';    // direct human-explained tutor (default, zero mic echo) or Gemini Live interactive AI
  indianVoice: 'indian_calm' | 'indian_male' | 'warm_male' | 'warm_female'; // calm Indian default or Studio AI
};
const KEY = 'lt.a11y';
const EXTRA: Pick<ReaderA11y, 'interfaceSounds' | 'typeToAsk' | 'tutorVoice' | 'indianVoice'> = { interfaceSounds: false, typeToAsk: false, tutorVoice: 'natural', indianVoice: 'indian_calm' };
const FIELDS = [...Object.keys(DEFAULT_A11Y), ...Object.keys(EXTRA)] as (keyof ReaderA11y)[];

const media = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
/** What a first visit gets: the defaults, with calm mode and high contrast when the system asks for them. */
export function systemA11y(): ReaderA11y {
  return {
    ...DEFAULT_A11Y, ...EXTRA,
    motion: media('(prefers-reduced-motion: reduce)') ? 'reduced' : 'default',
    contrast: media('(prefers-contrast: more)') || media('(forced-colors: active)') ? 'high' : 'default',
  };
}

function loadChoices(): Partial<ReaderA11y> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const base = systemA11y() as Record<string, unknown>;
    for (const k of FIELDS) if (k in raw && typeof raw[k] === typeof base[k]) out[k] = raw[k];
    return out as Partial<ReaderA11y>;
  } catch { return {}; }
}

/** Large type grows a little less than body text, so a heading still fits a phone at the largest setting. */
const displayScale = (s: number) => 1 + (s - 1) * 0.5;
// the clear faces are wider than the handwritten ones: a touch smaller, they take the same room and look the same size
const FONT_FIT: Record<A11yProfile['font'], number> = { default: 1, dyslexia: 0.9, legible: 0.94 };

/** Write the profile where CSS can see it. */
export function applyA11y(p: A11yProfile) {
  const root = document.documentElement;
  root.dataset.cvd = p.colourVision;
  root.dataset.patterns = p.patterns ? 'on' : 'off';
  root.dataset.contrast = p.contrast;
  root.dataset.font = p.font;
  root.dataset.spacing = p.spacing;
  root.dataset.motion = p.motion;
  root.dataset.ruler = p.readingRuler ? 'on' : 'off';
  root.dataset.captions = p.captions ? 'on' : 'off';
  root.dataset.words = p.wordHighlight ? 'on' : 'off';
  root.style.setProperty('--text-scale', String(p.textScale));
  // how text is really sized: see scaleText() below
  const fit = FONT_FIT[p.font] ?? 1;
  root.style.setProperty('--text-size', String(Math.round(p.textScale * fit * 1000) / 1000));
  root.style.setProperty('--text-size-display', String(Math.round(displayScale(p.textScale) * fit * 1000) / 1000));
  root.style.setProperty('--line-scale', p.spacing === 'wide' ? '1.18' : '1');
  if (p.font !== 'default') loadFont(p.font);
  if (p.textScale !== 1 || p.spacing !== 'default' || p.font !== 'default') scaleText();
  setRuler(p.readingRuler);
  // the phone's browser bar takes the colour of the paper (white in high contrast)
  for (const m of Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))) m.content = p.contrast === 'high' ? '#ffffff' : '#fdfbf7';
}

type A11yState = { profile: ReaderA11y; set: (patch: Partial<ReaderA11y>) => void; reset: () => void };
let choices: Partial<ReaderA11y> = typeof localStorage !== 'undefined' ? loadChoices() : {};
const current = (): ReaderA11y => ({ ...systemA11y(), ...choices });

export const useA11y = create<A11yState>((set) => {
  const commit = () => {
    try { if (Object.keys(choices).length) localStorage.setItem(KEY, JSON.stringify(choices)); else localStorage.removeItem(KEY); } catch { /* private mode: the setting lasts for this visit */ }
    const profile = current();
    applyA11y(profile);
    set({ profile });
  };
  return {
    profile: current(),
    set: (patch) => { choices = { ...choices, ...patch }; commit(); },
    /** Back to what a first visit gets. */
    reset: () => { choices = {}; commit(); },
  };
});

export const getA11y = (): ReaderA11y => useA11y.getState().profile;
export const onA11yChange = (fn: (p: ReaderA11y) => void) => useA11y.subscribe((s) => fn(s.profile));

// ---- presets: one tap for a kind of reader. Each knows how to turn itself on and off without undoing another one.

export type PresetKey = 'colour' | 'dyslexia' | 'lowVision' | 'hearing' | 'calm';
type Preset = { label: string; line: string; icon: string; isOn: (p: ReaderA11y) => boolean; on: (p: ReaderA11y) => Partial<ReaderA11y>; off: (p: ReaderA11y) => Partial<ReaderA11y> };
export const PRESETS: Record<PresetKey, Preset> = {
  colour: {
    label: 'Colour blind', line: 'Colours you can tell apart, with patterns and labels', icon: 'eye',
    isOn: (p) => p.colourVision !== 'default',
    on: (p) => ({ colourVision: p.colourVision === 'default' ? 'deuteranopia' : p.colourVision, patterns: true }),
    off: () => ({ colourVision: 'default', patterns: false }),
  },
  dyslexia: {
    label: 'Dyslexia', line: 'A clear font, wider spacing, a reading ruler, words lit as they are spoken', icon: 'text',
    isOn: (p) => p.font === 'dyslexia' && p.spacing === 'wide',
    on: () => ({ font: 'dyslexia', spacing: 'wide', readingRuler: true, wordHighlight: true, captions: true }),
    off: (p) => ({ font: 'default', spacing: 'default', readingRuler: false, wordHighlight: PRESETS.hearing.isOn(p) }),
  },
  lowVision: {
    label: 'Low vision', line: 'Large text, strong contrast, thick lines; the tutor describes each picture', icon: 'zoomIn',
    isOn: (p) => p.contrast === 'high' && p.textScale >= 1.3,
    on: (p) => ({ contrast: 'high', textScale: Math.max(p.textScale, 1.5), describeVisuals: true, ...(p.font === 'default' ? { font: 'legible' as const } : {}) }),
    off: (p) => ({ contrast: 'default', textScale: 1, describeVisuals: false, ...(p.font === 'legible' ? { font: 'default' as const } : {}) }),
  },
  hearing: {
    label: 'Hard of hearing', line: 'Captions for everything that is said; type your questions', icon: 'captions',
    isOn: (p) => p.captions && p.typeToAsk,
    on: () => ({ captions: true, wordHighlight: true, typeToAsk: true }),
    off: (p) => ({ typeToAsk: false, wordHighlight: PRESETS.dyslexia.isOn(p) }),
  },
  calm: {
    label: 'Calm', line: 'Still pictures that change only when you move on; a slower tutor', icon: 'motion',
    isOn: (p) => p.motion === 'reduced',
    on: () => ({ motion: 'reduced', tutorPace: 'slow' }),
    off: () => ({ motion: 'default', tutorPace: 'default' }),
  },
};
export const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];
export function togglePreset(key: PresetKey) {
  const p = getA11y(), preset = PRESETS[key];
  useA11y.getState().set(preset.isOn(p) ? preset.off(p) : preset.on(p));
}

// ---- things on the page that belong to no screen: fonts, text size, the reading ruler, announcements, the skip link

const FONT_LINKS: Record<string, string> = {
  dyslexia: 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap',
  legible: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&display=swap',
};
/** The clear fonts (both under the Open Font Licence) come from the same font service as the handwritten ones, and
 *  only when a reader chooses them: nobody else downloads them. */
export function loadFont(font: 'dyslexia' | 'legible') {
  if (typeof document === 'undefined' || document.querySelector(`link[data-lt-font="${font}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = FONT_LINKS[font]!; link.dataset.ltFont = font;
  document.head.appendChild(link);
}

// Text size, app-wide, decided once. Every stylesheet of the app gives font sizes in pixels. The first time a reader
// asks for larger text, wider lines or a clear font, each of those sizes is rewritten in place as
//   calc(<size> * var(--text-size))        (--text-size-display for sizes from 26px, which grow half as much)
// and each plain line-height as calc(<number> * var(--line-scale)). From then on the variables do the work. Only text
// grows: boxes keep their width and get taller, the way large text behaves on a phone. Rules for new CSS: give font
// sizes in px (or clamp()/vw for headings), never a fixed height on a box that holds text, and let text wrap.
// A reader who never changes these settings gets the stylesheets exactly as they were written.
const scaled = new WeakSet<CSSStyleSheet>();
let watching = false;
function scaleText() {
  if (typeof document === 'undefined') return;
  for (const sheet of Array.from(document.styleSheets)) {
    if (scaled.has(sheet)) continue;
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; } // a sheet from another site (the font service): none of our text sizes are in it
    scaled.add(sheet);
    scaleRules(rules);
  }
  if (!watching) {
    watching = true;
    // styles that arrive later (a part of the app loaded on demand) are rewritten when they load
    new MutationObserver((list) => {
      for (const m of list) for (const n of Array.from(m.addedNodes)) {
        if (n instanceof HTMLLinkElement && n.rel === 'stylesheet') n.addEventListener('load', scaleText, { once: true });
        else if (n instanceof HTMLStyleElement) scaleText();
      }
    }).observe(document.head, { childList: true });
  }
}
function scaleRules(rules: CSSRuleList) {
  for (const rule of Array.from(rules)) {
    const style = (rule as CSSStyleRule).style as CSSStyleDeclaration | undefined;
    if (style && rule.constructor.name !== 'CSSFontFaceRule' && rule.constructor.name !== 'CSSKeyframeRule') scaleDeclarations(style);
    const inner = (rule as CSSGroupingRule).cssRules as CSSRuleList | undefined;
    if (inner?.length && rule.constructor.name !== 'CSSKeyframesRule') scaleRules(inner);
  }
}
function scaleDeclarations(style: CSSStyleDeclaration) {
  let size = style.getPropertyValue('font-size').trim(), line = style.getPropertyValue('line-height').trim();
  if (!size && !line) {
    // "font: 400 18px/1.45 var(--font-body)": with a variable in it the browser keeps the shorthand whole
    const m = /(?:^|\s)(\d*\.?\d+)px(?:\s*\/\s*(\d*\.?\d+))?(?=\s|$)/.exec(style.getPropertyValue('font'));
    if (m) { size = `${m[1]}px`; line = m[2] ?? ''; }
  }
  const px = /^(\d*\.?\d+)px$/.exec(size);
  if (px && Number(px[1]) > 0) style.setProperty('font-size', `calc(${size} * var(${Number(px[1]) >= 26 ? '--text-size-display' : '--text-size'}, 1))`, style.getPropertyPriority('font-size'));
  else if (/^(clamp|min|max)\(/.test(size) && !size.includes('--text-size')) style.setProperty('font-size', `calc(${size} * var(--text-size-display, 1))`, style.getPropertyPriority('font-size'));
  if (/^\d*\.?\d+$/.test(line) && Number(line) > 0) style.setProperty('line-height', `calc(${line} * var(--line-scale, 1))`, style.getPropertyPriority('line-height'));
}

// The reading ruler: a clear band that follows the pointer, the finger or the keyboard focus, with the rest of the
// screen a little darker, so the eye keeps its line.
let ruler: HTMLDivElement | null = null;
const moveRuler = (y: number, h?: number) => { if (!ruler) return; ruler.style.setProperty('--ruler-y', `${Math.round(y)}px`); if (h) ruler.style.setProperty('--ruler-h', `${Math.round(h * 1.3)}px`); else ruler.style.removeProperty('--ruler-h'); };
const onPointer = (e: PointerEvent) => moveRuler(e.clientY);
const onFocus = (e: FocusEvent) => { const r = (e.target as Element | null)?.getBoundingClientRect?.(); if (r && r.height > 0 && r.height < innerHeight * 0.5) moveRuler(r.top + r.height / 2); };
const onSpoken = (e: Event) => { const d = (e as CustomEvent<{ y: number; h?: number }>).detail; if (typeof d?.y === 'number') moveRuler(d.y, d.h); };
function setRuler(on: boolean) {
  if (typeof document === 'undefined' || on === !!ruler) return;
  if (on) {
    ruler = document.createElement('div');
    ruler.className = 'lt-ruler'; ruler.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ruler);
    moveRuler(innerHeight * 0.4);
    addEventListener('pointermove', onPointer, { passive: true }); addEventListener('pointerdown', onPointer, { passive: true });
    addEventListener('focusin', onFocus); addEventListener('lt:spoken', onSpoken);
  } else {
    ruler?.remove(); ruler = null;
    removeEventListener('pointermove', onPointer); removeEventListener('pointerdown', onPointer);
    removeEventListener('focusin', onFocus); removeEventListener('lt:spoken', onSpoken);
  }
}

/** Say something to a screen reader without moving its focus. `now` interrupts (use it for errors only). */
export function announce(text: string, now = false) {
  if (typeof document === 'undefined') return;
  const id = now ? 'lt-say-now' : 'lt-say';
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id; el.className = 'sr-only';
    el.setAttribute('aria-live', now ? 'assertive' : 'polite'); el.setAttribute('aria-atomic', 'true');
    document.body.appendChild(el);
  }
  const node = el;
  node.textContent = '';
  // the same words twice are spoken twice only if the region was emptied in between
  window.setTimeout(() => { node.textContent = text; }, 60);
}

const mainOf = () => document.querySelector<HTMLElement>('main, [role="main"]');
/** One skip link for the screens that have none of their own, and a page title that says where the reader is. */
function installPageHelp() {
  const skip = document.createElement('a');
  skip.className = 'lt-skip'; skip.textContent = 'Skip to the main part';
  // the link points at the screen's <main>, which changes with the screen: kept in step as screens are drawn
  let pending = 0;
  const sync = () => {
    pending = 0;
    const main = mainOf();
    if (!main) { skip.removeAttribute('href'); skip.hidden = true; return; }
    if (!main.id) main.id = 'lt-main';
    skip.hidden = false; skip.href = `#${main.id}`;
  };
  // (a timer, not an animation frame: a change on the page never asks the browser for frames)
  new MutationObserver(() => { if (!pending) pending = window.setTimeout(sync, 100); }).observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true });
  sync();
  skip.addEventListener('click', (e) => {
    const main = mainOf(); if (!main) return;
    e.preventDefault();
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: false });
  });
  document.body.prepend(skip);

  const base = document.title || 'Unfold';
  let last = location.pathname;
  const named = () => {
    const h = document.querySelector('main h1, [role="main"] h1, h1');
    const name = (h?.textContent || '').replace(/\s+/g, ' ').replace(/[.!]$/, '').trim();
    document.title = name && name !== base ? `${name} · ${base}` : base;
    return name;
  };
  const arrived = () => {
    if (location.pathname === last) return;
    last = location.pathname;
    // the new screen is drawn a moment after the address changes
    window.setTimeout(() => {
      const name = named();
      // a keyboard or screen-reader user whose place was on the old screen starts at the top of the new one
      if (!document.activeElement || document.activeElement === document.body || !document.contains(document.activeElement)) {
        const main = mainOf();
        if (main) { if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1'); main.focus({ preventScroll: true }); }
      }
      if (name) announce(name);
    }, 350);
  };
  addEventListener('popstate', arrived); addEventListener('lb:navigate', arrived);
  window.setTimeout(named, 1200);
}

/** Pictures of the page (the lesson's photo, and anything with the class lt-recolour) are recoloured for the reader's
 *  colour vision with an SVG filter; a11y.css applies it. The filters live once in the document. */
function installPictureFilters() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  svg.innerHTML = CVD_TYPES.map((t) => { const v = daltonizeValues(t); return v ? `<filter id="lt-recolour-${t}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${v.map((x) => Math.round(x * 1e5) / 1e5).join(' ')}"/></filter>` : ''; }).join('');
  document.body.appendChild(svg);
}

if (typeof document !== 'undefined') {
  applyA11y(getA11y());
  // the system setting changed while the app is open: what the reader has not chosen follows it
  for (const q of ['(prefers-reduced-motion: reduce)', '(prefers-contrast: more)', '(forced-colors: active)']) {
    try { matchMedia(q).addEventListener('change', () => { const profile = current(); applyA11y(profile); useA11y.setState({ profile }); }); } catch { /* an old browser: the setting is read at start only */ }
  }
  const atBody = () => { installPageHelp(); installPictureFilters(); };
  if (document.body) atBody(); else addEventListener('DOMContentLoaded', atBody, { once: true });
}
