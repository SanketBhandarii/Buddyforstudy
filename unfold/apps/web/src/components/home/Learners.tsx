// For every learner, in short: one printed figure seen by a student who is green-blind (the published simulation,
// Machado et al. 2009, as an SVG colour matrix), beside the same figure as Unfold draws it for them. Then the
// other settings in one line each. Nothing to pick: the full comparison, with every learner, is on the settings page.
import { useMemo } from 'react';
import { createColourMapper } from '@living-book/scene';
import { Link } from '../../lib/nav';
import { Icon } from '../Icon';
import { Circuit, SimFilters, WIRE_OUT, WIRE_BACK, BULB, TUTOR_LINE, PAGE_TEXT } from './EveryLearner';
import '../../every-learner.css';

const MORE = [
  { icon: 'text', words: 'Dyslexia: a clearer font, more space between lines, a reading ruler, and each word lit as the tutor says it.' },
  { icon: 'zoomIn', words: 'Low vision: text up to 150%, strong contrast, thick lines, and the tutor says what the picture shows.' },
  { icon: 'captions', words: 'Hard of hearing: every word on the screen, and questions can be typed instead of spoken.' },
  { icon: 'motion', words: 'Calm mode: nothing moves by itself. Each step shows its final picture.' },
];

export function Learners() {
  const fixed = useMemo(() => {
    const m = createColourMapper('deuteranopia', [WIRE_OUT, WIRE_BACK, BULB]);
    return { out: m.map(WIRE_OUT), back: m.map(WIRE_BACK), bulb: m.map(BULB) };
  }, []);
  return (
    <section className="hm-section hm-learners" id="every-learner" aria-labelledby="hm-learners-title">
      <SimFilters />
      <header className="hm-head reveal">
        <span className="postit hm-kicker">For every learner</span>
        <h2 id="hm-learners-title">Made for the way you learn<span className="marker-dot">.</span></h2>
        <p className="hm-head-line">About 1 boy in 20 cannot tell red from green. Many books use those two colours to say different things.</p>
      </header>
      <div className="el-compare hm-learners-compare">
        <figure className="el-panel el-before">
          <figcaption className="el-panel-head"><span className="el-tag el-tag-before">A printed page</span><b>Seen by a green-blind student</b></figcaption>
          <div className="el-view" style={{ filter: 'url(#el-sim-deuteranopia)' }}><div className="el-print"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} /><p className="el-print-text">{PAGE_TEXT}</p></div></div>
          <p className="el-note">"The red wire" and "the green wire" look the same.</p>
        </figure>
        <div className="el-arrow" aria-hidden="true"><svg viewBox="0 0 60 30"><path d="M4 16 C 20 6, 36 24, 52 14 M44 8 L54 14 L45 21" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <figure className="el-panel el-after">
          <figcaption className="el-panel-head"><span className="el-tag el-tag-after">Unfold</span><b>The same student, the same page</b></figcaption>
          <div className="el-view" style={{ filter: 'url(#el-sim-deuteranopia)' }}><div className="el-live"><Circuit out={fixed.out} back={fixed.back} bulb={fixed.bulb} patterns labels /><p className="el-caption">{TUTOR_LINE}</p></div></div>
          <p className="el-note">Colours they can tell apart, arrows and dashes on the wires, and names on the parts.</p>
        </figure>
      </div>
      <ul className="hm-learners-more">
        {MORE.map((m) => <li key={m.icon}><Icon name={m.icon} size={24} /> <span>{m.words}</span></li>)}
      </ul>
      <p><Link to="/settings/accessibility" className="link"><Icon name="access" size={20} /> Turn these on for your device</Link></p>
    </section>
  );
}
