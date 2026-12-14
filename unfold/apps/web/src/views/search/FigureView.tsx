// /diagrams/<figureId>: one figure, large, pinned to the page with its printed caption and credit; what it shows in
// our words, what could move in it, "Bring it alive" (its page's lesson), "Open in the book", and figures like it.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Link } from '../../lib/nav';
import { figure, type FigurePage } from '../../lib/search';
import { Credit, FigureTile, KindTag, MovesWell, Working, fromLine } from './parts';
import { OFFLINE, UNREACHABLE } from '../../lib/net';
import { DESK, deskForFigure } from '../../desk/catalog';
import { DeskMark } from '../../desk/parts';
// the 3D model's view (and three.js with it) is loaded when a reader opens the model
const DeskStage = lazy(() => import('../../desk/DeskApp').then((m) => ({ default: m.DeskStage })));

export function FigureView({ id }: { id: string }) {
  const [data, setData] = useState<{ id: string; page?: FigurePage; error?: string }>({ id: '' });
  const fallbackDesk = DESK.find((m) => m.source?.figureId === id);
  useEffect(() => {
    const ctl = new AbortController();
    figure(id, ctl.signal).then((page) => setData({ id, page })).catch((e) => { if (!ctl.signal.aborted) setData({ id, error: String(e?.message || e) }); });
    return () => ctl.abort();
  }, [id]);
  useEffect(() => {
    if (data.page) document.title = `${data.page.figure.title} · Diagrams · Unfold`;
    else if (fallbackDesk) document.title = `${fallbackDesk.title} · 3D Lab · Unfold`;
    return () => { document.title = 'Unfold'; };
  }, [data.page, fallbackDesk]);

  // "?3d=1" in the address opens the model at once (the link from the gallery, the search, a lesson, a phone's QR code)
  const [in3d, setIn3d] = useState(() => new URLSearchParams(location.search).has('3d'));
  const show3d = (on: boolean) => { setIn3d(on); const u = new URL(location.href); if (on) u.searchParams.set('3d', '1'); else u.searchParams.delete('3d'); history.replaceState(history.state, '', u); };

  if (data.id !== id && !fallbackDesk) return <div className="site-page sr-page"><Working text="Finding the figure…" /></div>;
  if (!data.page && fallbackDesk) {
    return (
      <div className="site-page sr-page">
        <nav className="sr-crumbs" aria-label="Breadcrumb">
          <Link to="/diagrams" className="link"><Icon name="back" size={18} /> All diagrams</Link>
        </nav>
        <article className="sr-fig">
          <figure className="sr-fig-frame">
            <span className="sr-tape" aria-hidden="true" />
            <Suspense fallback={<p className="route-wait-line">Building the model…</p>}><DeskStage key={fallbackDesk.id} meta={fallbackDesk} mode="inline" /></Suspense>
          </figure>
          <div className="sr-fig-side">
            <span className="sr-best-type"><DeskMark big /></span>
            <h1>{fallbackDesk.title}</h1>
            <p className="sr-fig-shows">{fallbackDesk.blurb}</p>
            <div className="sr-actions">
              <Link to={`/ar/${fallbackDesk.id}?lab`} className="primary"><Icon name="shapes" size={20} /> Open full 3D lab</Link>
              <Link to="/diagrams" className="secondary"><Icon name="back" size={18} /> See all diagrams</Link>
            </div>
          </div>
        </article>
      </div>
    );
  }
  if (!data.page) {
    return (
      <div className="site-page sr-page">
        <div className="sr-note-card" role="alert"><b>{data.error === OFFLINE || data.error === UNREACHABLE ? 'That figure did not load.' : 'That figure is not here.'}</b><span>{data.error}</span><Link to="/diagrams" className="secondary small">See all diagrams</Link></div>
      </div>
    );
  }
  const { figure: f, related } = data.page;
  const printed = [f.label, f.caption].filter(Boolean).join(' ');
  const desk = deskForFigure(f)?.meta; // a 3D model of what this figure shows (its own, its page's, or one about the same idea)
  return (
    <div className="site-page sr-page">
      <nav className="sr-crumbs" aria-label="Breadcrumb">
        <Link to="/diagrams" className="link"><Icon name="back" size={18} /> All diagrams</Link>
        <Link to={`/diagrams?kind=${f.kind}`} className="link">More of this kind</Link>
      </nav>
      <article className="sr-fig">
        <figure className="sr-fig-frame">
          <span className="sr-tape" aria-hidden="true" />
          {desk && (
            <div className="dk-tabs" role="group" aria-label="How to look at this diagram">
              <button type="button" className="dk-tab" aria-pressed={!in3d} onClick={() => show3d(false)}><Icon name="bookOpen" size={18} /> On the page</button>
              <button type="button" className="dk-tab" aria-pressed={in3d} onClick={() => show3d(true)}><Icon name="shapes" size={18} /> In 3D, on your desk</button>
            </div>
          )}
          {desk && in3d
            ? <Suspense fallback={<p className="route-wait-line">Building the model…</p>}><DeskStage key={desk.id} meta={desk} mode="inline" /></Suspense>
            : <img src={f.imageUrl} alt={f.shows || f.title} width={f.w} height={f.h} />}
          <figcaption>
            {printed ? <span className="sr-fig-printed">{printed}</span> : <span className="sr-fig-printed muted">No printed caption</span>}
            <Credit credit={f.credit ?? (f.publisher ? `© ${f.publisher}` : undefined)} sourceUrl={f.sourceUrl} licence={f.licence} licenceUrl={f.licenceUrl} />
          </figcaption>
        </figure>
        <div className="sr-fig-side">
          <span className="sr-best-type"><KindTag kind={f.kind} /><MovesWell simScore={f.simScore} />{desk && <DeskMark big />}</span>
          <h1>{f.title}</h1>
          <p className="sr-fig-from">{fromLine(f, true)}</p>
          {f.shows && f.shows !== f.title && <p className="sr-fig-shows">{f.shows}</p>}
          {f.simIdea && (
            <div className="sr-fig-idea">
              <b>What can move</b>
              <p>{f.simIdea}</p>
            </div>
          )}
          <div className="sr-actions">
            <Link to={f.aliveUrl} className="primary"><Icon name="spark" size={22} /> Bring it alive</Link>
            <Link to={f.pageUrl} className="secondary"><Icon name="bookOpen" size={20} /> Open in the book</Link>
            {desk && !in3d && <button type="button" className="secondary" onClick={() => { show3d(true); document.querySelector('.sr-fig-frame')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}><Icon name="shapes" size={20} /> See it in 3D, on your desk</button>}
          </div>
          {f.concepts.length > 0 && (
            <div className="sr-fig-concepts">
              <h2>Concepts</h2>
              <ul>{f.concepts.map((c) => <li key={c}><Link to={`/search?q=${encodeURIComponent(c)}`} className="pill">{c}</Link></li>)}</ul>
            </div>
          )}
        </div>
      </article>
      {related.length > 0 && (
        <section className="sr-group" aria-labelledby="sr-related">
          <h2 id="sr-related"><Icon name="shapes" size={22} /> Figures like this</h2>
          <ul className="sr-tiles">{related.map((r) => <FigureTile key={r.id} f={r} />)}</ul>
        </section>
      )}
    </div>
  );
}
