// Who may make how much. Lessons are free to try (a few a day for a visitor, more for a signed-in reader). A lesson
// that already exists is free to open; only making a new one counts.
import { createHash } from 'node:crypto';
import type { Context } from 'hono';
import { store } from './store.js';
import type { User } from './auth.js';

export const clientIp = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
/** the day in India (the allowance resets at midnight IST) */
export const istDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const ipKey = (ip: string) => createHash('sha256').update(`${ip}|${process.env.QUOTA_SALT || 'living-textbook'}`).digest('hex').slice(0, 24);
export const FREE_LESSONS = Number(process.env.FREE_LESSONS_PER_DAY || 3);
export const MEMBER_LESSONS = Number(process.env.MEMBER_LESSONS_PER_DAY || 60);
/** local development and the evaluation harness are not counted */
export const exempt = (c: Context) => clientIp(c) === 'local' || (!!process.env.EVAL_KEY && c.req.header('x-eval-key') === process.env.EVAL_KEY);
export const lessonKey = (uid: string | null, ip: string) => (uid ? `lesson-u-${uid.replace(/[^A-Za-z0-9_-]/g, '')}-${istDay()}` : `lesson-a-${ipKey(ip)}-${istDay()}`);

/** Count one new lesson for this reader today. Null when it is allowed; otherwise the answer to send (HTTP 429). */
export async function takeLessonQuota(c: Context, user: User | null): Promise<{ error: string; code: string; limit: number } | null> {
  if (exempt(c)) return null;
  const limit = user ? MEMBER_LESSONS : FREE_LESSONS;
  const q = await store.bumpQuota(lessonKey(user?.uid ?? null, clientIp(c)), limit).catch(() => ({ allowed: true, used: 0 }));
  if (q.allowed) return null;
  return user
    ? { error: 'That is a lot of pages for one day. Try again tomorrow.', code: 'daily-limit', limit }
    : { error: `You used all ${limit} free pages for today. Sign in to make more. It is free.`, code: 'signin-required', limit };
}
