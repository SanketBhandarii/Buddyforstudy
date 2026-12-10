// The homepage after its story, on a phone (the light homepage): any book under the phone, the library, then the same
// search, every learner, stories, teachers, trust and last call as on a computer. "Any book" and the library are short
// scenes in the flow of the page (components/home/LightScene.tsx) that play once when they come into view, instead of
// stages moved by the scroll; nothing here loads the lesson renderer or three.js.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from '../../lib/nav';
import { getCatalog, peekCatalog, shelfCover, type Catalog } from '../../lib/books';
import { Icon } from '../Icon';
import { useMotionOK, useInView } from './motion';
import { LightScene } from './LightScene';
import { SCENE_PAGES, screenFor, clipSrc, type ScenePage, type Box } from './scenes';
import { Numbers } from './Numbers';
import { LESSONS_READY_FALLBACK, MODEL_COUNT, type Showcase } from './data';
import { SearchDemo } from './SearchDemo';
import { Learners } from './Learners';
import { Stories } from './Stories';
import { Teachers } from './Teachers';
import { Trust, Closing } from './Trust';

type Props = { show: Showcase; onScan: () => void; onPhoto: (file: File) => void; tryNote: string };

export default function HomeMoreLight({ show, onScan, onPhoto, tryNote }: Props) {
  // a link to one of these parts (/#library) is followed once they are here
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (el && el.closest('main.hm')) el.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <>
      <AnyBookLight />
      <LibraryLight lessons={show.lessons} />
      <SearchDemo />
      <Learners />
      <Stories stories={show.stories} />
      <Teachers />
      <Trust />
      <Closing onScan={onScan} onPhoto={onPhoto} tryNote={tryNote} />
    </>
  );
}

/** A page lying on the desk with a little room round it, and the phone over its figure. */
const sceneOf = (pg: ScenePage) => ({ view: [-30, -40, pg.w + 30, pg.h + 50] as Box, screen: screenFor(pg.figure, pg.w, pg.h) });
const ANY = [
  { pg: SCENE_PAGES.physics, beat: 'Open the camera.', short: 'Physics, page 178' },
  { pg: SCENE_PAGES.timezones, beat: 'Hold it over a page.', short: 'Social science, class 6' },
  { pg: SCENE_PAGES.eclipse, beat: 'Watch, listen and ask.', short: 'Science, class 7' },
];

function AnyBookLight() {
  const still = !useMotionOK();
  return (
    <section className="hm-section hm-any-light" id="any-book" aria-labelledby="hm-any-title">
      <div className="ab-words reveal">
        <span className="postit hm-kicker">Any book</span>
        <h2 id="hm-any-title">Any book. Any page<span className="marker-dot">.</span></h2>
        <p className="ab-line">Engineering textbooks, reference manuals, lab sheets. If it is printed, it works.</p>
      </div>
      <ol className="lab-list">
        {ANY.map(({ pg, beat, short }, i) => (
          <li key={pg.name}>
            <p className="lab-beat"><b>{i + 1}</b> {beat}</p>
            <LightScene still={still} {...sceneOf(pg)} page={pg} clip={clipSrc(pg.name)} found={pg.figure} foundLabel="Found it"
              chip={(p) => (p === 'awake' ? short : p === 'found' ? 'Found a page' : 'Looking for a page')} />
            <p className="hm-sr">{pg.tag}: {pg.about}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const PARABOLA = SCENE_PAGES.parabola;
const SAYS = [
  { h: 'Every department has its shelf.', p: 'CSE, IT, Mechanical, Electrical, ECE, Civil, and Chemical Engineering.' },
  { h: 'Take a textbook.', p: 'Open-license engineering textbooks, ready to read.' },
  { h: 'Open it at any diagram.', p: 'Algorithms, circuits, thermodynamics, and structures.' },
  { h: 'Hold your phone over it.', p: 'The diagram animates on paper, and the AI tutor explains it.' },
];
const TAKE = 'jemh1';

function LibraryLight({ lessons }: { lessons?: number }) {
  const [catalog, setCatalog] = useState<Catalog | undefined>(peekCatalog);
  const [figures, setFigures] = useState<number | null>(null);
  const still = !useMotionOK();
  const shelf = useRef<HTMLDivElement>(null);
  const taken = useInView(shelf, { once: true, threshold: 0.6 });
  useEffect(() => { if (!catalog) getCatalog().then(setCatalog, () => {}); }, [catalog]);
  useEffect(() => {
    fetch('/api/figures?limit=1').then((r) => (r.ok ? r.json() : null)).then((j: { total?: number } | null) => { if (typeof j?.total === 'number') setFigures(j.total); }).catch(() => {});
  }, []);
  const books = catalog?.books.filter((b) => b.ready) ?? [];
  const ten = books.filter((b) => (b.classLevel === 10 || b.classLevels?.includes(10)) && shelfCover(b));
  const mine = ten.find((b) => b.id === TAKE);
  const row = ten.filter((b) => b !== mine).slice(0, 4);
  if (mine) row.splice(2, 0, mine);
  const numbers = [
    { n: books.length || null, label: 'books, every page' },
    { n: lessons ?? LESSONS_READY_FALLBACK, label: 'pages with their lesson ready' },
    { n: figures, label: 'figures, graphs and diagrams' },
    { n: MODEL_COUNT, label: 'ideas in 3D' },
  ];
  return (
    <section className="hm-library" id="library" aria-labelledby="hm-library-title">
      <div className="hm-section hm-library-top">
        <header className="hm-head reveal">
          <span className="postit hm-kicker">The library</span>
          <h2 id="hm-library-title">One page. Then every page<span className="marker-dot">.</span></h2>
          <p className="hm-head-line">Department-wise engineering textbooks are here, page by page. Any other printed engineering page works through the camera.</p>
        </header>
        <Numbers items={numbers} />
      </div>
      <div className="hm-section llb">
        <ol className="lr-says is-still llb-says">
          <li><b>{SAYS[0]!.h}</b> <span>{SAYS[0]!.p}</span></li>
          <li><b>{SAYS[1]!.h}</b> <span>{SAYS[1]!.p}</span></li>
        </ol>
        {/* a class 10 shelf of real covers; the Mathematics book comes up off it when the shelf is in view */}
        <div ref={shelf} className={`llb-shelf ${taken || still ? 'is-taken' : ''}`} aria-hidden="true">
          <span className="postit llb-tag">Engineering</span>
          <ul>
            {row.map((b, i) => (
              <li key={b.id} className={b === mine ? 'is-mine' : ''} style={{ '--i': i } as CSSProperties}>
                <img src={shelfCover(b)} alt="" width={96} height={132} loading="lazy" decoding="async" draggable={false} />
              </li>
            ))}
          </ul>
          <span className="llb-board" />
        </div>
        <ol className="lr-says is-still llb-says" start={3}>
          <li><b>{SAYS[2]!.h}</b> <span>{SAYS[2]!.p}</span></li>
          <li><b>{SAYS[3]!.h}</b> <span>{SAYS[3]!.p}</span></li>
        </ol>
        <LightScene still={still} {...sceneOf(PARABOLA)} page={PARABOLA} clip={clipSrc(PARABOLA.name)} found={PARABOLA.figure} foundLabel="Found it"
          chip={(p) => (p === 'awake' ? 'Mathematics, page 13' : 'Looking for a page')} />
        <p className="hm-sr">A phone held over page 13 of a class 10 Mathematics book. {PARABOLA.about}</p>
      </div>
      <div className="hm-section hm-library-foot">
        <Link to="/books" className="primary"><Icon name="bookOpen" size={22} /> Open the library</Link>
        <p className="muted">Every book shown here carries its publisher's credit and a link to where it comes from.</p>
      </div>
    </section>
  );
}
