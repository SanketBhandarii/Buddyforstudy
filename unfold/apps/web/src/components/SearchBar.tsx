// The search box in every header (public pages, the app, the homepage). While the reader types it suggests concepts,
// diagrams, chapters and books, grouped, from the server's word index (no model call, so it keeps up with typing).
// Empty, it offers the last few searches and a few to try. It is an ARIA combobox: the focus stays in the box, the
// arrow keys move through the list, Enter opens the chosen one (or searches the words), Escape closes the list.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { navigate } from '../lib/nav';
import { EXAMPLES, KIND_ICON, TYPE_ICON, TYPE_LABEL, forgetSearches, recentSearches, rememberSearch, suggest, type Suggestion } from '../lib/search';
import { Icon } from './Icon';
import '../search.css';

type Option = { key: string; group: string; label: string; text: string; hint?: string; url: string; icon: { name?: string; d?: string }; remember?: string };

const cache = new Map<string, Suggestion[]>();

/** Bold the parts of a name that the reader typed. */
function marked(text: string, q: string): ReactNode {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return text;
  const lower = text.toLowerCase();
  const spans: [number, number][] = [];
  for (const w of words) { let at = lower.indexOf(w); while (at >= 0) { spans.push([at, at + w.length]); at = lower.indexOf(w, at + w.length); } }
  if (!spans.length) return text;
  spans.sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = [];
  let pos = 0;
  spans.forEach(([s, e], i) => { if (s < pos) return; if (s > pos) out.push(text.slice(pos, s)); out.push(<b key={i}>{text.slice(s, e)}</b>); pos = e; });
  out.push(text.slice(pos));
  return out;
}

export function SearchBar({ initial = '', autoFocus = false }: { initial?: string; autoFocus?: boolean }) {
  const id = useId().replace(/:/g, '');
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLFormElement>(null);

  // suggestions for what is typed: a short pause, the last request wins
  useEffect(() => {
    const text = q.trim();
    if (!text) { setItems([]); return; }
    if (!open) return; // closed: keep the list, so the arrow keys find it again at once
    const hit = cache.get(text.toLowerCase());
    if (hit) { setItems(hit); return; }
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      suggest(text, ctl.signal).then((s) => { cache.set(text.toLowerCase(), s); if (cache.size > 200) cache.delete(cache.keys().next().value!); setItems(s); }).catch(() => {});
    }, 90);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, open]);

  const options: Option[] = useMemo(() => {
    const text = q.trim();
    if (!text) {
      return [
        ...recent.map((r, i) => ({ key: `r${i}`, group: 'Recent searches', label: r, text: r, url: `/search?q=${encodeURIComponent(r)}`, icon: { name: 'clock' }, remember: r })),
        ...EXAMPLES.filter((e) => !recent.includes(e)).slice(0, recent.length ? 3 : 5).map((e, i) => ({ key: `e${i}`, group: 'Try', label: e, text: e, url: `/search?q=${encodeURIComponent(e)}`, icon: { name: 'search' }, remember: e })),
      ];
    }
    return items.map((s, i) => ({
      key: `s${i}`, group: TYPE_LABEL[s.type] ?? 'More', label: s.text, text: s.text, hint: s.hint, url: s.url ?? `/search?q=${encodeURIComponent(s.text)}`,
      icon: s.type === 'figure' && s.figureKind ? KIND_ICON[s.figureKind] : { name: TYPE_ICON[s.type] ?? 'search' },
      remember: s.type === 'concept' || s.type === 'query' ? s.text : undefined,
    }));
  }, [q, items, recent]);

  useEffect(() => { setActive(-1); }, [options]);
  // tell a screen reader how many suggestions there are, once the list settles
  useEffect(() => {
    if (!open) { setStatus(''); return; }
    const t = window.setTimeout(() => setStatus(options.length ? `${options.length} suggestion${options.length === 1 ? '' : 's'}. Use the up and down arrows to choose.` : q.trim() ? 'No suggestions. Press Enter to search.' : ''), 350);
    return () => clearTimeout(t);
  }, [options, open, q]);

  // close when the reader clicks or taps somewhere else
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);

  const choose = (o: Option) => {
    if (o.remember) rememberSearch(o.remember); else if (q.trim()) rememberSearch(q);
    setOpen(false);
    input.current?.blur();
    navigate(o.url);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && options[active]) { choose(options[active]!); return; }
    const text = q.trim();
    if (!text) { input.current?.focus(); setOpen(true); return; }
    rememberSearch(text);
    setOpen(false);
    input.current?.blur();
    navigate(`/search?q=${encodeURIComponent(text)}`);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (!options.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      // -1 is the box itself: past the last option the choice goes back to the words typed
      setActive((a) => { const n = a + step; return n >= options.length ? -1 : n < -1 ? options.length - 1 : n; });
    } else if (e.key === 'Escape') {
      if (open && (options.length || q)) { e.preventDefault(); setOpen(false); setActive(-1); }
      else if (q) { e.preventDefault(); setQ(''); }
    } else if (e.key === 'Tab') setOpen(false);
  };
  const activeId = active >= 0 && options[active] ? `${id}-o${active}` : undefined;
  const showList = open && options.length > 0;

  // the options, in their groups
  const groups: { name: string; list: { o: Option; i: number }[] }[] = [];
  options.forEach((o, i) => { const g = groups.find((x) => x.name === o.group); if (g) g.list.push({ o, i }); else groups.push({ name: o.group, list: [{ o, i }] }); });

  return (
    <form ref={wrap} className={`search-bar ${showList ? 'is-open' : ''}`} role="search" onSubmit={submit} aria-label="Search the books">
      <Icon name="search" size={20} />
      <input
        ref={input} type="search" value={q} placeholder="Search a concept or a diagram" aria-label="Search a concept or a diagram"
        autoFocus={autoFocus} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        role="combobox" aria-expanded={showList} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={activeId}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => { setRecent(recentSearches()); setOpen(true); }}
        onKeyDown={onKey}
      />
      {q && (
        <button type="button" className="sb-clear" aria-label="Clear the search" onClick={() => { setQ(''); setOpen(true); input.current?.focus(); }}>
          <Icon name="close" size={18} />
        </button>
      )}
      <div id={`${id}-list`} role="listbox" aria-label="Suggestions" className="sb-pop" hidden={!showList}>
        {groups.map((g, gi) => (
          <div role="group" aria-labelledby={`${id}-g${gi}`} key={g.name} className="sb-group">
            <div className="sb-group-name" id={`${id}-g${gi}`} role="presentation">
              {g.name}
              {g.name === 'Recent searches' && (
                <button type="button" className="sb-forget" onMouseDown={(e) => e.preventDefault()} onClick={() => { forgetSearches(); setRecent([]); input.current?.focus(); }}>Clear</button>
              )}
            </div>
            {g.list.map(({ o, i }) => (
              <div
                key={o.key} id={`${id}-o${i}`} role="option" aria-selected={i === active} className={`sb-opt ${i === active ? 'is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)} onMouseMove={() => { if (active !== i) setActive(i); }}
              >
                <span className="sb-ic" aria-hidden="true"><Icon name={o.icon.name} d={o.icon.d} size={18} /></span>
                <span className="sb-text">
                  <span className="sb-label">{q.trim() ? marked(o.label, q) : o.label}</span>
                  {o.hint && <span className="sb-hint">{o.hint}</span>}
                </span>
              </div>
            ))}
          </div>
        ))}
        {q.trim() && (
          <div role="presentation" className="sb-foot">Press Enter to search for "{q.trim()}"</div>
        )}
      </div>
      <span className="sb-sr" role="status" aria-live="polite">{status}</span>
    </form>
  );
}
