// The signed-in app: a header with the main places (Home, Library, Progress), a "New" button for everything that
// makes something, the reader's menu; on phones the places move to a tab bar at the bottom.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, navigate } from '../lib/nav';
import { useReader, signOut } from '../lib/firebase';
import { Icon } from './Icon';
import { NewSheet } from './NewSheet';
import { SearchBar } from './SearchBar';
import { A11yButton } from './A11yButton';
import { openOnboarding } from '../lib/profile'; // onboarding: the account menu opens the questions again
import '../site.css';
import '../app.css';

export type Place = 'home' | 'library' | 'progress' | 'new' | 'job' | 'developers';

export function Avatar({ small = false }: { small?: boolean }) {
  const r = useReader();
  if (!r) return null;
  return r.photo ? <img className={`avatar ${small ? 'small' : ''}`} src={r.photo} alt="" referrerPolicy="no-referrer" /> : <span className={`avatar ${small ? 'small' : ''}`}>{(r.name || r.email || '?').slice(0, 1).toUpperCase()}</span>;
}

export function AppShell({ place, children, onPhoto }: { place: Place; children: ReactNode; onPhoto: (f: File) => void }) {
  const reader = useReader();
  const [newOpen, setNewOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener('mousedown', off); return () => window.removeEventListener('mousedown', off);
  }, [menu]);
  const tab = (to: string, p: Place, icon: string, label: string) => (
    <Link to={to} className={`tab ${place === p ? 'on' : ''}`} aria-current={place === p ? 'page' : undefined}><Icon name={icon} size={22} /><span>{label}</span></Link>
  );
  return (
    <div className="app paper">
      <header className="app-top">
        <Link to="/app" className="wordmark"><span className="mark" />Unfold</Link>
        <nav className="app-nav" aria-label="Main">
          <Link to="/app" className={place === 'home' ? 'on' : ''}>Home</Link>
          <Link to="/books">Books</Link>
          <Link to="/app/library" className={place === 'library' ? 'on' : ''}>My lessons</Link>
          <Link to="/app/progress" className={place === 'progress' ? 'on' : ''}>Progress</Link>
          <Link to="/app/developers" className={place === 'developers' ? 'on' : ''}>Developers</Link>
        </nav>
        <div className="app-top-right">
          <SearchBar />
          <Link to="/search" className="round small search-link" aria-label="Search"><Icon name="search" size={20} /></Link>
          <A11yButton />
          <button className="primary new-btn" onClick={() => setNewOpen(true)}><Icon name="plus" size={20} />New</button>
          {reader && (
            <div className="account" ref={menuRef}>
              <button className="me-btn" onClick={() => setMenu((m) => !m)} aria-label="Account" aria-expanded={menu}><Avatar small /></button>
              {menu && (
                <div className="menu enter" role="menu">
                  <div className="menu-who"><b>{reader.name || 'Reader'}</b><span>{reader.email}</span></div>
                  <button role="menuitem" onClick={() => { setMenu(false); document.querySelector<HTMLElement>('.me-btn')?.focus(); openOnboarding('menu'); }}>Your department and settings</button>{/* onboarding */}
                  <Link to="/settings/data" role="menuitem" onClick={() => setMenu(false)}>Your data</Link>{/* trust and safety */}
                  <Link to="/app/developers" role="menuitem" onClick={() => setMenu(false)}>Developers</Link>
                  <Link to="/developers" role="menuitem" onClick={() => setMenu(false)}>Developer docs</Link>
                  <Link to="/" role="menuitem" onClick={() => setMenu(false)}>Homepage</Link>
                  <button role="menuitem" onClick={async () => { setMenu(false); await signOut(); navigate('/'); }}>Sign out</button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      <main className="app-main">{children}</main>
      <nav className="tabbar" aria-label="Main">
        {tab('/app', 'home', 'home', 'Home')}
        <Link to="/books" className="tab"><Icon name="book" size={22} /><span>Books</span></Link>
        <button className="tab tab-new" onClick={() => setNewOpen(true)} aria-label="New"><span className="tab-plus"><Icon name="plus" size={26} /></span></button>
        {tab('/app/progress', 'progress', 'chart', 'Progress')}
        {tab('/app/library', 'library', 'library', 'Lessons')}
      </nav>
      {newOpen && <NewSheet onClose={() => setNewOpen(false)} onPhoto={onPhoto} />}
    </div>
  );
}
