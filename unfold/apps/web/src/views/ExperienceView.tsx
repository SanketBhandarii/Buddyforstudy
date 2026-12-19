// The experience, AR-only: the live camera stays on from the first frame; the page layer is warped onto the physical
// page once it is found, and sits on the frozen capture only when there is no camera or the page is lost for a while.
// Nothing is drawn or spoken until the first verified scene has its pictures and the renderer is up; a richer
// version cross-fades in later. From the reveal the tutor narrates the lesson over Gemini Live, moving the scene
// through its steps with the scene tools, listening for the reader all the while; recorded narration is the
// fallback when the live session is not available.
import { lazy, Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { useStore, type AudioClip, type Phase } from '../lib/store';
import { SceneRenderer } from '../render/SceneRenderer';
import { mixer } from '../audio/mixer';
import { SpeechQueue } from '../audio/speech';
import { NarrationLoader } from '../audio/narration';
import { prepareLessonScene } from '../render/lessonScene';
import { LiveTutor, type TutorState } from '../audio/live';
import { startWavRecorder, type WavRecorderHandle } from '../audio/wav';
import { Theatre } from '../components/Theatre';
import { GeminiSpark, type SparkState } from '../components/GeminiSpark';
import { GenerationOverlay, PHASE_WORDS } from '../components/GenerationOverlay';
import { Icon } from '../components/Icon';
import { camera, loadCamera } from '../ar/current';
import { cornersToMatrix3d, type Corners, type TrackerState } from '../ar/geometry';
import { executeTool, type Scene } from '@living-book/scene';
import { QuizSheet } from '../components/QuizSheet';
import { postToHost, onHostCommand, type HostCommand } from '../lib/embed';
import { useReader, useSignInAvailable, signIn } from '../lib/firebase';
import { track } from '../lib/progress';
import type { LessonMeta } from '../lib/types';
import { storyFromLesson } from '../lib/stories';
import { getJob } from '../lib/api';
import { OFFLINE, UNREACHABLE, apiUrl } from '../lib/net';
import { navigate } from '../lib/nav';
import { deskFor, deskMatch } from '../desk/catalog';
// the 3D model's view (and three.js with it) is loaded when a reader opens a model
const DeskStage = lazy(() => import('../desk/DeskApp').then((m) => ({ default: m.DeskStage })));
import { lessonOrigin } from '../lib/books';
import { getA11y, announce } from '../lib/a11y';
import { A11yButton } from '../components/A11yButton';
import { CaptionWords, langOf, type SpeechClock } from '../components/a11y/CaptionWords';
import { LessonCaption } from '../components/LessonCaption';
// trust and safety: report a mistake, the microphone explained before the browser asks
import { ReportSheet } from '../components/trust/ReportSheet';
import { MicNotice } from '../components/trust/MicNotice';
import { micChoice, type MicChoice } from '../lib/trust';

/** `embed`: inside a partner's app (the embed SDK); `fromScanner`: the lesson was just made in the scanner embed. */
type Props = { onBack: () => void; embed?: boolean; fromScanner?: boolean };
const LOST_TO_PHOTO_MS = 1800;     // a found page that stays lost this long falls back to the frozen capture
const LOST_FADE_MS = 300;        // a found page that stays lost this long fades from the camera view (the hint shows)
const SEARCH_GIVE_UP_MS = 4000;    // a revealed scene whose page was never found shows on the capture after this
const BOOK_GIVE_UP_MS = 9000;      // the reader's own book: time to find the page and hold the phone over it
const REVEAL_TIMEOUT_MS = 75000;   // generation that produces nothing usable in this time is reported, not waited for
const DEBUG = new URLSearchParams(location.search).has('debug');
const REVIEW = new URLSearchParams(location.search).has('review'); // chrome-free rendering for screenshots and judging
const PRESENT = new URLSearchParams(location.search).has('present'); // whole page, title and captions, no controls: for recordings
/** Desktops and landscape tablets: the page sits whole on the left and the lesson panel is docked at the right (the
 *  same query is in index.css, `.experience.wide`). */
// short and wide windows too (a phone held sideways, a laptop zoomed to 200%): there the page would be tiny above the panel
const WIDE_QUERY = '(min-width: 900px) and (min-aspect-ratio: 5/4), (min-width: 600px) and (max-height: 520px) and (min-aspect-ratio: 5/4)';
/** The docked panel's width on a wide screen, and the room kept under the page for the caption and controls elsewhere. */
const panelWidth = (cw: number) => Math.round(Math.min(420, Math.max(320, cw * 0.3)));
const reserveBelow = (cw: number) => (cw <= 440 ? 262 : 214);
const CONTAIN = REVIEW || PRESENT;
const LIVE_LESSON = !REVIEW;       // the tutor narrates over Gemini Live; judging screenshots use the recorded clips
// recordings: when each clip starts (page time), so narration can be mixed into the captured video afterwards
const clipLog: { id: string; url: string; text: string; at: number; durationMs: number }[] = ((window as any).__clipLog ??= []);
const logClip = (c: AudioClip) => { if (PRESENT || REVIEW) clipLog.push({ id: c.id, url: c.url, text: c.text, at: performance.now(), durationMs: c.durationMs }); };

/** The narration clip of a scene version's first step exists (or the step has nothing to say). */
function narrationReady(scene: Scene, version: number, audio: AudioClip[]) {
  const first = scene.steps[0];
  if (!first || !first.narration) return true;
  return audio.some((a) => a.kind === 'narration' && a.stepId === first.id && (a.version ?? 1) === Math.max(1, version));
}

export function ExperienceView({ onBack, embed = false, fromScanner = false }: Props) {
  const scene = useStore((s) => s.scene);
  const sceneVersion = useStore((s) => s.sceneVersion);
  const revealedVersion = useStore((s) => s.revealedVersion);
  const markRevealed = useStore((s) => s.markRevealed);
  const verifications = useStore((s) => s.verifications);
  const pendingVersion = useStore((s) => s.pendingVersion);
  const pageImageUrl = useStore((s) => s.pageImageUrl);
  const page = useStore((s) => s.page);
  const assets = useStore((s) => s.assets);
  const audio = useStore((s) => s.audio);
  const status = useStore((s) => s.status);
  const phase = useStore((s) => s.phase);
  const setPhase = useStore((s) => s.setPhase);
  const fail = useStore((s) => s.fail);
  const quick = useStore((s) => s.quickPartial);
  const muted = useStore((s) => s.muted);
  const setMuted = useStore((s) => s.setMuted);
  const theatreOpen = useStore((s) => s.theatreOpen);
  const setTheatre = useStore((s) => s.setTheatre);
  const error = useStore((s) => s.error);
  const trackingInfo = useStore((s) => s.tracking);
  const experienceId = useStore((s) => s.id);

  const stageRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const slotHostsRef = useRef<(HTMLDivElement | null)[]>([null, null]); // two hosts so each SceneRenderer owns a fresh canvas without WebGL collisions
  const renderers = useRef<(SceneRenderer | null)[]>([null, null]);
  const [activeSlot, setActiveSlot] = useState<number>(-1);
  const activeSlotRef = useRef(-1); // read by callbacks that outlive a render (speech queue, timers, tools)
  const onStepRef = useRef<(sc: Scene, index: number) => void>(() => {});
  onStepRef.current = (sc, index) => { setStepIndex(index); if (!tutorLive.current) narrateStep(sc, index); else showStepLines(sc, index); };
  const [prepared, setPrepared] = useState<Record<number, boolean>>({}); // renderer initialised and pictures loaded, per version
  const speechRef = useRef(new SpeechQueue());
  const tutorRef = useRef<LiveTutor | null>(null);   // one session per lesson
  const tutorExpRef = useRef<string | null>(null); // guard against stale session across page switches
  const tutorLive = useRef(false);                   // the tutor is narrating: recorded clips stay quiet
  const pttRef = useRef<WavRecorderHandle | null>(null);
  const narrationLoader = useRef(new NarrationLoader());
  const explainBusyRef = useRef<string | null>(null);
  const explainEpochRef = useRef(0);
  const narrationFinished = useRef(false);
  const resumeNarration = useRef<(() => void) | null>(null);
  const askAbort = useRef<AbortController | null>(null);
  const micStarting = useRef(false);
  const micEpoch = useRef(0);
  const [micLevel, setMicLevel] = useState(0);
  const [lastQuestion, setLastQuestion] = useState('');
  const voiceTone = () => getA11y().indianVoice ?? 'indian_calm';
  const [pageImg, setPageImg] = useState<HTMLImageElement | null>(null);
  const [caption, setCaption] = useState('');
  const [captionBy, setCaptionBy] = useState<'tutor' | 'you' | 'line'>('tutor');
  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [vars, setVars] = useState<Record<string, number>>({});
  const [knob, setKnob] = useState<string | null>(null);
  const [whatIf, setWhatIf] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const reader = useReader();
  const [typed, setTyped] = useState('');
  // a story page can also become a film (the story engine, a few minutes); the reader lands on the story as it is made
  const quickKind = quick?.kind;
  const [filming, setFilming] = useState(false);
  const makeFilm = async () => {
    if (!experienceId) return;
    setFilming(true);
    try {
      const job = await storyFromLesson(experienceId);
      if ('reused' in job) { navigate(`/story/${job.storyId}`); return; }
      for (let i = 0; i < 40; i++) { const j = await getJob(job.id, 5000); if (j.storyId) { navigate(`/story/${j.storyId}`); return; } if (j.status === 'failed') break; }
      navigate(`/app/jobs/${job.id}`);
    } catch (e: any) { alert(String(e?.message || e)); setFilming(false); }
  };
  const signInAvailable = useSignInAvailable();
  const [lessonDone, setLessonDone] = useState(false);
  const questionTimer = useRef<number | null>(null);
  const questionText = useRef('');     // progressive disclosure: knobs appear only when asked for
  const [speaking, setSpeaking] = useState(false);
  const [fit, setFit] = useState({ scale: 1, x: 0, y: 0 });
  const [wide, setWide] = useState<{ on: boolean; panel: number; x0: number; x1: number }>({ on: false, panel: 380, x0: 24, x1: 0 });
  const topBarRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [arState, setArState] = useState<TrackerState>('idle');
  const [arLive, setArLive] = useState(false);
  const [lostLong, setLostLong] = useState(false);
  const [arLost, setArLost] = useState(false); // a found page is not seen right now (before the photo takes over)
  const [bookMiss, setBookMiss] = useState(false); // on the reader's book the page was not found in time: say why the photo shows
  const [searchGaveUp, setSearchGaveUp] = useState(false);
  const everFound = useRef(false);
  const [tutor, setTutor] = useState<TutorState>('off');
  const [tutorNote, setTutorNote] = useState('');
  const [micOn, setMicOn] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [micAsk, setMicAsk] = useState(false);   // the microphone explanation is open (once per device)
  const [rest, setRest] = useState('');          // the server ended or refused the voice on purpose: what to tell the reader
  const [stats, setStats] = useState('');
  const stepTimer = useRef<number | null>(null);
  const lostSince = useRef<number | null>(null);
  const knobTimer = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const [, setCamTick] = useState(0);  // the camera was opened or closed from this screen ("On my book")
  const [targetAt, setTargetAt] = useState(0); // when the camera began to look for this lesson's page
  const session = camera.current;
  const arAvailable = !!session && session.tracker.state !== 'idle';
  const onBook = arAvailable && session!.onPage; // looking for a known page on the reader's printed book
  const revealed = revealedVersion > 0;
  const report = (event: string, detail = '') => { const id = useStore.getState().id; if (!id || CONTAIN) return; try { void fetch(`/api/experiences/${id}/metrics`, { method: 'POST', body: JSON.stringify({ at: Date.now(), tutor: event, detail: detail.slice(0, 160), ua: navigator.userAgent.slice(0, 80) }), headers: { 'content-type': 'application/json' }, keepalive: true }); } catch { /* best effort */ } };

  // recordings and debugging can read the simulation's state
  useEffect(() => {
    if (!PRESENT && !DEBUG) return;
    (window as any).__lbState = () => { const r = active(); if (!r) return null; const rt: any = r.runtime; const tv = rt.scene.vars.find((v: any) => v.role === 'time'); return { t: tv ? rt.getVar(tv.id) : null, max: tv?.max, playing: rt.playing, step: rt.stepIndex, paused: pausedRef.current, tutor: tutorRef.current ? (tutorRef.current as any).state : null, lesson: conductor.current.phase, lessonStep: conductor.current.step }; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- progress: what the reader did, for their own record (Firestore) and the analytics (BigQuery) ----------
  const tracking = !CONTAIN;
  // the page image for the reader's progress: the saved one, never the browser-only preview shown while a page is made
  const meta = (): Partial<LessonMeta> => { const st = useStore.getState(), q = st.quickPartial; const img = st.pageImageUrl && !/^(blob|data):/.test(st.pageImageUrl) ? st.pageImageUrl : st.id ? apiUrl(`/api/files/${st.id}/page.jpg`) : undefined; return { title: q?.title, subject: q?.subject, kind: q?.kind, language: q?.language, pageImageUrl: img }; };
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!tracking || !revealed || !experienceId || !scene || openedFor.current === experienceId) return;
    openedFor.current = experienceId;
    track({ ...meta(), experienceId, event: 'lesson_open', totalSteps: scene.steps.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, experienceId]);
  useEffect(() => {
    if (!tracking || !revealed || !experienceId || !scene) return;
    track({ ...meta(), experienceId, event: 'step', step: stepIndex, totalSteps: scene.steps.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, revealed, experienceId]);
  useEffect(() => {
    // time on the page, in half-minute slices while it is open and visible; the remainder when the reader leaves
    if (!tracking || !revealed || !experienceId) return;
    let last = Date.now();
    const flush = () => { const ms = Date.now() - last; last = Date.now(); if (ms >= 3000 && document.visibilityState === 'visible') track({ ...meta(), experienceId, event: 'time', durationMs: ms }); };
    const id = window.setInterval(flush, 30000);
    const onHide = () => { if (document.visibilityState === 'hidden') { const ms = Date.now() - last; last = Date.now(); if (ms >= 3000) track({ ...meta(), experienceId, event: 'time', durationMs: ms }); } else last = Date.now(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onHide); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, experienceId]);
  /** A spoken question arrives in pieces; it is counted once the reader has stopped talking for a moment. */
  function noteQuestion(text: string) {
    if (!tracking) return;
    questionText.current = text;
    if (questionTimer.current) clearTimeout(questionTimer.current);
    questionTimer.current = window.setTimeout(() => {
      const id = useStore.getState().id; const q = questionText.current.trim();
      if (id && q.length > 3) track({ ...meta(), experienceId: id, event: 'question', detail: q.slice(0, 300) });
      questionText.current = '';
    }, 2500);
  }
  function openQuiz() { if (!pausedRef.current) togglePause(); cancelQuestion(); setQuizOpen(true); tutorRef.current?.setOutputMuted(true); }
  function closeQuiz() { setQuizOpen(false); tutorRef.current?.setOutputMuted(muted || pausedRef.current); }
  function explainInLesson(prompt: string) {
    setQuizOpen(false);
    const t = tutorRef.current;
    if (t && tutorLive.current) { t.setOutputMuted(muted); t.sendText(prompt); }
  }

  // ---------- page image (crops + fallback background) ----------
  const [displayImageUrl, setDisplayImageUrl] = useState<string | undefined>(pageImageUrl);
  useEffect(() => { setDisplayImageUrl(pageImageUrl); }, [pageImageUrl]);
  useEffect(() => {
    const src = displayImageUrl;
    if (!src) return;
    let cancelled = false;
    let retryTimer = 0;
    let attempts = 0;
    const load = (url: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { if (!cancelled) setPageImg(img); };
      img.onerror = () => {
        if (cancelled) return;
        attempts++;
        const savedUrl = experienceId ? apiUrl(`/api/files/${experienceId}/page.jpg`) : undefined;
        if (attempts === 1 && savedUrl && url !== savedUrl) { setDisplayImageUrl(savedUrl); return; }
        if (attempts <= 2) {
          retryTimer = window.setTimeout(() => load(`${url.split('?')[0]}?r=${attempts}`), 800 * attempts);
        }
      };
      img.src = url;
    };
    load(src);
    return () => { cancelled = true; if (retryTimer) window.clearTimeout(retryTimer); };
  }, [displayImageUrl, experienceId]);

  // ---------- a renderer per scene version, prepared offscreen in its own slot ----------
  const active = () => (activeSlotRef.current >= 0 ? renderers.current[activeSlotRef.current] : null);
  const say = (text: string, by: 'tutor' | 'you' | 'line' = 'tutor') => { setCaption(text); setCaptionBy(by); };
  useEffect(() => {
    if (!scene || !pageImg || sceneVersion < 1) return;
    const slot = sceneVersion % 2;
    const host = slotHostsRef.current[slot]; if (!host) return;
    let cancelled = false;
    const old = renderers.current[slot];
    renderers.current[slot] = null;
    old?.destroy();
    host.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.className = 'page-canvas-inner';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    host.appendChild(canvas);
    const displayScene = prepareLessonScene(scene, pageImg, useStore.getState().quick?.figures);
    const r = new SceneRenderer({
      scene: displayScene, pageImage: pageImg, assetUrls: assets, instructional: scene.kind !== 'story' && scene.kind !== 'picture',
      narrationClock: () => activeSlotRef.current === slot && !tutorLive.current && !askAbort.current && !narrationFinished.current
        ? mixer.speechClock() : null,
    });
    renderers.current[slot] = r;
    r.init(canvas).then(() => {
      if (cancelled || renderers.current[slot] !== r) { r.destroy(); canvas.remove(); return; }
      r.runtime.on((e) => {
        if (renderers.current[slot] !== r || activeSlotRef.current !== slot) return;
        if (e.type === 'say') playLine(e.lineId);
        if (e.type === 'sfx') mixer.sfx(e.name);
        if (e.type === 'step') onStepRef.current(scene, e.index);
      });
      const done = () => { if (!cancelled && renderers.current[slot] === r) { document.documentElement.dataset.assetsReady = '1'; setPrepared((m) => ({ ...m, [sceneVersion]: true })); } };
      if (r.pendingAssets <= 0) done();
      else { document.documentElement.dataset.assetsReady = '0'; const wait = window.setInterval(() => { if (cancelled || r.pendingAssets <= 0 || renderers.current[slot] !== r) { clearInterval(wait); done(); } }, 150); }
    }).catch((e) => { console.error('[scene] renderer failed', e); if (!cancelled && !revealed) fail('renderer'); });
    return () => {
      cancelled = true;
      if (renderers.current[slot] === r) renderers.current[slot] = null;
      r.destroy();
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, sceneVersion, pageImg]);
  // pictures that arrive after the renderer was built
  useEffect(() => { for (const r of renderers.current) if (r) void Promise.all(Object.entries(assets).map(([id, url]) => r.addAsset(id, url))); }, [assets]);
  useEffect(() => { mixer.setMuted(muted || CONTAIN); tutorRef.current?.setOutputMuted(muted || pausedRef.current); }, [muted]);
  useEffect(() => { const id = window.setInterval(() => setSpeaking((s) => { const busy = speechRef.current.busy || !!mixer.speakingId; return s === busy ? s : busy; }), 250); return () => clearInterval(id); }, []);
  const [audioLocked, setAudioLocked] = useState(() => mixer.isLocked);
  useEffect(() => {
    mixer.onLockChange = (locked) => setAudioLocked(locked);
    return () => { mixer.onLockChange = undefined; };
  }, []);
  useEffect(() => () => {
    explainEpochRef.current++;
    resumeNarration.current?.();
    askAbort.current?.abort();
    micEpoch.current++;
    const c = conductor.current; c.phase = 'off'; if (c.timer) window.clearTimeout(c.timer); if (c.watchdog) window.clearTimeout(c.watchdog);
    if (pttRef.current) { pttRef.current.stop(); pttRef.current = null; }
    speechRef.current.clear(); for (const r of renderers.current) r?.destroy(); mixer.destroy(); camera.current?.stop(); tutorRef.current?.stop();
  }, []);

  // ---------- the reveal: only a version that is verified, voiced and drawn becomes visible ----------
  const ver = scene ? verifications[sceneVersion] : undefined;
  const validated = !!scene && sceneVersion >= 1 && !!ver && !!prepared[sceneVersion] && narrationReady(scene, sceneVersion, audio);
  useEffect(() => {
    if (!validated || !scene || sceneVersion <= revealedVersion) return;
    const slot = sceneVersion % 2, other = 1 - slot;
    const old = renderers.current[other];
    const prevStep = revealedVersion > 0 && old ? old.runtime.stepIndex : -1; // a richer version continues from the same step
    activeSlotRef.current = slot;
    setActiveSlot(slot);
    markRevealed(sceneVersion);
    const r = renderers.current[slot];
    if (r) {
      setVars(Object.fromEntries(scene.vars.map((v) => [v.id, r.runtime.getVar(v.id) ?? v.init])));
      r.runtime.resetTime();
      const step = prevStep >= 0 ? Math.min(prevStep, scene.steps.length - 1) : 0;
      if (scene.steps.length) r.runtime.goToStep(step, true);
      setStepIndex(Math.max(0, r.runtime.stepIndex));
      mixer.setAmbience(getA11y().interfaceSounds && (scene.kind === 'story' || scene.kind === 'picture') ? scene.audio.ambience : undefined);
      const tv = scene.vars.find((v) => v.role === 'time');
      if (tv && !scene.steps.some((s) => s.play !== undefined)) r.runtime.setPlaying(true);
      r.setPaused(pausedRef.current);
      if (revealedVersion > 0 && !tutorLive.current && !pausedRef.current) startNarration(scene, Math.max(0, r.runtime.stepIndex)); // a richer version in the recorded-clip path
    }
    if (old) window.setTimeout(() => { if (renderers.current[other] === old) { old.destroy(); renderers.current[other] = null; } }, 900);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validated, sceneVersion]);
  // a richer version that is verified takes over while the tutor is between sentences (or at a loop boundary otherwise)
  useEffect(() => {
    if (!pendingVersion || !tutorLive.current) return;
    const st = useStore.getState();
    if (st.pendingScene && st.verifications[st.pendingVersion] && (tutor === 'ready' || tutor === 'listening')) st.applyPendingScene();
  }, [pendingVersion, tutor, verifications]);
  // generation that never becomes usable is reported instead of leaving the loading treatment on forever
  useEffect(() => {
    if (revealed || status === 'error') return;
    const id = window.setTimeout(() => { if (!useStore.getState().revealedVersion && useStore.getState().phase !== 'failed') fail('timeout'); }, REVEAL_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [revealed, status, fail]);

  // the tutor's session opens only in Gemini Live mode; default Lesson Tutor plays verified narration directly
  useEffect(() => { if (LIVE_LESSON && getA11y().tutorVoice === 'live' && experienceId && !REVIEW) { const t = ensureTutor(); t?.connect().catch(() => { /* the reveal retries and falls back */ }); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [experienceId]);

  // the first reveal starts the lesson, as soon as the experience has an id (its record exists for the tutor)
  const lessonStarted = useRef(false);
  useEffect(() => {
    if (!revealed || !scene || lessonStarted.current) return;
    if (LIVE_LESSON && !experienceId) return; // the id arrives a moment after the verification; wait for it
    lessonStarted.current = true;
    startLesson(scene);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, experienceId]);

  // ---------- the lesson, conducted: the app moves the page from step to step and hands the tutor one step at a time;
  // the next step starts when the tutor has finished speaking. Only after the last step does the tutor show a what-if
  // and invite questions. The reader may interrupt at any moment; after the answer, the interrupted step is finished.
  const begun = useRef(false);   // the lesson (tutor or recorded narration) has started
  const startAt = useRef(0);     // the step it starts from
  const conductor = useRef<{ phase: 'off' | 'steps' | 'end' | 'open'; step: number; interrupted: boolean; timer: number | null; watchdog: number | null; sentAt: number; retries: number }>({ phase: 'off', step: 0, interrupted: false, timer: null, watchdog: null, sentAt: 0, retries: 0 });
  const stepMessage = (sc: Scene, i: number, resume: boolean) => {
    const st = sc.steps[i]!, n = sc.steps.length;
    return resume
      ? `LESSON STEP ${i + 1} OF ${n}, CONTINUED. The reader spoke while you were explaining this step. Finish it in one or two short sentences without repeating yourself. Script: "${st.narration ?? ''}"`
      : `LESSON STEP ${i + 1} OF ${n}${st.title ? ` ("${st.title}")` : ''}. The page now shows this step. Script: "${st.narration ?? ''}" Explain this step now in three or four short sentences of your own, keeping every number and name exactly, and point at what is moving on the page. Do not ask the reader anything and do not mention later steps.`;
  };
  /** Hand the tutor one step: 'new' moves the page there first, 'resume' asks it to finish a step the reader
   *  interrupted, 'retry' sends a step again that it never began. */
  function conductStep(i: number, mode: 'new' | 'resume' | 'retry' = 'new') {
    const sc = useStore.getState().scene, r = active(), t = tutorRef.current;
    if (!sc || !r || !t || !sc.steps[i]) return;
    const c = conductor.current;
    c.phase = 'steps'; c.step = i; c.interrupted = false; c.sentAt = performance.now(); if (mode !== 'retry') c.retries = 0;
    if (mode === 'new' && r.runtime.stepIndex !== i) r.runtime.goToStep(i);
    if (sc.vars.some((v) => v.role === 'time') && sc.steps[i]!.play !== false && !pausedRef.current) r.runtime.setPlaying(true);
    t.sendText(stepMessage(sc, i, mode === 'resume'));
    armWatchdog();
  }
  /** A step the tutor never starts to speak (a lost message, a tool call with no turn after it) is sent once more,
   *  then the lesson moves on, so it can never stall in silence. */
  function armWatchdog() {
    const c = conductor.current;
    if (c.watchdog) window.clearTimeout(c.watchdog);
    c.watchdog = window.setTimeout(() => {
      c.watchdog = null;
      const t = tutorRef.current, sc = useStore.getState().scene;
      if (!t || !sc || c.phase !== 'steps' || pausedRef.current) return;
      if (t.lastAudioAt > c.sentAt || t.current === 'speaking' || t.current === 'acting' || t.heardRecently(1500)) return; // it is talking, or the reader is
      if (c.retries < 1) { c.retries++; conductStep(c.step, 'retry'); }
      else if (c.step + 1 < sc.steps.length) conductStep(c.step + 1);
      else conductEnd();
    }, 9000);
  }
  function conductEnd() {
    const sc = useStore.getState().scene, t = tutorRef.current; if (!sc || !t) return;
    const c = conductor.current; c.phase = 'end'; if (c.watchdog) { window.clearTimeout(c.watchdog); c.watchdog = null; }
    const p = sc.vars.find((v) => v.role === 'param');
    t.sendText(p
      ? `LESSON END. You have explained every step. Now show the reader one "what if": call set_parameter to move ${p.label ?? p.id} (${p.id}) to a clearly different value between ${p.min} and ${p.max}, call run_simulation, and say in two sentences what changed on the page and why, using only the page's own relation. Then call set_parameter to put it back to ${p.init}. Only now, invite the reader to ask a question or try a what-if of their own.`
      : 'LESSON END. You have explained every step. Sum up the page in two sentences, then invite the reader to ask a question.');
  }
  /** After each tutor turn: the next step, the interrupted step's end, the closing what-if, or nothing (free conversation).
   *  Only a turn the tutor spoke in counts: a turn that only called a tool is followed by the spoken one. */
  function onTutorTurnDone(spoke: boolean) {
    const c = conductor.current;
    if (!spoke) return;
    if (c.timer) window.clearTimeout(c.timer);
    c.timer = window.setTimeout(function advance() {
      c.timer = null;
      const t = tutorRef.current, sc = useStore.getState().scene;
      if (!t || !sc || pausedRef.current) return;
      if (t.current === 'speaking' || t.current === 'thinking' || t.current === 'acting') return; // a new turn has begun; its end comes back here
      if (t.heardRecently(1500)) { c.timer = window.setTimeout(advance, 1200); return; } // the reader is still talking
      if (c.phase === 'steps') {
        if (c.interrupted) conductStep(c.step, 'resume');
        else if (c.step + 1 < sc.steps.length) conductStep(c.step + 1);
        else conductEnd();
      } else if (c.phase === 'end') c.phase = 'open';
    }, 650);
  }

  // ---------- the lesson: calm Indian professor voice by default, or interactive Gemini Live AI when chosen ----------
  function startLesson(sc: Scene) {
    begun.current = true;
    const from = Math.min(startAt.current, Math.max(0, sc.steps.length - 1)); // a host may ask for a step before the lesson begins
    const useLiveAi = LIVE_LESSON && getA11y().tutorVoice === 'live';
    if (!useLiveAi || !experienceId) {
      if (tutorRef.current) { tutorRef.current.stop(); tutorRef.current = null; }
      tutorLive.current = false;
      setPhase('ready');
      startNarration(sc, from);
      return;
    }
    const t = ensureTutor(); if (!t) { startNarration(sc, from); return; }
      tutorLive.current = true;
      say(sc.steps[from]?.narration ?? quick?.gist ?? '', 'tutor');
      (async () => {
        try {
          await t.connect();
          setPhase('live');
          if (sc.steps.length) conductStep(conductor.current.phase === 'steps' ? conductor.current.step : from);
          else conductEnd();
          report('lesson-begun');
      } catch (e) {
        console.warn('[tutor] live lesson unavailable, using recorded narration', e);
        if (t.rest) setRest(t.rest.message);
        report('live-failed', String((e as any)?.message || e));
        tutorLive.current = false; setTutor('unavailable'); setTutorNote('voice unavailable');
        startNarration(sc, Math.max(0, active()?.runtime.stepIndex ?? 0));
      }
    })();
  }
  function startListening() {
    const t = tutorRef.current; if (!t) return;
    t.listen().then(() => setMicOn(true)).catch((e: any) => { const denied = /NotAllowed|denied|dismissed/i.test(String(e?.message || e?.name)); setTutorNote(denied ? 'microphone not allowed' : ''); if (denied) say('To talk to the tutor, allow the microphone. The lesson continues without it.', 'line'); report('mic-failed', String(e?.message || e?.name)); });
  }
  function onMicChosen(c: MicChoice) {
    setMicAsk(false);
    if (c === 'voice') { if (tutorLive.current) startListening(); else void toggleMic(); }
    else window.setTimeout(() => document.getElementById('ask-input')?.focus(), 60);
  }
  function showStepLines(sc: Scene, index: number) {
    // in a live lesson the characters' printed lines appear as bubbles while the tutor tells the story
    const s = sc.steps[index]; if (!s) return;
    (s.say ?? []).forEach((l, i) => window.setTimeout(() => active()?.sayBubble(l.el, l.text, 2500 + l.text.length * 70), i * 2600));
  }

  // ---------- recorded narration (fallback and review mode): steps in order, looping ----------
  const clipFor = useCallback((pred: (a: AudioClip) => boolean) => { const st = useStore.getState(); const v = Math.max(1, st.revealedVersion || st.sceneVersion); return st.audio.find((a) => (a.version ?? 1) === v && pred(a)); }, []);
  function startNarration(sc: Scene, index: number) {
    if (tutorLive.current || pausedRef.current) return;
    narrationFinished.current = false;
    const s = sc.steps[index];
    const q = speechRef.current;
    if (q.busy) return;
    const readyClip = s ? clipFor((a) => a.kind === 'narration' && a.stepId === s.id) : undefined;
    // A newly recorded, verified step already has its matching studio voice. Older
    // lessons and alternate voice preferences still go through the explanation service.
    const matchingVoice = voiceTone() === 'indian_calm' && readyClip?.voice === 'Despina' && readyClip.text === s?.narration;
    if ((matchingVoice || getA11y().tutorVoice !== 'natural') && readyClip?.url && readyClip.text.trim().length >= 50) {
      explainBusyRef.current = null;
      fallbackQueueStep(sc, index);
      return;
    }
    if (experienceId && !CONTAIN && getA11y().tutorVoice === 'natural') {
      const tone = voiceTone();
      const cacheKey = `${experienceId}:${sc.steps[index]?.id}:${sc.steps[index]?.narration}:${tone}`;
      if (explainBusyRef.current === cacheKey) return;
      explainBusyRef.current = cacheKey;
      const epoch = ++explainEpochRef.current;
      const stage = active();
      stage?.setNarrationPending(true);
      const fetchExplain = (idx: number) => narrationLoader.current.load(experienceId, sc, idx, tone);
      // Only show a gentle loading indicator if fetch takes >250ms; never display full text before voice arrives
      const slowTip = window.setTimeout(() => {
        if (explainEpochRef.current === epoch && !pausedRef.current) say('Preparing voice explanation…', 'tutor');
      }, 250);
      void fetchExplain(index).then(async (explained) => {
        window.clearTimeout(slowTip);
        if (explainEpochRef.current !== epoch) return;
        stage?.setNarrationPending(false);
        if (pausedRef.current) await new Promise<void>((resolve) => { resumeNarration.current = resolve; });
        const cur = active();
        if (explainEpochRef.current !== epoch || pausedRef.current || tutorLive.current || (cur && cur.runtime.stepIndex !== index)) return;
        // Pre-warm next step only if it does not already have a generated clip
        const nextStep = sc.steps[index + 1];
        if (nextStep && !(tone === 'indian_calm' && clipFor((a) => a.kind === 'narration' && a.stepId === nextStep.id && a.voice === 'Despina' && a.text === nextStep.narration && !!a.url))) {
          void fetchExplain(index + 1).catch(() => {});
        }
        // Reveal caption text and start audio together
        if (explained.text) say(explained.text, 'tutor');
        if (explained.audioBase64) {
          setTutor('speaking');
          await mixer.playAudioBase64(`exp-${experienceId}-s${index}`, explained.audioBase64);
        } else if (explained.text) {
          setTutor('speaking');
          await mixer.sayText(`exp-${experienceId}-s${index}`, explained.text, sc.lang);
        }
        if (explainEpochRef.current === epoch && !pausedRef.current && !tutorLive.current && active() === cur && (!cur || cur.runtime.stepIndex === index)) {
          setTutor('ready');
          scheduleAdvance(sc, index, mixer.muted ? Math.max(5000, explained.text.split(/\s+/).length * 400) : 1200);
        }
      }).catch(() => {
        window.clearTimeout(slowTip);
        if (explainEpochRef.current === epoch) stage?.setNarrationPending(false);
        const cur = active();
        if (explainEpochRef.current === epoch && !pausedRef.current && !tutorLive.current && (!cur || cur.runtime.stepIndex === index)) {
          fallbackQueueStep(sc, index);
        }
      }).finally(() => {
        if (explainEpochRef.current === epoch && explainBusyRef.current === cacheKey) explainBusyRef.current = null;
      });
      return;
    }
    fallbackQueueStep(sc, index);
  }
  function fallbackQueueStep(sc: Scene, index: number) {
    const s = sc.steps[index];
    const q = speechRef.current;
    if (q.busy) return;
    if (!s) {
      const overview = quick?.gist || sc.title;
      if (!overview) return;
      const fallbackClip: AudioClip = { id: 'tts-overview', url: '', kind: 'narration', text: overview, durationMs: Math.max(2500, overview.length * 65), version: 1 };
      q.enqueue({ clip: fallbackClip, lang: sc.lang, onStart: () => say(overview) });
      return;
    }
    const items = [] as { clip: AudioClip; lang?: string; onStart?: () => void }[];
    const narration = clipFor((a) => a.kind === 'narration' && a.stepId === s.id);
    if (narration) items.push({ clip: narration, lang: sc.lang, onStart: () => { say(narration.text); logClip(narration); } });
    else if (s.narration) {
      const fallbackClip: AudioClip = { id: `tts-step-${s.id}`, url: '', kind: 'narration', text: s.narration, stepId: s.id, durationMs: Math.max(2500, s.narration.length * 65), version: 1 };
      items.push({ clip: fallbackClip, lang: sc.lang, onStart: () => say(s.narration!) });
    }
    (s.say ?? []).forEach((l, i) => { const c = clipFor((a) => a.id === `say-${s.id}-${i}` && a.text === l.text) ?? clipFor((a) => a.kind === 'line' && a.text === l.text); if (c) items.push({ clip: c, onStart: () => { say(`${l.speaker}: ${l.text}`, 'line'); logClip(c); active()?.sayBubble(l.el, l.text, c.durationMs); } }); });
    const nextS = sc.steps[index + 1];
    if (nextS) {
      const nextClip = clipFor((a) => a.kind === 'narration' && a.stepId === nextS.id);
      if (nextClip?.url) void mixer.preload(nextClip.id, nextClip.url).catch(() => {});
    }
    if (!items.length) { scheduleAdvance(sc, index, (s.dur ?? 3) * 1000); return; }
    q.onIdle = () => scheduleAdvance(sc, index, narration?.voice === 'Despina' ? 200 : (s.dur ?? 1) * 1000);
    q.enqueue(...items);
  }
  function scheduleAdvance(sc: Scene, index: number, waitMs: number) {
    narrationFinished.current = true;
    if (stepTimer.current) clearTimeout(stepTimer.current);
    stepTimer.current = window.setTimeout(() => {
      const r = active(); if (!r || pausedRef.current || r.runtime.stepIndex !== index || tutorLive.current) return;
      if (index + 1 < sc.steps.length) r.runtime.nextStep();
      else {
        const st = useStore.getState();
        if (st.pendingScene && st.verifications[st.pendingVersion] && narrationReady(st.pendingScene, st.pendingVersion, st.audio)) { st.applyPendingScene(); return; }
        setLessonDone(true);
        if (experienceId && tracking) track({ ...meta(), experienceId, event: 'lesson_complete', totalSteps: sc.steps.length });
        setPaused(true); pausedRef.current = true;
        r.runtime.setPlaying(false);
        say('Explanation finished. Click Ask for any question, Quiz to practice, or Replay to listen again.', 'tutor');
      }
    }, waitMs);
  }
  function cancelQuestion() {
    if (askAbort.current) mixer.stopSpeech();
    askAbort.current?.abort(); askAbort.current = null;
    micEpoch.current++; micStarting.current = false;
    pttRef.current?.stop(); pttRef.current = null;
    setMicOn(false); setMicLevel(0); setTutor('ready');
  }
  function stopNarration() {
    active()?.setNarrationPending(false);
    explainEpochRef.current++; explainBusyRef.current = null;
    resumeNarration.current?.(); resumeNarration.current = null;
    speechRef.current.clear();
    if (stepTimer.current) clearTimeout(stepTimer.current);
  }
  function narrateStep(sc: Scene, index: number) { stopNarration(); startNarration(sc, index); }
  function playLine(lineId: string) {
    const l = scene?.audio.lines.find((x) => x.id === lineId);
    if (tutorLive.current) { if (l) { say(`${l.speaker}: ${l.text}`, 'line'); active()?.sayBubble(l.el, l.text, 2500 + l.text.length * 70); } return; }
    const clip = clipFor((a) => a.id === `line-${lineId}`);
    if (clip) speechRef.current.enqueue({ clip, onStart: () => { say(`${clip.speaker ?? ''}: ${clip.text}`, 'line'); logClip(clip); active()?.sayBubble(l?.el, clip.text, clip.durationMs); } });
    else if (l) say(`${l.speaker}: ${l.text}`, 'line');
  }
  function togglePause() {
    const r = active(); if (!r) return;
    if (pausedRef.current && lessonDone) { replay(); return; }
    const wasQuestion = !!askAbort.current || !!pttRef.current || micStarting.current;
    cancelQuestion();
    const next = !pausedRef.current; setPaused(next); pausedRef.current = next;
    r.setPaused(next);
    if (next) { speechRef.current.pause(); if (stepTimer.current) clearTimeout(stepTimer.current); tutorRef.current?.setOutputMuted(true); }
    else {
      tutorRef.current?.setOutputMuted(muted);
      speechRef.current.resume(); resumeNarration.current?.(); resumeNarration.current = null;
      if (tutorLive.current) { if (conductor.current.phase === 'steps') conductStep(conductor.current.step, 'resume'); }
      else if (scene) {
        if (wasQuestion || (!speechRef.current.busy && !explainBusyRef.current && !narrationFinished.current)) narrateStep(scene, r.runtime.stepIndex);
        else if (narrationFinished.current) scheduleAdvance(scene, r.runtime.stepIndex, 650);
      }
    }
  }
  function replay() {
    const r = active(); if (!r || !scene) return;
    cancelQuestion(); stopNarration(); setLessonDone(false); narrationFinished.current = false;
    setPaused(false); pausedRef.current = false; tutorRef.current?.setOutputMuted(muted);
    r.setPaused(false); r.runtime.resetTime(); r.runtime.goToStep(0); setStepIndex(0);
    if (scene.vars.some((v) => v.role === 'time')) r.runtime.setPlaying(true);
    if (tutorLive.current) conductStep(0);
  }
  function nextStep() {
    const r = active(); if (!r || !scene) return;
    if (r.runtime.stepIndex + 1 < scene.steps.length) goToStep(r.runtime.stepIndex + 1);
  }
  /** Show step `i`: the tutor explains it (a conducted lesson), or its recorded narration plays. Before the lesson has
   *  begun, the page moves there and the lesson will begin from it. */
  function goToStep(i: number) {
    const r = active(); if (!r || !scene || !scene.steps.length) return;
    const target = Math.max(0, Math.min(scene.steps.length - 1, Math.round(i)));
    cancelQuestion(); stopNarration(); setLessonDone(false); r.setPaused(false);
    if (pausedRef.current) { setPaused(false); pausedRef.current = false; tutorRef.current?.setOutputMuted(muted); }
    if (!begun.current) { startAt.current = target; r.runtime.goToStep(target); return; }
    if (tutorLive.current) conductStep(target);
    else r.runtime.goToStep(target);
  }

  // ---------- inside a partner's app: tell the host page what happens, and take its commands ----------
  const embedReady = useRef<string | null>(null);
  useEffect(() => {
    if (!embed || !revealed || !experienceId || !scene || embedReady.current === experienceId) return;
    embedReady.current = experienceId;
    postToHost('ready', { lessonId: experienceId, title: useStore.getState().quickPartial?.title ?? '', step: stepIndex, steps: scene.steps.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embed, revealed, experienceId, scene]);
  useEffect(() => { if (embed && revealed && experienceId && scene) postToHost('step', { lessonId: experienceId, step: stepIndex, steps: scene.steps.length }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [stepIndex]);
  useEffect(() => { if (embed && lessonDone && experienceId) postToHost('complete', { lessonId: experienceId }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [lessonDone]);
  const hostCommand = useRef<(cmd: HostCommand) => void>(() => {});
  hostCommand.current = (cmd) => {
    if (cmd.type === 'play') { if (pausedRef.current) togglePause(); }
    else if (cmd.type === 'pause') { if (!pausedRef.current) togglePause(); }
    else if (cmd.type === 'goTo') goToStep(cmd.step);
    else if (cmd.type === 'mute') setMuted(cmd.muted);
  };
  useEffect(() => (embed ? onHostCommand((cmd) => hostCommand.current(cmd)) : undefined), [embed]);

  // ---------- the tutor: one live session per lesson; the microphone pill turns listening on and off ----------
  const runTool = useCallback((name: string, args: Record<string, unknown>) => {
    const r = active(); if (!r) return { ok: false, reason: 'the scene is not ready yet' };
    const result = executeTool(r.runtime, name, args);
    if (name === 'set_parameter' && result.ok) { setVars(Object.fromEntries(r.runtime.scene.vars.map((v) => [v.id, r.runtime.getVar(v.id) ?? v.init]))); touchKnob(String(result.parameter)); }
    if (name === 'navigate_to_step' && result.ok) setStepIndex(r.runtime.stepIndex);
    if (name === 'reset_simulation' && result.ok) { setVars(Object.fromEntries(r.runtime.scene.vars.map((v) => [v.id, v.init]))); setStepIndex(0); }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlot]); // re-created when the active slot changes so the tool executor sees the current renderer
  const runToolRef = useRef(runTool); runToolRef.current = runTool;
  function ensureTutor() {
    if (!experienceId) return null;
    if (tutorRef.current && tutorExpRef.current !== experienceId) {
      tutorRef.current.stop();
      tutorRef.current = null;
      tutorLive.current = false;
    }
    if (tutorRef.current) return tutorRef.current;
    tutorExpRef.current = experienceId;
    const t = new LiveTutor(experienceId, () => ({ ...(active()?.runtime.values() ?? {}) }), {
      onState: (st, detail) => {
        setTutor(st); setTutorNote(detail ?? ''); setMicOn(t.listening);
        if (st === 'unavailable' && t.rest) setRest(t.rest.message); else if (st === 'ready' || st === 'listening' || st === 'speaking') setRest('');
        if (st === 'unavailable' || st === 'reconnecting' || st === 'listening' || st === 'speaking') report(`tutor-${st}`, detail ?? '');
        if (st === 'unavailable' && tutorLive.current) {
          // the voice is gone: a lesson still running carries on with the recorded narration; a finished one stays finished
          tutorLive.current = false; setPhase('ready');
          const c = conductor.current, midLesson = c.phase === 'steps' || c.phase === 'off';
          c.phase = 'off'; if (c.timer) window.clearTimeout(c.timer); if (c.watchdog) window.clearTimeout(c.watchdog);
          const sc = useStore.getState().scene;
          if (midLesson && !pausedRef.current && sc) startNarration(sc, active()?.runtime.stepIndex ?? 0);
        }
      },
      onTranscript: (role, text) => { say(text, role === 'user' ? 'you' : 'tutor'); if (role === 'user') { noteQuestion(text); if (conductor.current.phase === 'steps') conductor.current.interrupted = true; } },
      onTurnDone: (spoke) => onTutorTurnDone(spoke),
      onTool: (name, args) => runToolRef.current(name, args),
      // a typed question the child-safe check held back: its kind answer, and the question is not kept
      onGuarded: (message) => { typedPending.current = null; say(message, 'line'); },
    });
    tutorRef.current = t;
    return t;
  }
  async function askPageApi(payload: { question?: string; audioBase64?: string; audioMime?: string }) {
    if (!experienceId) return;
    cancelQuestion(); stopNarration();
    const request = new AbortController(); askAbort.current = request;
    setPaused(true); pausedRef.current = true;
    active()?.setPaused(true);
    if (payload.question) setLastQuestion(payload.question);
    setTutor('thinking');
    if (!payload.question) say('Understanding your question…', 'you');
    try {
      const res = await fetch(`/api/experiences/${experienceId}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, voice: voiceTone(), stepIndex, vars }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
      });
      const data = await res.json().catch(() => ({} as any));
      if (request.signal.aborted || askAbort.current !== request) return;
      if (!res.ok) throw new Error(data.error || 'Could not reach the tutor');
      if (data.transcript && !payload.question) {
        noteQuestion(data.transcript);
        setLastQuestion(data.transcript);
        say(data.transcript, 'you');
      }
      const reply = String(data.answer || '').trim();
      if (reply) {
        say(reply, 'tutor');
        if (data.audioBase64) {
          setTutor('speaking');
          await mixer.playAudioBase64(`ask-${Date.now()}`, data.audioBase64);
        } else {
          setTutor('speaking');
          await mixer.sayText(`ask-${Date.now()}`, reply, scene?.lang || 'en');
        }
      }
      if (!request.signal.aborted) setTutor('ready');
    } catch (error: any) {
      if (request.signal.aborted || askAbort.current !== request) return;
      setTutor('ready');
      say(error?.name === 'TimeoutError' ? 'The tutor took too long to respond. Please try again.' : String(error?.message || 'Could not answer. Please try again or type your question.'), 'line');
    }
  }
  function finishWavQuestion(force = false) {
    const rec = pttRef.current;
    if (!rec) return;
    pttRef.current = null;
    setMicOn(false); setMicLevel(0);
    const clip = rec.stop(force);
    if (!clip) {
      setTutor('ready');
      say('No voice heard — click Ask and speak your question.', 'line');
      return;
    }
    void askPageApi({ audioBase64: clip.base64, audioMime: clip.mime });
  }
  async function toggleMic() {
    if (getA11y().tutorVoice !== 'live') {
      if (pttRef.current) {
        finishWavQuestion(true);
        return;
      }
      if (micChoice() === null) { setMicAsk(true); return; }
      if (micStarting.current) return;
      cancelQuestion(); stopNarration();
      micStarting.current = true;
      const epoch = ++micEpoch.current;
      setTutor('connecting');
      // Pause playback and animation cleanly so the lesson never starts speaking over the user
      explainEpochRef.current++;
      explainBusyRef.current = null;
      setPaused(true); pausedRef.current = true;
      active()?.setPaused(true);
      speechRef.current.clear();
      if (stepTimer.current) clearTimeout(stepTimer.current);
      try {
        const rec = await startWavRecorder({
          onSpeechStart: () => say('Listening. Take your time, then select Stop & Send.', 'you'),
          onLevel: setMicLevel,
          onAutoStop: () => finishWavQuestion(true),
        });
        if (epoch !== micEpoch.current) { rec.stop(); return; }
        micStarting.current = false;
        pttRef.current = rec;
        setMicOn(true);
        setTutor('listening');
        say('Listening. Speak your question, then select Stop & Send.', 'you');
      } catch (e: any) {
        if (epoch !== micEpoch.current) return;
        micStarting.current = false;
        const denied = /NotAllowed|denied|dismissed/i.test(String(e?.message || e?.name));
        setTutor('ready');
        setMicOn(false);
        setTutorNote(denied ? 'microphone not allowed' : 'microphone unavailable');
        say(denied ? 'Allow microphone access in your browser to ask questions by voice.' : 'Microphone is unavailable here.', 'line');
      }
      return;
    }
    const t = ensureTutor(); if (!t) return;
    if (t.listening) { t.mute(); setMicOn(false); return; }
    if (micChoice() === null) { setMicAsk(true); return; }
    setRest('');
    if (!tutorLive.current) { speechRef.current.clear(); if (stepTimer.current) clearTimeout(stepTimer.current); }
    try { await t.interruptAndListen(); setMicOn(true); setPhase('live'); if (!tutorLive.current) say('Listening… speak your question.'); }
    catch (e: any) { const denied = /NotAllowed|denied|dismissed/i.test(String(e?.message || e?.name)); setTutorNote(denied ? 'microphone not allowed' : 'voice not available'); setMicOn(false); say(denied ? 'This site cannot use the microphone. To ask questions, allow the microphone in your browser.' : 'Voice is not available now.', 'line'); }
  }
  useEffect(() => { tutorRef.current?.sendState(); }, [vars]);

  // ---------- AR: live video + tracked warp ----------
  useEffect(() => {
    if (!session || !arAvailable) return;
    const st = stageRef.current!;
    session.attach(st);
    if (DEBUG) { session.tracker.onLog = (m) => console.log('[tracker]', m); (window as any).__arSession = session; }
    session.tracker.onCorners = (seen: Corners | null, state: TrackerState, lift?: [number, number] | null) => {
      // on the reader's own book, the frame captured by the scanner is not the page: wait for the page itself
      const c = session.onPage && !targetReady.current ? null : seen;
      active()?.setLift(c ? lift ?? null : null);
      setArState((prev) => (prev === state ? prev : state));
      const layer = layerRef.current; if (!layer || !page) return;
      if (c) {
        lostSince.current = null; everFound.current = true;
        if (!arLive) setArLive(true);
        setLostLong(false); setSearchGaveUp(false); setArLost(false); setBookMiss(false);
        const cw = st.clientWidth, ch = st.clientHeight, s = Math.max(cw / session.vw, ch / session.vh);
        const ox = (cw - session.vw * s) / 2, oy = (ch - session.vh * s) / 2;
        const css = c.map((v, i) => (i % 2 === 0 ? v * s + ox : v * s + oy));
        const m = cornersToMatrix3d(page.w, page.h, css);
        if (m) layer.style.transform = m;
      } else {
        lostSince.current ??= performance.now();
        // the tracker says lost only after several missed frames: a page still gone a moment later is no longer where
        // the layer is, so the layer fades rather than hanging over the desk (a page found again sooner does not blink)
        if (arLive && performance.now() - lostSince.current > LOST_FADE_MS) setArLost(true);
        if (arLive && performance.now() - lostSince.current > LOST_TO_PHOTO_MS) { setArLive(false); setLostLong(true); setArLost(false); }
      }
      if (DEBUG) setStats(`${session.tracker.fps} fps · ${session.tracker.trackedPts} pts · ${state}`);
    };
    return () => { session.tracker.onCorners = null; };
  }, [session, arAvailable, page, arLive]);
  // a scene revealed before the page has been found shows on the capture right away (and moves to the camera once
  // the page is found); a page that is never found is simply read on the capture
  // On the reader's own book the camera comes first: the reader is still finding the page, so the photo waits a while
  // (and the page is still looked for behind it)
  useEffect(() => {
    if (!arAvailable || everFound.current) return;
    if (onBook) {
      if (!targetAt) return;
      const id = window.setTimeout(() => { if (!everFound.current) { setSearchGaveUp(true); setBookMiss(true); } }, BOOK_GIVE_UP_MS);
      return () => clearTimeout(id);
    }
    if (!revealed) return;
    setSearchGaveUp(true);
    const id = window.setTimeout(() => { if (!everFound.current) setSearchGaveUp(true); }, SEARCH_GIVE_UP_MS);
    return () => clearTimeout(id);
  }, [revealed, arAvailable, onBook, targetAt]);
  useEffect(() => { if (!bookMiss) return; const id = window.setTimeout(() => setBookMiss(false), 8000); return () => clearTimeout(id); }, [bookMiss]);
  // AR metrics for evaluation: every 10 s and when leaving, the tracker's counters are stored with the experience
  useEffect(() => {
    if (!session || !arAvailable || !experienceId) return;
    const send = (final = false) => {
      const t = session.tracker;
      const body = JSON.stringify({ at: Date.now(), final, fps: t.fps, state: t.state, trackedPts: t.trackedPts, kf: t.kf, ...t.metrics, badDetection: t.badDetection, ua: navigator.userAgent.slice(0, 120), video: `${session.vw}x${session.vh}` });
      try { if (final && navigator.sendBeacon) navigator.sendBeacon(`/api/experiences/${experienceId}/metrics`, new Blob([body], { type: 'application/json' })); else void fetch(`/api/experiences/${experienceId}/metrics`, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }); } catch { /* best effort */ }
    };
    const id = window.setInterval(() => send(false), 10000);
    const onHide = () => { if (document.visibilityState === 'hidden') send(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onHide); send(true); };
  }, [session, arAvailable, experienceId]);
  // the lesson's tracking data: after a scan it finds the page again when it is lost; on the reader's own book it is
  // the page to look for (a lesson made before has no capture to start from)
  const targetFor = useRef<string | null>(null);
  const targetReady = useRef(false);
  useEffect(() => {
    if (!session || !trackingInfo?.url || !arAvailable || targetFor.current === `${trackingInfo.url}|${onBook}`) return;
    targetFor.current = `${trackingInfo.url}|${onBook}`;
    fetch(trackingInfo.url).then((r) => r.arrayBuffer())
      .then((b) => (onBook ? session.lookFor(b, useStore.getState().pageImageUrl).then(() => { targetReady.current = true; setTargetAt(performance.now()); }) : session.tracker.loadDetectionData(b)))
      .catch((e) => { console.warn('[ar] tracking data', e); if (onBook) setSearchGaveUp(true); });
  }, [session, trackingInfo, arAvailable, onBook]);
  // a saved lesson without tracking data cannot be found on the paper: it shows on the photo
  useEffect(() => { if (onBook && status === 'ready' && revealed && !trackingInfo?.url) setSearchGaveUp(true); }, [onBook, status, revealed, trackingInfo]);

  /** "On my book": the camera opens and looks for this lesson's page; pressed again, the lesson goes back to the photo. */
  const [cameraNote, setCameraNote] = useState('');
  async function toggleBook() {
    mixer.unlock();
    if (onBook) { camera.current?.stop(); setBookMiss(false); setTargetAt(0); targetFor.current = null; targetReady.current = false; setCamTick((n) => n + 1); return; }
    const q = new URLSearchParams(location.search), sim = Number(q.get('sim')) || 0;
    try {
      await (await loadCamera()).forPage({ sim, simPage: q.get('simpage') ?? (sim ? pageImageUrl : null) });
      everFound.current = false; setArLive(false); setLostLong(false); setArLost(false); setSearchGaveUp(false); setCameraNote('');
      setCamTick((n) => n + 1);
    } catch (e: any) {
      setCameraNote(e?.name === 'NotAllowedError' ? 'The camera is not allowed. The lesson stays on the photo.' : 'The camera is not available here. The lesson stays on the photo.');
    }
  }

  // presentation: the live camera unless there is none, or the page was lost for a while, or it was never found
  const onPhoto = !arAvailable || lostLong || searchGaveUp;
  const layerPlaced = onPhoto || arLive; // in camera mode the layer has a transform only once the page has been found
  const computeFit = useCallback(() => {
    const st = stageRef.current; if (!st) return;
    const cw = st.clientWidth, ch = st.clientHeight;
    const isWide = !CONTAIN && window.matchMedia(WIDE_QUERY).matches, panel = panelWidth(cw), GAP = 40;
    const setLayout = (x0: number, x1: number) => setWide((o) => (o.on === isWide && o.panel === panel && o.x0 === x0 && o.x1 === x1 ? o : { on: isWide, panel, x0, x1 }));
    const pg = page ?? { w: 1000, h: 1341 };
    const { w, h } = pg;
    const updateFit = (next: { scale: number; x: number; y: number }) =>
      setFit((o) => (Math.abs(o.scale - next.scale) < 1e-4 && Math.abs(o.x - next.x) < 0.5 && Math.abs(o.y - next.y) < 0.5 ? o : next));
    if (CONTAIN) { setLayout(24, cw - 24); if (page) { const scale = Math.min(cw / w, ch / h); updateFit({ scale, x: (cw - w * scale) / 2, y: (ch - h * scale) / 2 }); } return; } // review and presentation: the whole frame
    // the photo: the whole page, never cropped, in the room the bars leave for it: on a wide screen the page and the
    // docked panel are one group centred in the window (the top bar spans the group); elsewhere the page sits above
    // the caption and controls
    const bar = topBarRef.current?.getBoundingClientRect(), stTop = st.getBoundingClientRect().top;
    const top = Math.max(52, (bar && bar.height ? bar.bottom - stTop : 52) + (isWide ? 16 : 10));
    if (isWide) {
      const aw = Math.max(40, cw - 48 - GAP - panel), ah = Math.max(40, ch - 24 - top);
      const scale = Math.min(aw / w, ah / h), pw = w * scale;
      const x0 = Math.round(Math.max(24, (cw - (pw + GAP + panel)) / 2));
      setLayout(x0, Math.round(x0 + pw + GAP + panel));
      if (page) updateFit({ scale, x: x0, y: top + (ah - h * scale) / 2 });
      return;
    }
    setLayout(8, cw - 8);
    if (!page) return;
    const reserved = Math.max(reserveBelow(cw), (bottomRef.current?.getBoundingClientRect().height ?? 0) + 24);
    const aw = Math.max(40, cw - 16), ah = Math.max(40, ch - reserved - top);
    const scale = Math.min(aw / w, ah / h);
    updateFit({ scale, x: 8 + (aw - w * scale) / 2, y: top + (ah - h * scale) / 2 });
  }, [page]);
  useEffect(() => {
    computeFit();
    window.addEventListener('resize', computeFit);
    const ro = typeof ResizeObserver !== 'undefined' && stageRef.current ? new ResizeObserver(() => computeFit()) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    if (ro && bottomRef.current) ro.observe(bottomRef.current);
    return () => { window.removeEventListener('resize', computeFit); ro?.disconnect(); };
  }, [computeFit, revealed]);

  const typedPending = useRef<string | null>(null);
  /** A question typed instead of spoken (hard of hearing, or a quiet room): it interrupts the step like a spoken one. */
  function askTyped(q: string) {
    const text = q.trim(); if (!text) return;
    if (getA11y().tutorVoice !== 'live') {
      say(text, 'you');
      noteQuestion(text);
      void askPageApi({ question: text.slice(0, 400) });
      return;
    }
    const t = ensureTutor();
    say(text, 'you');
    // the question is kept with the learning record only if the child-safe check on the server let it through
    typedPending.current = text;
    window.setTimeout(() => { if (typedPending.current === text) { typedPending.current = null; noteQuestion(text); } }, 4000);
    if (!t || (tutor === 'unavailable' && !t.rest)) { window.setTimeout(() => say('The tutor cannot answer right now. Try again in a moment.', 'line'), 600); return; }
    if (tutorLive.current && conductor.current.phase === 'steps') conductor.current.interrupted = true;
    speechRef.current.clear(); setRest('');
    void t.connect().then(() => { t.setOutputMuted(muted); t.sendAsk(text.slice(0, 400)); }).catch(() => say(t.rest?.message || 'The tutor cannot answer right now. Try again in a moment.', 'line'));
  }
  // the word being spoken: the live tutor's turn, or the recorded clip that is playing (a character's line in a live
  // lesson has no voice of its own, so it gets no lit word)
  const tutorClock = useCallback<SpeechClock>(() => tutorRef.current?.clock() ?? null, []);
  const clipClock = useCallback<SpeechClock>(() => mixer.speechClock(), []);
  const captionClock: SpeechClock | null = captionBy === 'you' ? null : tutorLive.current ? (captionBy === 'tutor' ? tutorClock : null) : clipClock;
  // a screen reader hears each caption once it is complete, when the sound is off (the voice says it otherwise)
  useEffect(() => {
    if (!caption || !muted) return;
    const id = window.setTimeout(() => announce(captionBy === 'you' ? `You: ${caption}` : caption), 1200);
    return () => clearTimeout(id);
  }, [caption, captionBy, muted]);

  const r = active();
  // a saved lesson can be put on the paper of the reader's own book; a lesson that was just scanned is there already
  const canBook = !embed && !CONTAIN && !!trackingInfo?.url && (!arAvailable || onBook);
  // a lesson opened from a page of the library goes back to that page
  const bookPage = embed ? null : lessonOrigin(experienceId);
  const goBack = () => { if (bookPage) { useStore.getState().reset(); navigate(bookPage); } else onBack(); };
  // A 3D model of what this page is about: the page's own model (a library page), or one about the same idea, found by
  // the words the page was read as (a page scanned from any book). It opens over the lesson and the lesson waits.
  const pageAt = bookPage ? /^\/books\/([^/]+)\/(\d+)\/(\d+)/.exec(bookPage) : null;
  const desk = (pageAt ? deskFor(undefined, `${pageAt[1]}-${pageAt[2]!.padStart(2, '0')}-${pageAt[3]!.padStart(3, '0')}`) : undefined) ?? deskMatch(quick?.title, quick?.subject, quick?.gist);
  const [deskOpen, setDeskOpen] = useState(false);
  const deskPaused = useRef(false);
  const openDesk = () => { deskPaused.current = !pausedRef.current; if (deskPaused.current) togglePause(); setDeskOpen(true); };
  const closeDesk = () => { setDeskOpen(false); if (deskPaused.current && pausedRef.current) togglePause(); deskPaused.current = false; };
  const sliders = scene?.interactions.filter((i) => i.type === 'slider') ?? [];
  const fitTransform = `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})`;
  const working = !revealed && status !== 'error';
  const phrase = working ? (PHASE_WORDS[phase as Phase] || 'Bringing it to life') : '';
  const showKnob = knob ? scene?.vars.find((v) => v.id === knob) : undefined;
  const touchKnob = (id: string) => { setKnob(id); setWhatIf(true); if (knobTimer.current) clearTimeout(knobTimer.current); knobTimer.current = window.setTimeout(() => { setKnob(null); setWhatIf(false); }, 10000); };
  const toggleWhatIf = () => { if (whatIf) { setWhatIf(false); setKnob(null); if (knobTimer.current) clearTimeout(knobTimer.current); } else if (sliders[0]?.type === 'slider') touchKnob(sliders[0].var); };
  const spark: SparkState = status === 'error' || (tutor === 'unavailable' && !rest) ? 'error' : tutor === 'listening' && !speaking ? 'listening' : tutor === 'speaking' || speaking ? 'speaking' : tutor === 'thinking' || tutor === 'acting' || tutor === 'connecting' || tutor === 'reconnecting' || working ? 'thinking' : 'idle';
  const micLabel = micOn ? 'Stop & Send' : tutor === 'thinking' ? 'Thinking…' : tutor === 'connecting' ? 'Connecting…' : tutor === 'reconnecting' ? 'Reconnecting…' : 'Ask';
  const title = quick?.title || quick?.subject || '';
  const mainFigure = quick?.figures?.[0]?.box as [number, number, number, number] | undefined;
  const errorText = error?.startsWith('msg:') ? error.slice(4) : /^(camera|network|fetch|server)/i.test(error ?? '') || error === OFFLINE || error === UNREACHABLE ? 'The connection stopped while the lesson was being made.' : error === 'timeout' || error === 'no scene' || error === 'renderer' ? "I cannot make a good lesson from this page. Try again, or point the camera at the main picture or diagram." : fromScanner ? "I cannot read this page clearly. Move closer, and keep the whole page in the frame." : "Could not generate a lesson for this page right now. Please try again in a moment.";
  const step = scene?.steps[stepIndex];
  const pageDescription = `${title || 'The page'}${scene && scene.steps.length ? `, step ${stepIndex + 1} of ${scene.steps.length}${step?.title ? `: ${step.title}` : ''}` : ''}. ${step?.narration ?? quick?.gist ?? ''}`.trim();
  const captionParts = captionBy === 'line' && /^([^:]{1,24}): (.+)$/s.test(caption) ? { who: caption.split(': ')[0]!, text: caption.slice(caption.indexOf(': ') + 2) } : null;

  return (
    <main aria-labelledby={title ? 'lesson-title' : undefined} aria-label={title ? undefined : 'Lesson'} className={`experience ${onPhoto ? 'on-photo' : 'on-camera'} ${arLive && revealedVersion > 0 ? 'found' : ''} ${revealed ? 'revealed' : 'working'} ${PRESENT ? 'present' : ''} ${wide.on ? 'wide' : ''}`} style={{ ['--panel-w' as any]: `${wide.panel}px`, ['--group-x0' as any]: `${wide.x0}px`, ['--group-x1' as any]: `${wide.x1}px` }}>
      <div ref={stageRef} className="stage" onClick={() => mixer.unlock()}>
        {displayImageUrl && page && <img className="page-photo" src={displayImageUrl} alt="" onError={() => { const saved = experienceId ? apiUrl(`/api/files/${experienceId}/page.jpg`) : undefined; if (saved && !displayImageUrl.startsWith(saved)) setDisplayImageUrl(saved); }} style={{ transform: fitTransform, width: page.w, height: page.h, opacity: onPhoto ? 1 : 0 }} />}
        <div ref={layerRef} role="img" aria-label={pageDescription} className={`page-layer ${layerPlaced ? '' : 'hidden'} ${arLost && !onPhoto ? 'lost' : ''}`} style={{ width: page?.w, height: page?.h, ...(onPhoto ? { transform: fitTransform } : {}) }}>
          <div ref={(el) => { slotHostsRef.current[0] = el; }} className={`page-canvas ${activeSlot === 0 ? 'active' : ''}`} />
          <div ref={(el) => { slotHostsRef.current[1] = el; }} className={`page-canvas ${activeSlot === 1 ? 'active' : ''}`} />
          {working && page && layerPlaced && !REVIEW && <GenerationOverlay phase={phase} page={page} figure={mainFigure} />}
        </div>
        {working && !layerPlaced && !REVIEW && <GenerationOverlay phase={phase} page={page ?? { w: 1000, h: 1400 }} title={title} floating />}
        {status === 'error' && (error?.startsWith('load:')
          ? <div className="error-card enter" role="alert"><b>This lesson did not open.</b><div className="muted">{error.slice(5)}</div><button className="primary" onClick={() => location.reload()}>Try again</button><button className="link" onClick={onBack}>Go back</button></div>
          : <div className="error-card enter" role="alert"><b>I cannot bring this page to life.</b><div className="muted">{errorText}</div><button className="primary" onClick={onBack}>Try again</button></div>)}
        {arAvailable && (!arLive || arLost) && revealed && status !== 'error' && arState !== 'idle' && everFound.current && <div className="ar-hint note-pill" role="status">Point the camera at the page</div>}
        {onBook && !everFound.current && !searchGaveUp && status !== 'error' && <div className="ar-hint note-pill" role="status">Hold your phone over this page of your book</div>}
        {onBook && bookMiss && !everFound.current && status !== 'error' && <div className="ar-hint note-pill" role="status">I cannot see this page. The lesson is on the photo.</div>}
      </div>

      {!REVIEW && <div ref={topBarRef} className={`top-bar ${PRESENT ? 'present' : ''}`}>
        {!PRESENT && (!embed || fromScanner) && <button className="round" onClick={goBack} aria-label={fromScanner ? 'Scan another page' : bookPage ? 'Back to the book' : 'Back'} title={fromScanner ? 'Scan another page' : undefined}><Icon name="back" /></button>}
        {phrase || title ? <div className={`title-pill ${phrase ? 'working' : ''}`}>{phrase ? <GeminiSpark state="thinking" size={18} /> : null}{phrase ? <span>{phrase}</span> : <h1 id="lesson-title" lang={langOf(title)}>{title}</h1>}</div> : <div className="spacer" />}
        {!PRESENT && <button className="round small" onClick={() => setMuted(!muted)} aria-label="Sound" aria-pressed={!muted} title={muted ? 'Sound is off' : 'Sound is on'}><Icon name={muted ? 'soundOff' : 'sound'} size={20} /></button>}
        {!PRESENT && !REVIEW && <A11yButton />}
        {!PRESENT && !reader && revealed && signInAvailable && <button className="pill save-pill wide-only" onClick={() => { void signIn().catch(() => {}); }} title="Sign in with Google to keep this page and your progress"><Icon name="check" size={16} />Save</button>}
        {!PRESENT && experienceId && revealed && <button className="round small report-button" onClick={() => setReportOpen(true)} aria-label="Report a mistake" title="Report a mistake"><Icon name="flag" size={20} /></button>}
        {!PRESENT && <button className={`round small spark-button ${theatreOpen ? 'on' : ''}`} onClick={() => setTheatre(!theatreOpen)} aria-label="How it was made" title="How it was made"><GeminiSpark state={spark} size={22} /></button>}
      </div>}
      {theatreOpen && !REVIEW && <div className="theatre-dock"><Theatre compact={status === 'ready'} /></div>}
      {DEBUG && stats && <div className="debug">{stats}</div>}

      {!REVIEW && revealed && <div ref={bottomRef} className="bottom">
        {showKnob && (
          <div className="knob-panel enter">
            <label className="knob-label">{showKnob.label ?? showKnob.id}: <b>{(vars[showKnob.id] ?? showKnob.init).toFixed(showKnob.step && showKnob.step < 1 ? 2 : 1)}{showKnob.unit ? ` ${showKnob.unit}` : ''}</b></label>
            <input type="range" min={showKnob.min} max={showKnob.max} step={showKnob.step ?? (showKnob.max - showKnob.min) / 100} value={vars[showKnob.id] ?? showKnob.init}
              onChange={(e) => { const val = Number(e.target.value); r?.runtime.setVar(showKnob.id, val); setVars((s) => ({ ...s, [showKnob.id]: val })); touchKnob(showKnob.id); }} />
          </div>
        )}
        {sliders.length > 0 && whatIf && (
          <div className="knobs enter">
            {sliders.map((it) => { if (it.type !== 'slider') return null; const v = scene!.vars.find((x) => x.id === it.var)!; return (
              <button key={v.id} className={`chip ${knob === v.id ? 'on' : ''}`} onClick={() => touchKnob(v.id)}>{it.label ?? v.label ?? v.id} <b>{(vars[v.id] ?? v.init).toFixed(v.step && v.step < 1 ? 2 : 1)}{v.unit ? ` ${v.unit}` : ''}</b></button>
            ); })}
          </div>
        )}
        {cameraNote && <p className="caption" role="alert">{cameraNote}</p>}
        {audioLocked && !muted && scene && <button type="button" className="pill primary" onClick={() => { mixer.unlock(); replay(); }}><Icon name="sound" size={18} />Tap to start voice</button>}
        {rest && <p className="caption tutor-rest" role="status">{rest}</p>}
        {scene && <div className="lesson-step-title">Step {stepIndex + 1} of {scene.steps.length}{step?.title ? ` · ${step.title}` : ''}</div>}
        {lastQuestion && <div className="lesson-question"><strong>You asked:</strong> {lastQuestion}<button className="link" onClick={() => { setTyped(lastQuestion); document.getElementById('ask-input')?.focus(); }}>Edit question</button></div>}
        {micOn && <div className="mic-level"><label htmlFor="mic-level">Microphone input</label><meter id="mic-level" min="0" max="1" value={micLevel} /> <span>Up to 60 seconds · Stop & Send when ready</span></div>}
        {caption && <div className={`caption ${captionBy === 'you' ? 'you' : ''}`} aria-label={captionBy === 'you' ? 'You said' : 'Caption'} role="region"><div className="caption-clip">{captionParts ? <><span className="who">{captionParts.who}</span><CaptionWords text={captionParts.text} clock={captionClock} /></> : captionBy === 'you' ? <><span className="who">You</span><span lang={langOf(caption)}>{caption}</span></> : <LessonCaption text={caption} clock={captionClock} />}</div></div>}
        {scene && !PRESENT && (
          <form className="ask-form" onSubmit={(e) => { e.preventDefault(); askTyped(typed); setTyped(''); }}>
            <label className="sr-only" htmlFor="ask-input">Type a question for the tutor</label>
            <input id="ask-input" className="ask-input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type a question" autoComplete="off" maxLength={400} />
            <button type="submit" className="pill" disabled={!typed.trim()}><Icon name="send" size={18} />Send</button>
          </form>
        )}
        {scene && !PRESENT && (
          <>
            <div className="actions-row">
              <button className="round small" onClick={replay} aria-label="Replay"><Icon name="replay" size={20} /></button>
              <button className="round big" onClick={togglePause} aria-label={paused ? 'Play' : 'Pause'}><Icon name={paused ? 'play' : 'pause'} size={26} /></button>
              {scene.steps.length > 1 && !tutorLive.current && <button className="round small" onClick={nextStep} disabled={stepIndex >= scene.steps.length - 1} aria-label="Next step"><Icon name="next" size={20} /></button>}
              <button className={`pill tutor ${micOn ? 'listening' : tutor === 'thinking' ? 'thinking' : ''}`} onClick={toggleMic} aria-pressed={micOn} disabled={status !== 'ready' || tutor === 'thinking'}>{micOn ? <Icon name="mic" size={18} /> : <GeminiSpark size={18} state={tutor === 'thinking' ? 'thinking' : 'idle'} />}{micLabel}</button>
              {experienceId && <button className={`pill quiz-pill ${lessonDone ? 'ready' : ''}`} onClick={openQuiz}><Icon name="check" size={18} />Quiz</button>}
            </div>
            {(sliders.length > 0 || desk || canBook || (experienceId && !CONTAIN && reader && (quickKind === 'story' || quickKind === 'picture-book')) || (!reader && signInAvailable)) && (
              <div className="secondary-actions">
                {sliders.length > 0 && <button className={`pill subtle ${whatIf ? 'on' : ''}`} onClick={toggleWhatIf} aria-pressed={whatIf}><Icon name="knob" size={16} />What if?</button>}
                {desk && revealed && <button className="pill subtle book-pill" onClick={openDesk}><Icon name="shapes" size={16} />On my desk</button>}
                {canBook && <button className={`pill subtle book-pill ${onBook ? 'on' : ''}`} onClick={() => void toggleBook()} aria-pressed={onBook}><Icon name="camera" size={16} />On my book</button>}
                {experienceId && !CONTAIN && reader && (quickKind === 'story' || quickKind === 'picture-book') && <button className="pill subtle film-pill" disabled={filming} onClick={() => void makeFilm()}><Icon name="film" size={16} />{filming ? 'Starting' : 'Make it a film'}</button>}
                {!reader && signInAvailable && <button className="pill subtle save-pill narrow-only" onClick={() => { void signIn().catch(() => {}); }}><Icon name="check" size={16} />Save</button>}
              </div>
            )}
          </>
        )}
        {scene && scene.steps.length > 1 && !PRESENT && <div className="dots" aria-hidden="true">{scene.steps.map((s, i) => <span key={s.id} className={i === stepIndex ? 'on' : ''} />)}</div>}
        {scene && scene.steps.length > 1 && <p className="sr-only" aria-live="polite">Step {stepIndex + 1} of {scene.steps.length}{scene.steps[stepIndex]?.title ? `: ${scene.steps[stepIndex]!.title}` : ''}</p>}
      </div>}
      {deskOpen && desk && <Suspense fallback={null}><DeskStage key={desk.id} meta={desk} mode="layer" onClose={closeDesk} /></Suspense>}
      {reportOpen && experienceId && <ReportSheet target="lesson" id={experienceId} title={title} step={scene?.steps.length ? stepIndex : undefined} totalSteps={scene?.steps.length || undefined} stepTitle={step?.title} onClose={() => setReportOpen(false)} />}
      {micAsk && !reportOpen && !quizOpen && <MicNotice onChoose={onMicChosen} onClose={() => setMicAsk(false)} />}
      {quizOpen && experienceId && <QuizSheet experienceId={experienceId} meta={meta()} onClose={closeQuiz} onExplain={tutorLive.current ? explainInLesson : undefined} onScore={embed ? (score, total) => postToHost('quiz.completed', { lessonId: experienceId, score, total }) : undefined} />}
    </main>
  );
}
