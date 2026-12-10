// The accessibility settings, one component for the panel that opens in place and for /settings/accessibility.
// Presets first (one tap for a kind of reader), then each setting on its own, a live preview, and a reset.
// Every change applies at once to the whole app and to every lesson on this device (lib/a11y.ts).
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { type ColourVision } from '@living-book/scene';
import { useA11y, PRESETS, PRESET_KEYS, togglePreset, announce, type ReaderA11y } from '../../lib/a11y';
import { Icon } from '../Icon';

export const CVD_CHOICES: { value: ColourVision; label: string; hint: string }[] = [
  { value: 'default', label: 'As drawn', hint: 'The colours the lesson was made with' },
  { value: 'protanopia', label: 'Protanopia', hint: 'Red looks dark; red and green are hard to tell apart' },
  { value: 'deuteranopia', label: 'Deuteranopia', hint: 'Red and green are hard to tell apart (the most common)' },
  { value: 'tritanopia', label: 'Tritanopia', hint: 'Blue and yellow, and blue and green, are hard to tell apart' },
  { value: 'achromatopsia', label: 'No colour', hint: 'Achromatopsia: only light and dark' },
];
const SIZES = [{ v: 1, l: '100%' }, { v: 1.15, l: '115%' }, { v: 1.3, l: '130%' }, { v: 1.5, l: '150%' }];
const FONTS: { v: ReaderA11y['font']; l: string }[] = [{ v: 'default', l: 'Handwritten' }, { v: 'dyslexia', l: 'Lexend (dyslexia friendly)' }, { v: 'legible', l: 'Atkinson (very clear)' }];

/** A row of choices of which exactly one is on: arrow keys move between them, as a radio group does. */
export function Choices<T extends string | number>({ label, hint, value, options, onPick }: { label: string; hint?: string; value: T; options: { v: T; l: string; title?: string }[]; onPick: (v: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = options[(i + d + options.length) % options.length]!;
    onPick(next.v);
    window.setTimeout(() => box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(), 0);
  };
  const id = `a11y-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="a11y-group" role="group" aria-labelledby={`${id}-l`}>
      <span className="legend" id={`${id}-l`}><b>{label}</b></span>
      {hint && <span className="hint">{hint}</span>}
      <div className="a11y-choices" role="radiogroup" aria-labelledby={`${id}-l`} ref={box}>
        {options.map((o, i) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={o.v === value} tabIndex={o.v === value ? 0 : -1} className="a11y-choice" title={o.title} onClick={() => onPick(o.v)} onKeyDown={(e) => onKey(e, i)}>{o.l}</button>
        ))}
      </div>
    </div>
  );
}

function Switch({ on, label, hint, onFlip }: { on: boolean; label: string; hint?: string; onFlip: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="a11y-switch" onClick={() => onFlip(!on)}>
      <span className="label"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <span className="state" aria-hidden="true">{on ? 'On' : 'Off'}</span>
      <span className="knob" aria-hidden="true" />
    </button>
  );
}

function Section({ title, level, children }: { title: string; level: 2 | 3; children: ReactNode }) {
  const H = level === 2 ? 'h2' : 'h3';
  return <section className="a11y-group a11y-section" aria-label={title}><H>{title}</H>{children}</section>;
}

export function A11ySettings({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const p = useA11y((s) => s.profile);
  const set = useA11y((s) => s.set);
  const reset = useA11y((s) => s.reset);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const pick = <K extends keyof ReaderA11y>(k: K) => (v: ReaderA11y[K]) => set({ [k]: v } as Partial<ReaderA11y>);
  return (
    <div className="a11y-settings">
      <section aria-labelledby="a11y-presets-h">
        <H id="a11y-presets-h">Start from what helps you</H>
        <div className="a11y-presets">
          {PRESET_KEYS.map((k) => { const pr = PRESETS[k]; const on = pr.isOn(p); return (
            <button key={k} type="button" className="a11y-preset" aria-pressed={on} onClick={() => { togglePreset(k); announce(`${pr.label} ${on ? 'off' : 'on'}`); }}>
              <Icon name={pr.icon} size={26} /><b>{pr.label}</b><span>{pr.line}</span>
            </button>
          ); })}
        </div>
      </section>

      <Section title="Colours" level={headingLevel}>
        <Choices label="Colour vision" hint="Lessons and the app change their colours so the parts stay easy to tell apart." value={p.colourVision} options={CVD_CHOICES.map((c) => ({ v: c.value, l: c.label, title: c.hint }))} onPick={pick('colourVision')} />
        <div className="a11y-switches">
          <Switch on={p.patterns} label="Patterns and labels" hint="Stripes, dots, line styles and names, so colour is never the only clue" onFlip={pick('patterns')} />
          <Switch on={p.contrast === 'high'} label="High contrast" hint="Black on white, thicker lines" onFlip={(v) => set({ contrast: v ? 'high' : 'default' })} />
        </div>
      </Section>

      <Section title="Reading" level={headingLevel}>
        <Choices label="Text size" value={p.textScale} options={SIZES.map((s) => ({ v: s.v, l: s.l }))} onPick={pick('textScale')} />
        <Choices label="Font" value={p.font} options={FONTS.map((f) => ({ v: f.v, l: f.l }))} onPick={pick('font')} />
        <div className="a11y-switches">
          <Switch on={p.spacing === 'wide'} label="More space" hint="Between letters, words and lines" onFlip={(v) => set({ spacing: v ? 'wide' : 'default' })} />
          <Switch on={p.readingRuler} label="Reading ruler" hint="A clear band follows your finger, mouse or the words being spoken" onFlip={pick('readingRuler')} />
        </div>
      </Section>

      <Section title="Hearing" level={headingLevel}>
        <div className="a11y-switches">
          <Switch on={p.captions} label="Captions" hint="Everything the tutor and the characters say, in writing" onFlip={pick('captions')} />
          <Switch on={p.wordHighlight} label="Light up each word" hint="The word being spoken is marked as you listen" onFlip={pick('wordHighlight')} />
          <Switch on={p.typeToAsk} label="Type your questions" hint="A box to write to the tutor; the microphone stays off until you ask for it" onFlip={pick('typeToAsk')} />
        </div>
      </Section>

      <Section title="Motion and the tutor" level={headingLevel}>
        <Choices label="Tutor mode" hint="Calm Lesson Tutor explains step by step without background mic interruption." value={p.tutorVoice} options={[{ v: 'natural', l: 'Lesson Tutor (Calm)' }, { v: 'live', l: 'Gemini Live AI' }]} onPick={pick('tutorVoice')} />
        <Choices label="Voice accent & tone" value={p.indianVoice} options={[{ v: 'indian_calm', l: 'Calm Indian (Neerja)' }, { v: 'warm_male', l: 'Warm Male (Umbriel)' }, { v: 'warm_female', l: 'Soft Female (Sulafat)' }, { v: 'indian_male', l: 'Indian Male (Prabhat)' }]} onPick={pick('indianVoice')} />
        <div className="a11y-switches">
          <Switch on={p.motion === 'reduced'} label="Calm pictures" hint="Nothing moves on its own; each step shows its final picture" onFlip={(v) => set({ motion: v ? 'reduced' : 'default' })} />
          <Switch on={p.describeVisuals} label="Describe the pictures" hint="The tutor says in words what is drawn and what moves" onFlip={pick('describeVisuals')} />
          <Switch on={p.tutorPace === 'slow'} label="Slower tutor" hint="Shorter sentences, a pause between ideas" onFlip={(v) => set({ tutorPace: v ? 'slow' : 'default' })} />
          <Switch on={p.simpleLanguage} label="Simple words" hint="Everyday words, one idea at a time" onFlip={pick('simpleLanguage')} />
        </div>
      </Section>

      <div className="a11y-actions">
        <button type="button" className="secondary" onClick={() => { reset(); announce('Settings are back to how they started'); }}><Icon name="replay" size={18} /> Start again</button>
        <span className="muted" style={{ fontSize: 15 }}>Saved on this device only. Your device's own settings for motion and contrast are followed until you change them here.</span>
      </div>
    </div>
  );
}
