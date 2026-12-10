// The learner's profile: who they are (student, teacher, parent), their class and their subjects.
//   - Kept on this device for everyone (localStorage), so the shelves and the homepage can start from it signed out.
//   - For a signed-in reader it is also kept on the server (GET/PUT /api/me/profile), so another device starts from
//     it. The rule for the two copies is planSync() in components/onboarding/rules.ts.
//   - The reader's class is also written to the shelves' own remembered class (lib/books.ts), so /books opens on it.
// Accessibility settings are not part of it: they stay in lib/a11y.ts, on the device.
import { useEffect } from 'react';
import { create } from 'zustand';
import { authHeaders } from './api';
import { rememberClass, rememberDepartment } from './books';
import { currentReader, useAuthReady, useReader } from './firebase';
import { cleanProfile, planSync, type Profile, type Role } from '../components/onboarding/rules';

export type { Profile, Role } from '../components/onboarding/rules';

const KEY = 'lt.profile';
const UNSENT = 'lt.profile.unsent'; // the uid of a reader whose last change did not reach the server

function read(): Profile | null {
  try { return cleanProfile(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return null; }
}
function write(p: Profile | null) {
  try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch { /* private mode: it lasts for this visit */ }
}
const unsentFor = () => { try { return localStorage.getItem(UNSENT); } catch { return null; } };
const setUnsent = (uid: string | null) => { try { if (uid) localStorage.setItem(UNSENT, uid); else localStorage.removeItem(UNSENT); } catch { /* ignore */ } };

/** Who opened the questions: the first visit to the signed-in home, the note on the shelves, or the account menu. */
export type OnboardingFrom = 'first' | 'shelves' | 'menu';

type State = {
  profile: Profile | null;
  /** whose account copy has been looked at: the reader's uid, '' when it is known that nobody is signed in, null
   *  while that is not known yet. Onboarding opens on its own only once this names the reader. */
  syncedFor: string | null;
  open: OnboardingFrom | null;
};
export const useProfileStore = create<State>(() => ({ profile: typeof localStorage !== 'undefined' ? read() : null, syncedFor: null, open: null }));

export const useProfile = () => useProfileStore((s) => s.profile);
export const getProfile = () => useProfileStore.getState().profile;
export const openOnboarding = (from: OnboardingFrom) => useProfileStore.setState({ open: from });
export const closeOnboarding = () => useProfileStore.setState({ open: null });

/** The role the homepage should speak to when the visitor never used its switch (read without React). */
export function storedRole(): Role | undefined { return read()?.role; }
/** The reader's department / class, for the shelves when the URL has none. */
export function profileClass(): number | null { return read()?.classLevel ?? null; }
export function profileDepartment(): string | null { return read()?.department ?? null; }

/** Use this profile on this device (and point the shelves at its department/class when changed). */
function adopt(p: Profile | null) {
  const before = getProfile();
  write(p);
  if (p?.department && p.department !== before?.department) rememberDepartment(p.department);
  if (p?.classLevel && p.classLevel !== before?.classLevel) rememberClass(p.classLevel);
  useProfileStore.setState({ profile: p });
}

async function send(p: Profile, ifEmpty: boolean): Promise<Profile | null> {
  const r = await fetch(`/api/me/profile${ifEmpty ? '?if=empty' : ''}`, {
    method: 'PUT', headers: await authHeaders({ 'content-type': 'application/json' }), body: JSON.stringify(p),
  });
  if (!r.ok) throw new Error(`profile ${r.status}`);
  return cleanProfile((await r.json()).profile);
}

/** Save the reader's answers: on this device at once, and to the account when someone is signed in. */
export async function saveProfile(patch: Omit<Profile, 'updatedAt'>): Promise<void> {
  const p: Profile = { ...patch, updatedAt: new Date().toISOString() };
  adopt(p);
  const reader = currentReader();
  if (!reader) return;
  try {
    const stored = await send(p, false);
    setUnsent(null);
    if (stored) adopt(stored);
  } catch { setUnsent(reader.uid); /* sent again on the next visit (planSync) */ }
}

/** Keep the device and the account in step. Called once, high in the app. */
export function useProfileSync() {
  const reader = useReader();
  const ready = useAuthReady();
  const uid = reader?.uid ?? null;
  useEffect(() => {
    if (!uid) { useProfileStore.setState({ syncedFor: ready ? '' : null }); return; }
    let off = false;
    useProfileStore.setState({ syncedFor: null });
    (async () => {
      try {
        const r = await fetch('/api/me/profile', { headers: await authHeaders() });
        if (!r.ok) throw new Error(`profile ${r.status}`);
        const account = cleanProfile((await r.json()).profile);
        if (off) return;
        const plan = planSync(getProfile(), account, unsentFor() === uid);
        if (plan.push === 'none') { adopt(plan.use); return; }
        const stored = await send(plan.use!, plan.push === 'if-empty');
        if (off) return;
        setUnsent(null);
        adopt(stored);
      } catch { /* offline or signed out meanwhile: the device's copy stands */ }
      finally { if (!off) useProfileStore.setState({ syncedFor: uid }); }
    })();
    return () => { off = true; };
  }, [uid, ready]);
}
