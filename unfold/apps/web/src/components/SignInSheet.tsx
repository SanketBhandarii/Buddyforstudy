// A gentle stop: the free pages for today are used up (or the thing asked for needs an account).
import { useEffect } from 'react';
import { useReader } from '../lib/firebase';
import { GoogleButton } from './GoogleButton';
import { useDialog } from './a11y/useDialog';

export function SignInSheet({ message, onClose }: { message: string; onClose: () => void }) {
  const reader = useReader();
  useEffect(() => { if (reader) onClose(); }, [reader, onClose]);
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div ref={box} className="new-sheet signin-sheet enter" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="signin-title" aria-describedby="signin-line">
        <span className="tape" aria-hidden="true" />
        <h2 id="signin-title">Keep going<span className="marker-dot" aria-hidden="true">.</span></h2>
        <p id="signin-line">{message}</p>
        <GoogleButton label="Sign in with Google (free)" />
        <button className="link" onClick={onClose}>Not now</button>
      </div>
    </div>
  );
}
