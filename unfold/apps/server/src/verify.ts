// Checking a lesson against its page. Two parts:
// 1. settleVerdict: what the verifier model said about a scene, turned into checks and repairs (worked answers
//    recomputed with the lesson's own formulas, corrected formulas and labels taken, narration rewritten, dialogue and
//    numbers that are not on the page removed). No model call and no clock in it, so it can be tested.
// 2. gradeLesson: every text a reader sees or hears, graded against the page by the Decisions API in one pass
//    ("does the page support this?"), with the probability kept on each check.
import {
  SceneRuntime, formatDecimals, renderTemplate,
  type Scene, type Extraction, type Verification, type VerificationCheck, type NormalizeResult,
} from '@living-book/scene';
import { decide, type DecideBlock, type Question } from './decide.js';

export type Normalize = (raw: unknown) => NormalizeResult;
export type Verdict = {
  v: Verification;
  /** the scene after the repairs (the one given, when nothing was repaired) */
  scene: Scene;
  /** steps whose narration was rewritten: their voice clips must be recorded again */
  revoice: string[];
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Turn the verifier's answer (`json`, see verifySystem in prompts.ts) into the lesson's verification, and apply the
 *  repairs it allows. `sc` may be changed in place (a readout's precision, a rewritten narration), as before. */
export function settleVerdict(json: any, ex: Extraction, sc: Scene, normalize: Normalize): Verdict {
  let scene = sc;
  const r = { json: json ?? {} };
  const revoice: string[] = [];
  const checks: VerificationCheck[] = Array.isArray(r.json.checks) ? r.json.checks.filter((c: any) => c && c.name).map((c: any) => ({ name: String(c.name), method: ['page-answer', 'independent', 'faithfulness'].includes(c.method) ? c.method : 'faithfulness', expected: c.expected, got: c.got, pass: !!c.pass || sameAnswer(c.expected, c.got), detail: String(c.detail ?? ''), ...(c.beyond === true && !c.pass ? { beyond: true } : {}) })) : [];
  // deterministic page-answer checks from the model's variable mapping
  let repaired = false;
  const runMapping = (sc: Scene) => {
    const rt = new SceneRuntime(sc);
    const out: VerificationCheck[] = [];
    for (const m of Array.isArray(r.json.mapping) ? r.json.mapping : []) {
      const w = ex.worked[m.worked];
      if (!w || !m.derived || typeof m.answer !== 'number') continue;
      // The verifier is told to map a worked example only onto a value the lesson calculates, and to leave the example
      // out otherwise. When it maps onto something else (a slider, a name the lesson does not have), nothing can be
      // compared. That says nothing against the lesson, so it is a note and not a failure. (It used to fail: a lesson
      // whose slider "a" started at the page's answer, 6, was marked as failed for not calculating "a".)
      if (!sc.derived.some((d) => d.id === m.derived)) { out.push({ name: `worked example ${m.worked + 1}`, method: 'faithfulness', expected: `${m.answer} ${m.unit ?? w.unit ?? ''}`.trim(), got: 'not calculated', pass: true, detail: `the lesson does not calculate "${m.derived}", so this answer was not compared` }); continue; }
      const vals = rt.evaluateWith(m.assign ?? {});
      const got = vals[m.derived];
      if (got === undefined) { out.push({ name: `worked example ${m.worked + 1}`, method: 'page-answer', expected: m.answer, got: 'n/a', pass: false, detail: `the lesson has no value "${m.derived}"` }); continue; }
      const rel = Math.abs(got - m.answer) / Math.max(Math.abs(m.answer), 1e-9);
      out.push({ name: `worked example ${m.worked + 1}: ${m.derived}`, method: 'page-answer', expected: `${m.answer} ${m.unit ?? w.unit ?? ''}`.trim(), got: `${Number(got.toFixed(4))} ${m.unit ?? w.unit ?? ''}`.trim(), pass: rel <= answerTolerance(m.answer) + 1e-9, detail: `calculated with the lesson's formula and the page's numbers ${JSON.stringify(m.assign ?? {})}. Difference: ${(rel * 100).toFixed(1)}%` });
    }
    return out;
  };
  // readouts of worked answers show the page's own precision: a two-decimal answer is not rounded to one
  if (Array.isArray(r.json.mapping)) {
    for (const m of r.json.mapping) {
      const w = ex.worked[m.worked]; if (!w || typeof m.derived !== 'string') continue;
      const decimals = (String(w.answer).split('.')[1] ?? '').length;
      if (decimals < 2) continue;
      const token = new RegExp(`\\{${esc(m.derived)}(?::([^{}]+))?\\}`, 'g');
      const wanted = `{${m.derived}:0.${'0'.repeat(decimals - 1)}1}`;
      for (const el of scene.elements) if (el.type === 'label' || el.type === 'bubble') {
        const fixed = el.text.replace(token, (whole: string, fmt?: string) => (formatDecimals((fmt ?? '0.1').trim()) >= decimals ? whole : wanted));
        if (fixed !== el.text) { el.text = fixed; repaired = true; }
      }
    }
  }
  let det = runMapping(scene);
  if (r.json.fixes?.derived?.length) {
    // the verifier's corrected formulas: taken when they fix a page answer, or (with no page answer at stake) when
    // they replace a formula the page does not support; never when they break an answer that was right
    const fixed = structuredClone(scene);
    const changedIds: string[] = [];
    for (const f of r.json.fixes.derived) { const d = fixed.derived.find((x) => x.id === f.id); if (d && typeof f.expr === 'string' && f.expr.trim() && f.expr !== d.expr) { d.expr = f.expr; changedIds.push(d.id); } }
    const n = changedIds.length ? normalize(fixed) : null;
    if (n?.scene) {
      const det2 = runMapping(n.scene);
      const better = det2.filter((c) => c.pass).length > det.filter((c) => c.pass).length;
      const noWorse = det2.filter((c) => c.pass).length >= det.filter((c) => c.pass).length;
      if (better || (det.every((c) => c.pass) && noWorse)) {
        scene = n.scene; det = det2; repaired = true;
        const mentions = (c: VerificationCheck) => changedIds.some((id) => new RegExp(`(^|[^\\p{L}\\p{N}_])${esc(id)}([^\\p{L}\\p{N}_]|$)`, 'u').test(`${c.name} ${c.detail} ${typeof c.got === 'string' ? c.got : ''}`));
        for (const c of checks) if (!c.pass && c.method === 'faithfulness' && mentions(c)) { c.pass = true; c.detail = `${c.detail} (formula corrected)`; }
        checks.push({ name: 'formulas corrected to match the page', method: 'faithfulness', pass: true, detail: changedIds.map((id) => `${id} = ${scene.derived.find((d) => d.id === id)?.expr}`).join('; ').slice(0, 200) });
      }
    }
  }
  if (Array.isArray(r.json.fixes?.narration) && r.json.fixes.narration.length) {
    const changed: string[] = [];
    const oldText = new Map<string, string>();
    for (const f of r.json.fixes.narration) {
      const st = scene.steps.find((s) => s.id === f.step);
      if (!st || typeof f.text !== 'string' || !f.text.trim() || f.text.trim() === st.narration) continue;
      oldText.set(st.id, st.narration ?? ''); st.narration = f.text.trim().slice(0, 300); changed.push(st.id);
    }
    if (changed.length) {
      repaired = true;
      const normT = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const gone = (claim: string) => { const c = normT(claim); return c.length > 3 && changed.some((sid) => normT(oldText.get(sid) ?? '').includes(c.slice(0, 40)) && !normT(scene.steps.find((s) => s.id === sid)?.narration ?? '').includes(c.slice(0, 40))); };
      const unsup: string[] = Array.isArray(r.json.unsupported) ? r.json.unsupported.filter((s: any) => typeof s === 'string') : [];
      r.json.unsupported = unsup.filter((u: string) => !gone(u));
      // the verifier wrote the fix for its own narration complaints: applying it settles them
      for (const c of checks) if (!c.pass && c.method === 'faithfulness' && (/narration|step|script|says/i.test(`${c.name} ${c.detail}`) || changed.some((sid) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(sid)}([^\\p{L}\\p{N}]|$)`, 'u').test(`${c.name} ${c.detail}`)) || unsup.some((u) => gone(u) && normT(c.detail).includes(normT(u).slice(0, 30))) || (typeof c.got === 'string' && gone(c.got)))) { c.pass = true; c.detail = `${c.detail} (narration rewritten)`; }
      checks.push({ name: 'narration rewritten to match the page', method: 'faithfulness', pass: true, detail: changed.map((sid) => `${sid}: "${scene.steps.find((s) => s.id === sid)?.narration?.slice(0, 80)}"`).join(' | ').slice(0, 220) });
      revoice.push(...changed);
    }
  }
  if (Array.isArray(r.json.fixes?.labels) && r.json.fixes.labels.length) {
    const fixed = structuredClone(scene);
    const relabelled: { id: string; old: string }[] = [];
    for (const f of r.json.fixes.labels) { const el = fixed.elements.find((x) => x.id === f.id); if (el && 'text' in el && typeof f.text === 'string' && f.text !== (el as any).text) { relabelled.push({ id: el.id, old: String((el as any).text) }); (el as any).text = f.text; } }
    const n = relabelled.length ? normalize(fixed) : null;
    if (n?.scene) {
      scene = n.scene; repaired = true;
      // the verifier rewrote the labels it complained about: those complaints are settled
      const normL = (x: string) => x.toLowerCase().replace(/\{[^}]*\}/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const names = (c: VerificationCheck) => relabelled.some((l) => new RegExp(`(^|[^\\p{L}\\p{N}_])${esc(l.id)}([^\\p{L}\\p{N}_]|$)`, 'u').test(`${c.name} ${c.detail}`) || (typeof c.got === 'string' && normL(c.got).length > 3 && normL(l.old).includes(normL(c.got).slice(0, 40))));
      for (const c of checks) if (!c.pass && c.method === 'faithfulness' && names(c)) { c.pass = true; c.detail = `${c.detail} (label rewritten)`; }
      checks.push({ name: 'labels rewritten to match the page', method: 'faithfulness', pass: true, detail: relabelled.map((l) => `${l.id}: "${(scene.elements.find((e) => e.id === l.id) as any)?.text ?? ''}"`).join(' | ').slice(0, 200) });
    }
  }
  // a claim that is correct and agrees with the page, but is not printed on it, stays visible as a note for the reader
  const beyondText = checks.filter((c) => c.beyond && !c.pass).map((c) => `${typeof c.got === 'string' ? c.got : ''} ${c.detail}`.toLowerCase());
  for (const c of checks) if (c.beyond && !c.pass && c.method === 'faithfulness') { c.pass = true; c.name = `Beyond this page: ${c.name}`; c.detail = `This is correct, but the page does not say it. ${c.detail}`; }
  let unsupported: string[] = (Array.isArray(r.json.unsupported) ? r.json.unsupported.filter((s: any) => typeof s === 'string') : []).filter((u: string) => !beyondText.some((b) => b.includes(u.toLowerCase().slice(0, 40))));
  // a failing check that names a character line ("l2", "line l2") counts as a complaint about that line's text
  for (const c of checks) {
    if (c.pass || c.method !== 'faithfulness') continue;
    for (const l of scene.audio.lines) if (new RegExp(`(^|[^\\p{L}\\p{N}])${esc(l.id)}([^\\p{L}\\p{N}]|$)`, 'u').test(`${c.name} ${c.detail}`) && !unsupported.includes(l.text)) unsupported.push(l.text);
  }
  // repair: a character line the page does not print is removed rather than spoken (narration is left to the judge)
  if (unsupported.length) {
    const normText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const same = (a: string, b: string) => { const x = normText(a), y = normText(b); return x.length > 3 && y.length > 3 && (x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))); };
    const fixed = structuredClone(scene);
    const resolved = new Set<string>();
    const hit = (text: string) => { const u = unsupported.find((x) => same(x, text)); if (u) resolved.add(u); return !!u; };
    const linesBefore = fixed.audio.lines.length, elsBefore = fixed.elements.length;
    const removedLineIds = fixed.audio.lines.filter((l) => hit(l.text)).map((l) => l.id);
    fixed.audio.lines = fixed.audio.lines.filter((l) => !hit(l.text));
    fixed.elements = fixed.elements.filter((e) => !(e.type === 'bubble' && hit(e.text)));
    let says = 0;
    for (const st of fixed.steps) if (st.say) { const n0 = st.say.length; st.say = st.say.filter((l) => !hit(l.text)); says += n0 - st.say.length; }
    if (resolved.size) {
      const n = normalize(fixed);
      if (n.scene) {
        scene = n.scene; repaired = true;
        checks.push({ name: 'dialogue not on the page removed', method: 'faithfulness', pass: true, detail: `${linesBefore - fixed.audio.lines.length} line(s), ${elsBefore - fixed.elements.length} bubble(s), ${says} step line(s): ${[...resolved].join(' | ').slice(0, 160)}` });
        unsupported = unsupported.filter((u) => !resolved.has(u));
        const namesRemoved = (s: string) => removedLineIds.some((lid) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(lid)}([^\\p{L}\\p{N}]|$)`, 'u').test(s));
        for (const c of checks) if (!c.pass && c.method === 'faithfulness' && (namesRemoved(`${c.name} ${c.detail}`) || [...resolved].some((u) => same(u, c.detail) || same(u, c.name) || normText(c.detail).includes(normText(u).slice(0, 40))))) { c.pass = true; c.detail = `${c.detail} (removed from the scene)`; }
      }
    }
  }
  // deterministic: every plain number a reader sees (label text outside {templates}, slider initial values) must appear on the page
  const pageNums = pageNumbers(ex);
  const onPage = (n: number) => pageNums.has(String(n)) || pageNums.has(n.toFixed(1)) || pageNums.has(n.toFixed(2));
  const invented: string[] = [];
  for (const el of scene.elements) {
    if (el.type !== 'label' && el.type !== 'bubble') continue;
    const plain = el.text.replace(/\{[^}]*\}/g, ' ');
    for (const m of plain.matchAll(/\d+(?:[.,]\d+)?/g)) { const n = Number(m[0].replace(',', '.')); if (!onPage(n) && n !== 0 && n !== 1) invented.push(`${el.id}: "${m[0]}"`); }
  }
  // a slider with a physical unit must start at a value printed on the page; unit-less "level" knobs (0..1, 0..100) are controls, not facts
  const inventedVars: string[] = [];
  for (const v of scene.vars) {
    // only a slider with a physical unit (m, s, kg, V, Ω, m/s², …) states a fact; multipliers (x, ×), levels and percentages are controls
    const unit = (v.unit ?? '').trim();
    const physical = unit.length > 0 && /[a-zA-ZΩ°]/.test(unit) && !/^(x|×|times|factor|level|%|percent|amount|strength|scale|speed level|rate)$/i.test(unit);
    const qualitative = !physical;
    if (v.role === 'param' && !qualitative && v.init !== 0 && v.init !== 1 && !pageNums.has(String(v.init)) && !pageNums.has(v.init.toFixed(1))) inventedVars.push(`${v.id} starts at ${v.init} ${v.unit ?? ''}`.trim());
  }
  if (invented.length) {
    // repair: numbers the reader would read as facts are removed from the scene, and the repair is reported
    const fixed = structuredClone(scene);
    const bad = new Set(invented.map((x) => x.split(':')[0]!));
    fixed.elements = fixed.elements.filter((e) => !(bad.has(e.id) && (e.type === 'label' || e.type === 'bubble')));
    const n = normalize(fixed);
    if (n.scene && fixed.elements.length < scene.elements.length) { scene = n.scene; repaired = true; checks.push({ name: 'numbers not on the page removed', method: 'faithfulness', pass: true, detail: invented.join('; ').slice(0, 200) }); }
    else unsupported.push(...invented.map((x) => `number not on the page: ${x}`));
  }
  // a slider's starting value is a control the reader will move, not a claim: it is noted, not failed
  if (inventedVars.length) checks.push({ name: 'slider start values are examples', method: 'faithfulness', pass: true, detail: `not printed on the page: ${inventedVars.join('; ').slice(0, 160)}` });
  const all = [...det, ...checks.filter((c) => c.method !== 'page-answer')];
  if (unsupported.length) all.push({ name: 'faithfulness', method: 'faithfulness', pass: false, detail: `not on the page: ${unsupported.slice(0, 3).join(' | ')}` });
  else if (!all.some((c) => c.method === 'faithfulness')) all.push({ name: 'faithfulness', method: 'faithfulness', pass: true, detail: 'the labels, dialogue and narration all come from the page' });
  const v: Verification = { status: statusOf(all), checks: all, repaired, summary: String(r.json.summary ?? (all.some((c) => !c.pass) ? `${all.filter((c) => !c.pass).length} check(s) failed` : 'All checks passed')) };
  return { v, scene, revoice };
}

// ------------------------------------------------------------------------------------------- graded by Decisions

/** One thing a reader sees or hears: a narration sentence, a label or bubble as first shown, a character line. */
export type GradeItem = { key: string; unit: string; kind: 'narration' | 'label' | 'line'; text: string };

/** A text cut into sentences. A full stop after an initial ("P. tigris") does not end one; after a unit ("12 V.") it does. */
export const sentences = (s: string): string[] => {
  const out: string[] = [];
  for (const part of s.split(/(?<=[.!?।])\s+/)) {
    if (out.length && /(?:^|\p{L}\s)\p{Lu}\.$/u.test(out[out.length - 1]!)) out[out.length - 1] += ` ${part}`;
    else out.push(part);
  }
  return out.map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]{2,}/u.test(x));
};

const TO_THE_READER = /^(?:(?:now|next|then|finally|first)[, ]+)?(?:use|try|move|drag|slide|tap|press|watch|notice|look|see|observe)\b/i;
const TO_THE_READER_HI = /^(?:अब\s+)?(?:देखो|देखिए|देखें|ध्यान\s+(?:से\s+)?(?:दो|दें|दीजिए|देखो|देखिए))/;
const CONTROL = /\bsliders?\b|स्लाइडर/i;

/** Is this text only for the reader: it tells them what to do with the lesson (its sliders, its motion) or asks them
 *  something, and states no fact of the page? Such a text is not graded against the page. Anything with a number
 *  in it is a fact and is graded. (Measured 2026-11-19 on 40 lessons the main check had passed: the grader doubted
 *  34 of 342 texts, and 16 of them were lines like "Use the slider to change the spin speed." or "Watch it spin
 *  slowly.") */
export function isForTheReader(text: string): boolean {
  const t = text.trim();
  if (/[\d०-९]/.test(t)) return false;
  if (CONTROL.test(t) || /[?？]$/.test(t)) return true;
  // "Watch the blue dot travel." is an instruction; "Notice that light bends towards the normal." states a fact
  const words = t.split(/\s+/).length;
  return (TO_THE_READER.test(t) || TO_THE_READER_HI.test(t)) && words <= 10 && !/\b(that|because)\b|\sकि\s/i.test(t);
}

/** Is this label only a live readout ("Spin speed = {w:0.1} rev/s"): a calculated value with its name and unit, and
 *  no number of its own? Its value is not printed on the page, so there is nothing to grade (the main check also
 *  treats a value inside a template as calculated, not as a claim). */
export function isReadout(text: string): boolean {
  const plain = text.replace(/\{[^}]*\}/g, ' ');
  return plain !== text && !/[\d०-९]/.test(plain) && (plain.match(/\p{L}{2,}/gu) ?? []).length <= 4;
}

/** Every text of a scene that states something, split into short items. `unit` names where it lives (`step:<id>`,
 *  `el:<id>`, `line:<id>`), so a doubt about one sentence can be traced to the step or label it came from. Labels are
 *  read as the reader first sees them: templates filled with the starting values. */
export function gradeItems(scene: Scene): GradeItem[] {
  const out: GradeItem[] = [];
  let scope: Record<string, number> = {};
  try { scope = new SceneRuntime(scene).values() as any; } catch { /* a label then keeps its template marks */ }
  for (const st of scene.steps) sentences(st.narration ?? '').forEach((t, i) => { if (!isForTheReader(t)) out.push({ key: `n_${st.id}_${i}`, unit: `step:${st.id}`, kind: 'narration', text: t }); });
  for (const el of scene.elements) {
    if (el.type !== 'label' && el.type !== 'bubble') continue;
    if (el.type === 'label' && (isReadout(el.text) || isForTheReader(el.text.replace(/\{[^}]*\}/g, '0')))) continue;
    let t = el.text;
    try { t = renderTemplate(el.text, scope as any); } catch { t = el.text.replace(/\{[^}]*\}/g, '…'); }
    if (/[\p{L}]{3,}|\d/u.test(t)) out.push({ key: `e_${el.id}`, unit: `el:${el.id}`, kind: 'label', text: t.slice(0, 300) });
  }
  for (const l of scene.audio.lines) out.push({ key: `l_${l.id}`, unit: `line:${l.id}`, kind: 'line', text: `${l.speaker}: ${l.text}`.slice(0, 300) });
  for (const st of scene.steps) (st.say ?? []).forEach((l, i) => out.push({ key: `s_${st.id}_${i}`, unit: `step:${st.id}`, kind: 'line', text: `${l.speaker}: ${l.text}`.slice(0, 300) }));
  // keys go to the API as question ids: [A-Za-z0-9_-]{1,64}
  return out.map((it, i) => ({ ...it, key: `${it.key.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 56)}_${i}` })).slice(0, 400);
}

/** The question asked of every item. Kept in one place so the bench and the app ask the same thing. */
export function gradeQuestion(it: GradeItem): string {
  const what = it.kind === 'narration' ? 'sentence the narrator says' : it.kind === 'label' ? 'label shown on the page' : 'line a character speaks';
  return `A lesson was made from this book page. Is this ${what} supported by the page? Supported: every fact, name, event and number in it is printed on the page or follows directly from what is printed (a paraphrase, a simple explanation, a question to the reader or an instruction like "watch the ball" is fine; a live value that a formula on the page gives is fine). Not supported: a number, fact, event, character or line of dialogue that the page does not have, or that contradicts it. The text: "${it.text}"`;
}

export type Grade = { item: GradeItem; supported: number };
export type GradeResult = { grades: Grade[]; ms: number; via: 'decisions' | 'fallback'; usd: number };

/** Grade every item of a scene against the page in one Decisions call. `page` is what the grader is shown: the page
 *  image, the text the careful read found, or both. */
export async function gradeLesson(scene: Scene, page: { image?: Buffer; text?: string }, opts: { timeoutMs?: number; label?: string; noFallback?: boolean } = {}): Promise<GradeResult> {
  const items = gradeItems(scene);
  const t0 = Date.now();
  if (!items.length) return { grades: [], ms: 0, via: 'decisions', usd: 0 };
  const blocks: DecideBlock[] = [];
  if (page.image) blocks.push({ image: page.image, resolution: 'high' });
  if (page.text) blocks.push({ text: `\nTEXT OF THE PAGE, as read by a careful reader:\n${page.text.slice(0, 12000)}\n` });
  if (!blocks.length) throw new Error('gradeLesson: no page given');
  const questions: Record<string, Question> = Object.fromEntries(items.map((it) => [it.key, { type: 'yesno', ask: gradeQuestion(it), yes: 'The page supports it.', no: 'The page does not support it, or contradicts it.' } as Question]));
  const d = await decide(blocks, questions, { label: opts.label ?? 'verify-grade', timeoutMs: opts.timeoutMs ?? 15_000, noFallback: opts.noFallback });
  return { grades: items.map((item) => ({ item, supported: (d.answers as any)[item.key].yes as number })), ms: Date.now() - t0, via: d.via, usd: d.usd };
}

/** Below this probability a graded text counts as not supported by the page. At 0.3 the bench caught every planted
 *  error with the fewest false alarms (0.5 doubled them: 27-34 of 326 units). */
export const GRADE_AT = 0.3;

/** The careful read as the grader reads it: the page's text, its facts and its equations. */
export function extractionText(ex: Extraction): string {
  return `${ex.text}\n${(ex.claims ?? []).join(' ')}\n${(ex.equations ?? []).join('  ')}`;
}

/** The units (`step:s2`, `el:lbl1`) with at least one item below the threshold, with their weakest item. */
export function doubtedUnits(grades: Grade[], threshold: number): Map<string, Grade> {
  const out = new Map<string, Grade>();
  for (const g of grades) if (g.supported < threshold && (!out.has(g.item.unit) || out.get(g.item.unit)!.supported > g.supported)) out.set(g.item.unit, g);
  return out;
}

/** Grades as verification checks, each with its probability, for the seal's detail sheet. */
export function gradeChecks(grades: Grade[], threshold: number): VerificationCheck[] {
  return grades.map((g) => ({ name: `${g.item.kind}: "${g.item.text.slice(0, 60)}${g.item.text.length > 60 ? '…' : ''}"`, method: 'faithfulness' as const, pass: g.supported >= threshold, detail: g.supported >= threshold ? 'the page supports this' : 'the page does not seem to support this', confidence: Math.round(g.supported * 1000) / 1000 }));
}

/** How far a calculated value may be from the answer the page prints, as a fraction of that answer. A page prints
 *  its answer rounded ("1.2" for 1.1547, "1.4 W" for 1.44 W, "0.08" for 0.0756), so a value within half a unit of the
 *  last printed digit agrees with the page. That is allowed up to 10 % for an answer printed with decimals (the
 *  author chose that precision) and up to 5 % for a whole number (which is often exact); otherwise 2 %, as before.
 *  (Measured 2026-11-19: of the pre-made lessons that failed this check twice, about half were right and only rounded
 *  differently from the page.) */
export function answerTolerance(answer: number): number {
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(Math.abs(answer)));
  if (!m || !answer) return 0.02;
  const decimals = (m[2]?.length ?? 0) - Number(m[3] ?? 0);
  const half = 0.5 * 10 ** -decimals;
  return Math.max(0.02, Math.min(decimals > 0 ? 0.1 : 0.05, half / Math.abs(answer)));
}

/** The verifier sometimes marks a check as failed although what it expected is exactly what it got ("True" and
 *  "True", with a note that everything matches). That is not a failure. */
export function sameAnswer(expected: unknown, got: unknown): boolean {
  if (expected === undefined || expected === null || got === undefined || got === null) return false;
  const a = String(expected).trim().toLowerCase(), b = String(got).trim().toLowerCase();
  return a !== '' && a === b;
}

/** A stored verdict, judged again by today's rules, without asking a model. The rules for settling a verdict were
 *  corrected after many lessons had been made (2026-11-19: a check whose expected and got are the same is not a
 *  failure; a worked example mapped onto a slider is a note; a page answer agrees at the precision the page prints;
 *  the player no longer replaces a lesson's own W, H or dt). A failed check that today's rules would pass is passed,
 *  and a worked answer is calculated again with today's player. Null when nothing changes. Nothing that needs a
 *  model's judgement is touched: a check that failed for what the lesson says stays failed. */
export function refreshVerdict(v: Verification, scene: Scene): Verification | null {
  let changed = false;
  let rt: SceneRuntime | null = null;
  try { rt = new SceneRuntime(structuredClone(scene)); } catch { /* the worked answers are then left as they are */ }
  const checks = v.checks.map((c): VerificationCheck => {
    if (c.pass) return c;
    if (sameAnswer(c.expected, c.got)) { changed = true; return { ...c, pass: true, detail: `${c.detail} (what was expected is what was got)`.trim() }; }
    const m = c.method === 'page-answer' ? /^worked example \d+(?:: (.+))?$/.exec(c.name) : null;
    if (!m) return c;
    if (!m[1]) {
      if (c.got !== 'not computed') return c;
      changed = true;
      return { ...c, method: 'faithfulness', got: 'not calculated', pass: true, detail: c.detail.replace(/, so there is nothing to compare$/, ', so this answer was not compared') };
    }
    const answer = parseFloat(String(c.expected));
    const numbers = /the page's numbers (\{.*\})\. Difference/.exec(c.detail)?.[1];
    if (!rt || !Number.isFinite(answer) || !numbers || !scene.derived.some((d) => d.id === m[1])) return c;
    let assign: Record<string, number>;
    try { assign = JSON.parse(numbers); } catch { return c; }
    const got = rt.evaluateWith(assign)[m[1]!];
    if (got === undefined) return c;
    const rel = Math.abs(got - answer) / Math.max(Math.abs(answer), 1e-9);
    if (rel > answerTolerance(answer) + 1e-9) return c;
    changed = true;
    const unit = String(c.expected).replace(/^[-+0-9.eE]+\s*/, '');
    return { ...c, pass: true, got: `${Number(got.toFixed(4))} ${unit}`.trim(), detail: `calculated with the lesson's formula and the page's numbers ${numbers}. Difference: ${(rel * 100).toFixed(1)}%` };
  });
  return changed ? { ...v, status: statusOf(checks), checks } : null;
}

/** What the seal says, from the checks: any failure fails; else the strongest kind of check that was made. */
export function statusOf(all: VerificationCheck[]): Verification['status'] {
  if (all.some((c) => !c.pass)) return 'failed';
  if (all.some((c) => c.method === 'page-answer')) return 'verified-page';
  if (all.some((c) => c.method === 'independent')) return 'checked-independently';
  return all.length ? 'faithful' : 'unverified';
}

/** Every number the page prints, as the careful read found them (whole, and with one and two decimals). */
export function pageNumbers(ex: Extraction): Set<string> {
  const pageNums = new Set<string>();
  const addNum = (v: unknown) => { const n = Number(v); if (Number.isFinite(n)) { pageNums.add(String(n)); pageNums.add(n.toFixed(1)); pageNums.add(n.toFixed(2)); } };
  for (const v of ex.values) addNum(v.value);
  for (const w of ex.worked) { addNum(w.answer); for (const i of w.inputs ?? []) addNum(i.value); }
  for (const m of `${ex.text} ${ex.claims.join(' ')} ${ex.equations.join(' ')}`.matchAll(/\d+(?:[.,]\d+)?/g)) addNum(m[0].replace(',', '.'));
  return pageNums;
}
