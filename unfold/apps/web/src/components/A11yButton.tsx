// The way into the accessibility settings from every header and from inside a lesson: a button that opens the
// settings in place (a panel at the side on a wide screen, a sheet from the bottom on a phone), so a reader can change
// them without losing their page. The same settings are also a page of their own: /settings/accessibility.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { A11ySettings } from './a11y/A11ySettings';
import { useDialog } from './a11y/useDialog';
import { Link } from '../lib/nav';

export function A11yPanel({ onClose }: { onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose);
  return createPortal(
    <div className="a11y-back" onClick={onClose}>
      <div ref={ref} className="a11y-panel" role="dialog" aria-modal="true" aria-labelledby="a11y-panel-title" onClick={(e) => e.stopPropagation()}>
        <div className="a11y-panel-head">
          <h2 id="a11y-panel-title">Make it work for you</h2>
          <button type="button" className="round small" onClick={onClose} aria-label="Close the settings" data-autofocus><Icon name="close" size={20} /></button>
        </div>
        <A11ySettings headingLevel={3} />
        <Link to="/settings/accessibility" className="link" onClick={onClose}>Open these settings as a page</Link>
      </div>
    </div>,
    document.body,
  );
}

export function A11yButton({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`round small a11y-btn ${className}`} aria-label="Accessibility settings" title="Accessibility settings" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Icon name="access" size={22} />
      </button>
      {open && <A11yPanel onClose={() => setOpen(false)} />}
    </>
  );
}
