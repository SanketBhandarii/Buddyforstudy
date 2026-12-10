// Everything that makes something, in one place: a lesson from the camera or a photo, a short video, a chapter film.
import { useRef } from 'react';
import { navigate } from '../lib/nav';
import { Icon } from './Icon';
import { useDialog } from './a11y/useDialog';

export function NewSheet({ onClose, onPhoto }: { onClose: () => void; onPhoto: (f: File) => void }) {
  const box = useDialog<HTMLDivElement>(onClose);
  const file = useRef<HTMLInputElement>(null);
  const go = (to: string) => { onClose(); navigate(to); };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div ref={box} className="new-sheet enter" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="new-sheet-title">
        <span className="tape" aria-hidden="true" />
        <h2 id="new-sheet-title">Make something<span className="marker-dot" aria-hidden="true">.</span></h2>
        <div className="new-grid">
          <button className="new-card" onClick={() => go('/scan')}><span className="new-icon"><Icon name="camera" size={28} /></span><b>Scan a page</b><span>Point the camera. The page comes alive.</span></button>
          {/* a real button opens the file picker, so the keyboard reaches it too */}
          <button type="button" className="new-card" onClick={() => file.current?.click()}><span className="new-icon"><Icon name="upload" size={28} /></span><b>Upload a photo</b><span>A photo of a page you already took</span></button>
          <input ref={file} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; if (f) { onClose(); onPhoto(f); } e.target.value = ''; }} />
          <button className="new-card" onClick={() => go('/app/new/short')}><span className="new-icon"><Icon name="film" size={28} /></span><b>Short video</b><span>One page becomes a video with a voice</span></button>
          <button className="new-card" onClick={() => go('/app/new/story')}><span className="new-icon"><Icon name="play" size={28} /></span><b>A story comes alive</b><span>Story pages become a film you play with</span></button>
          <button className="new-card" onClick={() => go('/app/new/chapter')}><span className="new-icon"><Icon name="doc" size={28} /></span><b>Chapter film</b><span>A chapter PDF becomes a film for your class</span></button>
        </div>
        <button className="link" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
