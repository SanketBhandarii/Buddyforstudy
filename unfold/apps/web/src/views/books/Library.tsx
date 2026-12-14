// The library's main screen: where the reader is (a wing, a bookcase), the way to another bookcase, and the bookcase
// itself, either as the 3D hall or as the plain shelves. Both are drawn from the same plan (plan.ts), with the same
// heading, the same picker and the same books.
//
// The first paint needs nothing but this file: the heading, the picker and a pencil sketch of a bookcase are there
// at once. The catalogue and the 3D code (its own chunk) arrive behind them. The covers of the bookcase the reader
// arrives at, and of its neighbours, are asked for as soon as the catalogue is here, while the 3D code is still on its
// way; the hall finds them waiting.
import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { OnboardingNote } from '../../components/onboarding/Onboarding'; // onboarding
import { SiteFooter } from '../../components/SiteShell';
import { Link } from '../../lib/nav';
import { getCatalog, peekCatalog, rememberClass, rememberDepartment, rememberedClass, rememberedDepartment, shelfCover, type Catalog, type ShelfBook } from '../../lib/books';
import { prefetchPictures } from '../../three/pictures';
import { arrivalCaseOf } from './world/hall';
import { profileClass, profileDepartment } from '../../lib/profile';
import { addressOf, arrivalPlace, findPlace, nearestClass, placeFromAddress, planOf, wingOf, type Place, type Wing } from './plan';
import { Failed, sharedDepartments } from './parts';
import { Shelves } from './Shelves';
import { noteShelf, useLibraryView, useViewStore, type ViewWhy } from './view';
import type { Stage3DHandle } from './world/Stage3D';

// the 3D code is asked for as soon as the library opens in 3D, beside the catalogue, not after it
const load3d = () => import('./world/Stage3D');
const Stage3D = lazy(load3d);

const HINT_KEY = 'lb.books.hint';
const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return true; } };

export type LibraryProps = {
  /** false while a book's page or the reader covers this screen (the hall stays alive under them) */
  active: boolean;
  /** a book the reader comes back from: it goes back to its shelf */
  returning: { bookId: string; n: number } | null;
  /** the 3D book has come to the reader: show its page */
  onOpen(book: ShelfBook): void;
  /** a spine was pressed on the plain shelves */
  onTake(book: ShelfBook, el: HTMLElement): void;
  taking?: string;
};

export function Library({ active, returning, onOpen, onTake, taking }: LibraryProps) {
  const view = useLibraryView();
  const is3d = view.mode === '3d';
  // the hall is made anew when the device took its graphics context away (see view.ts)
  const restart = useViewStore((s) => s.restart);
  const [catalog, setCatalog] = useState<Catalog | undefined>(peekCatalog);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); getCatalog().then(setCatalog, (e) => setError(String(e?.message || e))); }, []);
  useEffect(load, [load]);
  const wings = useMemo(() => (catalog ? planOf(catalog) : []), [catalog]);
  useEffect(() => { if (is3d) void load3d().catch(() => { /* the lazy component reports it */ }); }, [is3d]);

  // ---- where the reader stands. The address says it (so a bookcase can be shared and Back returns to it); else
  // their class, remembered on this device or from their profile; else nowhere yet: they choose.
  const [placeKey, setPlaceKey] = useState<string | null>(() => (catalog ? arrivalPlace(planOf(catalog), rememberedClass() ?? profileClass(), rememberedDepartment() ?? profileDepartment())?.key ?? null : null));
  const place = findPlace(wings, placeKey) ?? null;
  const wing = wingOf(wings, place ?? undefined) ?? wings[0];
  useEffect(() => { if (wings.length && !findPlace(wings, placeKey)) setPlaceKey(arrivalPlace(wings, rememberedClass() ?? profileClass(), rememberedDepartment() ?? profileDepartment())?.key ?? null); }, [wings]); // eslint-disable-line react-hooks/exhaustive-deps
  const stand = useCallback((p: Place, viaAddress = false) => {
    setPlaceKey(p.key);
    setAround(false);
    if (p.cls) rememberClass(p.cls);
    else if (p.wing) rememberDepartment(p.wing);
    if (!viaAddress && location.pathname === '/books') { const to = addressOf(wings, p); if (location.pathname + location.search !== to) history.replaceState(null, '', to); }
  }, [wings]);
  // Back and Forward, and the onboarding questions, change the address: the reader follows it
  useEffect(() => {
    if (!active || !wings.length) return;
    const on = () => { if (location.pathname !== '/books') return; const p = placeFromAddress(wings); if (p) stand(p, true); };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, [active, wings, stand]);
  useEffect(() => { if (active && place) { noteShelf({ key: place.key, url: addressOf(wings, place), label: place.cls ? `Class ${place.cls} shelves` : place.label, bookIds: place.books.map((b) => b.id) }); if (location.pathname === '/books') { const to = addressOf(wings, place); if (location.pathname + location.search !== to) history.replaceState(null, '', to); } } }, [active, place, wings]);

  // ---- the hall

  // the covers the reader will see first: their bookcase, then the ones beside it (once, when the plan is known)
  useEffect(() => {
    if (!is3d || !wings.length) return;
    const all = wings.flatMap((w) => w.places);
    const front = arrivalCaseOf(all, findPlace(wings, placeKey) ?? arrivalPlace(wings, rememberedClass() ?? profileClass()));
    const i = front ? all.indexOf(front) : -1;
    if (i < 0) return;
    prefetchPictures(all[i]!.books.map(shelfCover), 0);
    prefetchPictures([...(all[i - 1]?.books ?? []), ...(all[i + 1]?.books ?? [])].map(shelfCover), 1);
  }, [is3d, wings]); // eslint-disable-line react-hooks/exhaustive-deps
  const [around, setAround] = useState(false);
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState(() => !hintSeen());
  const stage = useRef<Stage3DHandle>(null);
  const top = useRef<HTMLElement>(null), dock = useRef<HTMLElement>(null);
  const [insets, setInsets] = useState({ top: 96, right: 0, bottom: 84, left: 0 });
  useLayoutEffect(() => {
    if (!is3d) return;
    const measure = () => {
      // the bars fade out at their inner edge: the picture may come a little way under that fade
      const t = Math.max(0, Math.round((top.current?.offsetHeight ?? 96) - 16)), b = Math.max(0, Math.round((dock.current?.offsetHeight ?? 84) - 14));
      setInsets((cur) => (cur.top === t && cur.bottom === b ? cur : { top: t, right: 0, bottom: b, left: 0 }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (top.current) ro.observe(top.current);
    if (dock.current) ro.observe(dock.current);
    return () => ro.disconnect();
  }, [is3d, !!place, wings.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!is3d) setReady(false); }, [is3d]);
  // the hall is being made anew: the pencil bookcase stands in until it is drawn again
  useEffect(() => { if (restart) setReady(false); }, [restart]);

  // the reader comes back from a book: it goes back to its shelf (as soon as the hall is there)
  const pendingReturn = useRef<{ bookId: string; at: number } | null>(null);
  useEffect(() => {
    if (!returning || !active || !is3d || Date.now() - returning.n > 3000) return; // an old return is not played again
    if (ready && stage.current) stage.current.bringBack(returning.bookId, placeKey); else pendingReturn.current = { bookId: returning.bookId, at: Date.now() };
  }, [returning?.n, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const onReady = useCallback(() => {
    setReady(true);
    const r = pendingReturn.current; pendingReturn.current = null;
    if (r && Date.now() - r.at < 4000) stage.current?.bringBack(r.bookId, placeKey);
  }, [placeKey]);
  const gesture = useCallback(() => { setHint((h) => { if (h) { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ } } return false; }); }, []);

  const pickWing = (w: Wing) => {
    const cls = place?.cls ?? rememberedClass() ?? profileClass();
    const p = (cls && w.byClass ? nearestClass(w, cls) : undefined) ?? w.places[0];
    if (p) stand(p);
  };
  const places = wing?.places ?? [];
  const at = place ? places.findIndex((p) => p.key === place.key) : -1;
  const all = useMemo(() => wings.flatMap((w) => w.places), [wings]);
  const allAt = place ? all.findIndex((p) => p.key === place.key) : -1;
  const before = allAt > 0 ? all[allAt - 1] : undefined, after = allAt >= 0 ? all[allAt + 1] : undefined;

  const heading = place
    ? <>{place.cls ? `Class ${place.cls}` : place.label}</>
    : <>Choose a department</>;
  const soon = place ? place.books.length - place.opens : 0;
  const shared = place?.books.filter((b) => sharedDepartments(b).length > 1).length ?? 0;
  const status = !place ? 'Select a branch to focus its engineering shelves.'
    : `${place.opens} of ${place.books.length} textbooks ready${soon ? ` · ${soon} queued` : ''}${shared ? ` · ${shared} shared across branches` : ''}`;

  const header = (
    <header ref={top} className="bk-top">
      {!is3d ? (
        <div className="bk-top-tags">
          <span className="bk-postit">Engineering Library{wing && wings.length > 1 ? <span className="bk-postit-wing"> &middot; {wing.title}</span> : null}</span>
          <OnboardingNote />
        </div>
      ) : null}
      <h1>{heading}</h1>
      <p className="bk-status">{status}{place && wing?.credit ? <span className="bk-status-credit"> &middot; {wing.credit}</span> : null}</p>
      <div className="bk-tools">
        <Link to="/search" className="round small bk-tool-search" aria-label="Search the library"><Icon name="search" size={20} /></Link>
        {is3d && place ? (
          <button type="button" className={`pill bk-tool ${around ? 'on' : ''}`} aria-pressed={around} onClick={() => { gesture(); setAround((v) => !v); }}>
            <Icon name="eye" size={18} /><span>{around ? 'Focus shelf' : 'Room overview'}</span>
          </button>
        ) : null}
        {is3d
          ? <button type="button" className="pill bk-tool" onClick={() => useViewStore.getState().choose('simple')}><Icon name="menu" size={18} /><span>Grid view</span></button>
          : view.can3d ? <button type="button" className="pill bk-tool" onClick={() => useViewStore.getState().choose('3d')}><Icon name="layers" size={18} /><span>3D studio</span></button> : null}
      </div>
    </header>
  );

  const picker = (
    <nav ref={dock} className={`bk-dock ${place ? '' : 'is-first'}`} aria-label="Choose a bookcase">
      {wings.length > 1 ? (
        <fieldset className="bk-wings">
          <legend className="bk-sr">Department</legend>
          {wings.map((w) => (
            <label key={w.id} className={`bk-wing ${w.id === wing?.id ? 'is-on' : ''}`}>
              <input type="radio" name="bk-wing" value={w.id} checked={w.id === wing?.id} onChange={() => pickWing(w)} />
              <span>{w.short || w.title}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {places.length > 1 ? (
        <fieldset className="bk-places">
          <legend className={wing?.byClass ? '' : 'bk-sr'}>{wing?.byClass ? 'Class' : 'Shelf'}</legend>
          <div className="bk-places-row">
            {places.map((p) => (
              <label key={p.key} className={`bk-place ${p.key === place?.key ? 'is-on' : ''} ${p.cls ? '' : 'is-word'}`}>
                <input type="radio" name="bk-place" value={p.key} checked={p.key === place?.key} onChange={() => stand(p)} aria-label={`${p.label}, ${p.books.length} ${p.books.length === 1 ? 'book' : 'books'}`} />
                <span className="bk-place-n" aria-hidden="true">{p.short}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </nav>
  );
  // the picked bookcase stays in view in the picker's row
  useLayoutEffect(() => {
    const row = dock.current?.querySelector<HTMLElement>('.bk-places-row'), on = row?.querySelector<HTMLElement>('.bk-place.is-on');
    if (row && on) row.scrollTo({ left: on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2, behavior: 'auto' });
  }, [placeKey, at]);

  if (!is3d) {
    return (
      <div className={`bk-lib is-simple ${active ? '' : 'is-covered'}`}>
        <div className="bk-scroll" id="bk-scroll">
          <div className="site-page bk-shelves-page">
            {header}
            <WhyNote why={view.why} can3d={view.can3d} />
            {picker}
            {error ? <Failed message="We could not reach the library. Check the connection and try again." retry={load} />
              : !catalog ? <Sketch words="Dusting the shelves" />
              : place ? <Shelves key={place.key} place={place} wings={wings} onTake={onTake} taking={taking} onPlace={stand} />
              : <p className="bk-pick-hint" aria-hidden="true"><Icon d="M12 20V6M6 11l6-6 6 6" size={26} /> Start here</p>}
          </div>
          <SiteFooter />
        </div>
      </div>
    );
  }

  return (
    <div className={`bk-lib is-3d ${active ? '' : 'is-covered'} ${ready ? 'is-ready' : ''} ${around || !place ? 'is-around' : ''}`} inert={!active} style={{ '--dock': `${insets.bottom}px` } as React.CSSProperties}>
      <div className="bk-stage">
        <Sketch words={error ? '' : catalog ? '' : ''} hidden={ready} />
        {error ? <div className="bk-stage-note"><Failed message="We could not reach the library. Check the connection and try again." retry={load} /></div> : null}
        {catalog && wings.length ? (
          <StageGuard onFail={() => useViewStore.getState().failed()}>
            <Suspense fallback={null}>
              <Stage3D
                key={restart}
                wings={wings} place={place} active={active} around={around || !place} tier={view.tier} calm={view.calm} insets={insets} handle={stage}
                onPlace={(key) => { const p = findPlace(wings, key); if (p) stand(p); }}
                onAround={(on) => setAround(on && !!place)}
                onOpen={onOpen} onReady={onReady} onGesture={gesture}
                onLost={() => useViewStore.getState().lost()} onSlow={() => useViewStore.getState().stepDown()}
              />
            </Suspense>
          </StageGuard>
        ) : null}
        {ready && place && !around && before ? <button type="button" className="bk-edge prev" onClick={() => { gesture(); stand(before); }} aria-label={`Go to ${before.label}`}><Icon name="back" size={24} /></button> : null}
        {ready && place && !around && after ? <button type="button" className="bk-edge next" onClick={() => { gesture(); stand(after); }} aria-label={`Go to ${after.label}`}><Icon name="next" size={24} /></button> : null}
        {ready && hint && !view.slow ? <p className="bk-hint" aria-hidden="true"><Icon name="motion" size={18} /> Drag to orbit the studio. Click any spine to open.</p> : null}
        {ready && view.slow ? (
          <p className="bk-slow" role="status">
            <Icon name="info" size={18} /><span>The 3D library is slow on this device.</span>
            <button type="button" className="link" onClick={() => useViewStore.getState().choose('simple')}>Use the simple shelves</button>
            <button type="button" className="link" onClick={() => useViewStore.getState().keepHall()}>Stay here</button>
          </p>
        ) : null}
      </div>
      {header}
      {picker}
    </div>
  );
}

/** Why the plain shelves are showing when the reader did not ask for them, and the way to the hall when there is one. */
function WhyNote({ why, can3d }: { why: ViewWhy; can3d: boolean }) {
  if (!why || why === 'choice') return null;
  const words = why === 'calm' ? 'Calm mode is on, so these are the plain shelves: nothing moves.'
    : why === 'lost' ? 'The 3D library stopped on this device. These are the same shelves, with the same books.'
    : 'This device shows the plain shelves. They hold the same books.';
  return (
    <p className="bk-why" role="status">
      <Icon name="info" size={18} /><span>{words}</span>
      {can3d ? <button type="button" className="link" onClick={() => useViewStore.getState().choose('3d')}>{why === 'calm' ? 'Show the 3D library' : 'Try 3D again'}</button> : null}
    </p>
  );
}

/** A bookcase in pencil: what stands in the stage until the hall is drawn. Not a spinner: a sketch of what is coming. */
function Sketch({ words, hidden = false }: { words?: string; hidden?: boolean }) {
  return (
    <div className={`bk-sketch-case ${hidden ? 'is-gone' : ''}`} aria-hidden={hidden || !words ? 'true' : undefined} role={words ? 'status' : undefined}>
      <svg viewBox="0 0 320 300" preserveAspectRatio="xMidYMid meet">
        <path className="bk-sk-frame" d="M22 26 Q160 18 298 26 L296 282 Q160 290 24 282 Z M14 22 Q160 12 306 22 L306 34 Q160 26 14 34 Z" />
        <path className="bk-sk-shelf" d="M26 112 Q160 106 294 112 M26 116 Q160 110 294 116 M26 196 Q160 190 294 196 M26 200 Q160 194 294 200 M26 276 Q160 270 294 276" />
        <path className="bk-sk-books" d="M44 110 L46 52 L92 50 L92 108 M104 110 L104 56 L148 54 L150 108 M162 110 L162 50 L206 52 L208 108 M222 110 L224 58 L268 56 L268 108 M44 194 L44 138 L90 136 L92 192 M106 194 L104 134 L150 136 L150 192 M166 194 L166 140 L208 138 L210 192 M46 274 L46 218 L90 216 L92 272 M104 274 L106 222 L150 220 L150 272" />
      </svg>
      {words ? <p className="bk-state-words">{words}</p> : null}
    </div>
  );
}

/** If the 3D code cannot load or throws while it starts, the plain shelves take over. */
class StageGuard extends Component<{ onFail(): void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('[library] the 3D hall did not start; showing the plain shelves', e); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}
