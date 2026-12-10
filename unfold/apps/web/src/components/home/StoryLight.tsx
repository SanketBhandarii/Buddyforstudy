// The homepage's story on a phone (the light homepage): the same five parts as on a computer (components/home/Story.tsx),
// with the same words, but each part is a short scene in the flow of the page that plays once when it comes into view,
// at its own calm pace, instead of a stage moved by the finger:
//
//   start        the page lies on the desk; the phone comes in over it, finds the circuit, and in its screen the page
//                moves (a recording of the real lesson, cut to the screen). Outside the phone the paper stays still.
//   alive        the phone over the circuit while the tutor walks the steps (the recording's time lights up the step)
//   ask          the question, the tutor's tool adds a cell, the answer
//   stands-up    the phone over the bare desk beside the book: the circuit rises in the screen and turns (a recording
//                of the real 3D model)
//   on-your-desk other models take its place in the screen, one after another (their stored pictures)
//
// No WebGL, no lesson code, no three.js: those are not even fetched on a phone. Nothing is positioned from the scroll
// position; the scroll only starts each scene (IntersectionObserver), and every movement is a CSS transition.
import { useState, type CSSProperties } from 'react';
import { Link } from '../../lib/nav';
import { Icon } from '../Icon';
import { MarkerUnderline } from './Doodles';
import { useMotionOK } from './motion';
import { LightScene, DeskBits, type Phase } from './LightScene';
import { OHM_PAGE, screenFor, clipSrc, DESK_TURN, modelPicture, STEP_SECONDS, type Box } from './scenes';
import { STEPS, QUESTION, answerFor } from './ohm';
import { MODEL_COUNT } from './data';
import { deskUrl } from '../../desk/links';
import { meta as circuit } from '../../desk/models/circuit.meta';
import { meta as seasons } from '../../desk/models/seasons.meta';
import { meta as heart } from '../../desk/models/heart.meta';
import { meta as dna } from '../../desk/models/dna.meta';
import { meta as solar } from '../../desk/models/solar-system.meta';
import { meta as volcano } from '../../desk/models/volcano.meta';

const PARADE = [seasons, heart, dna, solar, volcano];
const OHM_SCREEN = screenFor(OHM_PAGE.figure, OHM_PAGE.w, OHM_PAGE.h);
/** the first screen: the whole page on the desk; later the phone and the paper round it, closer */
const HERO_VIEW: Box = [-14, -12, 1014, 1375];
const CLOSE_VIEW: Box = [150, 170, 1010, 1236];
/** the bare desk beside the book, and the phone held over it */
const DESK_VIEW: Box = [0, 0, 1000, 1180];
const DESK_SCREEN: Box = [250, 110, 750, 1110];
/** the voltage the tutor's tool reports for four cells on this page */
const ANSWER = answerFor(6);
/** the part of the page that the book shows on the desk scenes (its right edge, at the left of the scene) */
const BOOK_AT = [-790, 150] as const;

export function StoryLight({ onScan }: { onScan: () => void }) {
  const still = !useMotionOK();
  const [step, setStep] = useState(0);
  const onTime = (t: number) => { const s = Math.min(STEPS.length - 1, Math.floor(t / STEP_SECONDS)); setStep((o) => (o === s ? o : s)); };

  return (
    <div className={`lst ${still ? 'is-still' : ''}`}>
      <section id="start" className="lst-part lst-hero" aria-labelledby="st-title">
        <div className="st-hero-copy">
          <span className="postit st-kicker"><Icon name="camera" size={18} /> AR on your own book</span>
          <h1 id="st-title">Point your phone at your book. It comes <span className="st-alive">alive<MarkerUnderline /></span>.</h1>
          <p className="st-lede">The picture on the paper starts to move. A tutor explains it out loud and answers your questions.</p>
          <div className="st-hero-actions">
            <button type="button" className="primary" onClick={onScan}><Icon name="camera" size={24} /> Scan a page</button>
            <Link to="/books" className="secondary"><Icon name="library" size={20} /> Browse the books</Link>
          </div>
        </div>
        <LightScene first still={still} view={HERO_VIEW} page={OHM_PAGE} screen={OHM_SCREEN} clip={clipSrc('ohm-hero')} found={OHM_PAGE.figure}
          sizes="calc(100vw - 16px)" chip={(p) => (p === 'wait' || p === 'on' ? 'Looking for a page' : '')}>
          {(_p, playing) => playing && <Caption say={STEPS[0]!.say} />}
        </LightScene>
        <p className="hm-sr">A phone held over page 175 of a class 10 Science book. On the phone's screen the page's circuit is found and moves. {OHM_PAGE.about}</p>
      </section>

      <section id="alive" className="lst-part" aria-labelledby="st-alive-title">
        <LightScene still={still} view={CLOSE_VIEW} page={OHM_PAGE} screen={OHM_SCREEN} clip={clipSrc('ohm-steps')} onTime={onTime}
          chip={(p) => (p === 'awake' ? `Step ${step + 1} of ${STEPS.length}` : 'Found the picture')}>
          {(_p, playing) => playing && <Caption say={STEPS[step]!.say} />}
        </LightScene>
        <div className="lst-card">
          <h2 id="st-alive-title">It moves on the paper<span className="marker-dot">.</span></h2>
          <p>The book stays as it is. Only your phone shows it moving, right on the printed picture. The tutor explains one step at a time.</p>
          <ol className="st-steps lst-steps">
            {STEPS.map((st, i) => (
              <li key={i} className={i === step ? 'is-on' : ''}>
                <b><span className="st-stepno">Step {i + 1} of {STEPS.length}:</span> {st.title}</b>
                <span className="st-say"><Icon name="sound" size={18} /> {st.say}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="ask" className="lst-part" aria-labelledby="st-ask-title">
        <LightScene still={still} view={CLOSE_VIEW} page={OHM_PAGE} screen={OHM_SCREEN} clip={clipSrc('ohm-ask')} chip={(p) => (p === 'awake' ? 'You asked' : '')}>
          {(p) => (p === 'awake' || still) && (
            <div className="lst-talk">
              <p className="st-bubble you">{QUESTION}</p>
              <span className="lst-dots" aria-hidden="true"><i /><i /><i /></span>
              <p className="st-bubble tutor">{ANSWER}</p>
            </div>
          )}
        </LightScene>
        <div className="lst-card">
          <h2 id="st-ask-title">Ask it anything<span className="marker-dot">.</span></h2>
          <p>Stop the tutor and ask your own question. It answers from your page, and changes the picture to show you.</p>
          <div className="st-qa lst-qa">
            <p><b>A student asks:</b> {QUESTION}</p>
            <p><b>The tutor adds a cell and says:</b> {ANSWER}</p>
          </div>
          <p className="fineprint muted">In the app you ask out loud, and the tutor answers in a voice.</p>
        </div>
      </section>

      <section id="stands-up" className="lst-part" aria-labelledby="st-up-title">
        <LightScene still={still} view={DESK_VIEW} page={OHM_PAGE} at={BOOK_AT} screen={DESK_SCREEN} clip={clipSrc(DESK_TURN.name)} poster={DESK_TURN.poster} rise props={<DeskBits />} className="is-bare"
          chip={(p: Phase) => (p === 'awake' ? circuit.title : 'Off the page')} />
        <div className="lst-card">
          <h2 id="st-up-title">Then it stands up<span className="marker-dot">.</span></h2>
          <p>The same circuit, in 3D, rises off the page. Point your phone at the desk beside your book, and it stands there. Walk round it.</p>
        </div>
      </section>

      <section id="on-your-desk" className="lst-part" aria-labelledby="st-desk-title">
        <LightScene still={still} view={DESK_VIEW} page={OHM_PAGE} at={BOOK_AT} screen={DESK_SCREEN} props={<DeskBits />} className="is-bare is-parade">
          {() => (
            <ul className="lst-parade">
              {PARADE.map((m, i) => (
                <li key={m.id} style={{ '--i': i } as CSSProperties}>
                  <img src={modelPicture(m.id)} alt="" width={480} height={360} loading="lazy" decoding="async" />
                  <span className="ph-chip"><span className="live-dot" /> {m.title}</span>
                </li>
              ))}
            </ul>
          )}
        </LightScene>
        <div className="lst-card">
          <h2 id="st-desk-title">{MODEL_COUNT} ideas you can put on your desk<span className="marker-dot">.</span></h2>
          <p>Each one moves and has a short lesson. The tutor can turn it and point at its parts while it explains.</p>
          <ul className="st-models lst-models">
            {PARADE.map((m) => <li key={m.id}><b>{m.title}</b> <span>{m.blurb}</span></li>)}
          </ul>
          <p className="st-ar"><Icon name="camera" size={20} /> Point your phone at a desk or the floor and tap. The model stands there, and you can walk round it.</p>
          <a className="primary st-try" href={deskUrl(solar)}><Icon name="shapes" size={22} /> Put the solar system on my desk</a>
        </div>
      </section>
    </div>
  );
}

/** What the tutor says, at the bottom of the phone's screen. */
function Caption({ say }: { say: string }) {
  return <p className="ph-caption"><span className="ph-caption-who"><Icon name="sound" size={16} /> Tutor</span> <span key={say} className="ph-caption-line">{say}</span></p>;
}
