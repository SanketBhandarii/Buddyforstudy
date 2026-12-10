// "For every learner" (the accessibility settings page shows it; the homepage borrows its drawn circuit): pick a learner, see an ordinary textbook figure the way it can come across
// to them, and beside it the same figure as Unfold draws it with their settings on. One button turns those
// settings on for this device. It is one self-contained <section>.
//
// Honesty: colour vision is shown with the published simulation (Machado et al. 2009) as an SVG colour matrix. Dyslexia,
// low vision, hearing and motion cannot be simulated on a screen; those are illustrations, and the section says so.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createColourMapper, feColorMatrixValues, type ColourVision, type CvdType } from '@living-book/scene';
import { useA11y, PRESETS, loadFont, type PresetKey, type ReaderA11y, announce } from '../../lib/a11y';
import { Choices } from '../a11y/A11ySettings';
import { CaptionWords } from '../a11y/CaptionWords';
import { Icon } from '../Icon';
import '../../every-learner.css';

type Learner = 'colour' | 'dyslexia' | 'lowVision' | 'hearing' | 'motion';
const LEARNERS: { v: Learner; l: string; who: string }[] = [
  { v: 'colour', l: 'Colour blindness', who: 'a student who is colour blind' },
  { v: 'dyslexia', l: 'Dyslexia', who: 'a student with dyslexia' },
  { v: 'lowVision', l: 'Low vision', who: 'a student with low vision' },
  { v: 'hearing', l: 'Hard of hearing', who: 'a student who is hard of hearing' },
  { v: 'motion', l: 'Sensitive to motion', who: 'a student who is sensitive to motion' },
];
const CVD: { v: CvdType; l: string; line: string }[] = [
  { v: 'deuteranopia', l: 'Green-blind', line: 'Deuteranopia: red and green look alike. About 1 boy in 20 has it or the milder form.' },
  { v: 'protanopia', l: 'Red-blind', line: 'Protanopia: red looks dark, and red and green look alike.' },
  { v: 'tritanopia', l: 'Blue-blind', line: 'Tritanopia: blue and green, and yellow and pink, look alike. It is rare.' },
  { v: 'achromatopsia', l: 'No colour', line: 'Achromatopsia: only light and dark. It is very rare.' },
];
const PRESET_OF: Record<Learner, PresetKey> = { colour: 'colour', dyslexia: 'dyslexia', lowVision: 'lowVision', hearing: 'hearing', motion: 'calm' };

// the printed figure: a circuit in which colour carries the meaning, as many textbook figures do
export const WIRE_OUT = '#d62728', WIRE_BACK = '#2ca02c', BULB = '#ffd23f';
export const PAGE_TEXT = 'Fig. 12.3 A simple circuit. The red wire carries the current from the cell to the bulb, and the green wire carries it back to the cell.';
export const TUTOR_LINE = 'Current leaves the cell, goes up the wire with the arrows to the bulb, and comes back along the dashed wire.';
const DESCRIBED = 'On the left is a cell. A thick wire with arrows goes up from it to a bulb at the top. A dashed wire goes from the bulb back down to the cell.';

export function Circuit({ out, back, bulb, patterns = false, labels = false, thick = 1, big = false, flowing = false }: { out: string; back: string; bulb: string; patterns?: boolean; labels?: boolean; thick?: number; big?: boolean; flowing?: boolean }) {
  const w = 5 * thick;
  const loop = 'M42 88 V44 H240 V190 H42 Z';
  return (
    <svg viewBox="0 0 320 210" className="el-circuit" aria-hidden="true">
      {/* the cell */}
      <rect x="22" y="88" width="40" height="64" rx="4" fill="var(--white)" stroke="var(--pencil)" strokeWidth={2.5 * thick} />
      <line x1="30" y1="108" x2="54" y2="108" stroke="var(--pencil)" strokeWidth={3 * thick} /><line x1="36" y1="120" x2="48" y2="120" stroke="var(--pencil)" strokeWidth={3 * thick} />
      <text x="70" y="126" fontSize={big ? 17 : 13} fill="var(--pencil)">cell</text>
      {/* the bulb */}
      <circle cx="240" cy="44" r="22" fill={bulb} stroke="var(--pencil)" strokeWidth={2.5 * thick} />
      <path d="M232 44 l5 -8 l6 16 l5 -8" fill="none" stroke="var(--pencil)" strokeWidth={2 * thick} />
      <text x="240" y="14" textAnchor="middle" fontSize={big ? 17 : 13} fill="var(--pencil)">bulb</text>
      {/* the wires */}
      <path d="M42 88 V44 H218" fill="none" stroke={out} strokeWidth={w} strokeLinejoin="round" />
      <path d="M240 66 V190 H42 V152" fill="none" stroke={back} strokeWidth={w} strokeLinejoin="round" strokeDasharray={patterns ? `${w * 2.6} ${w * 1.6}` : undefined} />
      {patterns && <>
        {[[42, 70, -90], [90, 44, 0], [200, 44, 0]].map(([x, y, a], i) => <path key={i} d="M-9 -8 L5 0 L-9 8 Z" transform={`translate(${x} ${y}) rotate(${a})`} fill={out} stroke="var(--pencil)" strokeWidth="1.5" />)}
        {[[240, 120], [90, 190]].map(([x, y], i) => <rect key={i} x={x! - 7} y={y! - 7} width="14" height="14" fill={back} stroke="var(--pencil)" strokeWidth="1.5" />)}
      </>}
      {flowing && [0, 1, 2, 3].map((i) => <circle key={i} r="7" fill="var(--marker)" stroke="var(--white)" strokeWidth="2"><animateMotion dur="2.4s" repeatCount="indefinite" path={loop} begin={`${-i * 0.6}s`} /></circle>)}
      {labels && <>
        <text x="105" y={big ? 30 : 32} fontSize={big ? 18 : 14} fill="var(--pencil)" fontWeight="700">to the bulb</text>
        <text x="110" y={big ? 180 : 180} fontSize={big ? 18 : 14} fill="var(--pencil)" fontWeight="700">back to the cell</text>
      </>}
    </svg>
  );
}

/** The SVG filters that show a picture as a reader with each colour vision sees it. */
export function SimFilters() {
  return (
    <svg className="el-filters" aria-hidden="true" focusable="false">
      {CVD.map((c) => <filter key={c.v} id={`el-sim-${c.v}`} colorInterpolationFilters="linearRGB"><feColorMatrix type="matrix" values={feColorMatrixValues(c.v)} /></filter>)}
    </svg>
  );
}

function Panel({ kind, title, note, sim, children }: { kind: 'before' | 'after'; title: string; note?: ReactNode; sim?: string; children: ReactNode }) {
  return (
    <figure className={`el-panel el-${kind}`}>
      <figcaption className="el-panel-head"><span className={`el-tag el-tag-${kind}`}>{kind === 'before' ? 'A printed page' : 'Unfold'}</span><b>{title}</b></figcaption>
      <div className="el-view" style={sim ? { filter: `url(#el-sim-${sim})` } : undefined}>{children}</div>
      {note && <p className="el-note">{note}</p>}
    </figure>
  );
}

export function EveryLearner() {
  const [learner, setLearner] = useState<Learner>('colour');
  const [cvd, setCvd] = useState<CvdType>('deuteranopia');
  const [seeAs, setSeeAs] = useState(true);
  const profile = useA11y((s) => s.profile);
  useEffect(() => { if (learner === 'dyslexia') loadFont('dyslexia'); if (learner === 'lowVision') loadFont('legible'); }, [learner]);
  const setA11y = useA11y((s) => s.set);
  const fixed = useMemo(() => { const m = createColourMapper(cvd as ColourVision, [WIRE_OUT, WIRE_BACK, BULB]); return { out: m.map(WIRE_OUT), back: m.map(WIRE_BACK), bulb: m.map(BULB) }; }, [cvd]);
  const who = LEARNERS.find((l) => l.v === learner)!;
  const preset = PRESETS[PRESET_OF[learner]];
  const applied = learner === 'colour' ? profile.colourVision === cvd && profile.patterns : preset.isOn(profile);
  const apply = () => {
    const patch: Partial<ReaderA11y> = learner === 'colour' ? { colourVision: cvd, patterns: true } : preset.on(profile);
    setA11y(patch);
    announce(`${preset.label} settings are on for this device. Change them any time with the accessibility button.`);
  };
  const undo = () => { setA11y(learner === 'colour' ? { colourVision: 'default', patterns: false } : preset.off(profile)); announce('Those settings are off again.'); };
  const sim = learner === 'colour' && seeAs ? cvd : undefined;
  const calm = profile.motion === 'reduced' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [rulerTop, setRulerTop] = useState(24);

  let before: ReactNode, after: ReactNode;
  if (learner === 'colour') {
    const c = CVD.find((x) => x.v === cvd)!;
    before = <Panel kind="before" title="Colour carries the meaning" sim={sim} note={seeAs ? `Shown as it looks with ${c.l.toLowerCase()} colour vision (${c.line.split(':')[0]}), using a published simulation.` : 'As printed. Turn on "Show it their way" to see it through their eyes.'}>
      <div className="el-print"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} /><p className="el-print-text">{PAGE_TEXT}</p></div>
    </Panel>;
    after = <Panel kind="after" title="Colours, shapes and words" sim={sim} note="New colours they can tell apart, arrows and dashes on the wires, the names written on the parts. The tutor never says &quot;the red wire&quot;.">
      <div className="el-live"><Circuit out={fixed.out} back={fixed.back} bulb={fixed.bulb} patterns labels /><p className="el-caption">{TUTOR_LINE}</p></div>
    </Panel>;
  } else if (learner === 'dyslexia') {
    before = <Panel kind="before" title="Dense lines, small gaps" note="An illustration, not a simulation: dyslexia is different for every reader. Many find that crowded lines blur together and the place on the page is easy to lose.">
      <div className="el-print"><p className="el-print-text el-dense" lang="en">{PAGE_TEXT} When the switch is open, no current flows and the bulb does not glow. A material that lets current pass is a conductor; one that does not is an insulator.</p></div>
    </Panel>;
    after = <Panel kind="after" title="Clear letters, room to breathe, words lit as spoken" note="Lexend, a font made for easier reading, with wider letter, word and line spacing. A ruler keeps the line, and each word lights up as the tutor says it.">
      <div className="el-live el-dys"><div className="el-ruler" aria-hidden="true" style={{ top: rulerTop }} /><p><CaptionWords text={TUTOR_LINE} demo forceOn onWord={(el) => { const box = el.closest('.el-live'); if (!box) return; const r = el.getBoundingClientRect(); setRulerTop(r.top - box.getBoundingClientRect().top - box.clientTop + r.height / 2); }} /></p></div>
    </Panel>;
  } else if (learner === 'lowVision') {
    before = <Panel kind="before" title="Thin lines, small print" note="An illustration: low vision takes many forms (blur, a narrow field, glare). Thin, pale lines and small labels are hard for most of them.">
      <div className="el-print el-blur"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} /><p className="el-print-text">{PAGE_TEXT}</p></div>
    </Panel>;
    after = <Panel kind="after" title="Big, bold and described" note="Text up to 150%, strong contrast, thick lines and names on the parts. The tutor also says what the picture shows; the app works with zoom and screen readers.">
      <div className="el-live el-strong"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} labels thick={1.8} big /><p className="el-caption el-said"><Icon name="sound" size={20} /> {DESCRIBED}</p></div>
    </Panel>;
  } else if (learner === 'hearing') {
    before = <Panel kind="before" title="A voice with nothing written down" note="An illustration: a video or a teacher talking, with no words on the screen. Everything said is missed.">
      <div className="el-print el-sound"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} /><p className="el-bubble"><Icon name="sound" size={22} /><span className="el-wave" aria-hidden="true">~ ~ ~ ~ ~</span><span className="sr-only">Someone is speaking. No words are shown.</span></p></div>
    </Panel>;
    after = <Panel kind="after" title="Every word on the screen" note="Captions for the tutor and for every character, with the word being spoken lit. Questions can be typed instead of spoken.">
      <div className="el-live"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} /><p className="el-caption"><CaptionWords text={TUTOR_LINE} demo forceOn /></p>
        <div className="el-ask" aria-hidden="true"><span>Why does the bulb glow?</span><b>Ask</b></div></div>
    </Panel>;
  } else {
    before = <Panel kind="before" title="Things that move by themselves" note="An illustration: looping motion, flying dots and pictures that slide can make some students dizzy, tired or unable to focus.">
      <div className={`el-print ${calm ? '' : 'el-moving'}`}><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} flowing={!calm} />{calm && <p className="el-note">Your device or your settings ask for calm, so this example stands still too.</p>}</div>
    </Panel>;
    after = <Panel kind="after" title="Still, until you move on" note="Calm mode: nothing moves on its own. Each step shows its final picture, and the tutor speaks a little slower.">
      <div className="el-live"><Circuit out={WIRE_OUT} back={WIRE_BACK} bulb={BULB} patterns /><p className="el-caption">Step 2 of 3. The arrows show the way the current goes.</p></div>
    </Panel>;
  }

  return (
    <section className="every-learner" aria-labelledby="every-learner-title">
      <SimFilters />
      <h2 id="every-learner-title">For every learner<span className="marker-dot" aria-hidden="true">.</span></h2>
      <p className="el-lede">One page, read by many different students. Pick a learner to see the page their way, and how Unfold changes it for them.</p>
      <div className="el-controls">
        <Choices label="Show the page for" value={learner} options={LEARNERS.map((l) => ({ v: l.v, l: l.l }))} onPick={setLearner} />
        {learner === 'colour' && <div className="el-sub">
          <Choices label="Kind of colour blindness" hint={CVD.find((c) => c.v === cvd)!.line} value={cvd} options={CVD.map((c) => ({ v: c.v, l: c.l }))} onPick={setCvd} />
          <button type="button" role="switch" aria-checked={seeAs} className="el-see" onClick={() => setSeeAs(!seeAs)}><span className="knob" aria-hidden="true" />Show it their way</button>
        </div>}
      </div>
      <div className="el-compare">
        {before}
        <div className="el-arrow" aria-hidden="true"><svg viewBox="0 0 60 30"><path d="M4 16 C 20 6, 36 24, 52 14 M44 8 L54 14 L45 21" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        {after}
      </div>
      <div className="el-apply">
        {applied
          ? <><span className="el-on"><Icon name="check" size={20} /> On for this device</span><button type="button" className="link" onClick={undo}>Turn it off</button></>
          : <button type="button" className="primary" onClick={apply}><Icon name="access" size={22} /> Use this on my device</button>}
        <span className="el-small">For {who.who}, or anyone who finds it easier. Every setting is in the accessibility button at the top of each page.</span>
      </div>
    </section>
  );
}
