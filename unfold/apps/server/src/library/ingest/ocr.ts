// A model reads a page's text when the PDF's own text cannot be used (legacy Hindi fonts, scans).
// The quick model is enough for this: it copies what it sees, it does not need to reason, and its output tokens cost
// a fifth of Hydrogen's.
//
// The answer is plain text, not JSON. Asked for JSON, the quick model ran out of room on dense Hindi pages (measured
// 2026-11-19: hhdv1 ch16 p5 stopped at the 6000-token limit inside the JSON string, so the chapter failed at "text"
// on every try): Devanagari costs several tokens a word, JSON escaping costs more, and a cut-off JSON string cannot be
// used at all, while cut-off plain text can. When the quick model still runs out of room, or starts repeating
// itself, the page is read once more by the extract model (3.6 Flash), which loops less.
import sharp from 'sharp';
import type { LibLanguage } from '@living-book/scene';
import { clientFor, costOf, imagePart, thinkingFor, type Usage } from '../../gemini.js';
import { config, type ModelKey } from '../../config.js';
import { recordSpend } from '../../spend.js';
import { aiCall } from './ai.js';

const SYSTEM = `You copy the text of one printed page of a school textbook, exactly as printed, in reading order.
- Keep the language and script of the page (Hindi in Devanagari, English in Latin letters). Do not translate.
- Columns: read the left column to the end, then the right one. Put a blank line between paragraphs.
- Leave out the running header and footer, page numbers, "Reprint" lines and the watermark.
- Words inside figures only when they are labels a reader needs; skip them otherwise.
- Copy every line once. Never repeat a line that is printed once.
- Answer with the page's text only: no notes, no quotes around it, no markdown. When the page has no text, answer "(no text)".`;

const MAX_TOKENS = 8000;

/** The same line or phrase over and over at the end: the model is looping. Returns the text without the loop. */
export function stripLoop(text: string): { text: string; looped: boolean } {
  const lines = text.split('\n');
  // a line (of some length) that comes back 6 times or more in a row, or within the last lines, is a loop
  let looped = false;
  const out: string[] = [];
  for (const l of lines) {
    const t = l.trim();
    if (t.length >= 4) {
      let run = 0;
      for (let i = out.length - 1; i >= 0 && out.length - i <= 12; i--) if (out[i]!.trim() === t) run++;
      if (run >= 3) { looped = true; continue; }
    }
    out.push(l);
  }
  // a phrase repeated inside one long line ("... और ... और ... और")
  const joined = out.join('\n').replace(/(.{8,80}?)(?:\s*\1){5,}/gsu, (_m, unit: string) => { looped = true; return unit; });
  return { text: joined, looped };
}

async function readOnce(img: Buffer, lang: LibLanguage, model: ModelKey, label: string): Promise<{ text: string; finish: string; usage: Usage }> {
  const m = config.models[model];
  const ai = await clientFor(m.id);
  const t0 = Date.now();
  let text = '', finish = '', usage: any = null;
  const stream = await ai.models.generateContentStream({
    model: m.id,
    contents: [{ role: 'user', parts: [imagePart(img), { text: `This page is written in ${lang === 'hi' ? 'Hindi' : 'English'}.` }] }],
    config: { systemInstruction: SYSTEM, maxOutputTokens: MAX_TOKENS, temperature: 0, thinkingConfig: { thinkingLevel: thinkingFor(m.id, 'minimal') } as any },
  });
  for await (const chunk of stream) {
    text += chunk.text ?? '';
    if (chunk.usageMetadata) usage = chunk.usageMetadata;
    const fr = chunk.candidates?.[0]?.finishReason; if (fr) finish = String(fr);
  }
  const inTokens = usage?.promptTokenCount ?? 0, outTokens = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  const u: Usage = { label, model: m.id, inTokens, outTokens, thoughtTokens: usage?.thoughtsTokenCount ?? 0, costUsd: costOf(m.id, inTokens, outTokens), ms: Date.now() - t0 };
  recordSpend({ purpose: 'ingest-ocr', model: m.id, inTokens, outTokens, usd: u.costUsd });
  return { text, finish, usage: u };
}

const tidy = (s: string) => s.replace(/\r/g, '').replace(/^```[a-z]*\n?|\n?```$/g, '').replace(/\n{3,}/g, '\n\n').trim();

export async function readPageText(jpeg: Buffer, lang: LibLanguage, label: string): Promise<{ text: string; usage: Usage }> {
  const img = await sharp(jpeg).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  let cost = 0;
  let last: { text: string; usage: Usage } | null = null;
  for (const model of ['quick', 'extract'] as const) {
    const r = await aiCall(() => readOnce(img, lang, model, label), { label: `${label} (${model})` });
    cost += r.usage.costUsd;
    // a stop for another reason than "done" or "out of room" (safety, recitation) leaves nothing to trust
    if (r.finish && r.finish !== 'STOP' && r.finish !== 'MAX_TOKENS') { last = last ?? { text: '', usage: r.usage }; continue; }
    const { text, looped } = stripLoop(tidy(r.text));
    const clean = text === '(no text)' ? '' : text;
    last = { text: clean, usage: { ...r.usage, costUsd: cost } };
    if (r.finish !== 'MAX_TOKENS' && !looped) return last;
  }
  // both models ran out of room or looped: what was read, without the loop, is still the best text we have
  return { text: last?.text ?? '', usage: { ...(last?.usage as Usage), costUsd: cost } };
}
