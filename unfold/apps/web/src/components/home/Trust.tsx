// Why a parent, a teacher or a school can trust it, in three notes; then the last call: scan a page (on a computer,
// the QR code that opens the camera on a phone), or open the library.
import { useRef } from 'react';
import { Link } from '../../lib/nav';
import { Icon } from '../Icon';
import { Tick } from './Doodles';

export function Trust() {
  return (
    <section className="hm-section hm-trust" id="trust" aria-labelledby="hm-trust-title">
      <header className="hm-head reveal">
        <span className="postit hm-kicker">Trust</span>
        <h2 id="hm-trust-title">Verified against the textbook<span className="marker-dot">.</span></h2>
      </header>
      <ul className="hm-trust-notes">
        <li className="hm-note">
          <span className="hm-note-icon"><Icon name="check" size={26} /></span>
          <h3>It checks itself against the page</h3>
          <p>A second check compares the lesson's numbers, labels and facts with the page. A seal on the lesson shows what it found.</p>
          <Tick className="hm-note-tick" />
        </li>
        <li className="hm-note">
          <span className="hm-note-icon"><Icon name="shield" size={26} /></span>
          <h3>Built for engineering students</h3>
          <p>No advertisements. Grounded in the textbook page you are reading, with formula checks and step-by-step quizzes.</p>
          <Link to="/parents" className="link">For faculty and learners</Link>
        </li>
        <li className="hm-note">
          <span className="hm-note-icon"><Icon name="doc" size={26} /></span>
          <h3>What we keep, in plain words</h3>
          <p>What the app keeps, why, and how to delete it.</p>
          <span className="hm-note-links"><Link to="/privacy" className="link">Privacy</Link><Link to="/terms" className="link">Terms</Link></span>
        </li>
      </ul>
    </section>
  );
}

type ClosingProps = { onScan: () => void; onPhoto: (file: File) => void; tryNote: string };

export function Closing({ onScan, onPhoto, tryNote }: ClosingProps) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="hm-section hm-closing" id="scan" aria-labelledby="hm-closing-title">
      <h2 id="hm-closing-title">Open your book to any page<span className="marker-dot">.</span></h2>
      <p className="hm-head-line">Point your phone at it. In a few seconds the page starts to move, and the tutor starts to talk.</p>
      <div className="hm-closing-actions">
        <button type="button" className="primary big" onClick={onScan}><Icon name="camera" size={26} /> Scan a page</button>
        <Link to="/books" className="secondary"><Icon name="library" size={20} /> Open the library</Link>
      </div>
      <p className="hm-closing-note">
        <button type="button" className="link" onClick={() => file.current?.click()}><Icon name="upload" size={18} /> Or use a photo of a page</button>
        <input ref={file} type="file" accept="image/*" hidden tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
        {tryNote && <span className="muted">{tryNote}</span>}
      </p>
      <p className="muted">Powered by Gemini Developer API.</p>
    </section>
  );
}
