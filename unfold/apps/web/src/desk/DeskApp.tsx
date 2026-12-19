// 3D models of ideas from the books, which stand on a real surface and move. A model is not a place of its own: it
// lives in the page of its diagram (/diagrams/<figure>?3d=1), is offered in the gallery, in the search and after a
// scan, and opens there. This file is the model's view (`DeskStage`), in three shapes:
//   inline   inside a diagram's page, in the frame where the printed figure is
//   layer    over a lesson (a scanned page about the same idea), with a way back to the lesson
//   page     alone in the window: /ar/<id>?poster for taking the stored picture, /ar/<id>?lab for checks
// Old addresses (/ar, /ar/<id>) lead to the diagrams.
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { runDeskTool, type DeskHands } from '@living-book/scene';
import { Icon } from '../components/Icon';
import { useDialog } from '../components/a11y/useDialog';
import { Link, navigate } from '../lib/nav';
import { detectTier } from '../three/support';
import { fontsReady } from '../three/pencil';
import type { LiveTutor, TutorState } from '../audio/live';
import { Mixer } from '../audio/mixer';
import { useA11y } from '../lib/a11y';
import transcripts from './voice/lines.json';
import { DESK, deskMeta, deskPoster, deskUrl, deskUsdz, loadDeskBuild } from './catalog';
import type { ArPhase, DeskPlayer } from './player';
import type { DeskMeta } from './types';
import './desk.css';

/** `?poster` in the address: the model alone, for taking its stored picture. `?lab`: the model's own page, for checks. */
const QUERY = new URLSearchParams(location.search);
const POSTER = QUERY.has('poster'), LAB = QUERY.has('lab');
/** Keep /ar/:id opening the interactive 3D view directly rather than redirecting to pruned legacy figure URLs. */
const SEND_ON = false;
// a handle for the script that makes the stored files (scripts/desk-store.mjs)
(window as unknown as { __deskList?: unknown }).__deskList = DESK.map(({ id, title, blurb, subject, level, posterStep, steps, controls, source }) => (
  { id, title, blurb, subject, level, posterStep: posterStep ?? 0, figureId: source?.figureId, steps: steps.map((s) => ({ title: s.title, say: s.say })), controls: controls ?? [] }));

export function DeskApp({ path }: { path: string }) {
  const one = /^\/ar\/([^/]+)/.exec(path);
  const meta = one ? deskMeta(decodeURIComponent(one[1]!)) : undefined;
  const stay = !!meta && (POSTER || LAB || !SEND_ON || !meta.source?.figureId);
  useEffect(() => { if (!stay) navigate(meta ? deskUrl(meta) : '/diagrams', true); }, [stay, meta]);
  if (!stay || !meta) return null;
  return <DeskStage key={meta.id} meta={meta} mode="page" />;
}

type Kind = 'webxr' | 'quicklook' | 'none';
const HINT: Record<ArPhase, string> = {
  off: '', starting: 'Starting the camera…',
  finding: 'Point the camera at your desk or the floor, and move the phone slowly from side to side.',
  ready: 'Tap to put the model on the ring.',
  placed: '',
};
const TUTOR_SAYS: Partial<Record<TutorState, string>> = {
  connecting: 'Calling the tutor…', reconnecting: 'Calling the tutor again…', ready: 'The tutor is here. Ask anything.', listening: 'The tutor is listening.',
  thinking: 'The tutor is thinking…', acting: 'The tutor is changing the model…', speaking: 'The tutor is speaking.', interrupted: 'The tutor is listening.',
  unavailable: 'The tutor is not available right now. The steps are still here to read.',
};

// Vite emits separate, fingerprinted files. Only the current and next step load.
const recordings = import.meta.glob<string>('./voice/*.mp3', { eager: true, query: '?url', import: 'default' });
function recording(meta: DeskMeta, index: number, voice: string) {
  const step = meta.steps[index];
  if (!step || voice !== 'indian_calm') return;
  const name = meta.id + '-' + step.id;
  if ((transcripts as Record<string, string>)[name] === step.say) return recordings[`./voice/${name}.mp3`];
}

export function DeskStage({ meta, mode, onClose }: { meta: DeskMeta; mode: 'inline' | 'layer' | 'page'; onClose?: () => void }) {
  const root = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), player = useRef<DeskPlayer | null>(null), quick = useRef<HTMLAnchorElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'plain' | 'failed'>('loading');
  const [kind, setKind] = useState<Kind>('none');
  const [phase, setPhase] = useState<ArPhase>('off');
  const [step, setStep] = useState(POSTER ? meta.posterStep ?? 0 : 0);
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries((meta.controls ?? []).map((c) => [c.id, c.init])));
  const [auto, setAuto] = useState(() => !POSTER && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [voice, setVoice] = useState(false);
  const tone = useA11y((s) => s.profile.indianVoice);
  // Separate ownership preserves the paused page when the model opens over a lesson.
  const [reader] = useState(() => new Mixer());
  useEffect(() => () => reader.dispose(), [reader]);
  const [moving, setMoving] = useState(true);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [arError, setArError] = useState('');
  const [big, setBig] = useState(false);
  // the live tutor: the same voice as in a lesson, with tools that act on this model
  const tutor = useRef<LiveTutor | null>(null);
  const [tutorState, setTutorState] = useState<TutorState>('off');
  const [tutorNote, setTutorNote] = useState('');
  const [heard, setHeard] = useState('');
  const tutorOn = tutorState !== 'off' && tutorState !== 'unavailable';
  const live = useRef({ step, values, moving, auto, told: -1, toldAt: 0, ended: false });
  live.current.step = step; live.current.values = values; live.current.moving = moving; live.current.auto = auto;

  useEffect(() => { if (mode !== 'page') return; document.title = `${meta.title} · Unfold`; return () => { document.title = 'Unfold'; }; }, [meta, mode]);

  // the 3D code is loaded here, for a device that can draw it
  useEffect(() => {
    if (!host.current) return;
    const tier = detectTier();
    if (tier === 'plain') { setState('plain'); return; }
    let gone = false;
    (async () => {
      try {
        const [{ DeskPlayer, arKind }, build] = await Promise.all([import('./player'), loadDeskBuild(meta.id), fontsReady(['700 64px "Kalam"']).catch(() => {})]);
        if (gone || !build || !host.current) { if (!build) setState('failed'); return; }
        const p = new DeskPlayer(host.current, { meta, build, light: tier === 'light', alone: POSTER, inline: mode === 'inline', onAr: (ph) => setPhase(ph) });
        player.current = p;
        // handles for checks and for making the stored files (the picture, the file for Apple's AR viewer)
        const w = window as unknown as { __desk?: DeskPlayer; __deskUsdz?: () => Promise<string>; __deskTool?: (name: string, args?: Record<string, unknown>) => unknown };
        w.__desk = p;
        w.__deskUsdz = async () => { const { deskUsdzFile } = await import('./usdz'); const b = await deskUsdzFile(meta, build); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
        w.__deskTool = (name, args) => runDeskTool(handsRef.current!, name, args);
        setState('ready');
        void arKind().then((k) => { if (!gone) setKind(k); });
      } catch (e) { console.warn('[desk] the model did not start:', e); if (!gone) setState('failed'); }
    })();
    return () => { gone = true; tutor.current?.stop(); tutor.current = null; player.current?.dispose(); player.current = null; };
  }, [meta, mode]);

  useEffect(() => { player.current?.setStep(step); }, [step, state]);
  useEffect(() => { player.current?.setPlaying(moving); }, [moving, state]);

  const setValue = useCallback((cid: string, v: number) => { setValues((old) => ({ ...old, [cid]: v })); player.current?.setValue(cid, v); }, []);

  const hold = () => { live.current.auto = false; setAuto(false); };
  // what the tutor's tools may do to the model (the same things the reader's own buttons do)
  const handsRef = useRef<DeskHands | null>(null);
  handsRef.current = {
    title: meta.title, steps: meta.steps, controls: meta.controls ?? [],
    step: () => live.current.step, values: () => live.current.values, moving: () => live.current.moving,
    speed: () => player.current?.speed ?? 1, size: () => player.current?.shownSize ?? 1, onSurface: () => !!player.current?.onSurface,
    setStep: (i) => { setAuto(false); live.current.told = i; live.current.step = i; setStep(i); }, // the tutor moved it and speaks about it itself: no step message follows
    // once the tutor changes the model for the reader, the lesson waits for the reader (it no longer moves on by itself)
    setValue: (id, v) => { hold(); live.current.values = { ...live.current.values, [id]: v }; setValue(id, v); },
    setMoving: (m) => { hold(); live.current.moving = m; setMoving(m); },
    setSpeed: (v) => { hold(); if (player.current) player.current.speed = v; },
    turn: (d) => { hold(); player.current?.turnBy(d); },
    setSize: (v) => { hold(); player.current?.scaleTo(v); setBig(v >= 2); },
  };

  // the short lesson. With the tutor: the app sends each step and the tutor explains it; the next step comes when the
  // tutor has finished. Without it, the recording controls the timing of each step.
  const stepNow = meta.steps[step];
  useEffect(() => {
    if (!stepNow || state !== 'ready' || !tutorOn) return;
    const t = tutor.current, L = live.current;
    if (!t || L.told === step || tutorState === 'connecting' || tutorState === 'reconnecting') return;
    L.told = step; L.toldAt = performance.now();
    t.sendText(`LESSON STEP ${step + 1} OF ${meta.steps.length}: ${stepNow.title}. ${stepNow.say}`);
  }, [meta, stepNow, step, state, tutorOn, tutorState]);
  useEffect(() => {
    if (!stepNow || state !== 'ready' || tutorOn) return;
    let timer = 0, done = false;
    const next = () => { if (done) return; done = true; if (auto && step < meta.steps.length - 1) setStep(step + 1); else if (auto) setAuto(false); };
    const wait = Math.max(4500, stepNow.say.length * 75);
    if (voice) {
      const id = `lab-${meta.id}-${stepNow.id}`;
      const url = recording(meta, step, tone);
      const play = async () => {
        if (url) {
          try { await reader.say(id, url); return; }
          catch { if (done) return; }
        }
        await reader.sayText(id, stepNow.say);
      };
      void play().then(() => {
        if (!done && auto && step < meta.steps.length - 1) timer = window.setTimeout(next, 380);
      }).catch(() => { if (!done && auto) timer = window.setTimeout(next, wait); });
      const upcoming = meta.steps[step + 1];
      if (auto && upcoming) {
        const nextUrl = recording(meta, step + 1, tone);
        void (nextUrl ? reader.preload(upcoming.id, nextUrl) : reader.preloadText(upcoming.say)).catch(() => {});
      }
    } else if (auto) timer = window.setTimeout(next, wait);
    return () => { done = true; clearTimeout(timer); if (voice) reader.stopSpeech(); };
  }, [meta, stepNow, step, auto, voice, state, tutorOn, tone, reader]);

  const go = useCallback((i: number) => { setAuto(false); setStep(Math.min(meta.steps.length - 1, Math.max(0, i))); }, [meta]);

  const toggleTutor = async () => {
    if (tutor.current) { tutor.current.stop(); tutor.current = null; setTutorState('off'); setTutorNote(''); setHeard(''); live.current.told = -1; return; }
    setVoice(false); reader.stopSpeech(); setTutorNote(''); setHeard('');
    const { LiveTutor } = await import('../audio/live');
    const t = new LiveTutor(`desk:${meta.id}`, () => live.current.values, {
      onState: (s) => { setTutorState(s); if (s === 'unavailable' || s === 'off') { const rest = tutor.current?.rest; if (rest) setTutorNote(rest.message); if (s === 'unavailable') { tutor.current = null; live.current.told = -1; } } },
      onTranscript: (role, text) => { if (role === 'model') setHeard(text.slice(-220)); else if (text.trim().length > 2) hold(); }, // the reader spoke: the lesson waits for them
      onTool: (name, args) => runDeskTool(handsRef.current!, name, args),
      onTurnDone: (spoke) => {
        // the tutor has finished explaining a step: the lesson moves on by itself, once, to its end
        const L = live.current;
        if (!spoke || !L.auto || L.told !== L.step || performance.now() - L.toldAt < 2500) return; // only the turn that explained this step moves the lesson on
        if (L.step < meta.steps.length - 1) window.setTimeout(() => { if (live.current.auto && tutor.current) setStep(live.current.step + 1); }, 700);
        else if (!L.ended) { L.ended = true; setAuto(false); tutor.current?.sendText('LESSON ENDED'); }
      },
    });
    tutor.current = t;
    (window as unknown as { __deskTutor?: LiveTutor }).__deskTutor = t; // a handle for checks
    live.current.told = -1; live.current.ended = false;
    try {
      await t.connect();
      try { await t.listen(); } catch { setTutorNote('The microphone is off, so the tutor cannot hear you. It still explains each step.'); }
    } catch { tutor.current = null; setTutorState('unavailable'); }
  };

  const startAr = async () => {
    setArError('');
    if (kind === 'webxr' && root.current && player.current) {
      try { setBig(false); await player.current.startAr(root.current); }
      catch { setArError('The camera did not start. Allow the camera for this site, then try again.'); }
    } else if (kind === 'quicklook') quick.current?.click();
    else setPhoneOpen(true);
  };

  const inAr = phase !== 'off';
  const last = step === meta.steps.length - 1;
  const tools = (
    <>
      <button className={`round small ${tutorOn ? 'on' : ''}`} onClick={() => void toggleTutor()} aria-pressed={tutorOn} aria-label={tutorOn ? 'Stop the tutor' : 'Talk to the tutor'} title={tutorOn ? 'Stop the tutor' : 'Talk to the tutor'}><Icon name="mic" size={22} /></button>
      {!tutorOn && <button className="round small" onClick={() => { if (!voice) reader.unlock(); setVoice(!voice); }} aria-pressed={voice} aria-label="Read the steps aloud" title={voice ? 'Reading aloud' : 'Read aloud'}><Icon name={voice ? 'sound' : 'soundOff'} size={22} /></button>}
      <button className="round small" onClick={() => setMoving(!moving)} aria-pressed={!moving} aria-label={moving ? 'Stop the motion' : 'Start the motion'} title={moving ? 'Stop the motion' : 'Start the motion'}><Icon name={moving ? 'pause' : 'play'} size={22} /></button>
    </>
  );
  return (
    <div ref={root} className={`desk is-${mode} ${mode === 'inline' ? '' : 'paper'} ${inAr ? 'in-ar' : ''} ${POSTER ? 'is-poster' : ''} ${state}`}>
      <header className="dk-top" data-ar-ui>
        {inAr
          ? <button className="round" onClick={() => player.current?.endAr()} aria-label="Leave AR"><Icon name="close" size={24} /></button>
          : mode === 'layer' ? <button className="round" onClick={onClose} aria-label="Back to the lesson"><Icon name="back" size={24} /></button>
          : mode === 'page' ? <Link to="/diagrams" className="round" aria-label="All diagrams"><Icon name="back" size={24} /></Link> : null}
        {(mode !== 'inline' || inAr) && <h2 className="title-pill"><span>{meta.title}</span></h2>}
        {tools}
      </header>

      <div ref={host} className="dk-stage" aria-hidden="true" />
      {state === 'loading' && <p className="dk-wait route-wait-line">Building the model…</p>}
      {(state === 'plain' || state === 'failed') && (
        <div className="dk-plain">
          <img src={deskPoster(meta.id)} alt={meta.blurb} />
          <p className="note-pill">{state === 'plain' ? 'This device cannot draw the 3D model. Here is a picture of it.' : 'The model did not start. Here is a picture of it.'}</p>
        </div>
      )}

      {inAr && HINT[phase] && <p className="dk-hint note-pill" role="status">{HINT[phase]}</p>}
      {inAr && phase === 'placed' && <p className="dk-hint small note-pill" aria-hidden="true">One finger turns it. Two fingers change its size.</p>}

      <section className="dk-panel" data-ar-ui aria-label="The model's lesson">
        <div className="dk-step" aria-live="polite">
          <span className="dk-step-n">{step + 1} of {meta.steps.length}</span>
          <h3>{stepNow?.title}</h3>
          <p>{stepNow?.say}</p>
        </div>
        {(tutorState !== 'off' || tutorNote) && (
          <p className={`dk-tutor ${tutorState}`} role="status">
            <Icon name="mic" size={18} /> <span>{tutorNote || TUTOR_SAYS[tutorState] || ''}</span>
            {tutorOn && heard && <i>{heard}</i>}
          </p>
        )}
        {meta.controls && meta.controls.length > 0 && (
          <div className="dk-knobs">
            {meta.controls.map((c) => (
              <label key={c.id} className="dk-knob">
                <span>{c.label} <b>{fmt(values[c.id] ?? c.init, c.step)}{c.unit ? ` ${c.unit}` : ''}</b></span>
                <input type="range" min={c.min} max={c.max} step={c.step} value={values[c.id] ?? c.init} onChange={(e) => setValue(c.id, Number(e.target.value))} />
              </label>
            ))}
          </div>
        )}
        <div className="dk-actions">
          <div className="dk-steps-nav">
            <button className="round small" onClick={() => go(step - 1)} disabled={step === 0} aria-label="The step before"><Icon name="back" size={22} /></button>
            <span className="dk-dots" aria-hidden="true">{meta.steps.map((s, i) => <i key={s.id} className={i === step ? 'on' : i < step ? 'done' : ''} />)}</span>
            <button className="round small" onClick={() => (last ? go(0) : go(step + 1))} aria-label={last ? 'Start again' : 'The next step'}><Icon name={last ? 'replay' : 'next'} size={22} /></button>
          </div>
          {!inAr && state === 'ready' && (
            <button className="primary dk-ar" onClick={startAr}>
              <Icon name="camera" size={22} /> {kind === 'none' ? 'See it on your desk' : 'Put it on my desk'}
            </button>
          )}
          {inAr && phase === 'placed' && (
            <span className="dk-ar-tools">
              <button className="secondary small" onClick={() => { const p = player.current; if (!p) return; const grow = p.scale < 2; p.scaleTo(grow ? 3 : 1); setBig(grow); }}>{big ? 'Desk size' : 'Floor size'}</button>
              <button className="secondary small" onClick={() => { setBig(false); player.current?.lift(); }}>Move it</button>
            </span>
          )}
        </div>
        {arError && <p className="dk-error" role="alert">{arError}</p>}
        {!inAr && mode !== 'inline' && meta.source && !/NCERT|Class \d+/i.test(meta.source.book) && <p className="dk-source muted small">From {meta.source.book}, {meta.source.where}.</p>}
      </section>

      {/* Apple's AR viewer opens from a link that holds a picture; the reader never sees this link */}
      <a ref={quick} rel="ar" href={`${deskUsdz(meta.id)}#allowsContentScaling=1`} className="dk-quick" tabIndex={-1} aria-hidden="true"><img src={deskPoster(meta.id)} alt="" /></a>
      {phoneOpen && <PhoneDialog onClose={() => setPhoneOpen(false)} />}
    </div>
  );
}

const fmt = (v: number, step: number) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : 2));

/** on a computer: the way to a phone or a tablet, which can put the model on a desk (the code opens this same page) */
function PhoneDialog({ onClose }: { onClose: () => void }) {
  const url = location.href;
  const [svg, setSvg] = useState('');
  useEffect(() => { QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2d2d2d', light: '#ffffff' } }).then(setSvg).catch(() => setSvg('')); }, [url]);
  const box = useDialog<HTMLDivElement>(onClose, true);
  const touch = matchMedia('(pointer: coarse)').matches;
  const shown = url.replace(/^https?:\/\//, '');
  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={box} className="modal-card enter" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="dk-phone-title">
        <span className="tape" aria-hidden="true" />
        <h2 id="dk-phone-title">{touch ? 'This browser cannot do it' : 'Open it on a phone or a tablet'}<span className="marker-dot" aria-hidden="true">.</span></h2>
        {touch
          ? <p className="muted">This browser cannot place a model in the room. On an Android phone, open this page in Chrome. On an iPhone or an iPad, open it in Safari. You can still turn the model here with your finger.</p>
          : <>
            <p className="muted">A computer cannot place a model in the room. Scan the code with an Android phone, an iPhone or an iPad, then tap "Put it on my desk".</p>
            <div className="qr" role="img" aria-label={`QR code that opens ${shown}`} dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="muted small dk-url">{shown}</p>
          </>}
        <div className="modal-actions"><button className="primary" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
