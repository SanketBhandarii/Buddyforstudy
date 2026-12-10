// A shared, append-only record of what the AI calls cost. During the v2 build several processes spend at the same
// time against one ceiling, so every call is written to one file (SPEND_LEDGER) and anyone can ask for the total.
// Without SPEND_LEDGER nothing is written (production keeps its own cost line on each lesson).
import fs from 'node:fs';
import path from 'node:path';

export type SpendEntry = { ts: string; who: string; purpose: string; model: string; inTokens: number; outTokens: number; usd: number; n?: number };

const ledger = () => process.env.SPEND_LEDGER || '';

/** `who` is the process that spent (SPEND_WHO, for example "ingest" or "search"); `purpose` is the label of the call. */
export function recordSpend(e: Omit<SpendEntry, 'ts' | 'who'>): void {
  const f = ledger();
  if (!f || !(e.usd > 0)) return;
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, JSON.stringify({ ts: new Date().toISOString(), who: process.env.SPEND_WHO || 'unknown', ...e, usd: Math.round(e.usd * 1e6) / 1e6 }) + '\n');
  } catch { /* the ledger must never break a call */ }
}

export function readSpend(): SpendEntry[] {
  const f = ledger();
  if (!f || !fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as SpendEntry]; } catch { return []; } });
}

/** Total spend so far in USD, for everyone or for one `who`. */
export function spentUsd(who?: string): number {
  return readSpend().filter((e) => !who || e.who === who).reduce((s, e) => s + (e.usd || 0), 0);
}

/** Stop before a batch that would pass a cap (USD). `who` limits the check to one spender. */
export function assertBudget(cap: number, who?: string): void {
  const spent = spentUsd(who);
  if (spent >= cap) throw new Error(`AI budget reached: ${who ?? 'everyone'} spent $${spent.toFixed(2)} of $${cap.toFixed(2)}`);
}
