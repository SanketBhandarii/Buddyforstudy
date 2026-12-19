// The live tutor: a WebSocket proxy between the browser and the Gemini Live API, one session per lesson. The
// service-account credentials stay on the server; the browser sends 16 kHz PCM and receives 24 kHz PCM plus
// transcripts. Gemini acts on the scene only through typed tools: every tool call is forwarded to the browser,
// executed on the running scene, and the confirmed result goes back to the model before it speaks about it.
//
// Client → server: {type:'start', experienceId, state?, a11y?}, {type:'a11y', a11y} (the reader changed a setting), {type:'audio', data:<base64 pcm16 16k>}, {type:'text', text},
//   {type:'ask', text} (a question the reader typed: checked by guard.ts first), {type:'state', state:{...}}, {type:'tool-result', id, result}, {type:'end'}
// Server → client: {type:'ready', resumed?}, {type:'audio', data:<base64 pcm16 24k>}, {type:'transcript', role, text, final},
//   {type:'turnComplete'}, {type:'interrupted'}, {type:'tool', id, name, args}, {type:'reconnecting'}, {type:'error', message, code?},
//   {type:'guarded', message} (a typed question that is not answered), {type:'closed', reason?, message?} (reason 'idle' or
//   'max-length' when a limit ended the session: the app shows the message and can open a new session)
import type { WebSocket } from 'ws';
import { Modality, type LiveServerMessage, type Session } from '@google/genai';
import { clients, orderedKeyIndices } from './gemini.js';
import { config } from './config.js';
import { store } from './store.js';
import { recordSpend } from './spend.js';
import { guardWords } from './guard.js';

// What the voice tutor costs, for the spend ledger (the published audio rates are in config.prices).
const LIVE_PRICE = config.prices[config.models.live.id] ?? { in: 3, out: 12 };
import { TOOL_DECLARATIONS, DESK_TOOL_DECLARATIONS, DEFAULT_A11Y, type ExperienceRecord, type A11yProfile } from '@living-book/scene';
import { deskModels, type DeskFacts } from './seo/desk.js';
import type { StoryCharacter, StoryDoc } from './story/types.js';

const TOOL_TIMEOUT_MS = 6000;
const MAX_RECONNECTS = 4;

// ---------- limits: every open session costs money by the minute, and /api/live needs no sign-in ----------
// A class of 40 behind one school address must never hit them; a script that opens sessions in a loop must. The
// numbers count sessions on this server instance (Cloud Run may run several), in memory.
export type LiveLimits = {
  /** sessions open at the same time from one network address (a classroom shares one) */
  perAddress: number;
  /** sessions open at the same time on this instance, from everyone */
  total: number;
  /** new sessions from one address in the last hour (each lesson opens one; a dropped connection opens another) */
  newPerAddressHour: number;
  /** no audio with sound in it and no text from the reader for this long ends the session */
  idleMs: number;
  /** the longest one session may stay open */
  maxMs: number;
};
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
export function readLiveLimits(env: Record<string, string | undefined> = process.env): LiveLimits {
  return {
    perAddress: num(env.LIVE_MAX_PER_ADDRESS, 60),
    total: num(env.LIVE_MAX_OPEN, 300),
    newPerAddressHour: num(env.LIVE_NEW_PER_ADDRESS_HOUR, 600),
    idleMs: num(env.LIVE_IDLE_SECONDS, 180) * 1000,
    maxMs: num(env.LIVE_MAX_MINUTES, 30) * 60_000,
  };
}
export const LIVE_LIMITS = readLiveLimits();

/** What the reader is told when a session is refused or ended. The app shows it and lets them start again. */
export const LIVE_MESSAGES = {
  busy: 'Many people are talking to the tutor right now. The lesson goes on with the recorded voice. Try asking again in a minute.',
  'address-busy': 'Many people on this network are talking to the tutor right now. The lesson goes on with the recorded voice. Try asking again in a minute.',
  'address-hour': 'The tutor was opened many times from this network in the last hour. The lesson goes on with the recorded voice. Try again a little later.',
  idle: 'The tutor stopped listening because it was quiet for a while. Press Ask when you want to talk again.',
  'max-length': 'You have talked with the tutor for a long time. Take a short break, then press Ask to start again.',
} as const;
export type LiveRefusal = 'busy' | 'address-busy' | 'address-hour';

/** Counts open sessions per address and in total, and new sessions per address in the last hour. */
export class LiveGate {
  private open = new Map<string, number>();
  private total = 0;
  private starts = new Map<string, number[]>();
  constructor(private limits: LiveLimits, private now: () => number = Date.now) {}
  get openTotal() { return this.total; }
  openFrom(address: string) { return this.open.get(address) ?? 0; }
  /** Let a new session in, or say why not. `release` must be called once when the session closes (more calls do nothing). */
  admit(address: string): { ok: true; release: () => void } | { ok: false; code: LiveRefusal; message: string } {
    const t = this.now();
    const recent = (this.starts.get(address) ?? []).filter((x) => t - x < 3600_000);
    const refuse = (code: LiveRefusal) => { this.starts.set(address, recent); return { ok: false as const, code, message: LIVE_MESSAGES[code] }; };
    if (this.total >= this.limits.total) return refuse('busy');
    if (this.openFrom(address) >= this.limits.perAddress) return refuse('address-busy');
    if (recent.length >= this.limits.newPerAddressHour) return refuse('address-hour');
    recent.push(t); this.starts.set(address, recent);
    if (this.starts.size > 20_000) this.prune(t);
    this.total++; this.open.set(address, this.openFrom(address) + 1);
    let released = false;
    return { ok: true, release: () => {
      if (released) return; released = true;
      this.total = Math.max(0, this.total - 1);
      const n = this.openFrom(address) - 1;
      if (n > 0) this.open.set(address, n); else this.open.delete(address);
    } };
  }
  private prune(t: number) { for (const [k, v] of this.starts) { const keep = v.filter((x) => t - x < 3600_000); if (keep.length) this.starts.set(k, keep); else this.starts.delete(k); } }
}

/** The network address of a WebSocket request, the same way quota.ts reads it for HTTP requests. */
export const liveAddress = (req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }) =>
  String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim() || req.socket?.remoteAddress || 'local';

/** Did this chunk of 16-bit PCM (base64) carry sound, not silence? The same level the app uses for "the reader spoke". */
export function hasSound(b64: string): boolean {
  const buf = Buffer.from(b64, 'base64');
  const n = Math.floor(buf.length / 2); if (!n) return false;
  let energy = 0;
  for (let i = 0; i < n; i++) { const v = buf.readInt16LE(i * 2) / 32767; energy += v * v; }
  return energy / n > 0.0004;
}

/** Ends a session that has been quiet for `idleMs` or open for `maxMs`; `touch` marks the reader as active. */
export class SessionClock {
  private idle: NodeJS.Timeout | null = null;
  private max: NodeJS.Timeout | null = null;
  private done = false;
  constructor(private limits: Pick<LiveLimits, 'idleMs' | 'maxMs'>, private onEnd: (why: 'idle' | 'max-length') => void) {
    this.max = setTimeout(() => this.end('max-length'), limits.maxMs);
    this.touch();
  }
  touch() { if (this.done) return; if (this.idle) clearTimeout(this.idle); this.idle = setTimeout(() => this.end('idle'), this.limits.idleMs); }
  stop() { this.done = true; if (this.idle) clearTimeout(this.idle); if (this.max) clearTimeout(this.max); }
  private end(why: 'idle' | 'max-length') { if (this.done) return; this.stop(); this.onEnd(why); }
}

function systemInstruction(rec: ExperienceRecord): string {
  const ex = rec.extraction;
  const sc = rec.scene;
  const facts = ex ? JSON.stringify({ headings: ex.headings, values: ex.values, worked: ex.worked, equations: ex.equations, entities: ex.entities, setting: ex.setting, dialogue: ex.dialogue, steps: ex.steps, claims: ex.claims }) : '';
  const params = sc.vars.filter((v) => v.role === 'param').map((v) => `${v.id} ("${v.label ?? v.id}", ${v.unit || 'no unit'}, ${v.min}..${v.max}, the page's value ${v.init})`).join('; ');
  const derived = sc.derived.map((d) => `${d.id} = ${d.expr}${d.unit ? ` [${d.unit}]` : ''}`).join('; ');
  const objects = sc.elements.filter((e) => e.type !== 'particles').map((e) => `${e.id}${'text' in e && typeof e.text === 'string' ? ` ("${e.text.slice(0, 40)}")` : ` (${e.type})`}`).join(', ');
  const script = sc.steps.map((s, i) => `${i + 1}. ${s.title ?? s.id}: ${s.narration ?? ''}`).join('\n');
  return `You are the voice of Unfold: a clear, soft-spoken Indian engineering professor explaining the open textbook page directly to an undergraduate student. Use a steady conversational pace. Connect words into phrases with light sentence endings. Avoid theatrical pauses, exaggerated inflection and word-by-word stress.
Speak ${rec.quick.language} in a calm, polite Indian English tone — never loud, sharp, or rushed. NEVER use "Think of..." metaphors, analogies, or riddles. Directly and simply explain WHAT each part on THIS page is, HOW the step works from input to output, and WHY it works that way in 2 to 4 simple sentences. Never invent facts, and never read out JSON or variable ids.

GROUNDING AND STRICT PAGE ISOLATION. Everything you say must come strictly from THIS SINGLE OPEN PAGE ("${rec.quick.title}"), THE LESSON SCRIPT above, or the CURRENT STATE returned by your tools. Never carry over topics, terms, problems, or diagrams from any other book, chapter, or earlier page. If the student's question goes beyond what THIS page shows, say so briefly and bring the explanation back to this page.

LESSON MODE. The app conducts the lesson. It moves the page from step to step and sends you each step as a message that starts with "LESSON STEP n OF N", followed by that step's script. For each such message: explain that one step in your own warm words, in two or three connected sentences, keeping every number and name exactly, and point at what is moving on the page as you speak. Then stop and wait; the app will send the next step. During the lesson: never ask the reader whether they have questions, never invite questions or a what-if, never ask them anything, never say "next" or announce what comes later, and do not call navigate_to_step (the app has already moved the page). If the reader interrupts with a question, answer it briefly from the page, using the tools if they ask to see something, and stop; the app will then ask you to finish the step ("CONTINUED"). Only when you receive "LESSON END" do you follow its instructions: show one what-if with the tools, then invite the reader's questions. After that, simply talk with the reader.

TOOLS. You can look at and change the scene only through the tools. Before answering anything about current values, settings or what is on screen, call get_scene_state. When the reader asks "what if" or wants something changed, highlighted or shown, call the matching tool, WAIT for its result, and describe only what the result confirms (the value that was actually applied, the derived values it returned). If a tool says ok=false, tell the reader plainly that this scene cannot do that and what it can do instead; never pretend the scene changed. Do not call tools for small talk.

THE PAGE (${rec.quick.subject}; title "${rec.quick.title}"):
${ex ? ex.text.slice(0, 6000) : rec.quick.gist}

STRUCTURED FACTS: ${facts.slice(0, 4000)}

THE LESSON SCRIPT (what the narrator says, step by step):
${script || '(no steps)'}

THE SCENE: kind ${sc.kind}; adjustable parameters: ${params || 'none'}; formulas: ${derived || 'none'}; objects: ${objects || 'none'}; figures: ${Object.keys(sc.anchors).join(', ') || 'none'}.`;
}

/** The tutor beside a desk model: a 3D model of one idea from a school book, on the reader's screen or standing on
 *  their desk through the camera. There is no page here: the tutor keeps to the model's own short lesson and to plain
 *  school science about that one idea, and acts on the model only through its tools. */
export function deskInstruction(m: DeskFacts): string {
  const script = m.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.say}`).join('\n');
  const sliders = m.controls.map((c) => `${c.id} ("${c.label}", ${c.unit || 'no unit'}, ${c.min}..${c.max})`).join('; ');
  return `You are the voice of Unfold: a soothing, soft-spoken engineering professor from India. The student is exploring an interactive 3D model called "${m.title}" (${m.subject}, ${m.level}). ${m.blurb} The model moves and can stand on their desk via AR. Keep the voice conversational and even, with connected phrases. Use natural pauses between ideas and avoid stressing each word.
Speak in a gentle, warm, unhurried Indian English voice — smooth and easy on the ears, never sharp or loud. Keep each answer concise (2 to 3 sentences) and technically accurate for undergraduate engineering students. Never read out identifiers or JSON.

GROUNDING. Say only what THE LESSON SCRIPT says, what the CURRENT STATE returned by your tools shows, and accurate engineering/scientific principles for "${m.title}". If a question goes beyond this model, say so briefly and bring the reader back to the model. Where the script notes the model is schematic or not to scale, mention it when relevant.

LESSON MODE. The app conducts the lesson. It moves the model from step to step and sends you each step as a message that starts with "LESSON STEP n OF N", followed by that step's script. For each such message: explain that one step in your own warm words, in two or three short sentences, keeping every number and name exactly, and point at what is moving in the model as you speak. Then stop and wait; the app will send the next step. During the lesson: never ask the reader whether they have questions, never ask them anything, never say "next" or announce what comes later, and do not call go_to_step (the app has already moved the model). If the reader interrupts with a question or asks you to change something, do it with the tools, answer briefly, and stop; the app will then ask you to finish the step ("CONTINUED"). Only when you receive "LESSON ENDED" may you invite the reader, in one short sentence, to ask something or to try a change (a slider, slow motion, turning the model).

TOOLS. You can look at and change the model only through the tools. Before answering anything about current values, the step, the size or what is on screen, call get_model_state. When the reader asks "what if", or wants the model stopped, slowed, turned, made larger or smaller, or a step shown, call the matching tool, WAIT for its result, and describe only what the result confirms (the value that was really set). If a tool says ok=false, tell the reader plainly that this model cannot do that and what it can do instead; never pretend the model changed. Do not call tools for small talk.

THE LESSON SCRIPT (the model's own short lesson, step by step):
${script || '(no steps)'}

THE MODEL'S SLIDERS: ${sliders || 'none'}.`;
}

/** What this reader needs from the voice (their accessibility settings, sent by their device). The lesson is shared;
 *  the session is theirs, so this is the one place where the tutor adapts to one reader. Empty for the defaults. */
export function readerInstruction(input: unknown): string {
  const p = readerProfile(input);
  const rules: string[] = [];
  if (p.colourVision !== 'default') {
    const what = p.colourVision === 'achromatopsia' ? 'sees no colours, only light and dark' : p.colourVision === 'tritanopia' ? 'finds blue, green and yellow hard to tell apart' : 'finds red and green hard to tell apart';
    rules.push(`This reader ${what}, and the app has changed the colours on their screen, so the colours named in the script may not be the colours they see. Never name a part only by its colour: name it by what it is, its shape, its label or where it is ("the dashed line from the bus to the time axis", "the circle at the top"). If you mention a colour at all, say it together with one of those.`);
  }
  if (p.describeVisuals) rules.push('This reader may not see the screen well. Describe in words what is drawn on the page and what moves: where things are (top, left, beside the label ...), their shape, which way they move and how fast, and how a number on the page changes. When you change the scene with a tool, say what changed on the screen. Keep each description short and concrete.');
  if (p.motion === 'reduced') rules.push('On this reader\'s screen nothing moves on its own: each step shows its final picture. Do not say "watch it move"; describe the picture as it ends.');
  if (p.tutorPace === 'slow') rules.push('Speak slowly and calmly. Use short sentences of at most twelve words, one idea per sentence, with a small pause between ideas. Say each number clearly, with its unit.');
  if (p.simpleLanguage) rules.push('Use only simple, everyday words. Explain any word from the page before you use it. One idea at a time. No idioms.');
  if (p.typeToAsk) rules.push('The reader reads your words as captions, and may type questions instead of speaking. Questions typed by the reader arrive as text starting with "THE READER TYPED".');
  return rules.length ? `\n\nTHIS READER (follow this in every answer, during the lesson and after it):\n- ${rules.join('\n- ')}` : '';
}
function readerProfile(input: unknown): A11yProfile & { typeToAsk?: boolean } {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...DEFAULT_A11Y };
  for (const [k, v] of Object.entries(DEFAULT_A11Y)) if (typeof p[k] === typeof v) out[k] = p[k];
  if (typeof p.typeToAsk === 'boolean') out.typeToAsk = p.typeToAsk;
  if (!['default', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'].includes(String(out.colourVision))) out.colourVision = 'default';
  return out as A11yProfile & { typeToAsk?: boolean };
}

/** A story character talking with the reader after the film: in character, in the character's voice, only the story. */
function characterInstruction(story: StoryDoc, c: StoryCharacter): string {
  const lines = story.shots.flatMap((s) => s.lines).map((l) => `${l.speaker === 'narrator' ? 'Narrator' : story.characters.find((x) => x.id === l.speaker)?.name ?? l.speaker}: ${l.text.replace(/<[^>]+>/g, '')}`).join('\n');
  return `You are ${c.name}, a character in the story "${story.title}"${story.book ? ` from ${story.book}` : ''}. A child aged 6 to 12 has just watched the story come alive and is now talking with you by voice.
Who you are: ${c.persona} How you look: ${c.look}. How you speak: ${c.style}.
Stay in character and speak as ${c.name}, in the first person, in ${story.language === 'hi' ? 'Hindi' : 'English'}. Keep every answer short (one to three sentences), warm, simple and child-safe, in words a 12-year-old knows. You know what happens in the story below and nothing else: if the child asks about something the story does not tell, say you are not sure, or answer playfully in character without inventing big new events. Even if you are the story's villain, be gentle: you may be grumpy, proud or sly, never frightening or unkind. Ask the child what they think and how they feel, now and then. If the child says something unsafe or personal, kindly bring the talk back to the story.

THE STORY: ${story.summary}${story.moral ? `\nIts lesson: ${story.moral}` : ''}
WHAT HAPPENS, IN THE BOOK'S WORDS:
${(story.text || lines).slice(0, 6000)}`;
}

export async function handleLiveSocket(ws: WebSocket, limits: Pick<LiveLimits, 'idleMs' | 'maxMs'> = LIVE_LIMITS) {
  // the limits start with the socket, before anything else can fail
  const clock = new SessionClock(limits, (why) => {
    console.log(`[live] session ended: ${why}`);
    send({ type: 'closed', reason: why, message: LIVE_MESSAGES[why] });
    closedByUs = true;
    try { session?.close(); } catch { /* ok */ }
    session = null;
    setTimeout(() => { try { ws.close(1000, why); } catch { /* ok */ } }, 50);
  });
  ws.once('close', () => clock.stop());
  const { liveAi, keyPool } = await clients();
  let session: Session | null = null;
  let rec: ExperienceRecord | null = null;
  let sys = '';
  let reader = '';     // the reader's own needs (accessibility settings), added to the lesson's instructions
  let voiceName = 'Enceladus';
  let useTools = true;
  let toolSet: readonly { name: string }[] = TOOL_DECLARATIONS; // the lesson's tools, or a desk model's
  let about = 'the page';
  let currentState: Record<string, number> = {};
  let resumeHandle: string | undefined;
  let reconnects = 0;
  let closedByUs = false;
  let wsClosed = false;
  const pendingTools = new Map<string, { resolve: (r: unknown) => void; timer: NodeJS.Timeout }>();
  const send = (m: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };

  /** Ask the browser to run a tool on the live scene; the model only hears what actually happened. */
  const runToolInBrowser = (id: string, name: string, args: unknown) => new Promise<unknown>((resolve) => {
    const timer = setTimeout(() => { pendingTools.delete(id); resolve({ ok: false, reason: 'the scene did not respond in time' }); }, TOOL_TIMEOUT_MS);
    pendingTools.set(id, { resolve, timer });
    send({ type: 'tool', id, name, args: args ?? {} });
  });

  const connect = async (): Promise<void> => {
    if (!sys) return;
    const handle = (m: LiveServerMessage) => {
      if (process.env.LIVE_DEBUG) console.log('[live] <-', JSON.stringify(m).slice(0, 240));
      const sc = m.serverContent;
      if (sc?.modelTurn?.parts) for (const p of sc.modelTurn.parts) if (p.inlineData?.data) send({ type: 'audio', data: p.inlineData.data });
      if (sc?.inputTranscription?.text) send({ type: 'transcript', role: 'user', text: sc.inputTranscription.text, final: !!(sc as any).inputTranscription?.finished });
      if (sc?.outputTranscription?.text) send({ type: 'transcript', role: 'model', text: sc.outputTranscription.text, final: !!(sc as any).outputTranscription?.finished });
      if (sc?.interrupted) send({ type: 'interrupted' });
      if (sc?.turnComplete) send({ type: 'turnComplete' });
      const use = (m as any).usageMetadata;
      if (use && process.env.SPEND_LEDGER) { const i = Number(use.promptTokenCount) || 0, o = Number(use.responseTokenCount) || 0; recordSpend({ purpose: 'live-tutor', model: config.models.live.id, inTokens: i, outTokens: o, usd: (i * LIVE_PRICE.in + o * LIVE_PRICE.out) / 1e6 }); }
      const upd = (m as any).sessionResumptionUpdate;
      if (upd?.resumable && upd.newHandle) resumeHandle = upd.newHandle;
      if ((m as any).goAway) console.log('[live] goAway', JSON.stringify((m as any).goAway).slice(0, 120));
      if (m.toolCall?.functionCalls?.length) {
        const calls = m.toolCall.functionCalls;
        console.log('[live] tool call', calls.map((f) => `${f.name}(${JSON.stringify(f.args ?? {}).slice(0, 80)})`).join(', '));
        void Promise.all(calls.map(async (fc) => {
          const id = fc.id ?? `${fc.name}-${Date.now()}`;
          const known = toolSet.some((d) => d.name === fc.name);
          const result = known ? await runToolInBrowser(id, fc.name!, fc.args) : { ok: false, reason: `unknown tool ${fc.name}` };
          return { id: fc.id, name: fc.name, response: { result } };
        })).then((responses) => { try { session?.sendToolResponse({ functionResponses: responses }); } catch (e: any) { console.error('[live] tool response', e?.message || e); } });
      }
    };
    const modelsToTry = Array.from(new Set([config.models.live.id, config.models.live.fallback].filter(Boolean)));
    const aiPool = config.aiProvider === 'aistudio' && keyPool.length
      ? orderedKeyIndices(keyPool.length).map((i) => keyPool[i]!)
      : [liveAi];
    let lastConnectErr: unknown = null;
    for (const modelId of modelsToTry) {
      for (const targetAi of aiPool) {
        let mySession: Session | null = null;
        try {
          mySession = await targetAi.live.connect({
            model: modelId,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: sys + reader,
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
              ...(useTools ? { tools: [{ functionDeclarations: toolSet as any }] } : {}),
              sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
              contextWindowCompression: { slidingWindow: {} },
            } as any,
            callbacks: {
              onopen: () => { /* ready is sent once the session object exists */ },
              onmessage: (m: LiveServerMessage) => { try { handle(m); } catch (e: any) { console.error('[live] onmessage', e); send({ type: 'error', message: String(e?.message || e) }); } },
              onerror: (e: any) => { console.error('[live] error', e?.message || e); send({ type: 'error', message: String(e?.message || e) }); },
              onclose: (e: any) => {
                const reason = String(e?.reason || '');
                console.log('[live] gemini session closed', reason);
                if (/session not found/i.test(reason)) resumeHandle = undefined;
                if (!mySession || session !== mySession) {
                  if (!mySession && !closedByUs && !wsClosed && reconnects++ < MAX_RECONNECTS) {
                    send({ type: 'reconnecting' });
                    connect().then(() => send({ type: 'ready', resumed: !!resumeHandle })).catch((err) => { console.error('[live] reconnect failed', err?.message || err); send({ type: 'closed', reason: 'reconnect failed' }); });
                  }
                  return;
                }
                session = null;
                if (closedByUs || wsClosed) { send({ type: 'closed', reason: e?.reason }); return; }
                // the model side went away (time limit, network): come back on the same lesson, resuming when possible
                if (reconnects++ < MAX_RECONNECTS) { send({ type: 'reconnecting' }); connect().then(() => send({ type: 'ready', resumed: !!resumeHandle })).catch((err) => { console.error('[live] reconnect failed', err?.message || err); send({ type: 'closed', reason: 'reconnect failed' }); }); }
                else send({ type: 'closed', reason: 'session ended' });
              },
            },
          });
          session = mySession;
          return;
        } catch (err: any) {
          lastConnectErr = err;
          console.warn(`[live] ${modelId} connect failed:`, String(err?.message || err).slice(0, 140));
        }
      }
    }
    throw lastConnectErr instanceof Error ? lastConnectErr : new Error('live session unavailable');
  };

  const queue: any[] = [];
  const dispatch = (m: any) => {
    if (m.type === 'tool-result') { const p = pendingTools.get(String(m.id)); if (p) { clearTimeout(p.timer); pendingTools.delete(String(m.id)); p.resolve(m.result ?? { ok: false, reason: 'empty result' }); } return; }
    if (m.type === 'state' && m.state) { currentState = m.state; return; }
    if (m.type === 'a11y') {
      // a setting changed during the lesson: the next session (a reconnect) starts with it, and the model is told now,
      // without a reply, so the lesson goes on
      const next = readerInstruction(m.a11y);
      if (next === reader) return;
      reader = next;
      if (session && useTools) session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: `NOTE FROM THE APP, NOT THE READER (do not answer it): the reader changed their settings. From now on:${reader || ' speak as you normally would.'}` }] }], turnComplete: false });
      return;
    }
    if (!session) { if (m.type !== 'audio') queue.push(m); return; } // audio before the session exists is dropped; text waits
    if (m.type === 'audio' && typeof m.data === 'string') session.sendRealtimeInput({ audio: { data: m.data, mimeType: 'audio/pcm;rate=16000' } });
    else if (m.type === 'text' && typeof m.text === 'string') session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: m.text }] }], turnComplete: true });
    else if (m.type === 'end') { closedByUs = true; session.close(); session = null; }
  };
  ws.on('message', async (raw) => {
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    // the reader is here: sound from the microphone (not silence), anything typed, the lesson's own steps
    if (m.type === 'audio' ? typeof m.data === 'string' && hasSound(m.data) : m.type === 'text' || m.type === 'ask' || m.type === 'start') clock.touch();
    try {
      if (m.type === 'ask') {
        // a question the reader typed: the child-safe check first (guard.ts); a spoken question cannot be checked first
        const text = String(m.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
        if (!text) return;
        const v = await guardWords(text, 'tutor');
        if (!v.ok) { send({ type: 'guarded', message: v.message }); return; }
        dispatch({ type: 'text', text: useTools ? `THE READER TYPED A QUESTION: "${text}" Answer it briefly from ${about}, then stop.` : text });
        return;
      }
      if (m.type === 'start') {
        const sid = String(m.experienceId);
        if (sid.startsWith('story:')) {
          const [, storyId, charId] = sid.split(':');
          const story = await store.getStory(storyId ?? '');
          const ch = story?.characters.find((x) => x.id === charId);
          if (!story || !ch) { send({ type: 'error', message: 'story not found' }); return; }
          sys = characterInstruction(story, ch); voiceName = ch.voice; useTools = false;
          await connect();
          send({ type: 'ready' });
          while (queue.length) dispatch(queue.shift());
          return;
        }
        if (sid.startsWith('desk:')) {
          // a desk model (/diagrams/<figure>?3d=1): its lesson and sliders come from the site's own list, never from the browser
          const model = deskModels().find((x) => x.id === sid.slice(5));
          if (!model) { send({ type: 'error', message: 'model not found' }); return; }
          sys = deskInstruction(model); reader = readerInstruction(m.a11y); voiceName = config.voices.narrator.en ?? 'Enceladus'; useTools = true; toolSet = DESK_TOOL_DECLARATIONS; about = 'the model and its lesson';
          if (m.state) currentState = m.state;
          await connect();
          send({ type: 'ready' });
          while (queue.length) dispatch(queue.shift());
          return;
        }
        rec = await store.getRecord(sid);
        if (!rec) { send({ type: 'error', message: 'experience not found' }); return; }
        sys = systemInstruction(rec); reader = readerInstruction(m.a11y); voiceName = config.voices.narrator[rec.quick.language as 'en' | 'hi'] ?? 'Enceladus'; useTools = true;
        if (m.state) currentState = m.state;
        await connect();
        send({ type: 'ready' });
        while (queue.length) dispatch(queue.shift());
      } else dispatch(m);
    } catch (e: any) { console.error('[live] dispatch', e?.message || e); send({ type: 'error', message: String(e?.message || e) }); }
  });
  ws.on('close', () => { clock.stop(); wsClosed = true; closedByUs = true; for (const p of pendingTools.values()) clearTimeout(p.timer); pendingTools.clear(); try { session?.close(); } catch { /* ok */ } session = null; });
  void currentState;
}
