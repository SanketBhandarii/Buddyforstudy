import { describe, it, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { ExperienceRecord, PipelineEvent } from '@living-book/scene';
import { LocalStore, type LibLessonDoc } from '../store.js';
import { LIBRARY_OWNER, PageLessons, follow, type LessonDeps, type Opened } from './lessons.js';

const page = { id: 'jesc1-11-004', bookId: 'jesc1', chapter: 11, n: 4 };
const tmpStore = async () => new LocalStore(await fs.mkdtemp(path.join(os.tmpdir(), 'lib-lessons-')));

/** A pipeline we control: each run waits until `finish()` (or `fail()`) is called, and says what it was given. */
function fakePipeline() {
  const runs: { id: string; ownerId: string; bytes: number }[] = [];
  let release!: (ok: boolean) => void;
  let gate = new Promise<boolean>((r) => { release = r; });
  const run: LessonDeps['run'] = async (input, emit) => {
    runs.push({ id: input.id, ownerId: input.ownerId, bytes: input.image.length });
    emit({ type: 'stage', stage: 'build', status: 'start', t: 0 });
    emit({ type: 'ready', t: 1, experienceId: input.id });
    const ok = await gate;
    if (!ok) throw new Error('the model said no');
    emit({ type: 'done', t: 2, timings: {}, costUsd: 0.01, experienceId: input.id });
    return { id: input.id, quick: { title: 'Ohm' } } as unknown as ExperienceRecord;
  };
  return { runs, run, finish: () => { release(true); gate = new Promise((r) => { release = r; }); }, fail: () => release(false) };
}

const lessonsWith = (store: LocalStore, p: ReturnType<typeof fakePipeline>, over: Partial<LessonDeps> = {}) =>
  new PageLessons({ store, run: p.run, image: async () => Buffer.from('JPEG'), exists: async () => true, ...over });

const free = { charge: async () => null };

describe('one lesson per page', () => {
  it('two readers who ask at the same moment share one run, and only the maker is charged', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p);
    let charged = 0;
    const charge = async () => { charged++; return null; };
    const [a, b] = await Promise.all([lessons.open(page, { charge }), lessons.open(page, { charge })]);
    expect(a.kind).toBe('flight'); expect(b.kind).toBe('flight');
    if (a.kind !== 'flight' || b.kind !== 'flight') return;
    expect(a.flight).toBe(b.flight);
    expect([a.started, b.started].sort()).toEqual([false, true]);
    expect(charged).toBe(1);
    expect(p.runs).toEqual([{ id: a.flight.lessonId, ownerId: LIBRARY_OWNER, bytes: 4 }]);

    // a reader who joins late gets what was said so far, then the rest live
    const seen: string[] = [];
    const f = follow(a.flight, (e) => seen.push(e.type));
    expect(seen).toEqual(['stage', 'ready']);
    p.finish();
    await f.done;
    expect(seen).toEqual(['stage', 'ready', 'done']);

    const doc = (await store.getLibLesson(page.id))!;
    expect(doc).toMatchObject({ lessonId: a.flight.lessonId, status: 'ready', usable: true, title: 'Ohm' });
    expect((await lessons.ofBook('jesc1')).get(page.id)).toBe(a.flight.lessonId);
  });

  it('opens an existing lesson for free, without running anything', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p);
    await store.claimLibLesson({ pageId: page.id, bookId: 'jesc1', chapter: 11, lessonId: 'L1', status: 'ready', startedAt: 0, updatedAt: 0 }, 60_000);
    let charged = 0;
    const got = await lessons.open(page, { charge: async () => { charged++; return null; } });
    expect(got).toEqual({ kind: 'ready', lessonId: 'L1' });
    expect(charged).toBe(0);
    expect(p.runs).toHaveLength(0);
  });

  it('makes the lesson again when the one it names is gone', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p, { exists: async (id) => id !== 'GONE' });
    await store.claimLibLesson({ pageId: page.id, bookId: 'jesc1', chapter: 11, lessonId: 'GONE', status: 'ready', startedAt: 0, updatedAt: 0 }, 60_000);
    const got = await lessons.open(page, free);
    expect(got.kind).toBe('flight');
    p.finish();
    if (got.kind === 'flight') { await got.flight.done; expect(got.flight.lessonId).not.toBe('GONE'); }
  });

  it('a reader over the allowance is refused and the page stays free for the next one', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p);
    const got = await lessons.open(page, { charge: async () => ({ error: 'no more today', code: 'daily-limit', limit: 3 }) });
    expect(got).toEqual({ kind: 'refused', refusal: { error: 'no more today', code: 'daily-limit', limit: 3 } });
    expect(await store.getLibLesson(page.id)).toBeNull();
    expect(p.runs).toHaveLength(0);
  });

  it('waits for another server that is making it, and takes over from a maker that went silent', async () => {
    const store = await tmpStore(), p = fakePipeline();
    let now = 1_000_000;
    const lessons = lessonsWith(store, p, { now: () => now, staleMs: 60_000 });
    const other: LibLessonDoc = { pageId: page.id, bookId: 'jesc1', chapter: 11, lessonId: 'OTHER', status: 'making', startedAt: now, updatedAt: Date.now() };
    await store.claimLibLesson(other, 60_000);
    now = other.updatedAt + 1000;
    expect(await lessons.open(page, free)).toEqual({ kind: 'elsewhere', lessonId: 'OTHER' });
    await store.patchLibLesson(page.id, 'OTHER', { usable: true });
    expect(await lessons.waitFor(page.id, { everyMs: 1 })).toBe('OTHER');
    // the other maker stops writing: after staleMs its entry is taken over
    await store.patchLibLesson(page.id, 'OTHER', { usable: false, updatedAt: Date.now() - 120_000 });
    now = Date.now();
    const got: Opened = await lessons.open(page, free);
    expect(got.kind).toBe('flight');
    p.finish();
    if (got.kind === 'flight') await got.flight.done;
    expect((await store.getLibLesson(page.id))?.lessonId).not.toBe('OTHER');
  });

  it('a failed run tells its readers and frees the page', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p);
    const got = await lessons.open(page, free);
    if (got.kind !== 'flight') throw new Error('expected a flight');
    const seen: PipelineEvent[] = [];
    const f = follow(got.flight, (e) => seen.push(e));
    p.fail();
    await f.done;
    expect(seen.at(-1)).toMatchObject({ type: 'error', recoverable: true });
    expect(await store.getLibLesson(page.id)).toBeNull();
    expect(got.flight.ok).toBe(false);
  });

  it('a missing page image fails cleanly', async () => {
    const store = await tmpStore(), p = fakePipeline(), lessons = lessonsWith(store, p, { image: async () => null });
    const got = await lessons.open(page, free);
    if (got.kind !== 'flight') throw new Error('expected a flight');
    await got.flight.done;
    expect(got.flight.events.at(-1)).toMatchObject({ type: 'error', recoverable: false });
    expect(p.runs).toHaveLength(0);
  });
});

describe('the store entry of a page', () => {
  it('of many claims at once, exactly one wins and the rest see the winner', async () => {
    const store = await tmpStore();
    const docs = Array.from({ length: 8 }, (_, i): LibLessonDoc => ({ pageId: page.id, bookId: 'jesc1', chapter: 11, lessonId: `L${i}`, status: 'making', startedAt: Date.now(), updatedAt: Date.now() }));
    const answers = await Promise.all(docs.map((d) => store.claimLibLesson(d, 60_000)));
    const winners = new Set(answers.map((a) => a.lessonId));
    expect(winners.size).toBe(1);
    expect((await store.getLibLesson(page.id))!.lessonId).toBe([...winners][0]);
  });
  it('changes and removes an entry only while it names the same lesson', async () => {
    const store = await tmpStore();
    await store.claimLibLesson({ pageId: page.id, bookId: 'jesc1', chapter: 11, lessonId: 'A', status: 'making', startedAt: 0, updatedAt: Date.now() }, 60_000);
    await store.patchLibLesson(page.id, 'B', { status: 'ready' });
    await store.dropLibLesson(page.id, 'B');
    expect(await store.getLibLesson(page.id)).toMatchObject({ lessonId: 'A', status: 'making' });
    await store.patchLibLesson(page.id, 'A', { status: 'ready' });
    expect((await store.listLibLessons('jesc1')).map((d) => [d.lessonId, d.status])).toEqual([['A', 'ready']]);
    expect(await store.listLibLessons('jemh1')).toEqual([]);
    await store.dropLibLesson(page.id, 'A');
    expect(await store.getLibLesson(page.id)).toBeNull();
  });
});
