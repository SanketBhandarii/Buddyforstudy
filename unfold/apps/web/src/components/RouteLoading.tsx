// While a screen's code arrives (each screen is its own chunk): plain paper at once, and a quiet line only when the
// wait is long enough to notice, so a fast network never sees a flash. If the chunk cannot load (offline, or a new
// version replaced the old files), RouteError says so with a way to try again.
import { Component, useEffect, useState, type ReactNode } from 'react';

export function RouteLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 600); return () => clearTimeout(t); }, []);
  return (
    <div className="route-wait paper" role="status" aria-live="polite">
      {slow ? <p className="route-wait-line">Opening the page</p> : null}
    </div>
  );
}

/** `at`: the address; moving to another one clears the failure. */
export class RouteError extends Component<{ at: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { at: string }) { if (prev.at !== this.props.at && this.state.failed) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <main className="route-wait paper">
        <div className="route-fail">
          <h1>{offline ? 'You are offline' : 'This page did not load'}</h1>
          <p className="muted">{offline ? 'Unfold needs the internet to open this page. Connect, then try again.' : 'The connection may have dropped, or the site was just updated. Trying again usually fixes it.'}</p>
          <div className="route-fail-actions">
            <button type="button" className="primary" onClick={() => location.reload()}>Try again</button>
            <a className="link" href="/">Go to the homepage</a>
          </div>
        </div>
      </main>
    );
  }
}
