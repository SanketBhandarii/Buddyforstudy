// A signed-in reader's profile: who they are (student, teacher, parent), their class (a teacher: the classes they
// teach) and their subjects. The web app keeps the same profile on the device for everyone; for a signed-in reader it
// is also kept here, on the reader's user document, so another device starts from it.
//
//   GET /api/me/profile               { profile: ProfileDoc | null }
//   PUT /api/me/profile               body: the profile; answer { profile, kept }
//   PUT /api/me/profile?if=empty      the same, but only when the account has none yet (a device's profile moving
//                                     to the account at sign-in); `kept: true` means the account's own was kept
//
// Accessibility settings are not part of it: they stay on the device (apps/web/src/lib/a11y.ts).
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { User } from './auth.js';
import type { ProfileDoc, Store } from './store.js';

const DEPARTMENTS = ['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che'] as const;
const SUBJECTS = [
  'computer-networks', 'operating-systems', 'dbms', 'data-structures', 'computer-architecture', 'artificial-intelligence',
  'software-engineering', 'information-security', 'computer-science',
  'mechanics', 'thermodynamics', 'fluid-mechanics', 'strength-of-materials', 'heat-transfer',
  'circuits', 'electromagnetics', 'signals-systems', 'electronics', 'control-systems', 'power-systems',
  'structural-analysis', 'geotechnical', 'infrastructure',
  'process-control', 'transport-phenomena', 'reaction-engineering',
  'maths', 'science', 'physics', 'chemistry', 'biology', 'evs', 'social-science', 'history', 'geography', 'civics', 'economics', 'english', 'hindi',
] as const;
const CLASS = z.number().int().min(1).max(12);
const WHEN = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)), 'not a date');

// strict: anything else (accessibility settings, a name) is refused rather than quietly stored
const ProfileBody = z.strictObject({
  role: z.enum(['student', 'teacher', 'parent']).optional(),
  department: z.enum(DEPARTMENTS).optional(),
  departments: z.array(z.enum(DEPARTMENTS)).max(DEPARTMENTS.length).optional(),
  classLevel: CLASS.optional(),
  classes: z.array(CLASS).max(12).optional(),
  subjects: z.array(z.enum(SUBJECTS)).max(SUBJECTS.length).optional(),
  onboardedAt: WHEN.optional(),
  updatedAt: WHEN.optional(),
});

export type ParsedProfile = { ok: true; profile: ProfileDoc } | { ok: false; error: string };

/** Checks a profile sent by the app and puts it in its one stored form: lists without repeats and in order, the class
 *  among a teacher's classes, the time it was saved stamped by the server (a device clock may be wrong). */
export function parseProfile(body: unknown, now = new Date()): ParsedProfile {
  const r = ProfileBody.safeParse(body);
  if (!r.success) {
    const first = r.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.') || 'profile'}: ${first.message}` : 'That is not a profile.' };
  }
  const p = r.data;
  const out: ProfileDoc = { updatedAt: now.toISOString() };
  if (p.role) out.role = p.role;
  const depts = p.departments?.length ? [...new Set(p.departments)] : undefined;
  if (p.department) out.department = p.department;
  else if (depts) out.department = depts[0];
  if (depts && p.role === 'teacher') {
    out.departments = out.department && !depts.includes(out.department as any) ? [...depts, out.department as any] : depts;
  }
  const classes = p.classes?.length ? [...new Set(p.classes)].sort((a, b) => a - b) : undefined;
  if (p.classLevel) out.classLevel = p.classLevel;
  else if (classes) out.classLevel = classes[0];
  if (classes && p.role === 'teacher') {
    out.classes = out.classLevel && !classes.includes(out.classLevel) ? [...classes, out.classLevel].sort((a, b) => a - b) : classes;
  }
  if (p.subjects?.length) out.subjects = [...new Set(p.subjects)].sort();
  if (p.onboardedAt) out.onboardedAt = new Date(p.onboardedAt).toISOString();
  return { ok: true, profile: out };
}

const MAX_BODY = 4096;

export type ProfileDeps = { store: Pick<Store, 'getProfile' | 'putProfile'>; user: (c: Context) => Promise<User | null> };

export function profileRoutes({ store, user }: ProfileDeps) {
  const app = new Hono();
  app.get('/api/me/profile', async (c) => {
    const u = await user(c); if (!u) return c.json({ error: 'Sign in first.' }, 401);
    return c.json({ profile: await store.getProfile(u.uid) });
  });
  app.put('/api/me/profile', async (c) => {
    const u = await user(c); if (!u) return c.json({ error: 'Sign in first.' }, 401);
    if (Number(c.req.header('content-length') || 0) > MAX_BODY) return c.json({ error: 'That profile is too large.' }, 413);
    const text = await c.req.text();
    if (text.length > MAX_BODY) return c.json({ error: 'That profile is too large.' }, 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return c.json({ error: 'Send the profile as JSON.' }, 400); }
    const parsed = parseProfile(body);
    if (!parsed.ok) return c.json({ error: parsed.error, code: 'bad-profile' }, 400);
    const ifEmpty = c.req.query('if') === 'empty';
    const stored = await store.putProfile(u.uid, parsed.profile, { ifEmpty });
    return c.json({ profile: stored, kept: ifEmpty && stored !== parsed.profile });
  });
  return app;
}

export function mountProfile(app: Hono, deps: ProfileDeps) {
  app.route('/', profileRoutes(deps));
}
