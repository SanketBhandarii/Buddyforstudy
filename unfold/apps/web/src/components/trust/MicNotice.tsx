// The microphone, explained once per device before the browser asks for permission: what it is for, where the voice
// goes, what is kept, and that typing works too. The words must match what the code does (apps/web/src/views/
// ExperienceView.tsx noteQuestion, apps/server/src/progress.ts and bq.ts, apps/server/src/live.ts) and the privacy
// policy (content/legal.ts, section "voice").
import { Icon } from '../Icon';
import { useDialog } from '../a11y/useDialog';
import { setMicChoice, type MicChoice } from '../../lib/trust';
import '../../learn.css';
import '../../trust.css';

/** `inline`: inside another sheet (a story character's chat) instead of a sheet of its own. */
export function MicNotice({ onChoose, onClose, inline = false, keepsWords = true }: { onChoose: (c: MicChoice) => void; onClose?: () => void; inline?: boolean; keepsWords?: boolean }) {
  const choose = (c: MicChoice) => { setMicChoice(c); onChoose(c); };
  const body = (
    <>
      <ul className="trust-points">
        <li><Icon name="mic" size={20} /><span>The tutor listens through your microphone, so you can ask about the page at any moment.</span></li>
        <li><Icon name="shield" size={20} /><span>Your voice goes to Google's Gemini service, which turns it into words and answers. We do not keep a recording of your voice.</span></li>
        {keepsWords && <li><Icon name="doc" size={20} /><span>We keep the words of each question you ask, up to 300 letters, with your learning record. So please do not say your name, address or phone number.</span></li>}
        <li><Icon name="text" size={20} /><span>You can type your questions instead. You can change this later in the accessibility settings.</span></li>
      </ul>
      <p className="trust-small">Next, your browser may ask if this site can use the microphone.</p>
      <div className="trust-actions">
        <button type="button" className="primary" onClick={() => choose('voice')} data-autofocus><Icon name="mic" size={20} />Use my voice</button>
        <button type="button" className="secondary" onClick={() => choose('type')}><Icon name="text" size={20} />I will type</button>
      </div>
    </>
  );
  if (inline) return <section className="trust-inline" aria-labelledby="mic-title"><h3 id="mic-title">Talk with your voice?</h3>{body}</section>;
  return <MicSheet onClose={onClose ?? (() => {})}>{body}</MicSheet>;
}

function MicSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="quiz-back trust-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="quiz-card trust-card" role="dialog" aria-modal="true" aria-labelledby="mic-title" aria-describedby="mic-lede">
        <div className="quiz-head">
          <span className="postit" id="mic-title">Talk to the tutor?</span>
          <button type="button" className="round small" onClick={onClose} aria-label="Decide later"><Icon name="close" size={20} /></button>
        </div>
        <p id="mic-lede" className="trust-lede">The lesson goes on while you read this.</p>
        {children}
      </div>
    </div>
  );
}
