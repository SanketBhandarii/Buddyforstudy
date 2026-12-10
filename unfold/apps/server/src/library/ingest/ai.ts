// How the ingestion calls the models: a few calls at a time, patient with a busy service, and never confused about
// why a call failed.
//
//   busy (429, 503, a dropped connection)  wait and try again, longer each time
//   sign-in expired (401)                  pause the whole run, check once a minute, go on when it works again;
//                                          nothing is marked as failed
//   the budget is used up                  stop the run
//   anything else                          the caller's chapter fails and is tried again in a later run
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assertBudget, spentUsd } from '../../spend.js';
import { log } from './status.js';

const execFileP = promisify(execFile);

export let WHO = 'ingest';
export let BUDGET_CAP_USD = Number(process.env.INGEST_CAP_USD || 170);
/** The plan asks every spender to stop and report at 80% of the cap. The run writes a loud line when it passes it. */
export let BUDGET_WARN_USD = BUDGET_CAP_USD * 0.8;
/** Another run (open books: SPEND_WHO=open, USD 20) spends from its own line of the ledger with its own cap. */
export function useBudget(who: string, capUsd: number) {
  WHO = who; BUDGET_CAP_USD = capUsd; BUDGET_WARN_USD = capUsd * 0.8; budgetCheckedAt = 0; warned = false;
}

export class BudgetError extends Error { constructor(msg: string) { super(msg); this.name = 'BudgetError'; } }
export class StopError extends Error { constructor(msg: string) { super(msg); this.name = 'StopError'; } }

let budgetCheckedAt = 0;
let warned = false;
/** Reads the shared ledger at most every 20 s (it is one file that every agent appends to). */
export function checkBudget(force = false): void {
  if (!process.env.SPEND_LEDGER) throw new StopError('SPEND_LEDGER is not set: the ingestion does not run without the spend ledger');
  if (!force && Date.now() - budgetCheckedAt < 20_000) return;
  budgetCheckedAt = Date.now();
  try { assertBudget(BUDGET_CAP_USD, WHO); }
  catch (e: any) { throw new BudgetError(String(e?.message || e)); }
  if (!warned) {
    const spent = spentUsd(WHO);
    if (spent >= BUDGET_WARN_USD) { warned = true; log(`WARNING: ${WHO} has spent $${spent.toFixed(2)}, more than 80% of its $${BUDGET_CAP_USD} cap. The run goes on until the cap.`); }
  }
}

const isAuth = (msg: string) => /\b401\b|UNAUTHENTICATED|invalid authentication credentials|ACCESS_TOKEN_EXPIRED|invalid_grant|Reauthentication|reauth|refreshing your current auth tokens|gcloud auth login|Could not refresh access token|No access, refresh token/i.test(msg);
const isBusy = (msg: string) => /\b429\b|RESOURCE_EXHAUSTED|\b50[0234]\b|UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED|overloaded|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|fetch failed|network|timeout|timed out|aborted|terminated|premature close/i.test(msg);
/** The model answered, but not with what was asked (cut off, no JSON): worth another try, not a pause. */
const isBadAnswer = (msg: string) => /no JSON object|Unexpected token|Unexpected end of JSON|JSON at position|Unterminated string|bad answer/i.test(msg);

let pause: Promise<void> | null = null;
/** One shared pause: every call that meets an expired sign-in waits on the same check. */
function waitForSignIn(first: string): Promise<void> {
  pause ??= (async () => {
    log(`PAUSED: the Google sign-in has expired (${first.slice(0, 120)}). Run "gcloud auth login" in a terminal; the run goes on by itself within a few minutes after that.`);
    onPause?.(true);
    for (let i = 0; ; i++) {
      await sleep(60_000);
      try {
        await execFileP('gcloud', ['auth', 'print-access-token'], { timeout: 60_000 });
        // the shared client in gemini.ts picks the new token up within four minutes; calls that still see the old
        // one simply come back here
        log('sign-in works again: going on');
        break;
      } catch { if (i % 10 === 9) log('still paused: waiting for "gcloud auth login"'); }
    }
    onPause?.(false);
    pause = null;
  })();
  return pause;
}
let onPause: ((paused: boolean) => void) | null = null;
export function setPauseListener(fn: (paused: boolean) => void) { onPause = fn; }

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type CallOptions = { tries?: number; label?: string };

/** Runs one model call with the rules at the top of this file. */
export async function aiCall<T>(fn: () => Promise<T>, opts: CallOptions = {}): Promise<T> {
  const tries = opts.tries ?? 5;
  let authWaits = 0;
  for (let attempt = 1; ; attempt++) {
    checkBudget();
    if (pause) await pause;
    try { return await fn(); }
    catch (e: any) {
      const msg = String(e?.message || e);
      if (e instanceof BudgetError || e instanceof StopError) throw e;
      if (isAuth(msg)) {
        // a call can still carry the old token for a few minutes after the sign-in is back
        if (authWaits++ > 0) await sleep(45_000);
        // the sign-in check passes but calls are still refused: a person must look (a wrong key, a lost permission)
        if (authWaits > 10) throw new StopError(`calls are refused although the sign-in works: ${msg.slice(0, 160)}`);
        await waitForSignIn(msg);
        attempt--; // an expired sign-in never uses up a try
        continue;
      }
      if (attempt >= tries || !(isBusy(msg) || isBadAnswer(msg))) throw e;
      const wait = Math.min(90_000, 1500 * 2 ** attempt) * (0.7 + Math.random() * 0.6);
      log(`  ${opts.label ?? 'call'}: ${msg.slice(0, 110)}; try ${attempt + 1} of ${tries} in ${(wait / 1000).toFixed(0)} s`);
      await sleep(wait);
    }
  }
}

/** At most `max` things at a time. */
export class Limiter {
  private active = 0;
  private queue: (() => void)[] = [];
  constructor(private max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try { return await fn(); }
    finally { this.active--; this.queue.shift()?.(); }
  }
}

/** Runs fn over items, a few at a time, keeping order. One failure does not stop the others: it is returned. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<({ ok: true; value: R } | { ok: false; error: any })[]> {
  const out = new Array<{ ok: true; value: R } | { ok: false; error: any }>(items.length);
  let next = 0;
  let fatal: any = null;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length || fatal) return;
      try { out[i] = { ok: true, value: await fn(items[i]!, i) }; }
      catch (e) { if (e instanceof BudgetError || e instanceof StopError) { fatal = e; return; } out[i] = { ok: false, error: e }; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  if (fatal) throw fatal;
  return out;
}
