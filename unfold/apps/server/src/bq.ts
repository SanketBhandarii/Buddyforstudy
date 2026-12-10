// Every learning event also goes to BigQuery (dataset living_textbook, table events), where the insights are
// computed. Rows are batched for a second or two; if BigQuery is unreachable the app carries on without it.
import { BigQuery } from '@google-cloud/bigquery';
import { config } from './config.js';
import { gcloudAuthClient } from './gemini.js';

export const DATASET = process.env.BQ_DATASET || 'living_textbook';
export const TABLE = 'events';
export const LOCATION = process.env.BQ_LOCATION || 'asia-south1';
export type EventRow = {
  ts: string; uid: string | null; owner: string; experience_id: string | null; title?: string | null; subject?: string | null; kind?: string | null;
  event: string; detail?: string | null; value?: number | null; duration_ms?: number | null; step?: number | null; total_steps?: number | null; device?: string | null;
};
const SCHEMA = [
  { name: 'ts', type: 'TIMESTAMP', mode: 'REQUIRED' }, { name: 'uid', type: 'STRING' }, { name: 'owner', type: 'STRING' }, { name: 'experience_id', type: 'STRING' },
  { name: 'title', type: 'STRING' }, { name: 'subject', type: 'STRING' }, { name: 'kind', type: 'STRING' }, { name: 'event', type: 'STRING', mode: 'REQUIRED' },
  { name: 'detail', type: 'STRING' }, { name: 'value', type: 'FLOAT' }, { name: 'duration_ms', type: 'INTEGER' }, { name: 'step', type: 'INTEGER' }, { name: 'total_steps', type: 'INTEGER' }, { name: 'device', type: 'STRING' },
];

let bq: BigQuery | null = null;
const ready: Promise<boolean> = (async () => {
  if (process.env.BQ_DISABLED === '1') return false;
  try {
    const auth = config.useGcloudToken ? await gcloudAuthClient() : undefined;
    bq = new BigQuery({ projectId: config.project, ...(auth ? { authClient: auth as any } : {}) });
    const ds = bq.dataset(DATASET);
    const [exists] = await ds.exists();
    if (!exists) await ds.create({ location: LOCATION });
    const t = ds.table(TABLE);
    const [te] = await t.exists();
    if (!te) await t.create({ schema: SCHEMA, timePartitioning: { type: 'DAY', field: 'ts' } });
    console.log(`[bq] ${config.project}.${DATASET}.${TABLE} ready`);
    return true;
  } catch (e: any) { console.warn('[bq] disabled:', String(e?.message || e).slice(0, 160)); return false; }
})();
export const bqReady = () => ready;

const queue: EventRow[] = [];
let timer: NodeJS.Timeout | undefined;
export function track(row: EventRow) {
  queue.push(row);
  if (!timer) timer = setTimeout(() => { timer = undefined; void flush(); }, 1500);
}
async function flush() {
  const rows = queue.splice(0);
  if (!rows.length || !(await ready)) return;
  try { await bq!.dataset(DATASET).table(TABLE).insert(rows, { skipInvalidRows: true, ignoreUnknownValues: true }); }
  catch (e: any) { console.warn('[bq] insert failed:', String(e?.errors?.[0]?.errors?.[0]?.message || e?.message || e).slice(0, 160)); }
}

export async function query<T = any>(sql: string, params: Record<string, unknown> = {}): Promise<T[]> {
  if (!(await ready)) return [];
  const [rows] = await bq!.query({ query: sql, params, location: LOCATION });
  return rows as T[];
}

// ---- deleting a reader's events (account.ts). Additions only.
/** Events still waiting in this server's queue for these readers are dropped, so a deletion is not undone by them. */
export function dropQueued(uid: string | null, owners: string[]): number {
  const before = queue.length;
  const keep = queue.filter((r) => !((uid && r.uid === uid) || owners.includes(r.owner)));
  queue.splice(0, queue.length, ...keep);
  return before - keep.length;
}
export type EventDeletion = { status: 'deleted'; rows: number } | { status: 'buffered' } | { status: 'off' } | { status: 'failed'; message: string };
const whoSql = (uid: string | null, owners: string[]) => [uid ? 'uid = @uid' : '', owners.length ? 'owner IN UNNEST(@owners)' : ''].filter(Boolean).join(' OR ');
/** Delete the rows of `uid` (and of the anonymous `owners`) written up to `before`. BigQuery cannot change rows that
 *  are still in its streaming buffer (usually up to about 90 minutes after they were written): that answer is
 *  'buffered', and the caller tries again later. */
export async function deleteEvents(uid: string | null, owners: string[], before: string): Promise<EventDeletion> {
  if (!(await ready)) return { status: 'off' };
  if (!uid && !owners.length) return { status: 'deleted', rows: 0 };
  try {
    const [job] = await bq!.createQueryJob({
      query: `DELETE FROM \`${config.project}.${DATASET}.${TABLE}\` WHERE (${whoSql(uid, owners)}) AND ts <= @before`,
      params: { uid: uid ?? '', owners, before: new Date(before) }, types: { uid: 'STRING', owners: ['STRING'], before: 'TIMESTAMP' }, location: LOCATION,
    });
    await job.getQueryResults();
    const [meta] = await job.getMetadata();
    return { status: 'deleted', rows: Number(meta?.statistics?.query?.numDmlAffectedRows ?? 0) };
  } catch (e: any) {
    const message = String(e?.errors?.[0]?.message || e?.message || e);
    if (/streaming buffer/i.test(message)) return { status: 'buffered' };
    return { status: 'failed', message: message.slice(0, 200) };
  }
}
/** How many events these readers have (for the "Your data" page); null when the count is not available. */
export async function countEvents(uid: string | null, owners: string[]): Promise<number | null> {
  if (!(await ready) || (!uid && !owners.length)) return null;
  try {
    const rows = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM \`${config.project}.${DATASET}.${TABLE}\` WHERE ${whoSql(uid, owners)}`, { ...(uid ? { uid } : {}), ...(owners.length ? { owners } : {}) });
    return Number(rows[0]?.n ?? 0);
  } catch { return null; }
}
