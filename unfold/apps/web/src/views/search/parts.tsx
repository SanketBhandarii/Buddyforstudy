// Pieces the search page, the gallery and a figure's page share: the kind of a figure as an icon and a word, the mark
// for figures that move well, a figure as a pinned card, a choice of filters, and the paper-and-pencil loading note.
import type { ReactNode } from 'react';
import type { LibFigureKind } from '@living-book/scene';
import { Icon } from '../../components/Icon';
import { Link } from '../../lib/nav';
import { deskForFigure } from '../../desk/catalog';
import { DeskMark } from '../../desk/parts';
import { KIND_ICON, KIND_LABEL, SUBJECT_LABEL, movesWell, type BookCredit, type FigureCard } from '../../lib/search';

export function KindTag({ kind, small }: { kind: LibFigureKind; small?: boolean }) {
  const ic = KIND_ICON[kind] ?? KIND_ICON.other;
  return <span className={`sr-kind ${small ? 'small' : ''}`}><Icon name={ic.name} d={ic.d} size={small ? 15 : 17} />{KIND_LABEL[kind] ?? 'Figure'}</span>;
}

/** A star and words, never colour alone: this figure has something to vary and watch. */
export function MovesWell({ simScore }: { simScore: number }) {
  if (!movesWell(simScore)) return null;
  return <span className="sr-moves" title="Something in this figure can be changed and watched"><Icon name="star" size={15} />Moves well</span>;
}

/** 'Science · Class 10 · Ch. 4: ...'. A book without a class shows its level ('College') from `grade`. */
export const fromLine = (f: { bookTitle?: string; classLevel?: number; grade?: string; subject?: string; chapter?: number; chapterTitle?: string }, withChapter = false) =>
  [f.subject ? SUBJECT_LABEL[f.subject as keyof typeof SUBJECT_LABEL] ?? f.bookTitle : f.bookTitle, f.grade ?? (f.classLevel ? `Class ${f.classLevel}` : ''), withChapter && f.chapterTitle ? `Ch. ${f.chapter}: ${f.chapterTitle}` : ''].filter(Boolean).join(' · ');

export function FigureTile({ f, headingLevel = 3 }: { f: FigureCard; headingLevel?: 2 | 3 }) {
  const H = `h${headingLevel}` as 'h2' | 'h3';
  return (
    <li className="sr-tile">
      <Link to={f.url} className="sr-tile-link">
        <span className="sr-tile-pic">
          <img src={f.thumbUrl} alt="" loading="lazy" decoding="async" width={f.w} height={f.h} />
        </span>
        <span className="sr-tile-tags"><KindTag kind={f.kind} small /><MovesWell simScore={f.simScore} />{deskForFigure(f) && <DeskMark />}</span>
        <H className="sr-tile-title">{f.title}</H>
        <span className="sr-tile-from">{[fromLine(f), f.credit].filter(Boolean).join(' · ')}</span>
      </Link>
    </li>
  );
}

export type ChoiceOption = { value: string; label: string; count?: number; icon?: { name?: string; d?: string } };
/** A row of chips that behaves as one choice (radio buttons drawn as chips). */
export function ChipChoice({ legend, name, options, value, onChange }: { legend: string; name: string; options: ChoiceOption[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="sr-chips">
      <legend>{legend}</legend>
      <div className="sr-chip-row">
        {options.map((o) => (
          <label key={o.value} className={`sr-chip ${value === o.value ? 'on' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.icon && <Icon name={o.icon.name} d={o.icon.d} size={16} />}
            <span>{o.label}</span>
            {o.count !== undefined && <span className="sr-count">{o.count}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="sr-select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </label>
  );
}

export function Working({ text }: { text: string }) {
  return (
    <div className="sr-working" role="status">
      <svg viewBox="0 0 120 40" aria-hidden="true" className="sr-scribble"><path d="M4 30c10-18 18-18 24 0s14 18 22 0 16-18 24 0 14 18 22 0 12-12 20-8" /></svg>
      <span>{text}</span>
    </div>
  );
}

/** The book's own credit line, its open licence (linked) when it has one, and a link to the original. Every book
 *  brings its own: nothing here assumes which publisher it is. */
export function Credit({ credit, sourceUrl, licence, licenceUrl }: BookCredit) {
  if (!credit && !licence) return null;
  const licenceShown = licence && credit?.includes(licence);
  return (
    <span className="sr-credit">
      {credit}
      {licence && licenceUrl && <> · <a href={licenceUrl} target="_blank" rel="noreferrer license">{licenceShown ? 'licence' : licence}</a></>}
      {licence && !licenceUrl && !licenceShown && <> · {licence}</>}
      {sourceUrl && <> · <a href={sourceUrl} target="_blank" rel="noreferrer">source</a></>}
    </span>
  );
}
