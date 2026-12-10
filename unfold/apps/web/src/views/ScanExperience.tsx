// Scan: the camera opens straight away, a pencil-drawn frame shows where the page should sit, and one button
// brings it to life. While the reader frames the page the tracker warms up and a quality gate gives one quiet hint.
import { useEffect, useRef, useState } from 'react';
import { mixer } from '../audio/mixer';
import { quality } from '../lib/quality';
import { CameraSession } from '../ar/camera';
import { fileToCapture, type CaptureResult } from '../lib/capture';
export { fileToCapture, type CaptureResult };
import { readyStoryAudio } from '../lib/stories';
import { Icon } from '../components/Icon';
import { GeminiSpark } from '../components/GeminiSpark';

/** `embed`: the scanner inside a partner's app; leaving it closes the scanner there. */
type Props = { onCapture: (r: CaptureResult) => void; onBack: () => void; autoStart?: boolean; embed?: boolean };

// a hand-drawn rectangle: four slightly bowed sides with overshooting corners, like a quick pencil frame
const FRAME_PATH = 'M 6 10 C 40 4, 70 7, 100 6 C 96 40, 98 70, 97 94 C 70 97, 36 96, 4 95 C 7 66, 5 38, 6 10 Z';

export function ScanExperience({ onCapture, onBack, autoStart = false, embed = false }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null); // one hidden file picker, opened by the real "Use a photo" buttons
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [trackerState, setTrackerState] = useState('');
  const [busy, setBusy] = useState(false);
  const gateRef = useRef<number | null>(null);
  const simParam = Number(new URLSearchParams(location.search).get('sim')) || 0;

  async function startCamera() {
    setCameraError(null);
    try {
      const session = CameraSession.getOrCreate();
      await session.start({ sim: simParam, simPage: new URLSearchParams(location.search).get('simpage') });
      session.attach(stageRef.current!);
      setCameraOn(true);
      gateRef.current = window.setInterval(() => checkQuality(session), 700);
      if (new URLSearchParams(location.search).has('debug')) session.tracker.onLog = (m) => console.log('[tracker]', m); // the tracker's own notes only when asked
      setTrackerState('warming up');
      session.prewarm().then(() => setTrackerState('ready')).catch((e) => { console.warn('prewarm failed', e); setTrackerState('unavailable'); });
    } catch (e: any) {
      setCameraError(e?.name === 'NotAllowedError' ? 'The camera is not allowed. You can still use a photo of the page.' : 'The camera is not available here. You can use a photo of the page instead.');
    }
  }
  function closeCamera() {
    if (gateRef.current) clearInterval(gateRef.current);
    CameraSession.current?.stop();
    setCameraOn(false);
  }
  useEffect(() => { if (autoStart) void startCamera(); return () => { if (gateRef.current) clearInterval(gateRef.current); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function checkQuality(session: CameraSession) {
    const v = session.video; if (!v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = 320; c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
    const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(v, 0, 0, c.width, c.height);
    const q = quality(ctx.getImageData(0, 0, c.width, c.height));
    setHint(q.blur < 60 ? 'Hold still for a moment' : q.mean < 70 ? 'Add a little more light' : q.mean > 235 ? 'Tilt the phone away from the shine' : '');
  }

  async function captureFromCamera() {
    const session = CameraSession.current; if (!session) return;
    setBusy(true); mixer.unlock(); readyStoryAudio(); // the tap readies sound for a story film found on this page
    if (gateRef.current) clearInterval(gateRef.current);
    const { blob, previewUrl, size } = await session.capture();
    onCapture({ blob, previewUrl, size, session });
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    setBusy(true);
    const r = await fileToCapture(f);
    if (!r) { setCameraError('That file is not a picture.'); setBusy(false); return; }
    if (gateRef.current) clearInterval(gateRef.current);
    setCameraOn(false);
    onCapture(r);
  }

  return (
    <main className={`capture ${cameraOn ? '' : 'paper'}`} aria-labelledby="scan-title">
      <input ref={fileRef} type="file" accept="image/*" onChange={onFile} hidden tabIndex={-1} aria-hidden="true" />
      <div ref={stageRef} className={`capture-stage ${cameraOn ? 'on' : ''}`} role="img" aria-label="What the camera sees" />
      {!cameraOn && (
        <div className="capture-intro enter">
          <GeminiSpark state={cameraError ? 'error' : 'thinking'} size={30} />
          <h1 id="scan-title">{cameraError ? 'No camera here' : 'Opening the camera'}</h1>
          {cameraError && <p className="lede">{cameraError}</p>}
          <div className="actions">
            {cameraError && <button className="primary" onClick={startCamera} disabled={busy}><Icon name="camera" /> Try the camera again</button>}
            <button type="button" className="secondary" onClick={() => fileRef.current?.click()} disabled={busy}><Icon name="upload" size={18} /> Use a photo</button>
            <button className="link" onClick={onBack}>{embed ? 'Close' : 'Back'}</button>
          </div>
        </div>
      )}
      {cameraOn && (
        <>
          <h1 id="scan-title" className="sr-only">Scan a page</h1>
          <div className="guide">
            <div className={`guide-frame ${trackerState === 'ready' ? 'ready' : ''}`}><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={FRAME_PATH} vectorEffect="non-scaling-stroke" /></svg></div>
            <div className="guide-text" role="status"><span>{trackerState !== 'ready' && trackerState !== 'unavailable' ? <GeminiSpark state="thinking" size={16} /> : null}{hint || (trackerState === 'ready' || trackerState === 'unavailable' ? 'Fit the whole page in the frame' : 'Getting ready')}</span></div>
          </div>
          {busy && <div className="scan-reading" role="status"><GeminiSpark state="thinking" size={20} />Reading the page</div>}
          <div className="capture-actions">
            <button type="button" className="round" onClick={() => fileRef.current?.click()} aria-label="Use a photo" title="Use a photo" disabled={busy}><Icon name="upload" /></button>
            <button className="primary big" onClick={captureFromCamera} disabled={busy}>Bring it to life</button>
            <button className="round" onClick={() => { closeCamera(); onBack(); }} aria-label="Close"><Icon name="close" /></button>
          </div>
        </>
      )}
    </main>
  );
}
