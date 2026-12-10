// Unfold sticky light navigation bar: crisp cream surface, numbered routes, accessibility menu, and clear CTA.
import { useEffect, useRef, useState } from 'react';
import { Link } from '../../lib/nav';
import { useReader } from '../../lib/firebase';
import { A11yButton } from '../A11yButton';
import { Avatar } from '../AppShell';
import { Icon } from '../Icon';

export function HomeHeader({ onScan }: { onScan: () => void }) {
  const reader = useReader();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); menuRef.current?.querySelector<HTMLButtonElement>('.hm-menu-btn')?.focus(); } };
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey); window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [open]);

  const close = () => setOpen(false);
  const enter = reader
    ? <Link to="/app" className="hm-cta-pill" onClick={close}><Avatar small /> <span>My Lessons</span> <Icon name="next" size={16} /></Link>
    : <Link to="/books" className="hm-cta-pill" onClick={close}><span>Start Reading</span> <Icon name="next" size={16} /></Link>;

  return (
    <header className="hm-top">
      <div className="hm-top-in">
        <Link to="/" className="uf-brand" aria-label="Unfold home">
          <span className="uf-brand-mark" aria-hidden="true">
            <i />
            <i />
          </span>
          <span className="uf-brand-name">Unfold</span>
        </Link>

        <nav className="hm-nav" aria-label="Main">
          <Link to="/books">Books</Link>
          <Link to="/diagrams">3D Models</Link>
          <a href="#streams">Branches</a>
          <a href="#faq">Help</a>
        </nav>

        <div className="hm-top-right">
          <button type="button" className="hm-scan" onClick={onScan}>
            <Icon name="camera" size={17} />
            <span className="hm-scan-long">Scan page</span>
            <span className="hm-scan-short">Scan</span>
          </button>
          <A11yButton />
          <span className="hm-enter-wide">{enter}</span>
          <div className="hm-menu-wrap" ref={menuRef}>
            <button type="button" className="round small hm-menu-btn" aria-label="Menu" aria-expanded={open} aria-controls="hm-menu" onClick={() => setOpen((o) => !o)}>
              <Icon name={open ? 'close' : 'menu'} size={20} />
            </button>
            {open && (
              <nav id="hm-menu" className="hm-menu" aria-label="Menu">
                <Link to="/books" onClick={close}>Books</Link>
                <Link to="/diagrams" onClick={close}>3D Models</Link>
                <Link to="/search" onClick={close}>Search</Link>
                <Link to="/app" onClick={close}>{reader ? 'My Lessons' : 'Sign in'}</Link>
                {enter}
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
