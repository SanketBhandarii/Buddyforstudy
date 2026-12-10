// The homepage's short clips. A clip loads when it is near, plays only while it is on screen, and always has a
// button that stops it. When the reader asked for less motion it does not start by itself: the poster is shown
// and the same button starts it. On a phone a clip gets its file only when it plays, and gives it back (the decoder
// and its frames) once it is off the screen.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from '../Icon';
import { useMotionOK, sleepFilm, wakeFilm } from './motion';
import { isLight } from './tier';

/** On a phone a clip's poster is fetched only when the clip comes near (a video's poster is not lazy by itself). */
function useNearPoster(ref: RefObject<HTMLVideoElement | null>, light: boolean) {
  const [near, setNear] = useState(!light);
  useEffect(() => {
    const v = ref.current; if (near || !v) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '900px 0px' });
    io.observe(v);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}

type ClipProps = {
  src: string; poster: string; label: string; className?: string;
  eager?: boolean;      // the hero's clip: fetched at once
  delay?: number;       // clips that start together are spread out, so their decoders do not all spin up in one frame
  active?: boolean;     // false: stay on the poster (a photo that is not on top of its pile)
  loop?: boolean;
  onEnded?: () => void;
};

/** A muted clip with a pause button. Returns the video and its button side by side: the parent places them. */
export function LoopClip({ src, poster, label, className = '', eager = false, delay = 0, active = true, loop = true, onEnded }: ClipProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const motionOK = useMotionOK();
  const [stopped, setStopped] = useState(false);   // the reader pressed pause
  const [started, setStarted] = useState(false);   // the reader pressed play although motion is reduced
  const [playing, setPlaying] = useState(false);
  const wanted = active && !stopped && (motionOK || started);
  const wantedRef = useRef(wanted); wantedRef.current = wanted;
  const light = isLight();
  const near = useNearPoster(ref, light);

  useEffect(() => {
    const v = ref.current; if (!v) return;
    if (!wanted) { v.pause(); return; }
    if (typeof IntersectionObserver === 'undefined') { v.play().catch(() => {}); return; }
    let timer: number | undefined;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.intersectionRatio >= 0.5) { if (v.preload !== 'auto' && !light) v.preload = 'auto'; timer = window.setTimeout(() => { if (wantedRef.current) wakeFilm(v, src); }, delay); }
      else { if (timer) clearTimeout(timer); if (e.intersectionRatio === 0) sleepFilm(v); else v.pause(); }
    }), { threshold: [0, 0.5] });
    io.observe(v);
    return () => { io.disconnect(); if (timer) clearTimeout(timer); };
  }, [wanted, delay, src, light]);

  const toggle = () => {
    const v = ref.current; if (!v) return;
    if (v.paused) { setStopped(false); setStarted(true); wakeFilm(v, src); } else { setStopped(true); v.pause(); }
  };
  return (
    <>
      <video ref={ref} className={`clip ${className}`} src={light ? undefined : src} poster={near ? poster : undefined} muted loop={loop} playsInline preload={eager ? 'auto' : 'none'} aria-label={label}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={onEnded} />
      {active && (
        <button type="button" className="hm-clip-toggle" onClick={toggle} aria-label={playing ? 'Pause this clip' : 'Play this clip'}>
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
      )}
    </>
  );
}

/** A clip whose sound is off until the reader asks for it. */
export function SoundClip({ src: big, poster: bigPoster, label, small }: { src: string; poster: string; label: string; small?: { src: string; poster: string } }) {
  // (a phone plays a smaller copy of the same video, when there is one)
  const light = isLight();
  const src = light && small ? small.src : big, poster = light && small ? small.poster : bigPoster;
  const ref = useRef<HTMLVideoElement>(null);
  const near = useNearPoster(ref, light);
  const motionOK = useMotionOK();
  const [sound, setSound] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const wanted = !stopped && (motionOK || started);
  const wantedRef = useRef(wanted); wantedRef.current = wanted;

  useEffect(() => {
    const v = ref.current; if (!v) return;
    if (!wanted) { v.pause(); return; }
    if (typeof IntersectionObserver === 'undefined') { v.play().catch(() => {}); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.intersectionRatio >= 0.5) { if (wantedRef.current) wakeFilm(v, src); } else if (e.intersectionRatio === 0) sleepFilm(v); else v.pause();
    }), { threshold: [0, 0.5] });
    io.observe(v);
    return () => io.disconnect();
  }, [wanted, src]);

  const toggle = () => {
    const v = ref.current; if (!v) return;
    if (v.paused) { setStopped(false); setStarted(true); wakeFilm(v, src); } else { setStopped(true); v.pause(); }
  };
  const toggleSound = () => {
    const v = ref.current; if (!v) return;
    const on = !sound; setSound(on); v.muted = !on;
    if (on) { setStopped(false); setStarted(true); wakeFilm(v, src); }
  };
  return (
    <div className="hm-sound-clip">
      <video ref={ref} className="clip" src={light ? undefined : src} poster={near ? poster : undefined} muted={!sound} loop playsInline preload="none" aria-label={label}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button type="button" className="hm-clip-toggle" onClick={toggle} aria-label={playing ? 'Pause this video' : 'Play this video'}>
        <Icon name={playing ? 'pause' : 'play'} size={18} />
      </button>
      <button type="button" className={`hm-sound-toggle ${sound ? 'is-on' : ''}`} onClick={toggleSound} aria-pressed={sound}>
        <Icon name={sound ? 'sound' : 'soundOff'} size={20} /> {sound ? 'Sound on' : 'Hear the tutor'}
      </button>
    </div>
  );
}
