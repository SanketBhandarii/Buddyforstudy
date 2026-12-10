// Trust and safety on the device: the microphone choice, "report a mistake", and "Your data" (see
// apps/server/src/reports.ts and account.ts).
import { authHeaders, ApiError } from './api';
import { getA11y, useA11y } from './a11y';

// ---------- the microphone: asked once per device, before the browser's own permission question ----------
const MIC_KEY = 'lb.mic';
export type MicChoice = 'voice' | 'type';
/** 'type' when the reader types (the accessibility setting), 'voice' when they chose their voice, null when not asked yet. */
export function micChoice(): MicChoice | null {
  if (getA11y().typeToAsk) return 'type';
  try { return localStorage.getItem(MIC_KEY) === 'voice' ? 'voice' : null; } catch { return null; }
}
/** "I will type" turns on the accessibility setting "Type your questions" (a box to type in; the microphone stays off). */
export function setMicChoice(c: MicChoice) {
  try { localStorage.setItem(MIC_KEY, c); } catch { /* private mode: asked again next visit */ }
  if (c === 'type') useA11y.getState().set({ typeToAsk: true });
}

// ---------- report a mistake ----------
export type ReportKind = 'wrong-fact' | 'wrong-place' | 'voice' | 'not-for-children' | 'other';
export const REPORT_CHOICES: { kind: ReportKind; label: string; hint?: string }[] = [
  { kind: 'wrong-fact', label: 'A fact or a number is wrong' },
  { kind: 'wrong-place', label: 'A drawing is in the wrong place' },
  { kind: 'voice', label: 'The voice said something wrong' },
  { kind: 'not-for-children', label: 'It is not suitable for children' },
  { kind: 'other', label: 'Something else' },
];
export async function sendReport(target: 'lesson' | 'story', id: string, r: { kind: ReportKind; note?: string; step?: number; totalSteps?: number }) {
  const base = target === 'lesson' ? 'experiences' : 'stories';
  const res = await fetch(`/api/${base}/${encodeURIComponent(id)}/report`, { method: 'POST', headers: await authHeaders({ 'content-type': 'application/json' }), body: JSON.stringify(r) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((j as any).error || 'The report did not send. Try again in a moment.', (j as any).code || String(res.status));
}

// ---------- Your data ----------
export type DataSummary = { signedIn: boolean; lessons: number; stories: number; videos: number; progress: number; profile: boolean; account: boolean; events: number | null; apiKeys: number; pendingEvents: boolean };
export type DeleteSummary = { lessons: number; progress: number; videos: number; stillMaking: number; stories: number; storiesKept: number; profile: boolean; counts: number; reports: number; events: 'deleted' | 'pending' | 'off' | 'failed'; signIn: 'removed' | 'kept' | 'not-signed-in' };
async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: await authHeaders() });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((j as any).error || `The server did not answer (${res.status}).`, (j as any).code || String(res.status));
  return j as T;
}
export const getMyData = () => call<DataSummary>('/api/me/data');
export const deleteMyAccount = () => call<DeleteSummary>('/api/me?confirm=1', { method: 'DELETE' });
export const deleteDeviceData = () => call<DeleteSummary>('/api/me/device?confirm=1', { method: 'DELETE' });
/** Everything this app keeps in this browser: the device number, settings, recent searches, the microphone choice. */
export function clearDevice() {
  try { localStorage.clear(); } catch { /* nothing to clear */ }
  try { sessionStorage.clear(); } catch { /* nothing to clear */ }
}
