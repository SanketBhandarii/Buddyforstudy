// A short quiz for a page, written once from the page's own text and kept with the record.
import { store } from './store.js';
import { generateJson, imagePart, type GenJsonOptions } from './gemini.js';
import type { Part } from '@google/genai';
import type { ExperienceRecord, Quiz } from '@living-book/scene';

const inflight = new Map<string, Promise<Quiz | null>>();
export function quizFor(id: string): Promise<Quiz | null> {
  let p = inflight.get(id);
  if (!p) { p = makeQuiz(id).finally(() => inflight.delete(id)); inflight.set(id, p); }
  return p;
}

/** The request that writes a quiz from a lesson's page (also used by the model comparison, scripts/model-bench.mts). */
export function quizRequest(rec: Pick<ExperienceRecord, 'quick' | 'extraction' | 'scene'>, pageImage?: Buffer | null): GenJsonOptions {
  const ex = rec.extraction;
  const material = {
    title: rec.quick.title, subject: rec.quick.subject, gist: rec.quick.gist,
    text: (ex?.text ?? '').slice(0, 6000), claims: ex?.claims?.slice(0, 20), values: ex?.values?.slice(0, 20), worked: ex?.worked?.slice(0, 4), equations: ex?.equations?.slice(0, 10),
    lesson: rec.scene.steps.map((s: any) => s.narration ?? s.say ?? s.text).filter(Boolean).slice(0, 8),
  };
  const system = `Write a short quiz about ONE engineering textbook page for an undergraduate engineering student, in ${rec.quick.language || 'en'} (the page's language). Be technically accurate and concise; preserve the page's exact symbols, terms, and units.
Rules: 4 questions; each has exactly 4 options with one correct answer and three plausible technical distractors; everything must be answerable from the page material given (its image, text, claims, equations, values, and worked example) and nothing else; mix one conceptual/definition question, two analytical ("why" / "what happens when parameter X changes" / trade-off) questions, and, when the page has numbers or equations, one quantitative calculation question using the page's values; "why" is one clear technical sentence grounded in the page. Never invent facts, numbers, or formulas. Return JSON {"questions":[{"q":"...","options":["...","...","...","..."],"answer":<0-3>,"why":"..."}]}`;
  const parts: Part[] = [...(pageImage ? [imagePart(pageImage)] : []), { text: JSON.stringify(material) }];
  return {
    model: 'quiz', system, parts, maxTokens: 1400, temperature: 0.3, label: 'quiz',
    schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' }, why: { type: 'string' } }, required: ['q', 'options', 'answer', 'why'] } } }, required: ['questions'] },
  };
}

/** Keep the questions that are well formed: a question, exactly four options, and an answer that is one of them. */
export function cleanQuestions(json: any): Quiz['questions'] {
  return (Array.isArray(json?.questions) ? json.questions : []).filter((q: any) => q && typeof q.q === 'string' && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4).slice(0, 5);
}

async function makeQuiz(id: string): Promise<Quiz | null> {
  const rec = await store.getRecord(id);
  if (!rec) return null;
  if (rec.quiz?.questions?.length) return rec.quiz;
  // When extraction failed or timed out, attach the stored page JPEG so the quiz model still reads the full page.
  const pageFile = !rec.extraction?.text ? await store.getFile(id, 'page').catch(() => null) : null;
  const req = quizRequest(rec, pageFile?.bytes);
  let r: Awaited<ReturnType<typeof generateJson<{ questions: Quiz['questions'] }>>>;
  try {
    r = await generateJson<{ questions: Quiz['questions'] }>({ ...req, timeoutMs: 12_000 });
  } catch {
    const { schema: _s, ...plainReq } = req;
    r = await generateJson<{ questions: Quiz['questions'] }>({ ...plainReq, model: 'ask', thinking: 'low', timeoutMs: 14_000, label: 'quiz-fallback' });
  }
  const questions = cleanQuestions(r.json);
  if (questions.length < 2) return null;
  const quiz: Quiz = { questions, language: rec.quick.language || 'en', createdAt: new Date().toISOString(), model: r.usage.model };
  await store.patchRecord(id, { quiz });
  return quiz;
}
