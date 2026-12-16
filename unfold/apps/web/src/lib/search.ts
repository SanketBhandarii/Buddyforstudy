// The search, the gallery and one figure, as the server sends them (apps/server/src/search/*), plus what the search
// screens keep on this device: the last few searches.
import type { LibDepartment, LibFigureKind, LibSource, LibSubject, SearchDocType, SearchHit, SearchSuggestion } from '@living-book/scene';
import { apiUrl } from './net';

/** `grade` is 'Class 10', or the level of a book without a class ('College'); older servers do not send it. */
export type Place = { bookId: string; bookTitle: string; classLevel: number; grade?: string; subject: LibSubject; chapter: number; chapterTitle: string; url: string };
/** A book's own credit, licence and source, shown under anything taken from its pages. */
export type BookCredit = { credit?: string; sourceUrl?: string; licence?: string; licenceUrl?: string };
export type Hit = SearchHit & BookCredit & {
  aliveUrl?: string; pageUrl?: string; imageUrl?: string; w?: number; h?: number; label?: string;
  source?: LibSource; series?: string; ready?: boolean; grade?: string; places?: Place[]; pages?: number; figures?: number; matched?: string;
};
export type Suggestion = SearchSuggestion & { thumbUrl?: string; figureKind?: LibFigureKind; id?: string };
export type Results = {
  query: string;
  understood?: { text: string; language: string; intent: 'concept' | 'figure' | 'book' | 'question' };
  hits: Hit[];
  groups: Partial<Record<SearchDocType, Hit[]>>;
  learnNext: SearchSuggestion[];
  didYouMean?: string;
  canMake: boolean;
  ms: number;
  error?: string;
  /** the query was held back by the child-safety check: say this kindly instead of "no results" */
  notice?: string;
  code?: string;
};
export type FigureCard = {
  id: string; title: string; kind: LibFigureKind; simScore: number; label?: string; thumbUrl: string; imageUrl: string; w: number; h: number;
  bookId: string; bookTitle?: string; classLevel?: number; grade?: string; subject?: LibSubject; chapter: number; chapterTitle?: string; pageId: string; lessonId?: string;
  url: string; aliveUrl: string; pageUrl: string; credit?: string;
};
export type Gallery = { items: FigureCard[]; total: number; kinds: Partial<Record<LibFigureKind, number>>; classes: number[]; departments?: LibDepartment[]; subjects: LibSubject[]; next: number | null };
export type FigurePage = { figure: FigureCard & BookCredit & { caption?: string; shows?: string; simIdea?: string; concepts: string[]; publisher?: string }; related: FigureCard[] };
export type Filters = { class?: number; dept?: LibDepartment; subject?: LibSubject; type?: 'concept' | 'figure' | 'page' | 'chapter' | 'book'; kind?: LibFigureKind };

function normalizeUrls(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(normalizeUrls);
  if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === 'string' && (k === 'thumbUrl' || k === 'imageUrl' || k === 'coverUrl')) {
        (v as Record<string, unknown>)[k] = apiUrl(val);
      } else if (val && typeof val === 'object') {
        normalizeUrls(val);
      }
    }
  }
  return v;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as any)?.error || `The search did not answer (${r.status}).`);
  return normalizeUrls(j) as T;
}
const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v));
  return p.toString();
};

export const suggest = (q: string, signal?: AbortSignal) => getJson<{ suggestions: Suggestion[] }>(`/api/search/suggest?${qs({ q })}`, signal).then((r) => r.suggestions);
export const search = (q: string, f: Filters, signal?: AbortSignal) => getJson<Results>(`/api/search?${qs({ q, class: f.class, dept: f.dept, subject: f.subject, type: f.type, kind: f.kind })}`, signal);
export const gallery = (f: { kind?: string; class?: number; dept?: string; subject?: string }, offset: number, signal?: AbortSignal) => getJson<Gallery>(`/api/figures?${qs({ kind: f.kind, class: f.class, dept: f.dept, subject: f.subject, offset, limit: 24 })}`, signal);
export const figure = (id: string, signal?: AbortSignal) => getJson<FigurePage>(`/api/figures/${encodeURIComponent(id)}`, signal);

// ---- the words the screens use for kinds, subjects and types

export const KIND_LABEL: Record<LibFigureKind, string> = {
  diagram: 'Diagram', graph: 'Graph', chart: 'Chart', table: 'Table', map: 'Map', photo: 'Photo', illustration: 'Picture',
  circuit: 'Circuit', geometry: 'Geometry', apparatus: 'Experiment', flowchart: 'Flowchart', timeline: 'Timeline', other: 'Figure',
};
/** Icons for the kinds of figure: names from the shared set, or a path of our own on the same 24-unit grid. */
export const KIND_ICON: Record<LibFigureKind, { name?: string; d?: string }> = {
  diagram: { name: 'shapes' }, graph: { name: 'graph' }, chart: { name: 'chart' }, table: { name: 'grid' },
  map: { d: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14' },
  photo: { name: 'camera' }, illustration: { d: 'M4 19l5-7 4 5 3-4 4 6zM15.5 8.5a1.5 1.5 0 1 0 0-.01' },
  circuit: { name: 'bolt' }, geometry: { name: 'ruler' },
  apparatus: { d: 'M9 3h6M10 3v6l-5 10a1.5 1.5 0 0 0 1.4 2h11.2a1.5 1.5 0 0 0 1.4-2l-5-10V3M7.5 15h9' },
  flowchart: { d: 'M4 4h7v5H4zM13 15h7v5h-7zM7.5 9v4h9v2' }, timeline: { d: 'M3 12h18M7 9v6M12 9v6M17 9v6' }, other: { name: 'doc' },
};
export const SUBJECT_LABEL: Record<LibSubject, string> = {
  'computer-networks': 'Computer Networks', 'operating-systems': 'Operating Systems', dbms: 'DBMS',
  'data-structures': 'Data Structures', 'computer-architecture': 'Computer Architecture', 'artificial-intelligence': 'Artificial Intelligence',
  'software-engineering': 'Software Engineering', 'information-security': 'Information Security', 'computer-science': 'Computer Science',
  mechanics: 'Engineering Mechanics', thermodynamics: 'Thermodynamics', 'fluid-mechanics': 'Fluid Mechanics',
  'strength-of-materials': 'Strength of Materials', 'heat-transfer': 'Heat Transfer',
  circuits: 'Circuit Analysis', electromagnetics: 'Electromagnetics', 'signals-systems': 'Signals & Systems',
  electronics: 'Electronics & Devices', 'control-systems': 'Control Systems', 'power-systems': 'Power Systems',
  'structural-analysis': 'Structural Analysis', geotechnical: 'Geotechnical Engineering', infrastructure: 'Infrastructure',
  'process-control': 'Process Control', 'transport-phenomena': 'Transport Phenomena', 'reaction-engineering': 'Reaction Engineering',
  maths: 'Engineering Maths', science: 'Engineering Science', physics: 'Engineering Physics', chemistry: 'Engineering Chemistry', biology: 'Bioengineering', evs: 'Environmental Eng.', 'social-science': 'Social Science',
  history: 'History', geography: 'Geography', civics: 'Ethics & Law', economics: 'Economics', english: 'Communication', hindi: 'Hindi',
};
export const TYPE_LABEL: Record<string, string> = { figure: 'Diagrams', page: 'Pages', chapter: 'Chapters', book: 'Books', concept: 'Concepts', query: 'Searches' };
export const TYPE_ONE: Record<string, string> = { figure: 'Diagram', page: 'Page', chapter: 'Chapter', book: 'Book', concept: 'Concept', query: 'Search', lesson: 'Lesson' };
export const TYPE_ICON: Record<string, string> = { figure: 'shapes', page: 'pages', chapter: 'bookOpen', book: 'book', concept: 'spark', query: 'search', lesson: 'play' };
/** A figure moves well when its simulation score is high: something in it can be varied and watched. */
export const movesWell = (simScore: number) => simScore >= 3;

export const EXAMPLES = ['TCP 3-way handshake', 'Carnot cycle PV diagram', 'RLC resonant circuit', 'Fourier transform signals', 'binary search tree', 'PID feedback loop'];

// ---- recent searches, on this device only

const RECENT_KEY = 'lb.recentSearches';
export function recentSearches(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 6) : []; } catch { return []; }
}
export function rememberSearch(q: string) {
  const t = q.trim().slice(0, 120);
  if (!t) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([t, ...recentSearches().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6))); } catch { /* private mode: nothing is kept */ }
}
export function forgetSearches() { try { localStorage.removeItem(RECENT_KEY); } catch { /* nothing to forget */ } }
