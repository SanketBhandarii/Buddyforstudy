// The learner's profile and the rules about it that need no browser, so they can be tested on their own.
import type { LibDepartment, LibSubject } from '@living-book/scene';

export type Role = 'student' | 'teacher' | 'parent';
/** Who the reader is and which engineering department they are in. Accessibility settings belong to the device (lib/a11y.ts). */
export type Profile = {
  role?: Role;
  department?: LibDepartment;
  departments?: LibDepartment[];
  classLevel?: number;
  classes?: number[];
  subjects?: LibSubject[];
  onboardedAt?: string;
  updatedAt: string;
};

export type SyncPlan = { use: Profile | null; push: 'none' | 'if-empty' | 'overwrite' };

export function planSync(device: Profile | null, account: Profile | null, unsentForThisReader: boolean): SyncPlan {
  if (!account) return device ? { use: device, push: 'if-empty' } : { use: null, push: 'none' };
  if (device && unsentForThisReader) return { use: device, push: 'overwrite' };
  return { use: account, push: 'none' };
}

const DEPTS: LibDepartment[] = ['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che'];
const DEPT_OK = (d: unknown): d is LibDepartment => typeof d === 'string' && DEPTS.includes(d as LibDepartment);
const CLASS_OK = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 12;
const ROLES: Role[] = ['student', 'teacher', 'parent'];

export function cleanProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: Profile = { updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date(0).toISOString() };
  if (ROLES.includes(r.role as Role)) out.role = r.role as Role;
  if (DEPT_OK(r.department)) out.department = r.department;
  if (Array.isArray(r.departments)) { const d = [...new Set(r.departments.filter(DEPT_OK))]; if (d.length) out.departments = d; }
  if (CLASS_OK(r.classLevel)) out.classLevel = r.classLevel;
  if (Array.isArray(r.classes)) { const c = [...new Set(r.classes.filter(CLASS_OK))].sort((a, b) => a - b); if (c.length) out.classes = c; }
  if (Array.isArray(r.subjects)) { const s = r.subjects.filter((x): x is LibSubject => typeof x === 'string'); if (s.length) out.subjects = s; }
  if (typeof r.onboardedAt === 'string') out.onboardedAt = r.onboardedAt;
  return out;
}

const DEPT_SUBJECTS: Record<LibDepartment, { key: LibSubject; label: string }[]> = {
  cse: [
    { key: 'computer-networks', label: 'Computer Networks' },
    { key: 'operating-systems', label: 'Operating Systems' },
    { key: 'dbms', label: 'DBMS' },
    { key: 'data-structures', label: 'Data Structures' },
    { key: 'computer-architecture', label: 'Computer Architecture' },
    { key: 'artificial-intelligence', label: 'Artificial Intelligence' },
  ],
  it: [
    { key: 'computer-networks', label: 'Computer Networks' },
    { key: 'dbms', label: 'DBMS' },
    { key: 'data-structures', label: 'Data Structures' },
    { key: 'software-engineering', label: 'Software Engineering' },
    { key: 'information-security', label: 'Information Security' },
    { key: 'operating-systems', label: 'Operating Systems' },
  ],
  me: [
    { key: 'mechanics', label: 'Statics & Dynamics' },
    { key: 'thermodynamics', label: 'Thermodynamics' },
    { key: 'fluid-mechanics', label: 'Fluid Mechanics' },
    { key: 'strength-of-materials', label: 'Strength of Materials' },
    { key: 'heat-transfer', label: 'Heat Transfer' },
  ],
  ee: [
    { key: 'circuits', label: 'Circuit Analysis' },
    { key: 'electromagnetics', label: 'Electromagnetics' },
    { key: 'power-systems', label: 'Power Systems' },
    { key: 'control-systems', label: 'Control Systems' },
    { key: 'signals-systems', label: 'Signals & Systems' },
  ],
  ece: [
    { key: 'electronics', label: 'Analog & Digital Electronics' },
    { key: 'signals-systems', label: 'Signals & Systems' },
    { key: 'electromagnetics', label: 'Electromagnetics' },
    { key: 'circuits', label: 'Circuit Theory' },
    { key: 'control-systems', label: 'Control Systems' },
  ],
  ce: [
    { key: 'structural-analysis', label: 'Structural Analysis' },
    { key: 'mechanics', label: 'Engineering Mechanics' },
    { key: 'fluid-mechanics', label: 'Hydraulics & Fluids' },
    { key: 'geotechnical', label: 'Geotechnical Engineering' },
    { key: 'infrastructure', label: 'Infrastructure Systems' },
  ],
  che: [
    { key: 'process-control', label: 'Process Control' },
    { key: 'transport-phenomena', label: 'Transport Phenomena' },
    { key: 'thermodynamics', label: 'Chemical Thermodynamics' },
    { key: 'reaction-engineering', label: 'Reaction Engineering' },
    { key: 'chemistry', label: 'Engineering Chemistry' },
  ],
};

/** Core engineering subjects for a department, or fallback for legacy class levels. */
export function subjectsForDepartment(dept: LibDepartment | undefined): { key: LibSubject; label: string }[] {
  return dept ? DEPT_SUBJECTS[dept] ?? [] : [];
}

/** Legacy helper preserved for tests. */
export function subjectsFor(cls: number | undefined): { key: LibSubject; label: string }[] {
  if (!cls) return [];
  if (cls <= 2) return [{ key: 'maths', label: 'Maths' }, { key: 'english', label: 'English' }, { key: 'hindi', label: 'Hindi' }];
  if (cls <= 5) return [{ key: 'maths', label: 'Maths' }, { key: 'evs', label: 'EVS' }, { key: 'english', label: 'English' }, { key: 'hindi', label: 'Hindi' }];
  if (cls <= 10) return [{ key: 'maths', label: 'Maths' }, { key: 'science', label: 'Science' }, { key: 'social-science', label: 'Social science' }, { key: 'english', label: 'English' }, { key: 'hindi', label: 'Hindi' }];
  return [{ key: 'physics', label: 'Physics' }, { key: 'chemistry', label: 'Chemistry' }, { key: 'biology', label: 'Biology' }, { key: 'maths', label: 'Maths' }, { key: 'english', label: 'English' }, { key: 'hindi', label: 'Hindi' }];
}

export function listClasses(cs: number[]): string {
  if (cs.length <= 1) return cs.join('');
  return `${cs.slice(0, -1).join(', ')} and ${cs[cs.length - 1]}`;
}
