// The library's big numbers, written in marker. On a computer they count up once when they come into view; on a phone
// (the light homepage) and with less motion they are simply there.
import { useEffect, useRef, useState } from 'react';
import { useInView, useMotionOK } from './motion';
import { isLight } from './tier';

/** Big numbers written in marker; they count up once when they come into view. */
export function Numbers({ items }: { items: { n: number | null; label: string }[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const seen = useInView(ref, { once: true, threshold: 0.4 });
  // (on a phone they are simply there: no counting, nothing drawn frame by frame while the reader scrolls)
  const motionOK = useMotionOK() && !isLight();
  const [k, setK] = useState(motionOK ? 0 : 1);
  useEffect(() => {
    if (!motionOK) { setK(1); return; }
    if (!seen) return;
    let frame = 0; const t0 = performance.now();
    const tick = (now: number) => { const x = Math.min(1, (now - t0) / 1400); setK(1 - Math.pow(1 - x, 3)); if (x < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seen, motionOK]);
  return (
    <ul ref={ref} className="hm-numbers">
      {items.map((it) => (
        <li key={it.label}>
          <b aria-hidden="true">{it.n === null ? '…' : Math.round(it.n * k).toLocaleString('en-IN')}</b>
          <span className="hm-sr">{it.n === null ? 'Counting' : it.n.toLocaleString('en-IN')} </span>
          <span>{it.label}</span>
        </li>
      ))}
    </ul>
  );
}
