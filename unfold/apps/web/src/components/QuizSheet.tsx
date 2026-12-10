// A short quiz on the page just learned: one question at a time, the answer marked straight away with the page's
// reason, an "explain it" that hands a wrong answer to the live tutor, and a score at the end. Every answer is a
// learning event (BigQuery), the score goes to the reader's progress.
import { useEffect, useMemo, useState } from 'react';
import type { Quiz } from '@living-book/scene';
import { getQuiz } from '../lib/api';
import { track } from '../lib/progress';
import { signIn, useReader, useSignInAvailable } from '../lib/firebase';
import type { LessonMeta } from '../lib/types';
import { Icon } from './Icon';
import { GeminiSpark } from './GeminiSpark';
import { useDialog } from './a11y/useDialog';
import { langOf } from './a11y/CaptionWords';
import '../learn.css';

type Props = { experienceId: string; meta: Partial<LessonMeta>; onClose: () => void; onExplain?: (prompt: string) => void; onScore?: (score: number, total: number) => void };

/** Options in a fresh order each attempt, so the right answer is not always where the model put it. */
function shuffled(quiz: Quiz, seed: number) {
  return quiz.questions.map((q, qi) => {
    const order = q.options.map((_, i) => i);
    let s = (seed + qi * 7919) >>> 0;
    for (let i = order.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); [order[i], order[j]] = [order[j]!, order[i]!]; }
    return { q: q.q, why: q.why, options: order.map((i) => q.options[i]!), answer: order.indexOf(q.answer) };
  });
}

export function QuizSheet({ experienceId, meta, onClose, onExplain, onScore }: Props) {
  const reader = useReader();
  const canSignIn = useSignInAvailable();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(() => Math.floor(Math.random() * 1e6));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  useEffect(() => { let off = false; setError(''); getQuiz(experienceId).then((q) => { if (!off) setQuiz(q); }).catch((e) => { if (!off) setError(String(e?.message || e)); }); return () => { off = true; }; }, [experienceId, retryTick]);
  const box = useDialog<HTMLDivElement>(onClose);
  const qs = useMemo(() => (quiz ? shuffled(quiz, attempt) : []), [quiz, attempt]);
  const q = qs[i];
  const total = qs.length;

  function choose(k: number) {
    if (!q || picked !== null) return;
    setPicked(k);
    const right = k === q.answer;
    if (right) setScore((s) => s + 1);
    track({ ...meta, experienceId, event: 'quiz_answer', value: right ? 1 : 0, step: i, totalSteps: total, detail: `${q.q} | chose: ${q.options[k]} | right: ${q.options[q.answer]}`.slice(0, 300) });
  }
  function next() {
    if (i + 1 < total) { setI(i + 1); setPicked(null); return; }
    setDone(true);
    track({ ...meta, experienceId, event: 'quiz', value: score, totalSteps: total, detail: `${score} of ${total}` });
    onScore?.(score, total);
  }
  function again() { setAttempt((a) => a + 1); setI(0); setPicked(null); setScore(0); setDone(false); }
  const verdict = total ? score / total : 0;
  const message = verdict === 1 ? 'Every one right!' : verdict >= 0.75 ? 'Nearly all of it.' : verdict >= 0.5 ? 'Good start. Look at the page one more time.' : 'Look at the page again, then try once more.';

  return (
    <div className="quiz-back" onClick={onClose}>
      <div ref={box} className="quiz-card enter" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={total ? `Quiz, question ${Math.min(i + 1, total)} of ${total}` : 'Quiz'}>
        <span className="tape" aria-hidden="true" />
        <div className="quiz-head">
          <span className="postit">Quiz</span>
          {total > 0 && !done && <div className="quiz-dots" aria-hidden="true">{qs.map((_, k) => <span key={k} className={k < i ? 'done' : k === i ? 'on' : ''} />)}</div>}
          <button className="round small" onClick={onClose} aria-label="Close the quiz"><Icon name="close" size={20} /></button>
        </div>
        {!quiz && !error && <div className="quiz-wait" role="status"><GeminiSpark state="thinking" size={30} /><span>Writing a quiz from this page</span></div>}
        {error && <div className="quiz-wait" role="alert"><span>{error}</span><div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}><button className="primary small" onClick={() => setRetryTick((t) => t + 1)}>Try again</button><button className="secondary small" onClick={onClose}>Back to the page</button></div></div>}
        {q && !done && (
          <div className="quiz-body" key={`${attempt}-${i}`}>
            <h2 className="quiz-q" id="quiz-q" lang={langOf(q.q)}>{q.q}</h2>
            <div className="quiz-options" role="group" aria-labelledby="quiz-q">
              {q.options.map((o, k) => {
                const state = picked === null ? '' : k === q.answer ? 'right' : k === picked ? 'wrong' : 'dim';
                return (
                  <button key={k} className={`quiz-option ${state}`} aria-disabled={picked !== null} onClick={() => { if (picked === null) choose(k); }}>
                    <span className="letter" aria-hidden="true">{'ABCD'[k]}</span><span className="text" lang={langOf(o)}>{o}</span>
                    {state === 'right' && <><Icon name="check" size={22} /><span className="sr-only"> (the right answer)</span></>}{state === 'wrong' && <><Icon name="cross" size={22} /><span className="sr-only"> (your answer, not right)</span></>}
                  </button>
                );
              })}
            </div>
            {picked !== null && <div className={`quiz-why ${picked === q.answer ? 'right' : 'wrong'}`} role="status"><b>{picked === q.answer ? 'Right!' : 'Not quite.'}</b> {q.why}</div>}
            {picked !== null && (
              <div className="quiz-actions">
                {picked !== q.answer && onExplain && <button className="secondary small" onClick={() => { onExplain(`A quiz question about this page: "${q.q}". The student chose "${q.options[picked]}", but the right answer is "${q.options[q.answer]}". In two short sentences, explain why, using the page.`); onClose(); }}><Icon name="mic" size={18} /> Explain it</button>}
                <button className="primary" onClick={next}>{i + 1 < total ? 'Next' : 'My score'}</button>
              </div>
            )}
          </div>
        )}
        {done && (
          <div className="quiz-done enter">
            <div className="quiz-score" role="status"><span className="big">{score}</span><span className="of">of {total}</span><span className="sr-only">. {message}</span></div>
            <p className="quiz-message" aria-hidden="true">{message}</p>
            {!reader && canSignIn && <button className="link" onClick={() => { void signIn().catch(() => {}); }}>Sign in with Google to keep your scores</button>}
            <div className="quiz-actions">
              <button className="secondary" onClick={again}><Icon name="replay" size={18} /> Try again</button>
              <button className="primary" onClick={onClose}>Back to the page</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
