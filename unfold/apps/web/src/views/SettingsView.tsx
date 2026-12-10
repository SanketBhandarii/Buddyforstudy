// Settings for the reader on this device. Routed here: /settings and /settings/accessibility (the accessibility
// settings as a page; the same component opens as a panel from every header), and /settings/every-learner, where the
// homepage section "For every learner" can be seen on its own.
import { SiteShell } from '../components/SiteShell';
import { A11ySettings } from '../components/a11y/A11ySettings';
import { EveryLearner } from '../components/home/EveryLearner';
import { DataView } from './DataView';

export function SettingsView({ path }: { path: string }) {
  if (/^\/settings\/every-learner\/?$/.test(path)) {
    return <SiteShell place="settings"><div className="site-page"><EveryLearner /></div></SiteShell>;
  }
  // trust and safety: what the app keeps about the reader, and deleting it (views/DataView.tsx)
  if (/^\/settings\/data\/?$/.test(path)) return <SiteShell place="settings"><DataView /></SiteShell>;
  return (
    <SiteShell place="settings">
      <div className="site-page a11y-page">
        <header className="a11y-page-head">
          <h1>Accessibility<span className="marker-dot">.</span></h1>
          <p className="a11y-lede">Unfold can change its colours, letters, sounds and motion for you. Every lesson follows these settings on this device.</p>
        </header>
        <A11ySettings headingLevel={2} />
      </div>
    </SiteShell>
  );
}
