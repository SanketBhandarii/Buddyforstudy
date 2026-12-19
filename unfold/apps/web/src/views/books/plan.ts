// The floor plan of the library, worked out from the catalogue: its wings (one per collection), the bookcases in
// each wing (one per class, or per subject when a collection has no classes), the shelves of a bookcase (subject after
// subject, a bookend before each), and where every book stands. The 3D library and the plain shelves are both drawn
// from this plan, so they always hold the same books in the same order. Nothing here draws anything.
import type { LibCollection, LibDepartment } from '@living-book/scene';
import type { Catalog, ShelfBook } from '../../lib/books';
import { DEPARTMENTS, DEPT_MAP, SHELF_GROUPS, SUBJECT_LOOK, bookHash, inDepartment, onShelfOf } from './subjects';

export type Wing = LibCollection & { places: Place[] };
export type Group = { key: string; label: string; books: ShelfBook[] };
/** One bookcase: a class of a wing, or a part of a wing that has no classes. */
export type Place = {
  key: string;          // 'ncert:10', 'open-textbooks:all'
  wing: string;
  label: string;        // 'Class 10'
  short: string;        // '10': what the picker shows
  cls: number | null;
  groups: Group[];
  books: ShelfBook[];   // every book of the bookcase, in shelf order
  opens: number;        // how many of them open here (their pages, or their chapter list)
};

/** A book we would only list (lib/books.ts isListed; kept here so the plan stays free of the API code). */
const isListed = (b: ShelfBook) => b.source === 'catalogue';
export const isOpenable = (b: ShelfBook) => b.ready || isListed(b) || !!b.chapters[0]?.publisherUrl;

// ---- wings

const KNOWN: Record<string, Omit<LibCollection, 'id'>> = {
  cse: { title: 'Computer Science & Engineering', short: 'CSE', blurb: 'Networks, operating systems, DBMS, data structures, architecture, and AI.', kind: 'open', byClass: false },
  it: { title: 'Information Technology', short: 'IT', blurb: 'Software engineering, web systems, security, databases, and networking.', kind: 'open', byClass: false },
  me: { title: 'Mechanical Engineering', short: 'ME', blurb: 'Statics, dynamics, thermodynamics, fluid mechanics, and heat transfer.', kind: 'open', byClass: false },
  ee: { title: 'Electrical Engineering', short: 'EE', blurb: 'Circuits, electromagnetics, machines, power systems, and control.', kind: 'open', byClass: false },
  ece: { title: 'Electronics & Communication', short: 'ECE', blurb: 'Analog & digital electronics, signals and systems, and electromagnetics.', kind: 'open', byClass: false },
  ce: { title: 'Civil Engineering', short: 'CE', blurb: 'Structural analysis, mechanics, hydraulics, geotechnical, and infrastructure.', kind: 'open', byClass: false },
  che: { title: 'Chemical Engineering', short: 'ChE', blurb: 'Process control, transport phenomena, thermodynamics, and chemical systems.', kind: 'open', byClass: false },
  'open-textbooks': { title: 'Engineering Foundations', short: 'Core', blurb: 'Openly licensed engineering mathematics, physics, and core foundations.', kind: 'open', byClass: false },
};
const DEPT_IDS = new Set<string>(DEPARTMENTS.map((d) => d.id));
/** The collection a book belongs to: its department, its explicit collection, or open textbooks. */
export const collectionOf = (b: ShelfBook) => b.department || b.collection || (b.source === 'catalogue' ? 'famous' : 'open-textbooks');
const wordy = (id: string) => id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** The collections of a catalogue, in shelf order. */
export function collectionsOf(catalog: Catalog): LibCollection[] {
  const used = new Set<string>();
  for (const b of catalog.books) {
    used.add(collectionOf(b));
    for (const d of b.departments ?? []) used.add(d);
  }
  const listed = (catalog.collections ?? []).filter((c) => used.has(c.id));
  const known = new Set(listed.map((c) => c.id));
  const extra = [...used].filter((id) => !known.has(id)).map((id): LibCollection => ({
    id, ...(KNOWN[id] ?? { title: wordy(id), blurb: '', kind: 'open', byClass: false }),
  }));
  return [...listed, ...extra];
}

/** On a shelf: books that open first, then the rest; inside each, by subject and then in the publisher's order. */
const shelfOrder = (a: ShelfBook, b: ShelfBook) => Number(isOpenable(b)) - Number(isOpenable(a)) || a.subject.localeCompare(b.subject) || a.classLevel - b.classLevel || a.id.localeCompare(b.id);

function groupsOf(books: ShelfBook[]): Group[] {
  const taken = new Set<string>();
  const out: Group[] = [];
  for (const g of SHELF_GROUPS) {
    const mine = books.filter((b) => g.subjects.includes(b.subject)).sort(shelfOrder);
    mine.forEach((b) => taken.add(b.id));
    if (mine.length) out.push({ key: g.key, label: g.label, books: mine });
  }
  const rest = books.filter((b) => !taken.has(b.id)).sort(shelfOrder);
  if (rest.length) out.push({ key: 'more', label: 'More', books: rest });
  return out;
}
// Lead with the department's subject shelf. Keep every original volume and retain
// the regular catalogue order within each group and across the remaining shelves.
const firstGroup: Partial<Record<LibDepartment, string>> = {
  cse: 'systems', it: 'software', me: 'mechanics', ce: 'civil',
  ee: 'electrical', ece: 'electrical', che: 'chemical',
};

function place(wing: string, slug: string, label: string, short: string, cls: number | null, books: ShelfBook[]): Place {
  const groups = groupsOf(books);
  const preferred = firstGroup[wing as LibDepartment];
  if (preferred) groups.sort((a, b) => Number(b.key === preferred) - Number(a.key === preferred));
  const ordered = groups.flatMap((g) => g.books);
  return { key: `${wing}:${slug}`, wing, label, short, cls, groups, books: ordered, opens: ordered.filter(isOpenable).length };
}
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all';
/** More books than this in a collection without classes, and it is split into one bookcase per subject. */
const ONE_CASE = 32;

/** The whole plan: every wing with its bookcases. A wing or a bookcase with no books is left out. */
export function planOf(catalog: Catalog): Wing[] {
  return collectionsOf(catalog).map((c): Wing => {
    const isDept = DEPT_IDS.has(c.id);
    const books = catalog.books.filter((b) => (isDept ? inDepartment(b, c.id) : collectionOf(b) === c.id));
    const places: Place[] = [];
    const classed = books.filter((b) => b.classLevel >= 1), free = books.filter((b) => !(b.classLevel >= 1));
    if (c.byClass) {
      for (let n = 1; n <= 12; n++) {
        const mine = classed.filter((b) => onShelfOf(b, n));
        if (mine.length) places.push(place(c.id, String(n), `Class ${n}`, String(n), n, mine));
      }
      const levels = [...new Set(free.map((b) => b.level || 'General'))];
      for (const level of levels) places.push(place(c.id, slugOf(level), level, level, null, free.filter((b) => (b.level || 'General') === level)));
    } else if (books.length <= ONE_CASE) {
      const short = c.short || (isDept ? DEPT_MAP[c.id as LibDepartment].short : 'All');
      if (books.length) places.push(place(c.id, 'all', c.title, short, null, books));
    } else {
      for (const g of groupsOf(books)) places.push(place(c.id, g.key, g.label, g.label, null, g.books));
    }
    return { ...c, places };
  }).filter((w) => w.places.length);
}

export const allPlaces = (wings: Wing[]) => wings.flatMap((w) => w.places);
export const findPlace = (wings: Wing[], key: string | null | undefined) => (key ? allPlaces(wings).find((p) => p.key === key) : undefined);
export const wingOf = (wings: Wing[], p: Place | undefined) => wings.find((w) => w.id === p?.wing);

// ---- the address of a bookcase (plan 5.2: /books?class=N; other wings add ?wing=)

/** What the address asks for: ?dept=<id> or ?wing=<id> picks a department wing; legacy ?class=N also supported. */
export function readAddress(search = location.search): { wing: string | null; cls: number | null; shelf: string | null } {
  const q = new URLSearchParams(search);
  const n = Number(q.get('class'));
  const wing = q.get('dept') || q.get('wing');
  return { wing, cls: Number.isInteger(n) && n >= 1 && n <= 12 ? n : null, shelf: q.get('shelf') };
}
export function addressOf(wings: Wing[], p: Place): string {
  const isDept = DEPT_IDS.has(p.wing);
  const q = new URLSearchParams();
  if (isDept) q.set('dept', p.wing);
  else if (wings[0]?.id !== p.wing) q.set('wing', p.wing);
  if (p.cls) q.set('class', String(p.cls));
  else if (p.key.split(':')[1] !== 'all') q.set('shelf', p.key.slice(p.wing.length + 1));
  const s = q.toString();
  return s ? `/books?${s}` : '/books';
}
/** The bookcase an address names, if the library has it. */
export function placeFromAddress(wings: Wing[], search = location.search): Place | undefined {
  const { wing, cls, shelf } = readAddress(search);
  const w = wings.find((x) => x.id === wing) ?? (wing ? undefined : wings[0]);
  if (!w) return undefined;
  if (cls) return w.places.find((p) => p.cls === cls) ?? nearestClass(w, cls);
  if (shelf) return w.places.find((p) => p.key === `${w.id}:${shelf}`);
  return wing ? w.places[0] : undefined;
}
/** A wing may not have every class: the nearest one it has. */
export function nearestClass(w: Wing, cls: number): Place | undefined {
  const withClass = w.places.filter((p) => p.cls !== null);
  if (!withClass.length) return w.places[0];
  return withClass.reduce((best, p) => (Math.abs(p.cls! - cls) < Math.abs(best.cls! - cls) ? p : best));
}
/** Where a reader arrives: the address, else their remembered department/class in the shelves. */
export function arrivalPlace(wings: Wing[], knownClass: number | null, knownDepartment?: string | null): Place | undefined {
  const asked = placeFromAddress(wings);
  if (asked) return asked;
  if (knownDepartment) {
    const dw = wings.find((w) => w.id === knownDepartment);
    if (dw?.places[0]) return dw.places[0];
  }
  const first = wings[0];
  if (!first) return undefined;
  if (knownClass && first.byClass) return nearestClass(first, knownClass);
  return first.places[0];
}
/** The bookcase a book lives in (its home, for "back to the shelves"): its department or class in its own wing. */
export function homeOf(wings: Wing[], book: Pick<ShelfBook, 'id' | 'classLevel' | 'department'>, prefer?: string | null): Place | undefined {
  const holding = allPlaces(wings).filter((p) => p.books.some((b) => b.id === book.id));
  return holding.find((p) => p.key === prefer) ?? (book.department ? holding.find((p) => p.wing === book.department) : undefined) ?? holding.find((p) => p.cls === book.classLevel) ?? holding[0];
}

// ---- a book's size, and where it stands on its shelf (metres)

export type BookDims = { w: number; h: number; t: number };
/** Width, height and thickness of a book. Taller or shorter by a little, the same on every visit; thicker with more pages. */
export function bookDims(b: ShelfBook): BookDims {
  const h = 0.255 + bookHash(b.id, 2) * 0.02;
  // the shape of the real cover, so the picture is never stretched: the publisher's covers are 292 x 418 pixels (a little narrower once the strip of spine many carry is cut off)
  const w = h * (b.coverAspect ?? (b.coverUrl && !isListed(b) ? 0.69 : 0.73));
  const pages = b.pageCount || b.chapters.length * 14;
  return { w, h, t: Math.min(0.046, Math.max(0.016, 0.012 + pages * 0.00011)) };
}

export const SHELF = {
  gap: 0.018,        // between two books
  endW: 0.055,       // a bookend
  endGap: 0.012,     // between a bookend and the first book
  pad: 0.022,        // from the side of the bookcase to the first thing on a shelf
  slot: 0.226,       // the room the widest book needs, with its gap
} as const;

export type Slot =
  | { kind: 'end'; key: string; label: string; count: number; x: number; w: number }
  | { kind: 'book'; key: string; book: ShelfBook; x: number; w: number; dims: BookDims; group: string };
export type Row = Slot[];

/** The inner width of a bookcase that holds `cols` books side by side with a bookend. */
export const caseInnerWidth = (cols: number) => SHELF.pad * 2 + SHELF.endW + SHELF.endGap + cols * SHELF.slot - SHELF.gap;

/** Puts a bookcase's books on its shelves the way a person would: subject after subject, a bookend before each, a
 *  new shelf when one is full. A bookend never stands alone at the end of a shelf. `x` is the left edge of each thing,
 *  from the inner left side of the bookcase. */
export function packShelves(groups: Group[], innerWidth: number): Row[] {
  const rows: Row[] = [[]];
  let x: number = SHELF.pad;
  const room = innerWidth - SHELF.pad;
  const newRow = () => { rows.push([]); x = SHELF.pad; };
  for (const g of groups) {
    const first = g.books[0];
    if (!first) continue;
    const need = SHELF.endW + SHELF.endGap + bookDims(first).w;
    if (x > SHELF.pad && x + need > room) newRow();
    rows[rows.length - 1]!.push({ kind: 'end', key: `end-${g.key}`, label: g.label, count: g.books.length, x, w: SHELF.endW });
    x += SHELF.endW + SHELF.endGap;
    for (const book of g.books) {
      const dims = bookDims(book);
      if (x > SHELF.pad && x + dims.w > room) newRow();
      rows[rows.length - 1]!.push({ kind: 'book', key: book.id, book, x, w: dims.w, dims, group: g.key });
      x += dims.w + SHELF.gap;
    }
    x += SHELF.gap; // a breath between two subjects
  }
  return rows.filter((r) => r.length);
}

/** How many books wide a bookcase should be: as wide as the screen allows, but narrower when that would leave it
 *  with a single shelf (a small class gets a small bookcase). */
export function colsFor(groups: Group[], maxCols: number, minCols = 3): number {
  let cols = Math.max(minCols, maxCols);
  while (cols > minCols && packShelves(groups, caseInnerWidth(cols - 1)).length <= 2) cols--;
  return cols;
}

// ---- how a book is described to the 3D toolkit and to a screen reader

/** What a book says about itself, for a label or a screen reader. */
export function describeBook(b: ShelfBook): string {
  const dept = b.department ? DEPT_MAP[b.department]?.label : '';
  const where = dept || (b.classLevel >= 1 ? `class ${b.classLevel}` : (b.level || ''));
  const base = `${b.title}${b.series ? `, ${b.series}` : ''}, ${b.subjectLabel}${where ? `, ${where}` : ''}`;
  return isOpenable(b) ? `${base}.` : `${base}. Coming soon.`;
}
export const lookKey = (b: ShelfBook) => (SUBJECT_LOOK[b.subject] ?? SUBJECT_LOOK.science);
