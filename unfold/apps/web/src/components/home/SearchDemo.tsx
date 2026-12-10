// Search, shown by doing it: when this part comes into view the box types "ohm ka niyam" (Hinglish for "Ohm's law"),
// and what the search suggests for those words appears under it, from the live suggestions (GET /api/search/suggest:
// words only, no model call), among them the circuit of the page the story began with. Under it, a few real diagrams
// from the gallery. The box is a real search box: Enter opens /search with the words.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, navigate } from '../../lib/nav';
import { Icon } from '../Icon';
import { useInView, useMotionOK } from './motion';
import { OHM } from './ohm';

const WORDS = 'ohm ka niyam';
type Suggestion = { type: string; id: string; text: string; url: string; hint?: string; thumbUrl?: string };
type Figure = { id: string; title: string; thumbUrl: string; url: string; bookTitle?: string; grade?: string };

export function SearchDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const motionOK = useMotionOK();
  const seen = useInView(ref, { once: true, threshold: 0.35 });
  const [typed, setTyped] = useState(motionOK ? 0 : WORDS.length);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Suggestion[] | null>(null);
  const [figs, setFigs] = useState<{ items: Figure[]; total: number } | null>(null);

  // type the words once, the way a student would
  useEffect(() => {
    if (!seen) return;
    if (!motionOK) { setTyped(WORDS.length); return; }
    let i = 0, timer = 0;
    const next = () => { i++; setTyped(i); if (i < WORDS.length) timer = window.setTimeout(next, 85 + Math.random() * 70); };
    timer = window.setTimeout(next, 500);
    return () => clearTimeout(timer);
  }, [seen, motionOK]);

  // when they are typed: what the search suggests for them (asked once)
  const done = typed >= WORDS.length && seen;
  useEffect(() => {
    if (!done || found) return;
    fetch(`/api/search/suggest?q=${encodeURIComponent(WORDS)}`).then((r) => (r.ok ? r.json() : null)).then((j: { suggestions?: Suggestion[] } | null) => {
      const s = j?.suggestions ?? [];
      // the idea itself, and its diagrams: the page's own circuit first
      const idea = s.find((x) => x.type === 'concept');
      const pics = s.filter((x) => x.type === 'figure' && x.thumbUrl).sort((a, b) => Number(b.id.startsWith(OHM.pageId)) - Number(a.id.startsWith(OHM.pageId))).slice(0, 2);
      setFound([...(idea ? [idea] : []), ...pics]);
    }).catch(() => setFound([]));
  }, [done, found]);

  // a few diagrams from the gallery
  useEffect(() => {
    if (!seen) return;
    fetch('/api/figures?kind=diagram&class=10&limit=6').then((r) => (r.ok ? r.json() : null)).then((j: { items?: Figure[]; total?: number } | null) => {
      if (j?.items?.length) setFigs({ items: j.items.filter((f) => f.thumbUrl).slice(0, 6), total: j.total ?? 0 });
    }).catch(() => {});
  }, [seen]);

  const go = (e: FormEvent) => { e.preventDefault(); const text = (q || WORDS).trim(); if (text) navigate(`/search?q=${encodeURIComponent(text)}`); };
  return (
    <section className="hm-section hm-search" id="search" aria-labelledby="hm-search-title">
      <header className="hm-head reveal">
        <span className="postit hm-kicker">Search</span>
        <h2 id="hm-search-title">Find anything, in your own words<span className="marker-dot">.</span></h2>
        <p className="hm-head-line">Type the way you talk: English, Hindi or Hinglish. One box finds the idea, the page and the diagram.</p>
      </header>
      <div className="hm-search-grid">
      <div ref={ref} className="hm-search-card">
        <span className="tape" aria-hidden="true" />
        <form className="hm-search-form" role="search" onSubmit={go}>
          <Icon name="search" size={26} />
          <span className="hm-search-field">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search a concept, a diagram or a chapter" enterKeyHint="search" />
            {!q && <span className="hm-search-ghost" aria-hidden="true">{WORDS.slice(0, typed)}{!done && motionOK && <span className="caret" />}</span>}
          </span>
          <button type="submit" className="primary hm-search-go">Search</button>
        </form>
        <p className={`hm-search-heard ${done ? 'is-on' : ''}`}><Icon name="globe" size={18} /> “ohm ka niyam” is Hinglish for “Ohm's law”.</p>
        <ul className={`hm-found ${found?.length ? 'is-on' : ''}`} aria-live="polite" aria-label="What the search finds">
          {found?.map((s) => (
            <li key={s.id} className={`hm-found-${s.type}`}>
              <Link to={s.url}>
                {s.thumbUrl ? <img src={s.thumbUrl} alt="" loading="lazy" decoding="async" /> : <Icon name="bookOpen" size={26} />}
                <span><b>{s.text}</b>{s.hint && <span className="muted">{s.hint}</span>}</span>
                {s.id.startsWith(OHM.pageId) && <span className="postit hm-found-note">the page you saw at the top</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="hm-gallery">
        <h3>The diagrams gallery</h3>
        <p className="muted">Every figure, graph and diagram of the books, in one place. Each one opens its page, ready to come alive.</p>
        {figs && (
          <ul className="hm-gallery-row">
            {figs.items.map((f) => (
              <li key={f.id}><Link to={f.url}><img src={f.thumbUrl} alt="" loading="lazy" decoding="async" /><span>{f.title}</span></Link></li>
            ))}
          </ul>
        )}
        <Link to="/diagrams" className="secondary"><Icon name="grid" size={20} /> Open the diagrams</Link>
      </div>
      </div>
    </section>
  );
}
