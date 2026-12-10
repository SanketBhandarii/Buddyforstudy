// Home for a signed-in reader, starting from who they are (lib/profile.ts):
//   - a student: their class, their latest lessons, their class's shelf, diagrams for their class, search, scan
//   - a teacher: what a teacher makes (a class film from a chapter, a short video), books by class, then progress
//   - a parent: the note for parents and what their child can do here
// What is being made right now keeps going in the background and shows at the top while it runs. On the first visit
// the three onboarding questions open once (components/onboarding).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReader } from '../lib/firebase';
import { listJobs, getLibrary } from '../lib/api';
import { getMe, getInsights, type Insights, type Lesson } from '../lib/progress';
import { DEPT_MAP, getCatalog, inDepartment, isListed, onShelfOf, shelfUrl, bookUrl, SUBJECT_LOOK, type ShelfBook } from '../lib/books';
import { openOnboarding, useProfile, useProfileStore, type Profile } from '../lib/profile';
import type { LibDepartment } from '@living-book/scene';
import type { Job } from '../lib/types';
import { Link, navigate } from '../lib/nav';
import { Icon } from '../components/Icon';
import { GeminiSpark } from '../components/GeminiSpark';
import { JobCard, active } from '../components/JobCard';
import { SearchBar } from '../components/SearchBar';
import { SpineFace, isOpenable, lookOf, spineShape } from './books/parts';
import '../books.css';
import '../onboarding.css';

export function DashboardView({ onPhoto }: { onPhoto: (f: File) => void }) {
  const reader = useReader();
  const profile = useProfile();
  const syncedFor = useProfileStore((s) => s.syncedFor);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [ins, setIns] = useState<Insights | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    let off = false;
    // what to pick up: lessons opened (with how far the reader got) and pages made but not opened yet, newest first
    Promise.all([getMe().then((m) => m.lessons).catch(() => [] as Lesson[]), getLibrary().catch(() => [])]).then(([opened, made]) => {
      if (off) return;
      const seen = new Set(opened.map((l) => l.experienceId));
      const fresh: Lesson[] = made.filter((p) => !seen.has(p.id)).map((p) => ({ experienceId: p.id, title: p.title, subject: p.subject, kind: p.kind, language: p.language, pageImageUrl: p.pageImageUrl, openedAt: p.createdAt, lastAt: p.createdAt, opens: 0, steps: 0, totalSteps: 0, completed: false, seconds: 0, questions: 0 }));
      setLessons([...opened, ...fresh].sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || '')));
    });
    getInsights().then((i) => { if (!off) setIns(i); }).catch(() => {});
    const load = async () => {
      const js = await listJobs().catch(() => [] as Job[]);
      if (off) return;
      setJobs(js);
      if (js.some(active)) timer.current = window.setTimeout(load, 4000); // while something is being made, keep it fresh
    };
    void load();
    return () => { off = true; if (timer.current) clearTimeout(timer.current); };
  }, [reader?.uid]);

  // the first visit: the three questions open once, after the account's own answers (from another device) were looked at
  useEffect(() => {
    if (reader && syncedFor === reader.uid && !profile?.onboardedAt && !useProfileStore.getState().open) openOnboarding('first');
  }, [reader, syncedFor, profile?.onboardedAt]);

  const role = profile?.role ?? 'student';
  const cls = profile?.classLevel;
  const dept = profile?.department;
  const where = dept ?? cls;
  const deptLabel = dept ? DEPT_MAP[dept]?.label || dept.toUpperCase() : '';
  const making = jobs?.filter(active) ?? [];
  const videos = jobs?.filter((j) => j.status === 'ready' || j.status === 'failed') ?? [];

  const continueSection = <ContinueSection lessons={lessons} title={role === 'parent' ? 'Lessons opened here' : 'Continue'} />;
  const makingSection = making.length > 0 && (
    <section className="dash-section" aria-labelledby="dash-making">
      <div className="section-head"><h2 id="dash-making">Being made now</h2><span className="muted small">It keeps going if you leave.</span></div>
      <div className="job-grid">{making.map((j) => <JobCard key={j.id} job={j} />)}</div>
    </section>
  );
  const videosSection = videos.length > 0 && (
    <section className="dash-section" aria-labelledby="dash-videos">
      <div className="section-head"><h2 id="dash-videos">Your videos</h2><Link to="/app/library?tab=videos" className="link">All videos</Link></div>
      <div className="job-grid">{videos.slice(0, 6).map((j) => <JobCard key={j.id} job={j} />)}</div>
    </section>
  );
  const weekSection = ins && ins.stats.lessons > 0 && (
    <section className="dash-section week" aria-labelledby="dash-week">
      <div className="section-head"><h2 id="dash-week">{role === 'teacher' ? 'Your progress this week' : 'This week'}</h2><Link to="/app/progress" className="link">{role === 'parent' ? 'Progress' : 'My progress'}</Link></div>
      <div className="week-row">
        <div className="tile"><span className="n">{ins.stats.streak}</span><span className="l">day streak</span></div>
        <div className="tile"><span className="n">{ins.stats.minutes}</span><span className="l">minutes</span></div>
        <div className="tile"><span className="n">{ins.stats.accuracy != null ? `${Math.round(ins.stats.accuracy * 100)}%` : '–'}</span><span className="l">quiz answers right</span></div>
        {ins.suggestions[0] && <div className="suggestion small-suggestion"><span className="tack" aria-hidden="true" /><h3>{ins.suggestions[0].title}</h3><p>{ins.suggestions[0].line}</p></div>}
      </div>
    </section>
  );
  const upload = (
    <label className="start-card"><span className="start-icon"><Icon name="upload" size={30} /></span><b>Upload a photo</b><span>A photo of a page that you took before</span>
      <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} /></label>
  );

  return (
    <div className="page dash me-home enter-page">
      <Hello profile={profile} name={reader?.name} />

      {role === 'teacher' ? (
        <>
          <section className="start-row me-lead" aria-label="Make something for your class">
            <button className="start-card hot" onClick={() => navigate('/app/new/chapter')}><span className="start-icon"><Icon name="doc" size={30} /></span><b>Make a lecture film from a chapter</b><span>A chapter PDF becomes a narrated walkthrough and quiz</span></button>
            <Link to={shelfUrl(where)} className="start-card"><span className="start-icon"><Icon name="library" size={30} /></span><b>Engineering library</b><span>{deptLabel ? `Open ${deptLabel} textbooks` : 'Browse all 7 engineering departments'}</span></Link>
            <button className="start-card" onClick={() => navigate('/app/new/short')}><span className="start-icon"><Icon name="film" size={30} /></span><b>Make a short video</b><span>One page becomes a short video with voice explanation</span></button>
            <button className="start-card" onClick={() => navigate('/scan')}><span className="start-icon"><Icon name="camera" size={30} /></span><b>Scan a page</b><span>Show students an engineering diagram come alive</span></button>
          </section>
          {makingSection}
          {videosSection}
          {weekSection}
          {profile?.departments && profile.departments.length > 1 ? <TeacherDeptShelves departments={profile.departments} /> : <ClassShelf cls={cls} dept={dept} who="teacher" />}
          {continueSection}
        </>
      ) : (
        <>
          <section className="start-row me-start" aria-label="Start something">
            <button className="start-card hot" onClick={() => navigate('/scan')}><span className="start-icon"><Icon name="camera" size={30} /></span><b>Scan a page</b><span>Point the camera at any engineering textbook</span></button>
            {upload}
            <Link to={shelfUrl(where)} className="start-card"><span className="start-icon"><Icon name="book" size={30} /></span><b>Open a textbook</b><span>{deptLabel ? `${deptLabel} textbooks, page by page` : 'Browse all 7 engineering departments'}</span></Link>
            <button className="start-card" onClick={() => navigate('/books')}><span className="start-icon"><Icon name="library" size={30} /></span><b>All departments</b><span>CSE, IT, ME, EE, ECE, CE, ChE</span></button>
          </section>
          {makingSection}
          {continueSection}
          <ClassShelf cls={cls} dept={dept} who={role} />
          <ClassDiagrams cls={cls} dept={dept} />
          {videosSection}
          {weekSection}
        </>
      )}
    </div>
  );
}

const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Hello({ profile, name }: { profile: Profile | null; name?: string }) {
  const first = (name || '').split(' ')[0];
  const role = profile?.role, cls = profile?.classLevel, dept = profile?.department;
  const deptShort = dept ? DEPT_MAP[dept]?.short : undefined;
  const deptName = dept ? DEPT_MAP[dept]?.label : undefined;
  const subjects = (profile?.subjects ?? []).map((s) => SUBJECT_LOOK[s]?.short ?? s);
  const line = role === 'teacher'
    ? (profile?.departments?.length ? `Teaching ${profile.departments.map((d) => DEPT_MAP[d]?.short ?? d.toUpperCase()).join(', ')}.` : 'Prepare interactive engineering lessons and quizzes.')
    : (deptName ? `${deptName} · pick up where you left off.` : cls ? `Class ${cls} · pick up where you left off.` : 'Pick a page from any engineering textbook and bring it to life.');
  return (
    <header className="me-hello">
      <div className="me-hello-words">
        <h1>{hello()}{first ? `, ${first}` : ''}<span className="marker-dot">.</span></h1>
        <p className="me-line">
          {deptShort ? <span className="me-class-tag">{deptShort}</span> : cls ? <span className="me-class-tag">Class {cls}</span> : null}
          <span className="muted">{line}</span>
          {subjects.length ? <span className="me-subjects muted">{subjects.join(' · ')}</span> : null}
        </p>
        <button type="button" className="link me-change" onClick={() => openOnboarding('menu')}>
          {profile?.onboardedAt && (dept || cls || role) ? 'Change your department and settings' : 'Choose your department'}
        </button>
      </div>
      <div className="me-search">
        <SearchBar />
      </div>
    </header>
  );
}

function ContinueSection({ lessons, title }: { lessons: Lesson[] | null; title: string }) {
  return (
    <section className="dash-section" aria-labelledby="dash-continue">
      <div className="section-head"><h2 id="dash-continue">{title}</h2>{lessons && lessons.length > 0 && <Link to="/app/library" className="link">All pages</Link>}</div>
      {lessons === null && <div className="row-wait"><GeminiSpark state="thinking" size={24} /></div>}
      {lessons && lessons.length === 0 && <div className="empty-note">Pages you bring to life show up here, with how far you got and your quiz score.</div>}
      {lessons && lessons.length > 0 && (
        <div className="lesson-strip">
          {lessons.slice(0, 8).map((l) => (
            <Link key={l.experienceId} to={`/x/${l.experienceId}`} className="lesson-tile">
              {l.pageImageUrl ? <img src={l.pageImageUrl} alt="" loading="lazy" /> : <span className="blank" />}
              <b>{l.title || 'A page'}</b>
              <span className="meter"><span style={{ width: `${l.totalSteps ? Math.round((Math.min(l.steps, l.totalSteps) / l.totalSteps) * 100) : l.completed ? 100 : 10}%` }} /></span>
              <span className="muted small">{l.quiz ? `Quiz ${l.quiz.best}/${l.quiz.total}` : l.completed ? 'Finished' : l.opens ? 'In progress' : 'New'}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

// ---- the class shelf: a short run of drawn spines (the same spines as /books) on one board

function useShelfBooks(dept: LibDepartment | undefined, cls: number | undefined): ShelfBook[] | null | 'failed' {
  const [books, setBooks] = useState<ShelfBook[] | null | 'failed'>(null);
  useEffect(() => {
    if (!dept && !cls) return;
    let off = false;
    setBooks(null);
    getCatalog().then((c) => {
      if (off) return;
      const mine = c.books.filter((b) => !isListed(b) && (dept ? inDepartment(b, dept) : onShelfOf(b, cls!)));
      setBooks([...mine.filter((b) => b.ready), ...mine.filter((b) => !b.ready)]);
    }, () => { if (!off) setBooks('failed'); });
    return () => { off = true; };
  }, [dept, cls]);
  return books;
}

function ClassShelf({ cls, dept, who, heading, tools }: { cls?: number; dept?: LibDepartment; who: 'student' | 'teacher' | 'parent'; heading?: ReactNode; tools?: ReactNode }) {
  const books = useShelfBooks(dept, cls);
  const deptName = dept ? DEPT_MAP[dept]?.label || dept.toUpperCase() : '';
  const title = heading ?? (deptName ? `${deptName} shelf` : 'Your department shelf');
  if (!dept && !cls) {
    return (
      <section className="dash-section" aria-labelledby="dash-shelf">
        <div className="section-head"><h2 id="dash-shelf">{title}</h2></div>
        <button type="button" className="me-ask" onClick={() => openOnboarding('menu')}>
          <span className="ob-note-pin" aria-hidden="true" />
          <b>{who === 'teacher' ? 'Which departments do you teach?' : 'Which engineering department are you in?'}</b>
          <span>Choose your department, and its textbooks stand right here.</span>
        </button>
      </section>
    );
  }
  const target = dept ?? cls;
  const ready = Array.isArray(books) ? books.filter((b) => b.ready).length : 0;
  return (
    <section className="dash-section" aria-labelledby={`dash-shelf-${target}`}>
      <div className="section-head">
        <h2 id={`dash-shelf-${target}`}>{title}</h2>
        <Link to={shelfUrl(target)} className="link">All {dept ? DEPT_MAP[dept]?.short : `class ${cls}`} books</Link>
      </div>
      {tools}
      {books === null ? <div className="row-wait"><GeminiSpark state="thinking" size={24} /></div>
        : books === 'failed' ? <div className="empty-note">The shelves did not load. <Link to={shelfUrl(target)} className="link">Open them</Link></div>
        : !books.length ? <div className="empty-note">No textbooks added for {deptName || `class ${cls}`} yet.</div>
        : (
          <div className="me-shelf">
            <ul className="bk-row me-shelf-row" aria-label={`${deptName || `Class ${cls}`} books`}>
              {books.slice(0, 9).map((b, i) => <li key={b.id} className="bk-slot" style={spineShape(b, false)}><MiniSpine book={b} i={i} /></li>)}
              {books.length > 9 && <li className="bk-slot me-more-slot"><Link to={shelfUrl(target)} className="me-more">{books.length - 9} more</Link></li>}
            </ul>
            <span className="bk-board" aria-hidden="true" />
            <p className="me-shelf-note muted small">{ready} of {books.length} open here now. Pencilled-in books are coming soon.</p>
          </div>
        )}
    </section>
  );
}

function MiniSpine({ book, i }: { book: ShelfBook; i: number }) {
  const cls = `bk-spine look-${lookOf(book).look}`;
  const style = { '--i': i } as React.CSSProperties;
  if (!isOpenable(book)) {
    return <span className={`${cls} is-soon`} style={style}><SpineFace book={book} /><span className="ob-sr">{`${book.title}, ${book.subjectLabel}. Coming soon.`}</span></span>;
  }
  return (
    <Link to={bookUrl(book.id)} className={cls} style={style} aria-label={`${book.title}, ${book.subjectLabel}. Open the book.`} title={book.title}>
      <SpineFace book={book} />
    </Link>
  );
}

function TeacherDeptShelves({ departments }: { departments: LibDepartment[] }) {
  const [dept, setDept] = useState(departments[0]!);
  return (
    <ClassShelf dept={dept} who="teacher" heading="Books by department" tools={(
      <div className="me-class-switch" role="group" aria-label="Show the shelf of a department you teach">
        {departments.map((d) => <button key={d} type="button" className={`pill ${d === dept ? 'on' : ''}`} aria-pressed={d === dept} onClick={() => setDept(d)}>{DEPT_MAP[d]?.short ?? d.toUpperCase()}</button>)}
      </div>
    )} />
  );
}

type Fig = { id: string; title: string; line: string; image: string; url: string };
function readFigures(j: any): Fig[] {
  const list: any[] = Array.isArray(j) ? j : j?.figures ?? j?.items ?? j?.hits ?? [];
  return list.map((f) => ({
    id: String(f.id ?? ''),
    title: String(f.title ?? f.label ?? 'A diagram'),
    line: String(f.shows ?? f.caption ?? f.snippet ?? [f.bookTitle, f.chapterTitle].filter(Boolean).join(' · ')),
    image: String(f.thumbUrl ?? f.imageUrl ?? ''),
    url: String(f.url ?? (f.id ? `/diagrams/${encodeURIComponent(f.id)}` : '')),
  })).filter((f) => f.id && f.image && f.url);
}

function ClassDiagrams({ cls, dept }: { cls?: number; dept?: LibDepartment }) {
  const [figs, setFigs] = useState<Fig[]>([]);
  useEffect(() => {
    if (!dept && !cls) return;
    let off = false;
    const q = dept ? `dept=${encodeURIComponent(dept)}` : `class=${cls}`;
    fetch(`/api/figures?${q}&limit=8`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j) setFigs(readFigures(j).slice(0, 8)); }).catch(() => {});
    return () => { off = true; };
  }, [cls, dept]);
  if ((!dept && !cls) || !figs.length) return null;
  const href = dept ? `/diagrams?dept=${encodeURIComponent(dept)}` : `/diagrams?class=${cls}`;
  return (
    <section className="dash-section" aria-labelledby="dash-diagrams">
      <div className="section-head"><h2 id="dash-diagrams">{dept ? `Diagrams for ${DEPT_MAP[dept]?.short ?? dept}` : 'Diagrams for your class'}</h2><Link to={href} className="link">All diagrams</Link></div>
      <div className="lesson-strip me-figs">
        {figs.map((f) => (
          <Link key={f.id} to={f.url} className="lesson-tile me-fig">
            <img src={f.image} alt="" loading="lazy" />
            <b>{f.title}</b>
            {f.line ? <span className="me-fig-line">{f.line}</span> : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
