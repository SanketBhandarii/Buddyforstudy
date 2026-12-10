import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { type CaptureResult, fileToCapture } from './lib/capture';
import { HomeView } from './views/HomeView';
import { RouteError, RouteLoading } from './components/RouteLoading';
// Every other screen is its own chunk: a phone on mobile data loads only the screen it opens. The scanner (the AR
// tracker and its maths libraries), the lesson (PixiJS) and the 3D library each stay out of the landing page.
const named = <K extends string, M extends Record<K, React.ComponentType<any>>>(load: () => Promise<M>, key: K) => lazy(() => load().then((m) => ({ default: m[key] })));
const ScanExperience = named(() => import('./views/ScanExperience'), 'ScanExperience');
const ExperienceView = named(() => import('./views/ExperienceView'), 'ExperienceView');
const LibraryView = named(() => import('./views/LibraryView'), 'LibraryView');
const ProgressView = named(() => import('./views/ProgressView'), 'ProgressView');
const DashboardView = named(() => import('./views/DashboardView'), 'DashboardView');
const JobView = named(() => import('./views/JobView'), 'JobView');
const NewJobView = named(() => import('./views/NewJobView'), 'NewJobView');
const DevelopersView = named(() => import('./views/DevelopersView'), 'DevelopersView');
const DocsView = named(() => import('./views/DocsView'), 'DocsView');
const StoryView = named(() => import('./views/StoryView'), 'StoryView');
const NewStoryView = named(() => import('./views/NewStoryView'), 'NewStoryView');
const BooksApp = named(() => import('./views/books/BooksApp'), 'BooksApp');
const SearchApp = named(() => import('./views/search/SearchApp'), 'SearchApp');
const DeskApp = named(() => import('./desk/DeskApp'), 'DeskApp');
const SettingsView = named(() => import('./views/SettingsView'), 'SettingsView');
const LegalView = named(() => import('./views/LegalView'), 'LegalView');
const NotFoundView = named(() => import('./views/NotFoundView'), 'NotFoundView');
import { isEmbed, embedKey, embedParent, embedLessonPath, embedScanPath, postToHost } from './lib/embed';
import { AppShell, type Place } from './components/AppShell';
import { SignInGate } from './components/SignInGate';
import { SignInSheet } from './components/SignInSheet';
import { useStore } from './lib/store';
import { createExperience, getExperience, getQuota, ApiError } from './lib/api';
import { getStory, matchStoryPage, scannedStory } from './lib/stories';
import { bringPageAlive, matchLibraryPage, type LibraryMatch } from './lib/books';
import { navigate } from './lib/nav';
import { currentReader, useReader } from './lib/firebase';
import { GeminiSpark } from './components/GeminiSpark';
import { OnboardingHost } from './components/onboarding/Onboarding'; // onboarding: the three questions, opened on demand
import { useProfileSync } from './lib/profile';

// The journey: the homepage (anyone can try a page, a few a day) → sign in → the app: Home (dashboard), Library,
// Progress, and New (scan, photo, short video, chapter film). Lessons open at /x/<id> for anyone with the link.
type Route =
  | { name: 'home' } | { name: 'capture' } | { name: 'experience'; id?: string }
  | { name: 'app' } | { name: 'library' } | { name: 'progress' } | { name: 'newShort' } | { name: 'newChapter' } | { name: 'job'; id: string }
  | { name: 'developers' } | { name: 'docs' } | { name: 'story'; id: string } | { name: 'newStory' }
  | { name: 'embedLesson'; id: string; fromScanner: boolean } | { name: 'embedScan' }
  // public places that own their sub-routes: the book library, the search and diagram gallery, the settings
  | { name: 'books'; path: string } | { name: 'search'; path: string } | { name: 'settings'; path: string } | { name: 'desk'; path: string }
  | { name: 'notFound' };

const LEGACY: Record<string, string> = { '/me': '/app/progress', '/library': '/app/library', '/reel': '/app/new/short', '/teach': '/app/new/chapter' };

function parseRoute(): Route {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  if (LEGACY[p]) { history.replaceState(null, '', LEGACY[p]); return parseRoute(); }
  const x = /^\/x\/([^/]+)/.exec(p); if (x) return { name: 'experience', id: decodeURIComponent(x[1]!) };
  const st = /^\/story\/([^/]+)/.exec(p); if (st) return { name: 'story', id: decodeURIComponent(st[1]!) };
  if (p === '/app/new/story') return { name: 'newStory' };
  const el = /^\/embed\/lesson\/([^/]+)/.exec(p); if (el) return { name: 'embedLesson', id: decodeURIComponent(el[1]!), fromScanner: new URLSearchParams(location.search).get('from') === 'scan' };
  if (p === '/embed/scan') return { name: 'embedScan' };
  if (p === '/app/developers') return { name: 'developers' };
  if (p === '/developers' || p.startsWith('/developers/')) return { name: 'docs' };
  const j = /^\/app\/jobs\/([^/]+)/.exec(p); if (j) return { name: 'job', id: decodeURIComponent(j[1]!) };
  if (p === '/books' || p.startsWith('/books/')) return { name: 'books', path: p };
  if (p === '/search' || p === '/diagrams' || p.startsWith('/diagrams/')) return { name: 'search', path: p };
  if (p === '/settings' || p.startsWith('/settings/')) return { name: 'settings', path: p };
  if (p === '/ar' || p.startsWith('/ar/')) return { name: 'desk', path: p };
  if (p === '/scan') return { name: 'capture' };
  if (p === '/app') return { name: 'app' };
  if (p === '/app/library') return { name: 'library' };
  if (p === '/app/progress') return { name: 'progress' };
  if (p === '/app/new/short') return { name: 'newShort' };
  if (p === '/app/new/chapter') return { name: 'newChapter' };
  if (p === '/' || p === '/index.html' || /^\/(privacy|terms|parents)$/.test(p)) return { name: 'home' }; // the legal pages are drawn before the switch
  return { name: 'notFound' };
}

export function App() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const [signinMessage, setSigninMessage] = useState('');
  const [reading, setReading] = useState(false);
  const reader = useReader();
  useProfileSync(); // onboarding: the reader's profile, on this device and on the account
  const status = useStore((s) => s.status);
  const beginGeneration = useStore((s) => s.beginGeneration);
  const applyEvent = useStore((s) => s.applyEvent);
  const loadRecord = useStore((s) => s.loadRecord);
  const fail = useStore((s) => s.fail);
  const reset = useStore((s) => s.reset);
  const currentId = useStore((s) => s.id);

  useEffect(() => {
    const on = () => setRoute(parseRoute());
    window.addEventListener('popstate', on); window.addEventListener('lb:navigate', on);
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('lb:navigate', on); };
  }, []);
  const home = () => (currentReader() ? '/app' : '/');

  // open a saved lesson by URL
  useEffect(() => {
    const lessonId = route.name === 'experience' || route.name === 'embedLesson' ? route.id : undefined;
    if (lessonId === 'new' && status === 'idle') { navigate(route.name === 'embedLesson' ? embedScanPath() : home(), true); return; }
    if (lessonId && lessonId !== 'new' && lessonId !== currentId && status !== 'generating') {
      getExperience(lessonId).then(loadRecord).catch((e) => {
        // a saved lesson that did not load says why (no connection, or no such lesson), not what a bad photo would
        fail(`load:${e instanceof TypeError ? e.message : /\((404|403)\)/.test(String(e?.message)) ? 'We cannot find this lesson. The link may be wrong, or the lesson was deleted.' : 'Something went wrong on our side. Please try again in a moment.'}`); if (route.name === 'embedLesson') postToHost('error', { code: 'lesson_not_found', message: 'We cannot find this lesson.' }); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  const onCapture = useCallback(async ({ blob, previewUrl: preview, size, session }: CaptureResult) => {
    const back = home();
    const embedded = isEmbed(); // the scanner inside a partner's app: the lesson is made with their publishable key
    // a page of a story someone already brought to life plays that story's film, on the page when the camera is on:
    // nothing is made again (about a second to find out when it is not one). A page of a library book opens that
    // page's one shared lesson, on the paper when the camera is on (asked at the same time, about a second and a half)
    let libPage: LibraryMatch | null = null;
    if (!embedded) {
      setReading(true);
      try {
        const libP = matchLibraryPage(blob);
        const found = await matchStoryPage(blob);
        if (found) {
          const story = await getStory(found.storyId).catch(() => null);
          const live = !!session && session.tracker.state !== 'idle' && found.status === 'ready';
          if (live) scannedStory.current = { match: found, story, session: session!, previewUrl: preview, size };
          else session?.stop();
          navigate(`/story/${encodeURIComponent(found.storyId)}${live ? '?ar=1' : ''}`);
          return;
        }
        libPage = await libP;
      } finally { setReading(false); }
    }
    if (libPage) {
      const live = !!session && session.tracker.state !== 'idle';
      if (live) session!.onPage = true; else session?.stop();
      try { await bringPageAlive({ ...libPage, id: libPage.pageId }, { ar: live }); return; }
      catch (e: any) {
        if (e instanceof ApiError && (e.code === 'signin-required' || e.code === 'daily-limit')) { reset(); navigate(back, true); setSigninMessage(e.message); return; }
        console.warn('[scan] the library lesson did not open; making one from the photo', e);
        if (session) session.onPage = false;
      }
    }
    const signal = beginGeneration(preview, size); // a newer capture or leaving the page aborts this request
    useStore.getState().setMode(session && session.tracker.state !== 'idle' ? 'ar' : 'photo');
    const lessonPath = (id: string) => (embedded ? `${embedLessonPath(id)}${embedLessonPath(id).includes('?') ? '&' : '?'}from=scan` : `/x/${id}`);
    navigate(lessonPath('new'));
    let announced = false;
    try {
      await createExperience(blob, (e) => {
        if (signal.aborted) return;
        applyEvent(e);
        if (e.type === 'ready' || e.type === 'done') {
          history.replaceState(null, '', lessonPath(e.experienceId));
          if (embedded && !announced) {
            announced = true;
            const origin = location.origin, title = useStore.getState().quickPartial?.title ?? '';
            postToHost('lesson.created', { lessonId: e.experienceId, title, lesson: { id: e.experienceId, title, share_url: `${origin}/x/${e.experienceId}`, embed_url: `${origin}/embed/lesson/${e.experienceId}` } });
          }
        }
      }, { signal, embed: embedded ? { key: embedKey() ?? '', parent: embedParent() } : undefined });
      // the stream ended: if no scene ever became usable, say so instead of staying on the loading treatment
      const st = useStore.getState();
      if (!signal.aborted && !st.scene && st.phase !== 'failed') fail('no scene');
    } catch (e: any) {
      if (signal.aborted) return;
      if (embedded && e instanceof ApiError) { postToHost('error', { code: e.code, message: e.message }); fail(`msg:${e.message}`); return; }
      if (e instanceof ApiError && (e.code === 'signin-required' || e.code === 'daily-limit')) { reset(); navigate(back, true); setSigninMessage(e.message); return; }
      fail(String(e?.message || e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onPhoto = (f: File) => { void fileToCapture(f).then((r) => { if (r) void onCapture(r); }); };
  // a signed-out reader who has used today's free pages hears it before taking the photo, not after
  useEffect(() => {
    if (route.name !== 'capture' || reader) return;
    getQuota().then((q) => { if (q && !q.signedIn && q.remaining <= 0) setSigninMessage(`You used all ${q.limit} free pages for today. Sign in to make more. It is free.`); });
  }, [route.name, reader]);

  const sheet = <>
    {signinMessage && !reader ? <SignInSheet message={signinMessage} onClose={() => setSigninMessage('')} /> : null}
    {reading && route.name !== 'capture' ? <div className="scan-reading" role="status"><GeminiSpark state="thinking" size={20} />Reading the page</div> : null}
    <OnboardingHost />{/* onboarding: opens only when the home, the shelves or the account menu ask */}
  </>;
  const shell = (place: Place, body: React.ReactNode, title?: string, line?: string) => (
    <SignInGate title={title} line={line}><AppShell place={place} onPhoto={onPhoto}>{body}</AppShell>{sheet}</SignInGate>
  );

  return <RouteError at={route.name + ('id' in route ? route.id : '') + ('path' in route ? route.path : '')}><Suspense fallback={<RouteLoading />}>{screen()}</Suspense></RouteError>;
  function screen() {
  const legal = /^\/(privacy|terms|parents)\/?$/.exec(location.pathname); if (legal) return <LegalView page={legal[1] as 'privacy' | 'terms' | 'parents'} />;
  switch (route.name) {
    case 'embedLesson': return <ExperienceView embed fromScanner={route.fromScanner} onBack={() => { reset(); navigate(embedScanPath()); }} />;
    case 'embedScan': return <ScanExperience autoStart embed onCapture={onCapture} onBack={() => postToHost('close')} />;
    case 'docs': return <DocsView />;
    case 'books': return <><BooksApp path={route.path} />{sheet}</>;
    case 'search': return <><SearchApp path={route.path} />{sheet}</>;
    case 'desk': return <DeskApp path={route.path} />;
    case 'settings': return <SettingsView path={route.path} />;
    case 'story': return <StoryView id={route.id} />;
    case 'newStory': return shell('new', <NewStoryView />, 'Sign in to make stories come alive', 'Photos of a story in, a film you play with out. Free with a Google account.');
    case 'developers': return shell('developers', <DevelopersView />, 'Sign in to build with Unfold', 'Make API keys, watch usage and copy the code that puts living lessons in your app.');
    case 'experience': return <ExperienceView onBack={() => { reset(); navigate(home()); }} />;
    case 'capture': return <><ScanExperience autoStart onCapture={onCapture} onBack={() => navigate(home())} />{sheet}</>;
    case 'app': return shell('home', <DashboardView onPhoto={onPhoto} />, 'Sign in to your library', 'Everything you make is kept, and anything that takes a while keeps going when you leave.');
    case 'library': return shell('library', <LibraryView />, 'Sign in to see your library');
    case 'progress': return shell('progress', <ProgressView onOpen={(id) => navigate(`/x/${id}`)} onScan={() => navigate('/scan')} />, 'Sign in to see your progress');
    case 'newShort': return shell('new', <NewJobView kind="short" />, 'Sign in to make short videos', 'A page in, a narrated short video out. Free with a Google account.');
    case 'newChapter': return shell('new', <NewJobView kind="chapter" />, 'Sign in to make chapter films', 'A chapter PDF in, a film for the class out. Free with a Google account.');
    case 'job': return shell('job', <JobView id={route.id} />, 'Sign in to see this video');
    case 'notFound': return <NotFoundView />;
    default: return <><HomeView onScan={() => navigate(`/scan${location.search}`)} onPhoto={onPhoto} onOpen={(id) => navigate(`/x/${id}`)} />{sheet}</>;
  }
  }
}

