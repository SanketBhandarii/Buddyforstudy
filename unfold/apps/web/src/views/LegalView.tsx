// The public trust pages: /privacy, /terms and /parents. The words live in content/legal.ts; this view lays them out
// as a sheet of notebook paper inside the site's own frame (SiteShell: header, search, accessibility button, footer).
// SiteShell's main scrolls (html and body do not scroll in this app), so a section link scrolls inside it.
import { useEffect } from 'react';
import { Link } from '../lib/nav';
import { SiteShell } from '../components/SiteShell';
import { Icon } from '../components/Icon';
import { LEGAL_ORDER, LEGAL_PAGES, type LegalBlock, type LegalPageId } from '../content/legal';
import '../legal.css';

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === 'string') return <p>{block}</p>;
  return <ul>{block.map((item, i) => <li key={i}>{item}</li>)}</ul>;
}

export function LegalView({ page }: { page: LegalPageId }) {
  const doc = LEGAL_PAGES[page];

  useEffect(() => {
    document.title = `${doc.title} · Unfold`;
    const id = location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50);
    else document.getElementById('site-main')?.scrollTo(0, 0);
    return () => { document.title = 'Unfold'; };
  }, [doc]);

  return (
    <SiteShell place="legal">
      <div className="legal">
        <nav className="legal-nav" aria-label="Trust and safety pages">
          {LEGAL_ORDER.map((id) => (
            <Link key={id} to={LEGAL_PAGES[id].path} aria-current={id === page ? 'page' : undefined}>{LEGAL_PAGES[id].navLabel}</Link>
          ))}
          <Link to="/settings/data">Your data</Link>
        </nav>

        <article className="legal-sheet" aria-labelledby="legal-title">
          <h1 id="legal-title">{doc.title}</h1>
          <p className="legal-updated">Last updated: <time>{doc.updated}</time></p>
          <p className="legal-intro">{doc.intro}</p>

          {(page === 'privacy' || page === 'parents') && (
            <p className="legal-callout"><Icon name="shield" size={22} /><span>To see what we keep about you and to delete it, open <Link to="/settings/data">Your data</Link>.</span></p>
          )}

          <nav className="legal-toc" aria-labelledby="legal-toc-title">
            <h2 id="legal-toc-title">On this page</h2>
            <ol>
              {doc.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.heading}</a></li>)}
            </ol>
          </nav>

          {doc.sections.map((s) => (
            <section key={s.id} id={s.id} className="legal-section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{s.heading}</h2>
              {s.body.map((b, i) => <Block key={i} block={b} />)}
            </section>
          ))}
        </article>
      </div>
    </SiteShell>
  );
}
