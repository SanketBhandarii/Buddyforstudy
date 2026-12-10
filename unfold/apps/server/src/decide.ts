// Closed questions answered with probabilities, not prose: yes or no, pick one of a few, or a score on a rubric.
// Many questions about one input are answered in a single pass by Google's Decisions API (model gemini-decision-1):
// no output tokens, about a second (measured 2026-11-18: 0.6-1.0 s for text, 1.0-1.3 s with one page image; the first
// call after a pause can take much longer). It runs only on the Gemini Developer API, so it needs GEMINI_API_KEY.
// Without a key, or when the call fails, the same questions go to the quick model on Vertex: slower, and its
// "probabilities" are only the model's own estimate, so `via` says which one answered.
import { config } from './config.js';
import { generateJson, imagePart, orderedKeyIndices, pdfPart } from './gemini.js';
import { recordSpend } from './spend.js';
import type { Part } from '@google/genai';

export type Question =
  | { type: 'yesno'; ask: string; yes?: string; no?: string }            // yes / no describe what each answer means
  | { type: 'choice'; ask: string; options: Record<string, string> }    // option id → what it means
  | { type: 'score'; ask: string; levels: string[] };                   // 2-10 level descriptions, lowest first

export type YesNoAnswer = { type: 'yesno'; yes: number; confidence: number };                                         // yes: probability 0..1
export type ChoiceAnswer = { type: 'choice'; choice: string; probabilities: Record<string, number>; confidence: number };
export type ScoreAnswer = { type: 'score'; score: number; probabilities: number[]; confidence: number };              // score: 0..levels-1, weighted
export type Answer = YesNoAnswer | ChoiceAnswer | ScoreAnswer;
type AnswerOf<Q> = Q extends { type: 'yesno' } ? YesNoAnswer : Q extends { type: 'choice' } ? ChoiceAnswer : ScoreAnswer;

export type DecideBlock = { text: string } | { image: Buffer; mime?: string; resolution?: 'low' | 'medium' | 'high' } | { pdf: Buffer };
export type DecideResult<Q extends Record<string, Question>> = {
  answers: { [K in keyof Q]: AnswerOf<Q[K]> };
  via: 'decisions' | 'fallback';
  ms: number; inTokens: number; usd: number;
};
export type DecideOptions = { label?: string; timeoutMs?: number; noFallback?: boolean };

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions';
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Ask up to 1,000 closed questions about one input (text, page images, a PDF). */
export async function decide<Q extends Record<string, Question>>(input: string | DecideBlock[], questions: Q, opts: DecideOptions = {}): Promise<DecideResult<Q>> {
  const keys = Object.keys(questions);
  if (!keys.length) throw new Error('decide: no questions');
  for (const k of keys) if (!KEY_RE.test(k)) throw new Error(`decide: question key "${k}" must match ${KEY_RE}`);
  if (config.useDecisionsApi && config.apiKeys.length) {
    try { return await viaDecisions(input, questions, opts); }
    catch (e: any) {
      if (opts.noFallback) throw e;
      console.warn(`[decide] ${opts.label ?? 'decide'}: Decisions API failed (${String(e?.message || e).slice(0, 140)}); asking the quick model`);
    }
  } else if (opts.noFallback && config.useDecisionsApi) throw new Error('decide: GEMINI_API_KEY is not set');
  return viaQuickModel(input, questions, opts);
}

async function viaDecisions<Q extends Record<string, Question>>(input: string | DecideBlock[], questions: Q, opts: DecideOptions): Promise<DecideResult<Q>> {
  const t0 = Date.now();
  const body = {
    model: config.decisionModel,
    input: typeof input === 'string' ? input : input.map((b) =>
      'text' in b ? { type: 'text', text: b.text }
      : 'image' in b ? { type: 'image', data: b.image.toString('base64'), mime_type: b.mime ?? 'image/jpeg', ...(b.resolution ? { resolution: b.resolution } : {}) }
      : { type: 'document', data: b.pdf.toString('base64'), mime_type: 'application/pdf' }),
    questions: Object.fromEntries(Object.entries(questions).map(([k, q]) => [k,
      q.type === 'yesno' ? { type: 'noul', instructions: q.ask, ...(q.yes && q.no ? { criteria: { true_description: q.yes, false_description: q.no } } : {}) }
      : q.type === 'choice' ? { type: 'choice', instructions: q.ask, criteria: q.options }
      : { type: 'score', instructions: q.ask, criteria: q.levels }])),
  };
  const keys = config.apiKeys.length ? config.apiKeys : [config.apiKey];
  const order = orderedKeyIndices(keys.length);
  let res: Response | null = null;
  let j: any = {};
  for (let n = 0; n < order.length; n++) {
    const key = keys[order[n]!]!;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 10_000);
    try { res = await fetch(ENDPOINT, { method: 'POST', signal: ctl.signal, headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    finally { clearTimeout(timer); }
    j = await res.json().catch(() => ({}));
    if (res.ok) break;
    if ((res.status === 429 || res.status === 503) && n < order.length - 1) continue;
    throw new Error(`HTTP ${res.status} ${j?.error?.code ?? ''} ${String(j?.error?.message ?? '').slice(0, 160)}`);
  }
  if (!res?.ok) throw new Error(`HTTP ${res?.status ?? 0}`);
  const answers: Record<string, Answer> = {};
  for (const [k, q] of Object.entries(questions)) {
    const a = j.answers?.[k];
    if (!a) throw new Error(`no answer for "${k}"`);
    if (q.type === 'yesno') answers[k] = { type: 'yesno', yes: Number(a.noul), confidence: Number(a.confidence) };
    else if (q.type === 'choice') answers[k] = { type: 'choice', choice: String(a.choice), probabilities: a.probabilities ?? {}, confidence: Number(a.confidence) };
    else answers[k] = { type: 'score', score: Number(a.score), probabilities: q.levels.map((_, i) => Number(a.probabilities?.[String(i)] ?? 0)), confidence: Number(a.confidence) };
  }
  const inTokens = Number(j.usage?.total_input_tokens ?? 0);
  const usd = (inTokens * (config.prices[config.decisionModel]?.in ?? 0.1)) / 1e6;
  recordSpend({ purpose: opts.label ?? 'decide', model: config.decisionModel, inTokens, outTokens: 0, usd });
  return { answers: answers as DecideResult<Q>['answers'], via: 'decisions', ms: Date.now() - t0, inTokens, usd };
}

/** The same questions put to the quick model as one JSON answer. Its probabilities are self-reported. */
async function viaQuickModel<Q extends Record<string, Question>>(input: string | DecideBlock[], questions: Q, opts: DecideOptions): Promise<DecideResult<Q>> {
  const t0 = Date.now();
  const parts: Part[] = typeof input === 'string' ? [{ text: input }] : input.map((b) => ('text' in b ? { text: b.text } : 'image' in b ? imagePart(b.image, b.mime ?? 'image/jpeg') : pdfPart(b.pdf)));
  const lines: string[] = [];
  const props: Record<string, object> = {};
  for (const [k, q] of Object.entries(questions)) {
    if (q.type === 'yesno') {
      lines.push(`"${k}" (yes or no): ${q.ask}${q.yes && q.no ? ` Yes means: ${q.yes} No means: ${q.no}` : ''}`);
      props[k] = { type: 'object', properties: { yes: { type: 'boolean' }, sure: { type: 'number' } }, required: ['yes', 'sure'] };
    } else if (q.type === 'choice') {
      lines.push(`"${k}" (pick one id): ${q.ask} Options: ${Object.entries(q.options).map(([id, d]) => `${id} = ${d}`).join('; ')}`);
      props[k] = { type: 'object', properties: { choice: { type: 'string', enum: Object.keys(q.options) }, sure: { type: 'number' } }, required: ['choice', 'sure'] };
    } else {
      lines.push(`"${k}" (level number): ${q.ask} Levels: ${q.levels.map((d, i) => `${i} = ${d}`).join('; ')}`);
      props[k] = { type: 'object', properties: { level: { type: 'integer' }, sure: { type: 'number' } }, required: ['level', 'sure'] };
    }
  }
  const r = await generateJson<Record<string, any>>({
    model: 'quick', label: `${opts.label ?? 'decide'}-fallback`, thinking: 'minimal', temperature: 0, maxTokens: 60 + 40 * lines.length,
    system: 'You answer closed questions about the input. For each question give the answer and "sure": how likely your answer is right, from 0.5 to 1. Answer with JSON only.',
    parts: [...parts, { text: `Questions:\n${lines.join('\n')}` }],
    schema: { type: 'object', properties: props, required: Object.keys(props) },
  });
  const clamp = (x: unknown) => Math.min(0.99, Math.max(0.5, Number(x) || 0.5));
  const answers: Record<string, Answer> = {};
  for (const [k, q] of Object.entries(questions)) {
    const a = r.json?.[k] ?? {};
    const sure = clamp(a.sure);
    if (q.type === 'yesno') answers[k] = { type: 'yesno', yes: a.yes ? sure : 1 - sure, confidence: sure };
    else if (q.type === 'choice') {
      const ids = Object.keys(q.options);
      const choice = ids.includes(a.choice) ? String(a.choice) : ids[0]!;
      const rest = ids.length > 1 ? (1 - sure) / (ids.length - 1) : 0;
      answers[k] = { type: 'choice', choice, probabilities: Object.fromEntries(ids.map((id) => [id, id === choice ? sure : rest])), confidence: sure };
    } else {
      const level = Math.min(q.levels.length - 1, Math.max(0, Math.round(Number(a.level) || 0)));
      const rest = q.levels.length > 1 ? (1 - sure) / (q.levels.length - 1) : 0;
      answers[k] = { type: 'score', score: level, probabilities: q.levels.map((_, i) => (i === level ? sure : rest)), confidence: sure };
    }
  }
  return { answers: answers as DecideResult<Q>['answers'], via: 'fallback', ms: Date.now() - t0, inTokens: r.usage.inTokens, usd: r.usage.costUsd };
}
