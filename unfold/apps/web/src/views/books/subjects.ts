// What the shelves know about engineering departments and subjects without asking a browser for anything:
// which subjects share a shelf, how each subject looks (paper colour, pattern, and glyph), which department
// shelves a book stands on, and a deterministic small number for book height/lean.
import type { LibBook, LibDepartment, LibSubject } from '@living-book/scene';

export const DEPARTMENTS: { id: LibDepartment; label: string; short: string }[] = [
  { id: 'cse', label: 'Computer Science & Engineering', short: 'CSE' },
  { id: 'it', label: 'Information Technology', short: 'IT' },
  { id: 'me', label: 'Mechanical Engineering', short: 'ME' },
  { id: 'ee', label: 'Electrical Engineering', short: 'EE' },
  { id: 'ece', label: 'Electronics & Communication', short: 'ECE' },
  { id: 'ce', label: 'Civil Engineering', short: 'CE' },
  { id: 'che', label: 'Chemical Engineering', short: 'ChE' },
];

export const DEPT_MAP: Record<LibDepartment, { label: string; short: string }> = Object.fromEntries(
  DEPARTMENTS.map((d) => [d.id, { label: d.label, short: d.short }]),
) as Record<LibDepartment, { label: string; short: string }>;

type Classed = Pick<LibBook, 'classLevel' | 'department' | 'departments'> & { classLevels?: number[] };

/** A book stands on the shelf of its own class and, for a few, of other classes too. */
export const onShelfOf = (b: Classed, cls: number) => b.classLevel === cls || !!b.classLevels?.includes(cls);

/** A book belongs to an engineering department if its primary department, departments list, or collection matches. */
export const inDepartment = (b: Pick<LibBook, 'department' | 'departments' | 'collection'>, dept: string) =>
  b.department === dept || !!b.departments?.includes(dept as LibDepartment) || b.collection === dept;

// ---- how a subject looks: a shelf it stands on, a paper colour and a pattern (never colour alone), a glyph

export type ShelfGroup = { key: string; label: string; subjects: LibSubject[] };
export const SHELF_GROUPS: ShelfGroup[] = [
  { key: 'systems', label: 'Systems & Networks', subjects: ['computer-networks', 'operating-systems', 'computer-architecture', 'information-security'] },
  { key: 'software', label: 'Data, AI & Software', subjects: ['data-structures', 'dbms', 'artificial-intelligence', 'software-engineering', 'computer-science'] },
  { key: 'mechanics', label: 'Mechanics & Thermo', subjects: ['mechanics', 'thermodynamics', 'strength-of-materials', 'fluid-mechanics', 'heat-transfer'] },
  { key: 'electrical', label: 'Circuits & Signals', subjects: ['circuits', 'electronics', 'signals-systems', 'electromagnetics', 'control-systems', 'power-systems'] },
  { key: 'civil', label: 'Civil & Structures', subjects: ['structural-analysis', 'geotechnical', 'infrastructure'] },
  { key: 'chemical', label: 'Chemical & Process', subjects: ['process-control', 'transport-phenomena', 'reaction-engineering'] },
  { key: 'maths', label: 'Maths & Physics', subjects: ['maths', 'physics', 'chemistry', 'science'] },
  { key: 'more-sci', label: 'General & Core', subjects: ['biology', 'evs', 'social-science', 'history', 'geography', 'civics', 'economics', 'english', 'hindi'] },
];

/** `look` picks the colour and pattern in books.css; `glyph` is a small icon drawn at the top of the spine. */
export const SUBJECT_LOOK: Record<LibSubject, { look: string; glyph: string; short: string }> = {
  'computer-networks': { look: 'grid', glyph: 'M6 6h4v4H6zM14 6h4v4h-4zM10 15h4v4h-4zM10 8h4M8 10l3 5M16 10l-3 5', short: 'Networks' },
  'operating-systems': { look: 'bands', glyph: 'M6 6h12v12H6zM9 9h6v6H9zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3', short: 'OS' },
  dbms: { look: 'bubbles', glyph: 'M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3', short: 'DBMS' },
  'data-structures': { look: 'dots', glyph: 'M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM11 8l-4 7M13 8l4 7', short: 'DSA' },
  'computer-architecture': { look: 'stripes', glyph: 'M4 8h16M4 12h16M4 16h16M8 4v16M16 4v16', short: 'Arch.' },
  'artificial-intelligence': { look: 'waves', glyph: 'M12 4a4 4 0 0 1 4 4c0 2-1.5 3-1.5 4.5V15h-5v-2.5C9.5 11 8 10 8 8a4 4 0 0 1 4-4zM9 18h6M10 21h4', short: 'AI' },
  'software-engineering': { look: 'grid', glyph: 'M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14', short: 'Soft. Eng.' },
  'information-security': { look: 'stripes', glyph: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z', short: 'Security' },
  'computer-science': { look: 'grid', glyph: 'M4 6h16v10H4zM8 19h8M12 16v3', short: 'CS' },
  mechanics: { look: 'stripes', glyph: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1', short: 'Mechanics' },
  thermodynamics: { look: 'waves', glyph: 'M12 3v12M9 15a3 3 0 1 0 6 0M7 6h3M7 10h3M14 8c2 0 3 1.5 3 3', short: 'Thermo' },
  'fluid-mechanics': { look: 'waves', glyph: 'M3 9c3-2 6 2 9 0s6 2 9 0M3 15c3-2 6 2 9 0s6 2 9 0', short: 'Fluids' },
  'strength-of-materials': { look: 'bands', glyph: 'M4 9h16M4 15h16M8 9v6M16 9v6M2 12h2M20 12h2', short: 'SOM' },
  'heat-transfer': { look: 'bubbles', glyph: 'M6 18c0-4 3-5 3-9 0-2-1-3-1-5M12 18c0-4 3-5 3-9 0-2-1-3-1-5M18 18c0-4 3-5 3-9', short: 'Heat' },
  circuits: { look: 'bands', glyph: 'M3 12h4l2-4 3 8 3-8 2 4h4', short: 'Circuits' },
  electromagnetics: { look: 'waves', glyph: 'M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0M12 4v16', short: 'EM Fields' },
  'signals-systems': { look: 'waves', glyph: 'M3 12h2l2-6 3 12 3-12 2 9 2-3h4', short: 'Signals' },
  electronics: { look: 'dots', glyph: 'M8 6v12l8-6-8-6zM16 6v12M3 12h5M16 12h5', short: 'Electronics' },
  'control-systems': { look: 'grid', glyph: 'M4 17h16M6 17c1-8 4-10 7-6s4 3 6-4', short: 'Control' },
  'power-systems': { look: 'bands', glyph: 'M13 3L5 14h6l-1 7 8-11h-6z', short: 'Power' },
  'structural-analysis': { look: 'stripes', glyph: 'M3 18h18M5 18l7-12 7 12M8.5 12h7M12 6v12', short: 'Structures' },
  geotechnical: { look: 'dots', glyph: 'M3 9h18M3 14h18M3 19h18M7 11.5h.01M14 11.5h.01M10 16.5h.01', short: 'Geotech' },
  infrastructure: { look: 'stripes', glyph: 'M4 19h16M6 19V9l6-4 6 4v10M10 19v-5h4v5', short: 'Infra.' },
  'process-control': { look: 'bubbles', glyph: 'M6 18V8l6-4 6 4v10H6zM9 12h6M12 9v6', short: 'Process' },
  'transport-phenomena': { look: 'waves', glyph: 'M4 7h12l-3-3M20 17H8l3 3M4 12h16', short: 'Transport' },
  'reaction-engineering': { look: 'bubbles', glyph: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9', short: 'Reactions' },
  maths: { look: 'grid', glyph: 'M4 7c2-1.5 4-2 16-1M9 6.5c0 5-1 9.5-3 13M15 6.5c-.5 5 0 9.5 2.5 12.5', short: 'Maths' },
  science: { look: 'bands', glyph: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9', short: 'Science' },
  physics: { look: 'bands', glyph: 'M13 3L5 14h6l-1 7 8-11h-6z', short: 'Physics' },
  chemistry: { look: 'bubbles', glyph: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3', short: 'Chem.' },
  biology: { look: 'leaf', glyph: 'M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8', short: 'Bio.' },
  evs: { look: 'leaf', glyph: 'M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8', short: 'Env.' },
  'social-science': { look: 'stripes', glyph: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18', short: 'Social' },
  history: { look: 'stripes', glyph: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', short: 'History' },
  geography: { look: 'stripes', glyph: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', short: 'Geo.' },
  civics: { look: 'stripes', glyph: 'M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18M12 4l9 5H3z', short: 'Ethics' },
  economics: { look: 'stripes', glyph: 'M5 19V10M12 19V5M19 19v-6M3 19h18', short: 'Econ.' },
  english: { look: 'dots', glyph: 'M5 6V4h14v2M12 4v16M9 20h6', short: 'Comm.' },
  hindi: { look: 'waves', glyph: 'M4 6h16M8 6v4a3 3 0 0 0 6 0M14 6v14', short: 'Hindi' },
};

/** A small number that stays the same for a book, so its height and lean do not change between visits. */
export function bookHash(id: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}
