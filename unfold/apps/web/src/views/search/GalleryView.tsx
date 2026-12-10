// /diagrams: every figure of the books that can be read here, best simulations first. Chips for the kind (graph,
// chart, map, circuit, ...), class and subject; the page keeps loading as the reader scrolls.
import { useEffect, useRef, useState } from 'react';
import type { LibDepartment, LibFigureKind, LibSubject } from '@living-book/scene';
import { DEPT_MAP } from '../../lib/books';
import { navigate } from '../../lib/nav';
import { KIND_ICON, KIND_LABEL, SUBJECT_LABEL, gallery, type FigureCard, type Gallery } from '../../lib/search';
import { ChipChoice, FigureTile, Select, Working } from './parts';
import { DeskRow } from '../../desk/parts';

const KIND_ORDER: LibFigureKind[] = ['diagram', 'graph', 'chart', 'circuit', 'map', 'geometry', 'apparatus', 'flowchart', 'timeline', 'table', 'illustration', 'photo', 'other'];

export function GalleryView({ params }: { params: URLSearchParams }) {
  const kind = (KIND_ORDER as string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as LibFigureKind) : undefined;
  const cls = Number(params.get('class')) || undefined;
  const dept = (params.get('dept') || undefined) as LibDepartment | undefined;
  const subject = (params.get('subject') || undefined) as LibSubject | undefined;
  const key = `${kind}|${cls}|${dept}|${subject}`;
  const [items, setItems] = useState<FigureCard[]>([]);
  const [meta, setMeta] = useState<Omit<Gallery, 'items'> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loadedFor = useRef('');
  const more = useRef<HTMLDivElement>(null);

  const load = (offset: number) => {
    setBusy(true); setError('');
    const forKey = key;
    gallery({ kind, class: cls, dept, subject }, offset)
      .then((g) => {
        if (forKey !== loadedFor.current) return; // the filters changed while this page was on its way
        setItems((xs) => (offset === 0 ? g.items : [...xs, ...g.items.filter((x) => !xs.some((y) => y.id === x.id))]));
        setMeta({ total: g.total, kinds: g.kinds, classes: g.classes, departments: g.departments, subjects: g.subjects, next: g.next });
      })
      .catch((e) => setError(String(e?.message || e)))
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    document.title = 'Diagrams, graphs and schematics · Living Engineering';
    if (loadedFor.current === key) return;
    loadedFor.current = key;
    setItems([]); setMeta(null);
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => { document.title = 'Living Engineering'; }, []);

  // the next page when the end of the list comes near
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === 'undefined' || meta?.next == null || busy) return;
    const io = new IntersectionObserver((es) => { if (es[0]?.isIntersecting && meta?.next != null) load(meta.next); }, { root: document.getElementById('site-main'), rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.next, busy, key]);

  const set = (next: { kind?: string; class?: number; dept?: string; subject?: string }) => {
    const p = new URLSearchParams();
    if (next.kind) p.set('kind', next.kind);
    if (next.dept) p.set('dept', next.dept);
    if (next.class) p.set('class', String(next.class));
    if (next.subject) p.set('subject', next.subject);
    navigate(`/diagrams${p.toString() ? `?${p}` : ''}`, true);
  };
  const kinds = meta ? KIND_ORDER.filter((k) => (meta.kinds[k] ?? 0) > 0 || k === kind) : [];
  const all = meta ? Object.values(meta.kinds).reduce((s, n) => s + (n ?? 0), 0) : 0;

  return (
    <div className="site-page sr-page">
      <header className="sr-gal-head">
        <span className="sr-postit">Gallery</span>
        <h1>Diagrams, graphs and charts</h1>
        <p className="sr-lede">Every figure in the books, the ones that move best first. Pick one to see it large, or bring its page alive.</p>
      </header>

      {!kind && !cls && !dept && !subject && <DeskRow />}

      <div className="sr-filters" role="group" aria-label="Filters">
        {meta ? (
          <ChipChoice legend="Kind" name="kind" value={kind ?? ''} onChange={(v) => set({ kind: v || undefined, class: cls, dept, subject })}
            options={[{ value: '', label: 'All', count: all }, ...kinds.map((k) => ({ value: k, label: KIND_LABEL[k], count: meta.kinds[k] ?? 0, icon: KIND_ICON[k] }))]} />
        ) : <div className="sr-kinds-wait" aria-hidden="true" />/* keeps the kinds' room while they load, so the filters below do not jump */}
        <div className="sr-selects">
          <Select label="Department" value={dept ?? ''} onChange={(v) => set({ kind, class: cls, dept: v || undefined, subject })}>
            <option value="">Any department</option>
            {(meta?.departments ?? []).map((d) => <option key={d} value={d}>{DEPT_MAP[d]?.label ?? d.toUpperCase()}</option>)}
          </Select>
          <Select label="Subject" value={subject ?? ''} onChange={(v) => set({ kind, class: cls, dept, subject: v || undefined })}>
            <option value="">Any subject</option>
            {(meta?.subjects ?? []).map((s) => <option key={s} value={s}>{SUBJECT_LABEL[s]}</option>)}
          </Select>
        </div>
      </div>

      {meta && <p className="sr-total" aria-live="polite">{meta.total.toLocaleString('en-IN')} {meta.total === 1 ? 'figure' : 'figures'}</p>}
      {error && <div className="sr-note-card" role="alert"><b>The gallery did not load.</b><span>{error}</span></div>}
      {items.length > 0 && <ul className="sr-tiles sr-gallery">{items.map((f) => <FigureTile key={f.id} f={f} headingLevel={2} />)}</ul>}
      {meta && !items.length && !busy && <p className="sr-empty-line">No figures fit these filters yet. More books are being added.</p>}
      <div ref={more} className="sr-more">
        {busy && <Working text="Fetching more figures…" />}
        {!busy && meta?.next != null && <button type="button" className="secondary" onClick={() => load(meta.next!)}>Show more</button>}
      </div>
    </div>
  );
}
