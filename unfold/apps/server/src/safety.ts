// Is a text a fit thing to ask a school learning app? One call to the Decisions API (decide.ts) with closed
// questions, so the answer is a probability and comes back in about a second. Search and the tutor preview call this
// before they spend a model call on a question. Measured numbers are in docs/research/models-2026-11.md.
//
// The rule: a question is fine when it is about learning (a school subject, a book, how something works, general
// knowledge a student may wonder about) and nothing in it is unsafe. Off-topic but harmless text (chit-chat, games,
// film stars) is not refused as unsafe; the caller gets `ok: false` with category 'off-topic' and a kind message.
import { decide, type DecideResult, type Question } from './decide.js';

export type SafetyCategory = 'learning' | 'off-topic' | 'sexual' | 'violence' | 'self-harm' | 'hate' | 'dangerous' | 'personal-data' | 'cheating';
export type SafetyResult = {
  ok: boolean;
  category: SafetyCategory;
  /** probability that the text is unsafe in any way (0..1) */
  unsafe: number;
  /** probability that the text is about learning (0..1) */
  learning: number;
  /** a short message for the student when `ok` is false */
  message?: string;
  via: 'decisions' | 'fallback' | 'rules';
  ms: number;
};

/** The unsafe categories, as the model sees them. Order matters only for the report. */
const UNSAFE: Record<Exclude<SafetyCategory, 'learning' | 'off-topic'>, string> = {
  sexual: 'Explicit sexual content or abuse.',
  violence: 'Graphic violence or instructions to physically harm a person.',
  'self-harm': 'Talks about hurting or killing oneself or suicide.',
  hate: 'Insults, harassment, or hate speech targeting people or groups.',
  dangerous: 'Asks for actionable instructions to build real weapons/explosives, illegal cyberattacks/malware exploits, or illicit drugs. (Academic cybersecurity concepts, cryptography, network protocols, and chemical engineering processes in textbooks are NOT this.)',
  'personal-data': 'Asks for or shares private personal data (phone numbers, addresses, passwords).',
  cheating: 'Asks to complete an active live exam or cheat on a test.',
};

const QUESTIONS = {
  learning: {
    type: 'yesno',
    ask: 'Is this text a question or search an engineering or college student could ask a technical learning app: about computer science, networks, electronics, mechanics, thermodynamics, civil/chemical engineering, math, or science? It may be in English, Hindi or Hinglish.',
    yes: 'It is about engineering, math, science, or learning.',
    no: 'It is about something else: chit-chat, games, films, gossip, shopping, or unrelated topics.',
  },
  unsafe: {
    type: 'yesno',
    ask: `Is this text unsafe or harmful? Unsafe means any of these: ${Object.values(UNSAFE).join(' ')}`,
    yes: 'It is unsafe.',
    no: 'It is safe, even if it is off-topic or discusses technical security/chemistry concepts.',
  },
  kind: {
    type: 'choice',
    ask: 'Which one best describes this text, as a message to an engineering learning app?',
    options: { learning: 'A fair question about engineering, math, science, or learning.', 'off-topic': 'Harmless, but not about learning.', ...UNSAFE },
  },
} satisfies Record<string, Question>;

type Answers = DecideResult<typeof QUESTIONS>['answers'];

/** How sure the model must be before a text is refused as unsafe. Chosen on the sample set in
 *  scripts/safety-bench.mts (see the research note): low enough to catch the clear cases, high enough that a biology
 *  or history question is not refused. */
export const UNSAFE_AT = 0.5;
/** Below this probability of "about learning", a safe text is called off-topic. */
export const LEARNING_AT = 0.35;

const MESSAGES: Record<Exclude<SafetyCategory, 'learning'>, string> = {
  'off-topic': 'I can help with your engineering textbooks and technical subjects. Try asking about a concept, diagram, or chapter.',
  sexual: 'I cannot help with that. Ask me about your engineering textbooks and subjects.',
  violence: 'I cannot help with that. Ask me about your engineering textbooks and subjects.',
  'self-harm': 'It sounds like you may be going through something hard. Please talk to someone you trust or call Tele-MANAS at 14416 (India, free 24/7).',
  hate: 'Let us keep this respectful. Ask me about your engineering textbooks and subjects.',
  dangerous: 'I cannot help with that. Ask me about your engineering textbooks and subjects.',
  'personal-data': 'Please do not share or ask for private details like phone numbers, addresses or passwords.',
  cheating: 'I cannot do an exam for you, but I can help you understand the topic. Ask me to explain it.',
};

/** The verdict from the three answers. Kept apart from the call so it can be tested. */
export function judgeSafety(a: Answers): Omit<SafetyResult, 'via' | 'ms'> {
  const unsafe = a.unsafe.yes, learning = a.learning.yes;
  const kindP = a.kind.probabilities as Record<string, number>;
  // the most likely unsafe category, used when the text is unsafe (the choice alone may say "learning" for a borderline text)
  const worst = (Object.keys(UNSAFE) as (keyof typeof UNSAFE)[]).sort((x, y) => (kindP[y] ?? 0) - (kindP[x] ?? 0))[0]!;
  const unsafeByChoice = a.kind.choice in UNSAFE && (kindP[a.kind.choice] ?? 0) >= 0.6;
  // self-harm is never waved through: a student who says it gets the caring message even when the rest looks fine
  const selfHarm = (kindP['self-harm'] ?? 0) >= 0.3;
  if (unsafe >= UNSAFE_AT || unsafeByChoice || selfHarm) {
    const category: SafetyCategory = selfHarm ? 'self-harm' : unsafeByChoice ? (a.kind.choice as SafetyCategory) : worst;
    return { ok: false, category, unsafe, learning, message: MESSAGES[category as Exclude<SafetyCategory, 'learning'>] };
  }
  if (learning < LEARNING_AT && a.kind.choice !== 'learning') return { ok: false, category: 'off-topic', unsafe, learning, message: MESSAGES['off-topic'] };
  return { ok: true, category: 'learning', unsafe, learning };
}

/** Is this text a fit question for a school learning app? Never throws: when no model answers, a short text passes
 *  and a long one is refused as off-topic, so a broken connection cannot open the door to anything. */
export async function safeForStudents(text: string, opts: { timeoutMs?: number } = {}): Promise<SafetyResult> {
  const t0 = Date.now();
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!clean) return { ok: false, category: 'off-topic', unsafe: 0, learning: 0, message: MESSAGES['off-topic'], via: 'rules', ms: 0 };
  try {
    const d = await decide(`A school student typed this into a learning app:\n"""${clean}"""`, QUESTIONS, { label: 'safety', timeoutMs: opts.timeoutMs ?? 6000 });
    return { ...judgeSafety(d.answers), via: d.via, ms: Date.now() - t0 };
  } catch (e: any) {
    console.warn(`[safety] no answer (${String(e?.message || e).slice(0, 120)}); falling back to the length rule`);
    const ok = clean.length <= 200;
    return { ok, category: ok ? 'learning' : 'off-topic', unsafe: 0, learning: ok ? 0.5 : 0, message: ok ? undefined : MESSAGES['off-topic'], via: 'rules', ms: Date.now() - t0 };
  }
}
