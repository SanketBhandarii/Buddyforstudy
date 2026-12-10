// "Your data" (/settings/data): what Unfold keeps about this reader, and a way to delete all of it. A
// signed-in reader deletes their account's data; a reader who is not signed in deletes what this device made and
// clears the device. What is deleted, and what cannot be, must match apps/server/src/account.ts and the privacy policy
// (content/legal.ts, "How to delete your data").
import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { useDialog } from '../components/a11y/useDialog';
import { Link, navigate } from '../lib/nav';
import { useReader, useAuthReady, signOut, signIn, useSignInAvailable } from '../lib/firebase';
import { getMyData, deleteMyAccount, deleteDeviceData, clearDevice, type DataSummary, type DeleteSummary } from '../lib/trust';
import { announce } from '../lib/a11y';
import '../learn.css';
import '../trust.css';

const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;

export function DataView() {
  const reader = useReader();
  const authReady = useAuthReady();
  const canSignIn = useSignInAvailable();
  const [data, setData] = useState<DataSummary | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'account' | 'device' | null>(null);
  const [done, setDone] = useState<{ summary: DeleteSummary | null; signedIn: boolean } | null>(null);

  useEffect(() => {
    if (!authReady || done) return;
    let off = false;
    setData(null); setError('');
    getMyData().then((d) => { if (!off) setData(d); }).catch((e) => { if (!off) { if (e?.code === 'no-device') setData({ signedIn: false, lessons: 0, stories: 0, videos: 0, progress: 0, profile: false, account: false, events: 0, apiKeys: 0, pendingEvents: false }); else setError(String(e?.message || e)); } });
    return () => { off = true; };
  }, [authReady, reader?.uid, done]);

  async function run(kind: 'account' | 'device' | 'local') {
    if (kind === 'local') { clearDevice(); setConfirm(null); setDone({ summary: null, signedIn: false }); announce('This device is cleared.'); return; }
    const summary = kind === 'account' ? await deleteMyAccount() : await deleteDeviceData();
    clearDevice();
    if (kind === 'account') await signOut().catch(() => {});
    setConfirm(null);
    setDone({ summary, signedIn: kind === 'account' });
    announce('Your data is deleted.');
  }

  if (done) return <Deleted result={done} />;

  return (
    <div className="site-page data-page">
      <header className="data-head">
        <h1>Your data<span className="marker-dot">.</span></h1>
        <p className="data-lede">{reader
          ? 'This is what Unfold keeps for your account. You can delete all of it here.'
          : 'You are not signed in. This is what Unfold keeps for this device. You can delete it here.'}</p>
      </header>

      {!authReady || (!data && !error) ? <p className="data-wait" role="status">Looking up what we keep</p> : null}
      {error && <p className="trust-error" role="alert"><Icon name="info" size={18} />{error}</p>}

      {data && (
        <section className="data-card" aria-labelledby="kept-title">
          <h2 id="kept-title">What we keep</h2>
          <ul className="data-list">
            <li><Icon name="pages" size={22} /><span><b>{n(data.lessons, 'lesson', 'lessons')}</b> {reader ? 'you made' : 'made on this device'}, with the photos of the pages, the pictures and the tutor's voice.</span></li>
            {reader && <li><Icon name="film" size={22} /><span><b>{n(data.stories, 'story film', 'story films')}</b> made from your story pages.</span></li>}
            {reader && <li><Icon name="film" size={22} /><span><b>{n(data.videos, 'short video or chapter film', 'short videos and chapter films')}</b>, with the photos and PDF files you sent.</span></li>}
            {reader && <li><Icon name="chart" size={22} /><span><b>Progress for {n(data.progress, 'lesson', 'lessons')}</b>: steps reached, time spent, questions asked and quiz scores.</span></li>}
            {reader && <li><Icon name="user" size={22} /><span><b>Your profile</b>{data.profile ? ': your class and whether you are a student, a teacher or a parent' : ': none yet'}{data.account ? '. Your name, email address and picture from Google.' : '.'}</span></li>}
            <li><Icon name="clock" size={22} /><span><b>{data.events === null ? 'Learning events' : n(data.events, 'learning event', 'learning events')}</b>: lessons opened, steps, time, quiz answers and the words of the questions you asked the tutor.{data.events === null ? ' We cannot count them right now.' : ''}</span></li>
          </ul>
          {data.pendingEvents && <p className="trust-small">Some learning events from your last deletion are still being deleted. They go within a few hours.</p>}
          <p className="trust-small">The settings on this device (accessibility, recent searches, the microphone choice) stay in this browser only. We do not see them.</p>
        </section>
      )}

      {data && (
        <section className="data-card data-delete" aria-labelledby="delete-title">
          <h2 id="delete-title">{reader ? 'Delete everything' : 'Delete what this device made'}</h2>
          {reader ? (
            <>
              <p>This deletes your lessons, story films, videos, progress, profile and learning events, and signs you out. It cannot be undone.</p>
              <button type="button" className="primary danger-button" onClick={() => setConfirm('account')}><Icon name="trash" size={20} />Delete everything</button>
            </>
          ) : (
            <>
              <p>This deletes the lessons and learning events made on this device, and clears what this app keeps in this browser. It cannot be undone.</p>
              <div className="trust-actions">
                <button type="button" className="primary danger-button" onClick={() => setConfirm('device')}><Icon name="trash" size={20} />Delete this device's data</button>
                {canSignIn && <button type="button" className="link" onClick={() => { void signIn().catch(() => {}); }}>Sign in to see your account's data</button>}
              </div>
            </>
          )}
        </section>
      )}

      <section className="data-card" aria-labelledby="cannot-title">
        <h2 id="cannot-title">What this button cannot delete</h2>
        <ul className="data-plain">
          <li>Learning events from the last hour or two sit in a queue at Google BigQuery that cannot be changed for a while. We delete them as soon as BigQuery allows, usually within a few hours.</li>
          <li>If Google Analytics for Firebase is turned on, the events it received stay with it. We cannot delete them from here.</li>
          <li>Our server's logs: short technical lines, such as a lesson number or the name of a browser. Google Cloud keeps them under its own rules.</li>
          <li>A story film shown on our homepage stays there, without your name on it. Other story films you made are deleted, even if other readers watched them: their links stop working.</li>
          <li>{reader ? 'If you use the developer platform, your API keys and the lessons made through them stay. You can revoke the keys on the ' : 'Lessons made in a partner app belong to that app. '}{reader && <Link to="/app/developers">Developers page</Link>}{reader ? '.' : ''}</li>
          <li>Reports of mistakes you sent stay, so we can fix the lessons, but your number is removed from them.</li>
        </ul>
        <p className="trust-small">Questions? Read the <Link to="/privacy#delete">privacy policy</Link>.</p>
      </section>

      {confirm && <ConfirmDelete kind={confirm} reader={!!reader} onCancel={() => setConfirm(null)} onConfirm={() => run(confirm)} onLocal={() => run('local')} />}
    </div>
  );
}

function ConfirmDelete({ kind, reader, onCancel, onConfirm, onLocal }: { kind: 'account' | 'device'; reader: boolean; onCancel: () => void; onConfirm: () => Promise<void>; onLocal: () => void }) {
  const box = useDialog<HTMLDivElement>(onCancel);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="quiz-back" onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div ref={box} className="quiz-card trust-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-what">
        <div className="quiz-head">
          <span className="postit danger-note" id="confirm-title">{kind === 'account' ? 'Delete everything?' : "Delete this device's data?"}</span>
          <button type="button" className="round small" onClick={onCancel} aria-label="Keep my data" disabled={busy}><Icon name="close" size={20} /></button>
        </div>
        <div id="confirm-what">
          <p>{kind === 'account' ? 'We will delete:' : 'We will delete the lessons and learning events made on this device, and clear this browser.'}</p>
          {kind === 'account' && (
            <ul className="data-plain">
              <li>your lessons and their page photos</li>
              <li>your story films, short videos and chapter films</li>
              <li>your progress, your profile and your account details</li>
              <li>your learning events, including the words of your questions</li>
            </ul>
          )}
          <p><b>This cannot be undone.</b>{reader ? ' You will be signed out.' : ''}</p>
        </div>
        <label className="trust-check">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} data-autofocus />
          <span>I understand that this cannot be undone</span>
        </label>
        {error && <p className="trust-error" role="alert"><Icon name="info" size={18} />{error}</p>}
        <div className="trust-actions">
          <button type="button" className="primary danger-button" disabled={!sure || busy} onClick={async () => { setBusy(true); setError(''); try { await onConfirm(); } catch (e: any) { setError(String(e?.message || e)); setBusy(false); } }}>
            <Icon name="trash" size={20} />{busy ? 'Deleting' : kind === 'account' ? 'Yes, delete everything' : 'Yes, delete it'}
          </button>
          <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Keep my data</button>
        </div>
        {kind === 'device' && <button type="button" className="link trust-local" onClick={onLocal} disabled={busy}>Only clear this browser, keep the lessons on the server</button>}
      </div>
    </div>
  );
}

function Deleted({ result }: { result: { summary: DeleteSummary | null; signedIn: boolean } }) {
  const s = result.summary;
  const events = s?.events === 'pending' ? 'Most learning events are deleted. The newest ones go within a few hours, when BigQuery allows it.'
    : s?.events === 'failed' ? 'The learning events could not be deleted just now. The server tries again on its own.'
    : s?.events === 'deleted' ? 'Your learning events are deleted.' : '';
  return (
    <div className="site-page data-page">
      <header className="data-head">
        <h1>{s ? 'Your data is deleted' : 'This device is cleared'}<span className="marker-dot">.</span></h1>
      </header>
      <section className="data-card" role="status">
        {s ? (
          <ul className="data-plain">
            <li>{n(s.lessons, 'lesson', 'lessons')} with their files.</li>
            {result.signedIn && <li>Progress for {n(s.progress, 'lesson', 'lessons')}{s.profile ? ', your profile and your account details' : ''}.</li>}
            {result.signedIn && <li>{n(s.videos, 'video', 'videos')} and {n(s.stories, 'story film', 'story films')}.{s.storiesKept ? ` ${n(s.storiesKept, 'film stays', 'films stay')} on our homepage without your name.` : ''}</li>}
            {s.stillMaking > 0 && <li>{n(s.stillMaking, 'video was', 'videos were')} still being made. If one appears later, delete it again here.</li>}
            {events && <li>{events}</li>}
            {result.signedIn && s.signIn === 'kept' && <li>Your Google sign-in record with us could not be removed from here. Write to us and we will remove it.</li>}
          </ul>
        ) : <p>We cleared what this app keeps in this browser. The lessons made on this device are still on our server.</p>}
        <div className="trust-actions">
          <button type="button" className="primary" onClick={() => navigate('/')}>Go to the homepage</button>
        </div>
      </section>
    </div>
  );
}
