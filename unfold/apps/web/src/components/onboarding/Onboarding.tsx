// Three short questions, each skippable: who are you, which class, what helps you learn. They open once, on the first
// visit to the signed-in home; the shelves offer them with a small note; the account menu opens them again to change
// anything. Never on the homepage, never between a visitor and the scanner.
//
// The answers are saved when the reader finishes or closes (Escape, the cross, a click outside): closing early keeps
// what was chosen so far, and the questions are not asked again on their own. The learning presets switch on at once,
// so the reader sees the change while the dialog is still open.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LibDepartment, LibSubject } from '@living-book/scene';
import { Icon } from '../Icon';
import { useDialog } from '../a11y/useDialog';
import { PRESETS, PRESET_KEYS, togglePreset, useA11y } from '../../lib/a11y';
import { DEPARTMENTS } from '../../lib/books';
import { Link, navigate } from '../../lib/nav';
import { closeOnboarding, getProfile, saveProfile, useProfileStore, type OnboardingFrom, type Role } from '../../lib/profile';
import { subjectsForDepartment } from './rules';
import '../../onboarding.css';

const ROLES: { key: Role; title: string; line: string; icon: string }[] = [
  { key: 'student', title: 'An engineering student', line: 'I learn from my engineering textbooks', icon: 'user' },
  { key: 'teacher', title: 'Faculty / Instructor', line: 'I teach one or more engineering departments', icon: 'school' },
  { key: 'parent', title: 'Self-learner / Mentor', line: 'I explore engineering concepts and labs', icon: 'heart' },
];
const STEPS = ['Who are you', 'Your department', 'What helps'] as const;

/** Rendered once, high in the app; opens whenever something asks for it (openOnboarding). */
export function OnboardingHost() {
  const open = useProfileStore((s) => s.open);
  if (!open) return null;
  return <Onboarding from={open} />;
}

type Answers = { role?: Role; department?: LibDepartment; departments: LibDepartment[]; subjects: LibSubject[] };

function Onboarding({ from }: { from: OnboardingFrom }) {
  const start = getProfile();
  const [step, setStep] = useState(0);
  const [a, setA] = useState<Answers>(() => ({ role: start?.role, department: start?.department, departments: start?.departments ?? (start?.role === 'teacher' && start.department ? [start.department] : []), subjects: start?.subjects ?? [] }));
  const changing = from === 'menu' && !!start?.onboardedAt;
  const done = useRef(false);

  const finish = (then?: string) => {
    if (done.current) return;
    done.current = true;
    const teacher = a.role === 'teacher';
    const departments = teacher ? [...a.departments] : [];
    const department = teacher ? (a.department && departments.includes(a.department) ? a.department : departments[0]) : a.department;
    const offered = new Set(teacher ? departments.flatMap((d) => subjectsForDepartment(d).map((s) => s.key)) : subjectsForDepartment(department).map((s) => s.key));
    void saveProfile({
      ...(a.role ? { role: a.role } : {}),
      ...(department ? { department } : {}),
      ...(teacher && departments.length ? { departments } : {}),
      ...(a.subjects.length ? { subjects: a.subjects.filter((s) => offered.has(s)) } : {}),
      onboardedAt: start?.onboardedAt ?? new Date().toISOString(),
    });
    closeOnboarding();
    // on the shelves, the department just chosen comes onto them
    if (!then && from === 'shelves' && department && location.pathname === '/books') {
      navigate(`/books?dept=${encodeURIComponent(department)}`, true);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
    if (then) navigate(then);
  };
  const ref = useDialog<HTMLDivElement>(() => finish());

  // a new step: its question is the first thing read
  const head = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } head.current?.focus({ preventScroll: true }); ref.current?.querySelector('.ob-body')?.scrollTo(0, 0); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());
  const skip = () => {
    // skipping leaves this step's question unanswered
    if (step === 0) setA((x) => ({ ...x, role: start?.role }));
    if (step === 1) setA((x) => ({ ...x, department: start?.department, departments: start?.departments ?? [], subjects: start?.subjects ?? [] }));
    next();
  };

  const title = step === 0 ? 'Who are you?'
    : step === 1 ? (a.role === 'teacher' ? 'Which departments do you teach?' : 'Which engineering department are you in?')
    : (a.role === 'student' || !a.role ? 'What helps you learn?' : 'What helps you use the app?');

  return createPortal(
    <div className="ob-back" onClick={() => finish()}>
      <div ref={ref} className="ob-card" role="dialog" aria-modal="true" aria-labelledby="ob-title" aria-describedby="ob-why" onClick={(e) => e.stopPropagation()}>
        <div className="ob-top">
          <span className="ob-tag">{changing ? 'Your department and settings' : 'Three quick questions'}</span>
          <ol className="ob-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => <li key={s} className={i < step ? 'is-done' : i === step ? 'is-now' : ''} aria-current={i === step ? 'step' : undefined}><span className="ob-dot" aria-hidden="true">{i < step ? <Icon name="check" size={14} /> : i + 1}</span><span className="ob-step-name">{s}</span></li>)}
          </ol>
          <button type="button" className="round small ob-close" onClick={() => finish()} aria-label="Close. What you chose is kept."><Icon name="close" size={20} /></button>
        </div>

        <div className="ob-body">
          <h2 id="ob-title" ref={head} tabIndex={-1} data-autofocus>{title}</h2>
          <p id="ob-why" className="ob-why">
            {step === 0 ? 'So the app starts from what you need. You can skip any question.'
              : step === 1 ? (a.role === 'teacher' ? 'Pick the departments you teach. Your home opens on the first one.' : 'Your home and the shelves open on this department.')
              : <>Turn on what helps. None is fine. It works on this device. You can change it any time in <Link to="/settings/accessibility" className="link" onClick={(e) => { e.preventDefault(); finish('/settings/accessibility'); }}>all the settings</Link>.</>}
          </p>
          {step === 0 && <RoleStep role={a.role} onRole={(role) => setA((x) => ({ ...x, role }))} />}
          {step === 1 && <DeptStep a={a} setA={setA} />}
          {step === 2 && <HelpStep />}
        </div>

        <div className="ob-foot">
          {step > 0 ? <button type="button" className="link ob-back-btn" onClick={() => setStep(step - 1)}><Icon name="back" size={18} />Back</button> : <span />}
          <span className="ob-foot-right">
            {step < STEPS.length - 1 && <button type="button" className="link" onClick={skip}>Skip</button>}
            <button type="button" className="primary ob-next" onClick={next}>{step < STEPS.length - 1 ? <>Next<Icon name="next" size={20} /></> : <>Done<Icon name="check" size={20} /></>}</button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function RoleStep({ role, onRole }: { role?: Role; onRole: (r: Role) => void }) {
  return (
    <fieldset className="ob-roles">
      <legend className="ob-sr">I am</legend>
      {ROLES.map((r) => (
        <label key={r.key} className={`ob-role ${role === r.key ? 'is-on' : ''}`}>
          <input type="radio" name="ob-role" value={r.key} checked={role === r.key} onChange={() => onRole(r.key)} />
          <span className="ob-role-icon" aria-hidden="true"><Icon name={r.icon} size={28} /></span>
          <span className="ob-role-words"><b>{r.title}</b><span>{r.line}</span></span>
          <span className="ob-tick" aria-hidden="true"><Icon name="check" size={18} /></span>
        </label>
      ))}
    </fieldset>
  );
}

function DeptStep({ a, setA }: { a: Answers; setA: (f: (x: Answers) => Answers) => void }) {
  const teacher = a.role === 'teacher';
  const subjects = teacher
    ? [...new Map(a.departments.flatMap((d) => subjectsForDepartment(d)).map((s) => [s.key, s])).values()]
    : subjectsForDepartment(a.department);
  const toggleDept = (d: LibDepartment) => setA((x) => ({ ...x, departments: x.departments.includes(d) ? x.departments.filter((y) => y !== d) : [...x.departments, d] }));
  const toggleSubject = (s: LibSubject) => setA((x) => ({ ...x, subjects: x.subjects.includes(s) ? x.subjects.filter((y) => y !== s) : [...x.subjects, s] }));
  return (
    <>
      <fieldset className="ob-classes">
        <legend className="ob-sr">{teacher ? 'Departments you teach' : 'Department'}</legend>
        {DEPARTMENTS.map((d) => {
          const on = teacher ? a.departments.includes(d.id) : a.department === d.id;
          return (
            <label key={d.id} className={`ob-class ${on ? 'is-on' : ''}`} title={d.label}>
              {teacher
                ? <input type="checkbox" checked={on} onChange={() => toggleDept(d.id)} aria-label={d.label} />
                : <input type="radio" name="ob-dept" checked={on} onChange={() => setA((x) => ({ ...x, department: d.id }))} aria-label={d.label} />}
              <span aria-hidden="true">{d.short}</span>
            </label>
          );
        })}
      </fieldset>
      {subjects.length > 0 && (
        <fieldset className="ob-subjects">
          <legend>{teacher ? 'Subjects you teach' : 'Your focus subjects'} <span className="ob-optional">(you can skip this)</span></legend>
          <div className="ob-chips">
            {subjects.map((s) => {
              const on = a.subjects.includes(s.key);
              return (
                <label key={s.key} className={`ob-chip ${on ? 'is-on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggleSubject(s.key)} />
                  <span className="ob-chip-box" aria-hidden="true">{on ? <Icon name="check" size={14} /> : null}</span>{s.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}

function HelpStep() {
  const profile = useA11y((s) => s.profile);
  return (
    <ul className="ob-helps">
      {PRESET_KEYS.map((k) => {
        const p = PRESETS[k], on = p.isOn(profile);
        return (
          <li key={k}>
            <label className={`ob-help ${on ? 'is-on' : ''}`}>
              <input type="checkbox" role="switch" checked={on} onChange={() => togglePreset(k)} aria-describedby={`ob-help-${k}`} />
              <span className="ob-help-icon" aria-hidden="true"><Icon name={p.icon} size={24} /></span>
              <span className="ob-help-words"><b>{p.label}</b><span id={`ob-help-${k}`}>{p.line}</span></span>
              <span className="ob-switch" aria-hidden="true"><span className="ob-knob" /><span className="ob-switch-word">{on ? 'On' : 'Off'}</span></span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** The small offer on the shelves: never a wall, just a note that opens the questions. Hidden once they were answered
 *  or skipped. */
export function OnboardingNote() {
  const profile = useProfileStore((s) => s.profile);
  const synced = useProfileStore((s) => s.syncedFor !== null);
  if (!synced || profile?.onboardedAt) return null;
  return (
    <button type="button" className="ob-note" onClick={() => useProfileStore.setState({ open: 'shelves' })}>
      <span className="ob-note-pin" aria-hidden="true" />
      <b>Tell us your department</b>
      <span>Three quick questions, so the library opens on your department</span>
      <Icon name="next" size={18} />
    </button>
  );
}
