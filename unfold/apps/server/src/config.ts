// Runtime configuration. Model ids live here so a deprecation is a one-line change; every model has a fallback.
// Why each step uses the model it does, with the measurements, is in docs/research/models-2026-11.md.
import './env.js';

// The key(s) are read once here. They are then taken out of the environment, because the Google SDK otherwise picks them
// up by itself and warns, for every Vertex client, that it will not use them.
const apiKeys = [
  ...(process.env.GEMINI_API_KEYS || '').split(/[\s,;]+/),
  process.env.GEMINI_API_KEY || '',
].map((k) => k.trim()).filter(Boolean).filter((k, i, a) => a.indexOf(k) === i);
const apiKey = apiKeys[0] || '';
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEYS;

const aiProvider: 'aistudio' | 'vertex' =
  process.env.AI_PROVIDER === 'vertex' ? 'vertex'
  : process.env.AI_PROVIDER === 'aistudio' || apiKeys.length > 0 || process.env.FREE_TIER === '1' ? 'aistudio'
  : 'vertex';
const freeTier = process.env.FREE_TIER === '1' || aiProvider === 'aistudio';
const useAistudioDefaults = aiProvider === 'aistudio';

export type Thinking = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
/** One step's model: the id, the id to use when that one fails, and how hard it thinks (a call may ask for another
 *  level; without either, a call thinks at 'minimal'). */
export type ModelSpec = { id: string; fallback: string; thinking?: Thinking };

const LEVELS: Thinking[] = ['minimal', 'low', 'medium', 'high', 'xhigh'];
/** A step's model. `<ENV>_MODEL` and `<ENV>_THINKING` change it for one process without a code change: that is how
 *  the evaluation moves one step at a time (for example EXTRACT_MODEL=gemini-4-hydrogen EXTRACT_THINKING=low). */
function model(env: string, id: string, fallback: string, thinking?: Thinking): ModelSpec {
  const level = (process.env[`${env}_THINKING`] || '').toLowerCase() as Thinking;
  return { id: process.env[`${env}_MODEL`] || id, fallback: process.env[`${env}_FALLBACK`] || fallback, thinking: LEVELS.includes(level) ? level : thinking };
}

export const config = {
  project: process.env.GCP_PROJECT || 'unfold-app',
  location: process.env.GEMINI_LOCATION || 'global',
  liveLocation: process.env.LIVE_LOCATION || 'us-central1', // gemini-3.8-live is served only from us-central1 for this project (measured 2026-10-10)
  port: Number(process.env.PORT || 8080),
  dataDir: process.env.DATA_DIR || '.data',
  publicBase: process.env.PUBLIC_BASE || '',
  useGcloudToken: process.env.LB_USE_GCLOUD_TOKEN === '1',
  aiProvider,
  freeTier,
  useDecisionsApi: process.env.USE_DECISIONS_API !== '0',
  imageGenEnabled: process.env.IMAGE_GEN_ENABLED === '1' || (aiProvider === 'vertex' && process.env.IMAGE_GEN_ENABLED !== '0'),
  storiesEnabled: process.env.STORIES_ENABLED === '1' || (aiProvider === 'vertex' && process.env.STORIES_ENABLED !== '0'),
  ttsMode: (['auto', 'edge', 'gemini', 'browser', 'off'].includes(process.env.TTS_MODE || '') ? process.env.TTS_MODE : 'auto') as 'auto' | 'edge' | 'gemini' | 'browser' | 'off',
  // Gemini Developer API (AI Studio) keys with automatic rotation/fallback.
  apiKey,
  apiKeys,
  pageWidth: 1000,
  models: {
    // ---- a lesson from a page (pipeline.ts)
    quick: model('QUICK', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.1-flash-lite', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.5-flash-lite', 'minimal'),
    scene: model('SCENE', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.1-flash-lite', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.5-flash-lite', 'low'),
    sceneRich: model('SCENE_RICH', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-hydrogen', useAistudioDefaults ? 'gemini-3-flash-preview' : 'gemini-3.6-flash', 'low'),
    extract: model('EXTRACT', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.6-flash', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.8-flash', 'minimal'),
    verify: model('VERIFY', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.8-flash', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.6-flash', 'low'),
    // ---- around a lesson
    quiz: model('QUIZ', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-hydrogen', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.6-flash', 'minimal'),
    ask: model('ASK', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-hydrogen', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.1-flash-lite', 'minimal'),
    pageScore: model('PAGE_SCORE', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.1-flash-lite', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.5-flash-lite', 'minimal'),
    listen: model('LISTEN', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-3.6-flash', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.8-flash', 'low'),
    image: model('IMAGE', 'gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1'),
    imageRef: model('IMAGE_REF', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'),
    tts: model('TTS', useAistudioDefaults ? 'gemini-3.1-flash-tts-preview' : 'gemini-3.8-flash-lite-tts', useAistudioDefaults ? 'gemini-2.5-flash-preview-tts' : 'gemini-3.8-flash-tts'),
    live: model('LIVE', 'gemini-3.8-live', useAistudioDefaults ? 'gemini-2.5-flash-native-audio-latest' : 'gemini-3.8-live'),
    video: model('VIDEO', 'gemini-omni-1.2-flash', 'gemini-omni-1.1-flash-preview'),
    storyPlan: model('STORY_PLAN', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-argon', 'gemini-3.6-flash', 'medium'),
    storyReview: model('STORY_REVIEW', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-argon', 'gemini-3.6-flash', 'medium'),
    understand: model('UNDERSTAND', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-hydrogen', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-3.6-flash', 'low'),
    deep: model('DEEP', useAistudioDefaults ? 'gemini-flash-lite-latest' : 'gemini-4-carbon', useAistudioDefaults ? 'gemini-3.1-flash-lite-preview' : 'gemini-4-argon', 'low'),
  },
  /** models that only answer through the Gemini Developer API key, not through Vertex */
  apiKeyModels: ['gemini-4-carbon'],
  decisionModel: 'gemini-decision-1',
  /** capture triage (triage.ts) beside the quick read: refuses a dark, blurred, cut-off or non-page photo in about a
   *  second, and shows the page's kind sooner. CAPTURE_TRIAGE=0 turns it off. */
  triage: process.env.CAPTURE_TRIAGE !== '0',
  /** the careful read starts with the quick read, without its language hint (pipeline.ts). EXTRACT_EARLY=0: after it */
  extractEarly: process.env.EXTRACT_EARLY ? process.env.EXTRACT_EARLY !== '0' : !freeTier,
  /** write the quiz in the background as soon as a lesson is saved, so the first reader to open it does not wait for
   *  the quiz model (about 7 s with Hydrogen). QUIZ_WARM=0 turns it off: the quiz is then written when first asked. */
  quizWarm: process.env.QUIZ_WARM !== '0',
  embedModel: process.env.EMBED_MODEL || 'gemini-embedding-2',
  // USD per 1M tokens (standard paid tier, read from the pricing page on 2026-11-18); used for the cost line of each
  // lesson and for the spend ledger. Carbon and Argon double on 2026-12-01; 3.6 and 3.8 Flash double on 2027-01-01.
  prices: {
    'gemini-3.1-flash-lite': { in: 0.25, out: 1.5 },
    'gemini-3.5-flash-lite': { in: 0.3, out: 2.5 },
    'gemini-3.6-flash': { in: 0.75, out: 3.75 },
    'gemini-3.8-flash': { in: 0.75, out: 3.75 },
    'gemini-3.8-flash-lite-tts': { in: 0.5, out: 6 },
    'gemini-3.8-flash-tts': { in: 0.5, out: 9 },
    'gemini-3.1-flash-lite-image': { in: 0.25, out: 30 },
    'gemini-nano-banana-2.1': { in: 1.5, out: 30 },
    'gemini-4-hydrogen': { in: 1.5, out: 7.5 },
    'gemini-4-argon': { in: 2, out: 10 },
    'gemini-4-carbon': { in: 2, out: 10 },
    'gemini-3.1-pro-preview': { in: 2, out: 12 },
    'gemini-decision-1': { in: 0.1, out: 0 },
    'gemini-embedding-2': { in: 0.2, out: 0 },
    // the voice tutor, audio in and audio out (text costs less; this is the upper line, for the spend ledger)
    'gemini-3.8-live': { in: 3, out: 12 },
  } as Record<string, { in: number; out: number }>,
  /** USD for one image sent to the embedding model */
  embedImageUsd: 0.00012,
  voices: {
    narrator: { en: 'Vindemiatrix', hi: 'Vindemiatrix' },
    pool: ['Vindemiatrix', 'Umbriel', 'Sulafat', 'Achird', 'Aoede', 'Charon'],
  },
};
export type ModelKey = keyof typeof config.models;
