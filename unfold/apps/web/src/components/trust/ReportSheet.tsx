// "Report a mistake": what is wrong, an optional note, and the step the reader was on. The same sheet serves a lesson
// and a story film. The words say plainly what happens with the report.
import { useState } from 'react';
import { Icon } from '../Icon';
import { useDialog } from '../a11y/useDialog';
import { REPORT_CHOICES, sendReport, type ReportKind } from '../../lib/trust';
import '../../learn.css';
import '../../trust.css';

type Props = { target: 'lesson' | 'story'; id: string; title?: string; step?: number; totalSteps?: number; stepTitle?: string; onClose: () => void };

export function ReportSheet({ target, id, title, step, totalSteps, stepTitle, onClose }: Props) {
  const box = useDialog<HTMLDivElement>(onClose);
  const [kind, setKind] = useState<ReportKind | null>(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'form' | 'sending' | 'sent'>('form');
  const [error, setError] = useState('');
  const where = step !== undefined && totalSteps ? `step ${step + 1} of ${totalSteps}${stepTitle ? `: ${stepTitle}` : ''}` : '';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!kind) { setError('Choose what is wrong first.'); return; }
    setState('sending'); setError('');
    try { await sendReport(target, id, { kind, note: note.trim() || undefined, step, totalSteps }); setState('sent'); }
    catch (err: any) { setError(String(err?.message || err)); setState('form'); }
  }

  return (
    <div className="quiz-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="quiz-card trust-card" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <div className="quiz-head">
          <span className="postit" id="report-title">Report a mistake</span>
          <button type="button" className="round small" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </div>
        {state === 'sent' ? (
          <div className="trust-done" role="status">
            <h2>Thank you.</h2>
            <p>We saved your report with this {target === 'lesson' ? 'lesson' : 'film'}{where ? ` and ${where}` : ''}. The people who run Unfold read the reports and fix or remove what is wrong.</p>
            {kind === 'not-for-children' && <p>Reports that something is not suitable for children are looked at first.</p>}
            <p className="muted">If the {target === 'lesson' ? 'lesson' : 'film'} and your textbook disagree, trust your textbook.</p>
            <button type="button" className="primary" onClick={onClose} data-autofocus>Back to the {target === 'lesson' ? 'lesson' : 'story'}</button>
          </div>
        ) : (
          <form className="trust-form" onSubmit={submit} noValidate>
            {title && <p className="trust-about">About <b>{title}</b>{where ? <>, {where}</> : null}.</p>}
            <fieldset className="trust-choices">
              <legend>What is wrong?</legend>
              {REPORT_CHOICES.map((c) => (
                <label key={c.kind} className={`trust-choice ${kind === c.kind ? 'on' : ''}`}>
                  <input type="radio" name="report-kind" value={c.kind} checked={kind === c.kind} onChange={() => { setKind(c.kind); setError(''); }} />
                  <span>{c.label}</span>
                </label>
              ))}
            </fieldset>
            <label className="trust-note-label" htmlFor="report-note">Tell us more (you can skip this)</label>
            <textarea id="report-note" className="trust-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} aria-describedby="report-privacy" />
            <p id="report-privacy" className="trust-small">Please do not write your name, phone number or address.</p>
            {error && <p className="trust-error" role="alert"><Icon name="info" size={18} />{error}</p>}
            <div className="trust-actions">
              <button type="submit" className="primary" disabled={state === 'sending'}><Icon name="flag" size={20} />{state === 'sending' ? 'Sending' : 'Send the report'}</button>
              <button type="button" className="link" onClick={onClose}>Cancel</button>
            </div>
            <p className="trust-small">We keep what you chose, your note, the {target === 'lesson' ? 'step' : 'film'} and the number the app already uses for you or this device. We do not keep your name with it.</p>
          </form>
        )}
      </div>
    </div>
  );
}
