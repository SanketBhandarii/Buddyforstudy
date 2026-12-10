// An address we do not have: say so plainly, in the public frame, with the three places most people were looking for.
import { SiteShell } from '../components/SiteShell';
import { Link } from '../lib/nav';
import { Icon } from '../components/Icon';

export function NotFoundView() {
  return (
    <SiteShell>
      <section className="nf" aria-labelledby="nf-title">
        <p className="nf-code" aria-hidden="true">404</p>
        <h1 id="nf-title">We cannot find this page</h1>
        <p className="muted">The address may be mistyped, or the page has moved. These are the places most people look for:</p>
        <div className="nf-ways">
          <Link to="/" className="primary"><Icon name="home" size={22} />Homepage</Link>
          <Link to="/books" className="secondary"><Icon name="book" size={20} />Books</Link>
          <Link to="/search" className="secondary"><Icon name="search" size={20} />Search</Link>
        </div>
      </section>
    </SiteShell>
  );
}
