// /search?q=: the best match on top with one clear action, then diagrams, pages, chapters, concepts and books in
// groups, filters, what to learn before and after, a did-you-mean line, and an empty state that still helps.
import { useEffect, useState } from 'react';
import type { LibDepartment, LibFigureKind, LibSubject, SearchSuggestion } from '@living-book/scene';
import { Icon } from '../../components/Icon';
import { DEPARTMENTS } from '../../lib/books';
import { Link, navigate } from '../../lib/nav';
import { EXAMPLES, KIND_LABEL, SUBJECT_LABEL, TYPE_ICON, TYPE_LABEL, TYPE_ONE, rememberSearch, search, type Filters, type Hit, type Results } from '../../lib/search';
import { deskForFigure, deskSearch } from '../../desk/catalog';
import { DeskFind, DeskMark } from '../../desk/parts';
import { ChipChoice, Credit, KindTag, MovesWell, Select, Working, fromLine } from './parts';

const TYPES = ['figure', 'page', 'chapter', 'concept', 'book'] as const;
const DEPTS = DEPARTMENTS.map((d) => d.id);
const SUBJECTS = Object.keys(SUBJECT_LABEL) as LibSubject[];
const KINDS: LibFigureKind[] = ['diagram', 'graph', 'chart', 'table', 'map', 'circuit', 'geometry', 'apparatus', 'flowchart', 'timeline', 'photo', 'illustration'];

function filtersOf(p: URLSearchParams): Filters {
  const c = Number(p.get('class'));
  const d = p.get('dept') ?? '';
  return {
    class: c >= 1 && c <= 12 ? c : undefined,
    dept: DEPTS.includes(d as LibDepartment) ? (d as LibDepartment) : undefined,
    subject: (SUBJECTS as string[]).includes(p.get('subject') ?? '') ? (p.get('subject') as LibSubject) : undefined,
    type: (TYPES as readonly string[]).includes(p.get('type') ?? '') ? (p.get('type') as Filters['type']) : undefined,
    kind: (KINDS as string[]).includes(p.get('kind') ?? '') ? (p.get('kind') as LibFigureKind) : undefined,
  };
}
const urlOf = (q: string, f: Filters) => {
  const p = new URLSearchParams({ q });
  if (f.dept) p.set('dept', f.dept);
  if (f.class) p.set('class', String(f.class));
  if (f.subject) p.set('subject', f.subject);
  if (f.type) p.set('type', f.type);
  if (f.kind) p.set('kind', f.kind);
  return `/search?${p}`;
};

export function SearchView({ params }: { params: URLSearchParams }) {
  const q = (params.get('q') ?? '').trim();
  const f = filtersOf(params);
  const key = urlOf(q, f);
  const [state, setState] = useState<{ key: string; r?: Results; error?: string }>({ key: '' });

  useEffect(() => {
    document.title = q ? `${q} · Search · Living Engineering` : 'Search · Living Engineering';
    if (!q) return;
    rememberSearch(q);
    const ctl = new AbortController();
    setState((s) => ({ key, r: s.key.split('&')[0] === key.split('&')[0] ? s.r : undefined }));
    search(q, f, ctl.signal).then((r) => setState({ key, r })).catch((e) => { if (!ctl.signal.aborted) setState({ key, error: String(e?.message || e) }); });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => { document.title = 'Living Engineering'; }, []);

  const setFilter = (next: Filters) => navigate(urlOf(q, next), true);
  if (!q) return <div className="site-page sr-page"><Empty q="" /></div>;

  const r = state.r;
  const loading = state.key !== key || (!r && !state.error);
  const best = r?.hits[0];
  const desks = deskSearch(q).slice(0, 2); // 3D models about what was searched for (matched on this device: no call to the server)
  const filtered = !!(f.dept || f.class || f.subject || f.type || f.kind);
  const order = r?.understood?.intent === 'book' ? (['chapter', 'book', 'figure', 'page', 'concept'] as const) : (['figure', 'page', 'chapter', 'concept', 'book'] as const);

  return (
    <div className="site-page sr-page">
      <header className="sr-head">
        <h1>Results for <span className="sr-q">"{q}"</span></h1>
        {r?.didYouMean && (
          <p className="sr-dym">Did you mean <Link to={urlOf(r.didYouMean, f)} className="link">{r.didYouMean}</Link>?</p>
        )}
        {r?.understood && r.understood.language !== 'en' && r.understood.text.toLowerCase() !== q.toLowerCase() && (
          <p className="sr-read"><Icon name="globe" size={18} /> Read as <b>{r.understood.text}</b></p>
        )}
      </header>

      <div className="sr-filters" role="group" aria-label="Filters">
        <ChipChoice legend="Show" name="type" value={f.type ?? ''} onChange={(v) => setFilter({ ...f, type: (v || undefined) as Filters['type'], kind: v === 'figure' ? f.kind : undefined })}
          options={[{ value: '', label: 'Everything' }, ...TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t]!, icon: { name: TYPE_ICON[t] } }))]} />
        <div className="sr-selects">
          <Select label="Department" value={f.dept ?? ''} onChange={(v) => setFilter({ ...f, dept: (v || undefined) as LibDepartment })}>
            <option value="">Any department</option>
            {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </Select>
          <Select label="Subject" value={f.subject ?? ''} onChange={(v) => setFilter({ ...f, subject: (v || undefined) as LibSubject })}>
            <option value="">Any subject</option>
            {SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABEL[s]}</option>)}
          </Select>
          {(f.type === 'figure' || f.kind) && (
            <Select label="Kind" value={f.kind ?? ''} onChange={(v) => setFilter({ ...f, type: 'figure', kind: (v || undefined) as LibFigureKind })}>
              <option value="">Any kind</option>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </Select>
          )}
          {filtered && <button type="button" className="link sr-reset" onClick={() => setFilter({})}>Clear filters</button>}
        </div>
      </div>

      {loading && <Working text="Looking through the books…" />}
      {!loading && state.error && <div className="sr-note-card" role="alert"><b>The search did not answer.</b><span>{state.error}</span><button type="button" className="secondary small" onClick={() => setState({ key: '' })}>Try again</button></div>}
      {!loading && r && !best && (r.code === 'not-for-search' && r.notice ? <HeldBack notice={r.notice} /> : <Empty q={q} filtered={filtered} onClear={() => setFilter({})} />)}

      {/* an idea we have as a 3D model: offered whatever the books' own results are */}
      {!loading && q && desks.length > 0 && <div className="sr-desk-finds">{desks.map((m) => <DeskFind key={m.id} meta={m} />)}</div>}

      {!loading && r && best && (
        <div className="sr-layout">
          <div className="sr-main">
            <Best hit={best} />
            {order.map((t) => {
              const list = (r.groups[t] ?? []).filter((h) => h.id !== best.id);
              if (!list.length) return null;
              return <Group key={t} type={t} hits={list} />;
            })}
          </div>
          <aside className="sr-side" aria-label="What to learn next">
            {r.learnNext.length > 0 && <LearnNext items={r.learnNext} />}
            {r.canMake && <MakeSoon q={q} />}
            <div className="sr-scan">
              <p>Have the page in front of you?</p>
              <Link to="/scan" className="secondary small"><Icon name="camera" size={18} /> Scan a page</Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the best match

function Best({ hit }: { hit: Hit }) {
  const pic = hit.imageUrl ?? hit.thumbUrl;
  const catalogue = hit.source === 'catalogue';
  const open = hit.type === 'figure' ? { to: hit.url, label: 'See the diagram' }
    : hit.type === 'page' ? { to: hit.url, label: 'Open the page' }
    : hit.type === 'chapter' ? { to: hit.url, label: catalogue || !hit.ready ? 'See the book' : 'Open the chapter' }
    : hit.type === 'book' ? { to: hit.url, label: 'Open the book' }
    : { to: hit.url, label: 'Open where it is taught' };
  return (
    <section className={`sr-best ${pic ? 'has-pic' : ''}`} aria-labelledby="sr-best-title">
      <span className="sr-best-tag">Best match</span>
      {pic && (
        <Link to={hit.type === 'figure' ? hit.url : hit.pageUrl ?? hit.url} className={`sr-best-pic ${hit.type === 'figure' ? 'is-figure' : 'is-page'}`} tabIndex={-1} aria-hidden="true">
          <img src={pic} alt="" width={hit.w} height={hit.h} />
        </Link>
      )}
      <div className="sr-best-body">
        <span className="sr-best-type">
          {hit.type === 'figure' && hit.figureKind ? <KindTag kind={hit.figureKind} /> : <span className="sr-kind"><Icon name={TYPE_ICON[hit.type]} size={17} />{TYPE_ONE[hit.type]}</span>}
          {hit.type === 'figure' && hit.simScore !== undefined && <MovesWell simScore={hit.simScore} />}
          {hit.matched && <span className="sr-matched">found by "{hit.matched}"</span>}
        </span>
        <h2 id="sr-best-title">{hit.title}</h2>
        {hit.snippet && <p className="sr-best-snip">{hit.snippet}</p>}
        <p className="sr-best-from">{hit.type === 'book' ? (hit.series ? `${hit.series} · ` : '') + fromLine(hit) : fromLine(hit, true)}</p>
        {hit.type === 'concept' && hit.places && hit.places.length > 1 && (
          <ul className="sr-places" aria-label="Where it is taught">
            {hit.places.map((p) => <li key={`${p.bookId}-${p.chapter}`}><Link to={p.url}>{[SUBJECT_LABEL[p.subject], p.grade ?? (p.classLevel || '')].filter(Boolean).join(' ')}: {p.chapterTitle}</Link></li>)}
          </ul>
        )}
        <div className="sr-actions">
          {hit.aliveUrl && <Link to={hit.aliveUrl} className="primary"><Icon name="spark" size={22} /> Bring it alive</Link>}
          <Link to={open.to} className={hit.aliveUrl ? 'link' : 'primary'}>{open.label}</Link>
          {hit.type === 'figure' && hit.pageUrl && <Link to={hit.pageUrl} className="link">Open in the book</Link>}
        </div>
        {catalogue && <p className="sr-fine">Listed only: we never show this publisher's pages. Scan your own copy to learn from it.</p>}
        {hit.credit && (hit.type === 'figure' || hit.type === 'page') && <Credit credit={hit.credit} sourceUrl={hit.sourceUrl} licence={hit.licence} licenceUrl={hit.licenceUrl} />}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- groups

function Group({ type, hits }: { type: string; hits: Hit[] }) {
  const id = `sr-g-${type}`;
  return (
    <section className={`sr-group sr-group-${type}`} aria-labelledby={id}>
      <h2 id={id}><Icon name={TYPE_ICON[type]} size={22} /> {TYPE_LABEL[type]} <span className="sr-count">{hits.length}</span></h2>
      {type === 'figure' ? (
        <ul className="sr-tiles">
          {hits.map((h) => (
            <li className="sr-tile" key={h.id}>
              <Link to={h.url} className="sr-tile-link">
                <span className="sr-tile-pic"><img src={h.thumbUrl} alt="" loading="lazy" decoding="async" width={h.w} height={h.h} /></span>
                <span className="sr-tile-tags">{h.figureKind && <KindTag kind={h.figureKind} small />}{h.simScore !== undefined && <MovesWell simScore={h.simScore} />}{deskForFigure({ id: h.id, pageId: h.pageId, title: h.title, caption: h.snippet }) && <DeskMark />}</span>
                <h3 className="sr-tile-title">{h.title}</h3>
                <span className="sr-tile-from">{[fromLine(h), h.credit].filter(Boolean).join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : type === 'concept' ? (
        <ul className="sr-concepts">
          {hits.map((h) => (
            <li key={h.id}>
              <Link to={`/search?q=${encodeURIComponent(h.title)}`} className="sr-concept">
                <b>{h.title}</b>
                {h.snippet && <span>{h.snippet}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="sr-rows">
          {hits.map((h) => (
            <li key={h.id} className="sr-row">
              {type === 'page' && h.thumbUrl && <img className="sr-row-thumb" src={h.thumbUrl} alt="" loading="lazy" width={64} height={88} />}
              {type !== 'page' && <span className="sr-row-ic" aria-hidden="true"><Icon name={TYPE_ICON[type]} size={22} /></span>}
              <div className="sr-row-body">
                <h3><Link to={h.url}>{type === 'chapter' && h.chapter ? `${h.chapter}. ` : ''}{h.title}</Link></h3>
                <p className="sr-row-from">{type === 'book' ? [h.series, fromLine(h)].filter(Boolean).join(' · ') : fromLine(h, type === 'page')}{h.source === 'catalogue' ? ' · listed only' : ''}</p>
                {h.snippet && <p className="sr-row-snip">{h.snippet}</p>}
              </div>
              {h.aliveUrl && type === 'page' && <Link to={h.aliveUrl} className="pill sr-row-go" aria-label={`Bring "${h.title}" alive`}><Icon name="spark" size={18} /> Bring it alive</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the side notes

function LearnNext({ items }: { items: SearchSuggestion[] }) {
  return (
    <section className="sr-learn" aria-labelledby="sr-learn-title">
      <h2 id="sr-learn-title">Learn next</h2>
      <ol>
        {items.map((s) => (
          <li key={`${s.type}-${s.text}`}>
            <span className={`sr-learn-hint ${s.hint?.startsWith('Learn first') ? 'before' : 'after'}`}>
              <Icon name={s.hint?.startsWith('Learn first') ? 'back' : 'next'} size={15} />{s.hint}
            </span>
            <Link to={s.url ?? `/search?q=${encodeURIComponent(s.text)}`}>{s.text}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MakeSoon({ q }: { q: string }) {
  return (
    <div className="sr-soon">
      <p><b>Not quite it?</b> Soon you can ask for a lesson made for "{q}".</p>
      <span className="sr-soon-tag">Coming soon</span>
    </div>
  );
}

/** The child-safety check held the query back. No "no results" here: the server's own kind words, and ways on. */
function HeldBack({ notice }: { notice: string }) {
  return (
    <section className="sr-empty" aria-labelledby="sr-held-title">
      <h2 id="sr-held-title">Let us search for something else</h2>
      <p className="sr-empty-line" role="status">{notice}</p>
      <p className="sr-empty-line">Try a topic from your books, or one of these:</p>
      <ul className="sr-try">
        {EXAMPLES.map((e) => <li key={e}><Link to={`/search?q=${encodeURIComponent(e)}`} className="pill">{e}</Link></li>)}
      </ul>
      <div className="sr-empty-actions">
        <Link to="/books" className="primary"><Icon name="library" size={22} /> Open the library</Link>
        <Link to="/diagrams" className="secondary">Browse diagrams</Link>
      </div>
    </section>
  );
}

function Empty({ q, filtered, onClear }: { q: string; filtered?: boolean; onClear?: () => void }) {
  return (
    <section className="sr-empty" aria-labelledby="sr-empty-title">
      <svg className="sr-empty-art" viewBox="0 0 160 120" aria-hidden="true">
        <path className="paper" d="M30 14l92-6 8 96-94 8z" />
        <path className="lines" d="M44 34h60M44 48h70M44 62h48M44 76h62" />
        <circle className="lens" cx="104" cy="74" r="20" />
        <path className="handle" d="M118 89l20 20" />
      </svg>
      <h2 id="sr-empty-title">{q ? (filtered ? 'Nothing fits these filters' : 'Nothing in the books fits that yet') : 'Search the books'}</h2>
      <p className="sr-empty-line">{q ? 'Try fewer words, the name of a chapter, or one of these:' : 'Type a concept, a diagram, a graph or a chapter, in English, Hindi or Hinglish. Or try one of these:'}</p>
      {filtered && onClear && <button type="button" className="secondary small" onClick={onClear}>Clear the filters</button>}
      <ul className="sr-try">
        {EXAMPLES.map((e) => <li key={e}><Link to={`/search?q=${encodeURIComponent(e)}`} className="pill">{e}</Link></li>)}
      </ul>
      <div className="sr-empty-actions">
        <Link to="/scan" className="primary"><Icon name="camera" size={22} /> Scan a page</Link>
        <Link to="/diagrams" className="secondary">Browse diagrams</Link>
      </div>
      {q && <MakeSoon q={q} />}
    </section>
  );
}
