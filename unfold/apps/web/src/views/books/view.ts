// Which library a reader sees: the 3D hall or the plain shelves. Both hold the same books and do the same things.
//
// The hall is shown unless something speaks against it:
//   - the reader chose "Simple view" (remembered on this device)
//   - the reader wants things to stay still (the app's calm setting, or the system's), and did not ask for 3D
//   - the device cannot draw it (no WebGL, or a software renderer)
//   - the hall could not start, or the device took its graphics context away twice in a row
// A graphics context that is taken away once (phones do this when the reader leaves the app and comes back) starts the
// hall again by itself, at the same bookcase.
// Slow frames never take the hall away. A device that cannot keep up goes to the light step (fewer pixels) by
// itself; if it is still slow there, the reader is told once and decides: stay, or use the simple shelves. (The hall
// used to be replaced by the plain shelves, and that was remembered: a reader saw 3D turn into 2D for no reason they
// could see, and a phone that saves battery, which draws 30 frames a second, lost the hall for good.)
// A reader can always switch by hand; "3D library" is offered whenever the device can draw it.
import { create } from 'zustand';
import { useA11y } from '../../lib/a11y';
import { detectTier, glSupport, rememberTier, type Tier } from '../../three/support';
import { peekCatalog, shelfUrl, type ShelfBook } from '../../lib/books';
import { addressOf, homeOf, planOf } from './plan';

export type ViewChoice = '3d' | 'simple' | null;
export type ViewWhy = 'choice' | 'calm' | 'no-webgl' | 'weak' | 'lost' | null;
const KEY = 'lb.books.view';

function readChoice(): ViewChoice {
  try { const v = localStorage.getItem(KEY); return v === '3d' || v === 'simple' ? v : null; } catch { return null; }
}

// The device is asked what it can do when the library is first shown, not when the app starts (asking makes a
// graphics context, which no other screen should pay for).
let detected: Tier | null = null;
const deviceTier = (): Tier => (detected ??= detectTier());

/** the note about slowness is shown once in a visit */
let toldSlow = false;
/** when the graphics context was last taken away; a second loss this soon after a restart ends the tries */
let lastLost = 0;
const RESTART_GAP_MS = 20_000;

type State = {
  choice: ViewChoice;
  /** the step this visit stepped down to, if it did */
  stepped: Tier | null;
  /** the hall stopped working in this visit */
  broken: 'lost' | null;
  /** the hall is slow even on the light step: the reader is told (once in a visit) and decides */
  slow: boolean;
  choose(c: Exclude<ViewChoice, null>): void;
  /** frames took too long: from the full step to the light one. On the light step the hall stays and the reader is told. */
  stepDown(): void;
  /** the reader read the note about slowness and stays in the hall */
  keepHall(): void;
  /** how often the hall was started again in this visit (the stage is made anew when this changes) */
  restart: number;
  /** the device took the graphics context away: the hall starts again by itself; if it is taken away again at once,
   *  the plain shelves are shown */
  lost(): void;
  /** the hall could not start at all: the plain shelves */
  failed(): void;
};
export const useViewStore = create<State>((set, get) => ({
  choice: typeof localStorage !== 'undefined' ? readChoice() : null,
  stepped: null,
  broken: null,
  slow: false,
  restart: 0,
  choose: (c) => {
    try { localStorage.setItem(KEY, c); } catch { /* private mode: it lasts for this visit */ }
    // asking for 3D after it stopped, or on a device that was found too slow, gives it another try on the light step
    const s = get(), gl = glSupport();
    if (c === '3d' && (s.broken || (s.stepped ?? deviceTier()) === 'plain') && gl.ok && !gl.software) { rememberTier('light'); set({ choice: c, broken: null, stepped: 'light', slow: false }); return; }
    set({ choice: c, slow: false });
  },
  stepDown: () => {
    const tier = get().stepped ?? deviceTier();
    if (tier === 'full') { rememberTier('light'); set({ stepped: 'light' }); }
    else if (!toldSlow) { toldSlow = true; set({ slow: true }); }
  },
  keepHall: () => set({ slow: false }),
  lost: () => {
    const again = () => {
      const now = Date.now();
      // a hall that was started again and lost its context within seconds will not stay: stop trying
      if (now - lastLost < RESTART_GAP_MS) { set({ broken: 'lost' }); return; }
      lastLost = now;
      set((s) => ({ restart: s.restart + 1 }));
    };
    // taken away while the page is hidden: start again when the reader is back, not behind their back
    if (typeof document !== 'undefined' && document.hidden) {
      const back = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', back); again(); };
      document.addEventListener('visibilitychange', back);
    } else again();
  },
  failed: () => set({ broken: 'lost' }),
}));

/** `?probe` in the first address of the visit (read once: the library rewrites its address) gives a test handles
 *  for measuring and for stepping the device down. Nobody else gets them. */
export const PROBE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('probe');
if (PROBE) (window as unknown as { __lbView?: typeof useViewStore }).__lbView = useViewStore;

export type LibraryView = { mode: '3d' | 'simple'; why: ViewWhy; tier: Tier; can3d: boolean; calm: boolean; /** the hall is slow here: say so */ slow: boolean };
export function useLibraryView(): LibraryView {
  const { choice, stepped, broken, slow } = useViewStore();
  const tier = stepped ?? deviceTier();
  const calm = useA11y((s) => s.profile.motion === 'reduced');
  const gl = glSupport();
  let mode: LibraryView['mode'] = '3d', why: ViewWhy = null;
  if (broken) { mode = 'simple'; why = broken; }
  else if (tier === 'plain') { mode = 'simple'; why = gl.ok && !gl.software ? 'weak' : 'no-webgl'; }
  else if (choice === 'simple') { mode = 'simple'; why = 'choice'; }
  else if (calm && choice !== '3d') { mode = 'simple'; why = 'calm'; }
  return { mode, why, tier, can3d: gl.ok && !gl.software, calm, slow: slow && mode === '3d' };
}

/** Was the walk into the hall already shown in this visit? It is played once. */
const SEEN = 'lb.books.hall';
export function introSeen(): boolean { try { return sessionStorage.getItem(SEEN) === '1'; } catch { return true; } }
export function markIntroSeen() { try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode */ } }

// ---- the bookcase the reader last stood at: where "back to the shelves" returns to, and where a book goes back

export type ShelfNote = { key: string; url: string; label: string; bookIds: string[] };
let lastShelf: ShelfNote | null = null;
export const noteShelf = (s: ShelfNote) => { lastShelf = s; };
/** The way back from a book: the bookcase the reader took it from when we know it, else the book's own bookcase. */
export function backToShelf(book: Pick<ShelfBook, 'id' | 'classLevel' | 'collection' | 'level'>): { url: string; label: string; key: string | null } {
  if (lastShelf?.bookIds.includes(book.id)) return { url: lastShelf.url, label: lastShelf.label, key: lastShelf.key };
  const catalog = peekCatalog();
  if (catalog) {
    const wings = planOf(catalog), home = homeOf(wings, book);
    if (home) return { url: addressOf(wings, home), label: home.cls ? `Class ${home.cls} shelves` : home.label, key: home.key };
  }
  if (book.classLevel >= 1) return { url: shelfUrl(book.classLevel), label: `Class ${book.classLevel} shelves`, key: null };
  return { url: '/books', label: 'The library', key: null };
}
