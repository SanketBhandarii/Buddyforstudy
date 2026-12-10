import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CaptionWords, type SpeechClock } from './a11y/CaptionWords';
import { timeWords, wordAtStream } from '../audio/words';

/** Short caption cards follow the narration; all text is available without a scroll box. */
export function LessonCaption({ text, clock }: { text: string; clock: SpeechClock | null }) {
  const words = useMemo(() => timeWords(text), [text]);
  const parts = useMemo(() => {
    const chunks: { text: string; start: number; end: number }[] = [];
    let start = 0;
    for (let i = 0; i < words.length; i++) {
      const count = i - start + 1;
      if (count >= 28 || (count >= 12 && /[.!?]$/.test(words[i]!.text)) || i === words.length - 1) {
        chunks.push({ text: words.slice(start, i + 1).map((w) => w.text).join(' '), start, end: i });
        start = i + 1;
      }
    }
    return chunks;
  }, [words]);
  const [part, setPart] = useState(0);
  const manual = useRef(false);
  useEffect(() => { setPart(0); manual.current = false; }, [text]);
  useEffect(() => {
    if (!clock) return;
    let frame = 0;
    const tick = () => {
      const current = clock();
      if (current && !manual.current) {
        const word = wordAtStream(words, current.played, current.total, current.done);
        const index = parts.findIndex((p) => word >= p.start && word <= p.end);
        if (index >= 0) setPart((old) => old === index ? old : index);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clock, words, parts]);
  const shown = parts[Math.min(part, parts.length - 1)];
  const portionClock = useCallback<SpeechClock>(() => {
    const current = clock?.();
    if (!current || !shown) return null;
    const start = words[shown.start]!.at * current.total;
    const end = words[shown.end]!.until * current.total;
    return { played: Math.max(0, current.played - start), total: end - start, done: current.done };
  }, [clock, shown, words]);
  if (!shown) return <span>{text}</span>;
  return <>
    <CaptionWords text={shown.text} clock={portionClock} />
    {parts.length > 1 && <div className="caption-pages" aria-label="Explanation text">
      <button type="button" aria-label="Previous caption" disabled={part === 0} onClick={() => { manual.current = true; setPart(part - 1); }}>‹</button>
      <span>{part + 1} / {parts.length}</span>
      <button type="button" aria-label="Next caption" disabled={part >= parts.length - 1} onClick={() => { manual.current = true; setPart(part + 1); }}>›</button>
    </div>}
  </>;
}
