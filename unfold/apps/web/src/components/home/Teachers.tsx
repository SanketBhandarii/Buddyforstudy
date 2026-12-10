// For teachers and schools: a film of a whole chapter to show the class, a short video of one page, and living pages
// inside the school's own app. The two clips are real films the app made.
import { Link } from '../../lib/nav';
import { Icon } from '../Icon';
import { LoopClip, SoundClip } from './Clips';

export function Teachers() {
  return (
    <section className="hm-section hm-teachers" id="teachers" aria-labelledby="hm-teachers-title">
      <header className="hm-head reveal">
        <span className="postit hm-kicker is-pen">For faculty &amp; instructors</span>
        <h2 id="hm-teachers-title">Turn any engineering chapter into a lesson<span className="marker-dot">.</span></h2>
        <p className="hm-head-line">Upload a chapter or scan a diagram, and let students explore interactive parameters, formulas, and voice explanations on their own phones.</p>
      </header>
      <div className="hm-teach-grid">
        <figure className="hm-card hm-board">
          <span className="tape" aria-hidden="true" />
          <div className="hm-board-screen">
            <LoopClip src="/home/chapter.mp4" poster="/home/chapter.jpg" label="A chapter film: a title card, then each part's lesson beside its key ideas" className="hm-board-clip" />
          </div>
          <figcaption>
            <span className="postit">A class film from a chapter</span>
            <Link to="/app/new/chapter" className="primary"><Icon name="film" size={22} /> Make a class film</Link>
          </figcaption>
        </figure>
        <figure className="hm-card hm-reel">
          <span className="tack" aria-hidden="true" />
          <SoundClip src="/home/reel.mp4#t=1.2" poster="/home/reel.jpg" small={{ src: '/home/phone/reel-540.mp4#t=1.2', poster: '/home/phone/reel-540.webp' }} label="A thirty-second video of the pendulum page, explained by the tutor" />
          <figcaption>
            <span className="postit">One page, a 30 second video</span>
            <Link to="/app/new/short" className="secondary"><Icon name="film" size={20} /> Make a short video</Link>
          </figcaption>
        </figure>
      </div>
      <p className="hm-embed"><Icon name="code" size={22} /> <span>Your university or LMS can embed living engineering pages inside its own screens.</span> <Link to="/developers" className="link">How to add it</Link></p>
    </section>
  );
}
