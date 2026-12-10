// The small pieces that offer a 3D model where a reader already is: the mark on a diagram ("Stands on your desk"),
// the row of such diagrams at the top of the gallery, and the card a search shows. No three.js here.
import { Icon } from '../components/Icon';
import { Link } from '../lib/nav';
import { ENGINEERING_DESK, deskPoster, deskUrl } from './catalog';
import type { DeskMeta } from './types';
import './desk.css';

/** words and an icon, never colour alone: this diagram has a 3D model that can stand on a desk */
export function DeskMark({ big }: { big?: boolean }) {
  return <span className={`sr-desk ${big ? 'big' : ''}`} title="This diagram has a 3D model that can stand on your desk"><Icon name="shapes" size={big ? 17 : 14} />Stands on your desk</span>;
}

/** The engineering diagrams that stand on a desk, in a row: each opens its diagram's own page with the model showing. */
export function DeskRow({ limit }: { limit?: number }) {
  const list = limit ? ENGINEERING_DESK.slice(0, limit) : ENGINEERING_DESK;
  if (!list.length) return null;
  return (
    <section className="dk-row" aria-labelledby="dk-row-title">
      <h2 id="dk-row-title"><Icon name="shapes" size={22} /> Interactive 3D Engineering Models <span className="sr-count">{ENGINEERING_DESK.length}</span></h2>
      <ul>
        {list.map((m) => (
          <li key={m.id}>
            <Link to={deskUrl(m)} className="dk-card">
              <span className="dk-card-pic"><img src={deskPoster(m.id)} alt="" loading="lazy" decoding="async" width={320} height={240} /></span>
              <span className="dk-card-tags"><span>{m.topic}</span><span>{m.level}</span></span>
              <b>{m.title}</b>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A search found an idea we have as a 3D model: the way to it (its diagram's page). */
export function DeskFind({ meta }: { meta: DeskMeta }) {
  return (
    <Link to={deskUrl(meta)} className="dk-find">
      <img src={deskPoster(meta.id)} alt="" width={132} height={99} />
      <span>
        <DeskMark />
        <b>{meta.title}</b>
        <small>{meta.blurb}</small>
      </span>
    </Link>
  );
}
