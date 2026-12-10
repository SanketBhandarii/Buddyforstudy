// Stories become films: a story book's page, photographed, plays as a short film that grows out of its printed
// picture, in the book's own pictures. Each tile is a real story on the site: its opening page with the first seconds
// of its film playing over the printed picture, as the scanner shows it on the page. Only one plays at a time on a phone, two on a computer
// (the ones most in view; when a film ends the next one takes its turn), and none plays off screen. With less motion
// the page and the film's first picture are shown still. A tap opens the story.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '../Icon';
import { useMotionOK, playFilm, filmsAtOnce, sleepFilm, wakeFilm } from './motion';
import type { StoryItem } from './data';
import { isLight } from './tier';

/** Small copies of the showcase stories' opening pages and of the first seconds of the film that opens from the printed
 *  picture (made from the stored stories: 480 px wide, 6 s, no sound). `box` is the printed picture on the page,
 *  [top, left, bottom, right] in thousandths, as the stories store it. A story without one is shown by its poster. */
type StoryPreview = { page: string; w: number; h: number; box: readonly [number, number, number, number]; film: string; still: string };
const preview = (id: string, w: number, h: number, box: StoryPreview['box']): [string, StoryPreview] => {
  const k = id.slice(0, 8);
  return [id, { page: `/home/stories/${k}-page.webp`, w, h, box, film: `/home/stories/${k}-film.mp4`, still: `/home/stories/${k}-film.webp` }];
};
const STORY_PREVIEWS: Record<string, StoryPreview> = Object.fromEntries([
  preview('1c80f669-d6ff-470f-8a9d-8843b57ad02c', 1050, 1500, [535, 128, 898, 916]),
  preview('1bdf54fc-5f20-4ff2-b24f-d481675c0a60', 1136, 1800, [73, 144, 297, 916]),
  preview('9c405f17-094a-41cc-96e0-81c4468afc39', 1050, 1500, [248, 143, 448, 426]),
  preview('2d34f1b6-6f43-4ffc-b6e6-8ac88c836a04', 1050, 1500, [708, 209, 879, 853]),
  preview('f19b0659-9163-4f1a-b4eb-5bd5331fb03f', 1050, 1500, [481, 111, 856, 843]),
]);


export function Stories({ stories }: { stories: StoryItem[] }) {
  const motionOK = useMotionOK();
  const row = useRef<HTMLUListElement>(null);
  const [seen, setSeen] = useState<number[]>([]);   // tiles mostly in view, in order
  const [turn, setTurn] = useState(0);              // which of them play now
  const [near, setNear] = useState(false);          // the films are fetched only once the row is near

  useEffect(() => {
    const el = row.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const ratio = new Map<number, number>();
    const io = new IntersectionObserver((es) => {
      for (const e of es) ratio.set(Number((e.target as HTMLElement).dataset.i), e.intersectionRatio);
      setSeen([...ratio.entries()].filter(([, r]) => r >= 0.55).map(([i]) => i).sort((a, b) => a - b));
    }, { threshold: [0, 0.55, 0.9] });
    const far = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '600px 0px' });
    el.querySelectorAll<HTMLElement>('li[data-i]').forEach((li) => io.observe(li));
    far.observe(el);
    return () => { io.disconnect(); far.disconnect(); };
  }, [stories.length]);

  if (!stories.length) return null;
  // a phone plays one film at a time, a computer two (the ones most in view, taking turns)
  const most = filmsAtOnce();
  const playing = new Set(seen.length <= most ? seen : Array.from({ length: most }, (_, k) => seen[(turn + k) % seen.length]!));
  const next = () => setTurn((t) => t + 1);

  return (
    <section className="hm-section hm-stories" id="stories" aria-labelledby="hm-stories-title">
      <header className="hm-head reveal">
        <span className="postit hm-kicker">Stories</span>
        <h2 id="hm-stories-title">Story pages become films<span className="marker-dot">.</span></h2>
        <p className="hm-head-line">Point your phone at a page of a story. Its picture starts to move, each character speaks in their own voice, and you choose what happens next.</p>
      </header>
      <ul ref={row} className="hm-story-row">
        {stories.map((s, i) => {
          const pv = STORY_PREVIEWS[s.id];
          return (
            <li key={s.id} data-i={i} style={{ '--rot': `${((i % 3) - 1) * 1.2}deg`, '--i': i } as CSSProperties}>
              <a className="hm-story" href={`/story/${s.id}`}>
                {pv ? <StoryPage pv={pv} play={motionOK && near && playing.has(i)} load={motionOK && near} round={turn} onEnded={next} />
                  : <span className="hm-story-pic">{s.poster && <img src={s.poster} alt="" loading="lazy" decoding="async" width={320} height={180} />}</span>}
                <b>{s.title}</b>
                <span className="hm-story-foot">{s.book && <span className="muted">{s.book}</span>}<span className="hm-story-play" aria-hidden="true"><Icon name="play" size={18} /></span></span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The story's opening page, its printed picture marked, and the film growing out of the picture while it plays. */
function StoryPage({ pv, play, load, round, onEnded }: { pv: StoryPreview; play: boolean; load: boolean; round: number; onEnded: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [top, left, bottom, right] = pv.box;
  // the film's window: 16:9, centred on the picture, at least most of the page's width, inside the page
  const pw = (right - left) / 1000, ph = (bottom - top) / 1000, cx = (left + right) / 2000, cy = (top + bottom) / 2000;
  const aspect = pv.w / pv.h;
  const fw = Math.min(0.96, Math.max(pw, 0.86)), fh = (fw * aspect * 9) / 16;
  const fx = Math.min(1 - fw - 0.02, Math.max(0.02, cx - fw / 2)), fy = Math.min(1 - fh - 0.02, Math.max(0.02, cy - fh / 2));
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  // (on a phone the film gets its file only while it plays, and gives it back after: one decoder at a time)
  const light = isLight();
  useEffect(() => {
    const v = video.current; if (!v) return;
    if (light) { if (play) { wakeFilm(v, pv.film); v.currentTime = 0; } else sleepFilm(v); return; }
    if (play) { v.currentTime = 0; playFilm(v, filmsAtOnce()); } else v.pause();
  }, [play, round, light, pv.film]);
  return (
    <span className={`hm-story-page ${play ? 'is-playing' : ''}`} style={{ aspectRatio: `${pv.w} / ${pv.h}` } as CSSProperties}>
      <img src={pv.page} alt="" loading="lazy" decoding="async" width={pv.w} height={pv.h} />
      <span className="hm-story-mark" style={{ left: pct(left / 1000), top: pct(top / 1000), width: pct(pw), height: pct(ph) }} />
      <span className="hm-story-film" style={{ left: pct(fx), top: pct(fy), width: pct(fw), height: pct(fh) }}>
        <video ref={video} src={load && !light ? pv.film : undefined} poster={load || !light ? pv.still : undefined} muted playsInline preload={load && !light ? 'auto' : 'none'} onEnded={onEnded} aria-hidden="true" />
      </span>
    </span>
  );
}
