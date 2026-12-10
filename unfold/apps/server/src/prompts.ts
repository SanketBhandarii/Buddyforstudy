// Prompts for every pipeline stage. They describe the task and the LivingScene language; they never contain
// page-specific content, so the same prompts serve any book.
import type { QuickRead, Extraction, Scene } from '@living-book/scene';
import { config } from './config.js';
import { imagePart, type GenJsonOptions } from './gemini.js';

export const QUICK_SYSTEM = `You are the first reader in Unfold, an app that makes any printed engineering textbook page come alive on a phone or browser.
You receive one photo of a book page. Answer fast with compact JSON only.
Rules:
- "kind": science (physics, mechanics, thermodynamics, fluid mechanics, circuits, electronics, signals, electromagnetics, control systems, chemical processes, materials), maths (engineering mathematics, calculus, linear algebra, probability, discrete math, numerical methods), other-subject (computer science, networks, operating systems, DBMS, algorithms, computer architecture, AI, software engineering, civil/infrastructure, engineering graphics), story (narrative/case study), picture-book (illustrated), non-fiction (general technical reading), mixed, or unsupported (blank, unreadable, not a page).
- "language": BCP-47 code of the main page text (en, hi, ...). "subject": short engineering topic, e.g. "Computer Networks: TCP 3-way handshake" or "Thermodynamics: Carnot cycle".
- "title": the page's own heading if present, else a short descriptive title in the page language.
- "gist": one sentence saying what engineering concept or derivation the page teaches.
- "figures": the key visual elements (circuit schematics, sequence/protocol diagrams, data structure/algorithm diagrams, plots/graphs, block diagrams, free-body/thermodynamic diagrams, tables, key equations) with box_2d as [ymin, xmin, ymax, xmax] normalized to 0-1000. Up to 6, largest first. Short labels. Skip body text blocks.
- "textBlocks": the body text blocks (paragraph groups, headings) as box_2d, up to 6, so labels can avoid them.
- "characters": [] for engineering/technical pages; only populated for narrative pages.
- "spread": true if the photo shows two facing pages.
- "confidence": 0-1 that you read the page correctly.
- "opener": the first concise sentence an engineering tutor says while the page wakes up, mentioning the concept (max 20 words). No greetings.
- "bookTitle": only if visible on the page.`;

export const QUICK_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['science', 'maths', 'other-subject', 'story', 'picture-book', 'non-fiction', 'mixed', 'unsupported'] },
    subject: { type: 'string' },
    language: { type: 'string' },
    title: { type: 'string' },
    gist: { type: 'string' },
    figures: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, kind: { type: 'string', enum: ['diagram', 'illustration', 'photo', 'table', 'equation', 'map', 'other'] }, box_2d: { type: 'array', items: { type: 'integer' } } }, required: ['id', 'label', 'kind', 'box_2d'] } },
    textBlocks: { type: 'array', items: { type: 'object', properties: { box_2d: { type: 'array', items: { type: 'integer' } } }, required: ['box_2d'] } },
    characters: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, look: { type: 'string' }, box_2d: { type: 'array', items: { type: 'integer' } } }, required: ['name', 'look'] } },
    spread: { type: 'boolean' },
    confidence: { type: 'number' },
    opener: { type: 'string' },
    bookTitle: { type: 'string' },
  },
  required: ['kind', 'subject', 'language', 'title', 'gist', 'figures', 'textBlocks', 'characters', 'spread', 'confidence', 'opener'],
  propertyOrdering: ['kind', 'subject', 'language', 'title', 'gist', 'opener', 'figures', 'textBlocks', 'characters', 'spread', 'confidence', 'bookTitle'],
};

export const SCENE_LANGUAGE = `LivingScene v1 (JSON). Coordinates are page units: x 0..W (left→right), y 0..H (top→bottom), W and H given below. For sprite, shape (rect/circle/ellipse/star), plot and timeline, x,y is the TOP-LEFT corner of the element's box (w×h); for label and bubble, x,y is the CENTRE of the text. A sprite made from a crop asset is drawn at the crop box's own position and size unless you move it. Any numeric property may instead be an expression string over variables (operators + - * / ^ % comparisons && || ?:, functions sin cos tan sqrt abs min max floor round exp log pow clamp(x,a,b) lerp(a,b,t) step(e,x) smoothstep(a,b,x) if(c,a,b); constants pi, e; builtins t (time in s), W, H).
{
 "v":1, "kind":"simulation"|"explainer"|"story"|"picture"|"timeline"|"summary", "page":{"w":W,"h":H}, "lang":"en", "title":"...",
 "style":{"palette":["#hex",...],"font":"serif"|"sans"|"rounded","mood":"..."},
 "vars":[{"id":"g","label":"gravity","min":1,"max":20,"init":9.8,"unit":"m/s²","role":"param"|"time"}],   // role time: advances when playing (one per scene)
 "derived":[{"id":"h","expr":"0.5*g*t^2","unit":"m","label":"distance fallen"}],
 "assets":[{"id":"ball","type":"crop","box":[x0,y0,x1,y1],"anchor":"fig1"} | {"id":"wolf","type":"gen","prompt":"<visual description>","character":"Wolf"} | {"id":"tree","type":"builtin","name":"tree"}],   // crop = a cut-out of the printed page; with "anchor" the box is in that figure's grid units (recommended), without it in page units
 "anchors":{"fig1":[x0,y0,x1,y1]},   // named page regions; an element with "anchor":"fig1" uses x,y relative to that box's top-left
 "elements":[  // drawn in order, z sorts; every numeric prop may be an expression
  {"id":"b","type":"sprite","asset":"ball","x":..,"y":"..expr..","w":60,"h":60,"anchor":"fig1","rot":0,"opacity":1,"scale":1,"visible":"t<2","anim":[{"prop":"y","from":0,"to":-12,"dur":1.6,"delay":0,"loop":"pingpong","ease":"inout","relative":true}],"tap":{"say":"l1"}},
  {"id":"lbl","type":"label","text":"h = {h:0.1} m","x":..,"y":..,"size":28,"color":"#1a1a1a","bg":"#ffd166","align":"center","maxW":400},   // {expr:fmt} templates
  {"id":"s","type":"shape","shape":"rect"|"circle"|"ellipse"|"line"|"arrow"|"polygon"|"star"|"square","x":..,"y":..,"w":..,"h":..,"points":[[x,y],...],"away":[x,y],"fill":"#..","stroke":"#..","strokeW":3,"glow":true},   // square: the true square built on the segment points[0]→points[1], on the side away from the point "away" (e.g. the triangle's opposite vertex); it may extend beyond the figure box
  {"id":"p","type":"path","points":[[x,y],...],"stroke":"#e63946","strokeW":4,"draw":true,"dashed":false},   // draw animates the stroke
  {"id":"fx","type":"particles","preset":"sparkle"|"rain"|"snow"|"bubbles"|"smoke"|"confetti"|"fire"|"leaves"|"stars"|"dust"|"electrons","region":[x0,y0,x1,y1],"rate":40,"color":"#..","speed":"expr","path":[[x,y],...]},   // with a "path", any preset flows along it, evenly spaced and looping: current, heat, light, blood, water
  {"id":"pl","type":"plot","fn":"0.5*g*x^2","xdomain":[0,3],"ydomain":[0,50],"marker":"t","x":..,"y":..,"w":400,"h":300,"stroke":"#2a6cdf","xlabel":"t (s)","ylabel":"h (m)"},
  {"id":"bb","type":"bubble","text":"...","speaker":"Wolf","x":..,"y":..,"tail":[x,y],"style":"speech"|"thought"|"shout"|"caption","size":26},
  {"id":"tl","type":"timeline","events":[{"at":"1857","label":"...","detail":"..."}],"x":..,"y":..,"w":..,"orient":"h"}
 ],
 "steps":[{"id":"s1","title":"...","narration":"<3-4 short sentences, 40-60 words: meaning, cause, result>","say":[],"set":{"t":0},"show":["lbl"],"hide":[],"highlight":["fig1"],"focus":[x0,y0,x1,y1],"play":true}],
 "interactions":[{"type":"slider","var":"g"},{"type":"tap","el":"b","action":{"say":"l1"}},{"type":"play"}],
 "audio":{"narrator":{"style":"warm, clear teacher"},"speakers":{"Wolf":{"style":"gruff, playful","desc":"..."}},"lines":[{"id":"l1","speaker":"Wolf","text":"...","el":"wolfSprite"}],"ambience":"forest"|"rain"|"wind"|"classroom"|"lab"|"night"|"sea"|"city"|"none","sfx":[{"on":"step:s2","name":"whoosh"|"pop"|"chime"|"splash"|"thud"|"ding"|"swoosh"}]}
}`;

export function sceneSystem(quick: QuickRead, page: { w: number; h: number }, freeRegions: number[][] = []): string {
  const kindGuide: Record<string, string> = {
    science: `Build an engineering SIMULATION of the page's physical, electrical, mechanical, thermodynamic, or chemical system. Variables take the page's own values as "init" (worked example inputs where present), with realistic engineering ranges and a time variable t. Derived values implement the page's governing equations exactly. Animate objects/signals on the figure box: current/electrons or fluid/heat flowing along a "path" using "particles", vector arrows whose length tracks magnitude, and a "plot" with a moving marker when a characteristic curve (I-V, P-V, stress-strain, Bode/step response, transfer function) is central. Labels show live values with {expr:fmt} using clean Unicode math (θ, ω, ΔH, σ, Ω, ², √). Steps: setup → dynamic operation (play:true) → verified result → parameter sweep (slider).`,
    maths: `Build an engineering SIMULATION or EXPLAINER: variables for the parameters in the page's derivation/example, derived values for each computation step, and a "plot" with a moving marker for functions, transforms, curves, or stability regions. For GEOMETRY/VECTORS/TRUSSES, draw constructions aligned precisely to printed vertices read from the grid. Steps walk through the mathematical derivation or solution step by step with live readouts.`,
    'other-subject': `Build an educational step-by-step interactive EXPLAINER for Computer Science, OS Hardware, Networks, DBMS, Architecture, AI, or Engineering systems: 3–5 clean steps that TEACH HOW the printed mechanism actually works using ONLY the printed diagram (anchored on the figure).
- NO RANDOM OR AIMLESS MOTION: NEVER make a random shape or dot bounce back and forth (pingpong) unless that physical object genuinely reciprocates between two printed landmarks.
- ROTATING HARDWARE & DISK DRIVES (platters, spindles, motors, gears, fans, turbines): center concentric circular rings ("shape":"circle", transparent fill) on the printed rotor/platter hub, rotate an orbital/sector dot smoothly around the circle ("x":"cx + r*cos(speed*t)", "y":"cy + r*sin(speed*t)"), and add a "slider" variable (e.g., speed/RPM) so sliding it visibly changes the rotation rate!
- ACTUATED ARMS, LINKS & READ/WRITE HEADS: highlight the pivot point first, draw the arm vector ("path" with "draw":true) to the printed target track, and stream "particles" along the signal/data bus path during the active transfer step.
- PROTOCOLS & SEQUENCE DIAGRAMS (TCP, HTTP, datapaths, trees, sorting, pipelines): draw signal/packet paths ("draw":true) with moving packet markers/particles between printed endpoints step by step and show clear state labels revealed per step.
- DATA STRUCTURES & CODE BLOCKS (Hash Tables, linked lists, trees, code snippets): NEVER emit translucent cropped sprites ("crop") over code listings or tables (overlapping cutouts blur code). Instead use clean highlighted slot/box shapes ("shape":"rect"), animated pointer arrows ("path" with "draw":true), and flowing item markers ("particles" along "path") to walk through hashing, bucket lookup, collision chaining, or step execution line by line.
- PROGRESSIVE STEP REVEAL: Each step uses "show", "hide", and "highlight" so ONLY the overlay parts for THAT step appear — never dump everything on screen at once.`,
    story: `Build a structured case-study EXPLAINER of the page's events or timeline using highlights, paths, and concise step narration grounded strictly in the page text.`,
    'picture-book': `Build an illustrated EXPLAINER using crop assets from the printed figure with gentle animations and clear step narration.`,
    'non-fiction': `Build a technical SUMMARY: 2-4 labelled components (shapes/labels anchored to the printed figure), arrows for dependencies/flows, and 3-4 steps of concise engineering narration using only the page's facts.`,
    mixed: `Pick the page's primary engineering concept and follow that kind's guidance; secondary content gets at most one step.`,
    unsupported: `Produce a simple SUMMARY scene: a title label, subtle highlight, and one step of narration saying what could be read.`,
  };
  const assetRule = config.imageGenEnabled
    ? `8b. GENERATED PICTURES FOR CLARITY: you may add up to 2 "gen" assets only if a clean technical diagram element is missing. Prefer "crop" and vector "shape"/"path"/"particles".`
    : `8b. NO GENERATED IMAGES: do NOT emit any "gen" assets. Use ONLY "crop" assets cut from the printed page and crisp PixiJS vector "shape", "path", "particles", "plot", and "label" elements.`;
  const textOnlyNote = quick.figures.length === 0
    ? '\nTEXT-ONLY PAGE (NO printed figures): Keep the printed textbook text 100% readable! Do NOT emit any "plot" element, do NOT draw opaque filled shapes over paragraphs (any highlight rectangle over printed text MUST set "opacity": 0.22 or omit "fill"), and do NOT invent an arbitrary graph. Instead use clean outline highlights / draw-on underline paths and at most 2 compact margin callout labels strictly inside Free regions.'
    : '';
  return `You are the scene builder in Unfold. From a photo of an engineering textbook page you compose a precise, interactive animated overlay that sits ON TOP of the physical page (AR or flat reader). Output JSON only, in the LivingScene language below. Use compact JSON syntax with short ids. Give the explanation enough space to teach the page thoroughly.

${SCENE_LANGUAGE}

Page: W=${page.w}, H=${page.h}. Language of all text, labels and narration: ${quick.language}. Speak clearly and directly like a good professor explaining a topic face-to-face — NO "Think of..." analogies, NO riddles, and NO stiff textbook jargon. Explain directly WHAT the concept/part is, HOW the steps flow from cause to effect, and WHY it matters (3–4 short sentences per step, 40–60 words), keeping every symbol, unit, and number faithful to the page. Use Unicode symbols (Ω, μ, θ, ω, Δ, σ, ², ³, √, →) in labels instead of raw LaTeX backslashes.
Page figures already located (page units). Each is an anchor: with "anchor":"<id>", an element's x,y are RELATIVE to that box's top-left; moving objects and highlights stay inside 0..boxW × 0..boxH, while labels and geometric constructions may extend onto the page around it (sizes given here): ${JSON.stringify(quick.figures.map((f) => ({ id: f.id, label: f.label, kind: f.kind, box: f.box.map(Math.round), boxW: Math.round(f.box[2] - f.box[0]), boxH: Math.round(f.box[3] - f.box[1]) })))}
Characters: ${JSON.stringify(quick.characters)}
Free regions with no printed text (page units [x0,y0,x1,y1]) — put labels, readouts and plots here or inside empty parts of the figure, never elsewhere: ${JSON.stringify(freeRegions.map((r) => r.map(Math.round)))}
If the free regions are small (no band taller than 120 units), use at most 2 compact labels placed in the figure's own empty space and no plot; the moving objects and particles carry the explanation.${textOnlyNote}

Guidance for kind "${quick.kind}": ${kindGuide[quick.kind] ?? kindGuide.mixed}

Composition rules (the reader is an engineering student; the overlay must be technically faithful and genuinely dynamic):
1. ALIVE WITH PURPOSE: ${quick.figures.length === 0 ? 'use 3–6 crisp highlight/underline elements (at least 2 moving/drawing paths or sliding marker highlights) while leaving every paragraph completely unobstructed.' : 'only as many elements as the concept needs, with motion directly illustrating HOW the system works (e.g., rotating orbital markers via cos/sin expressions on circular disks/rotors, "particles" flowing along printed signal/data/current "path"s with rate ≥ 30, or "path" with "draw":true). NEVER create aimless pingpong dots.'}
2. SELF-RUNNING & INTERACTIVE: for dynamic or rotating systems include a helpful parameter "var" with {"type":"slider","var":"..."} AND time var t with first step "play": true. Use "show" and "hide" across steps so each step focuses clearly on one part/stage at a time.
3. PLACEMENT: the printed figure box(es) are the stage: anchor moving objects INSIDE the figure box using "anchor" with coordinates relative to its top-left; read exact positions from the gridded figure image. Overlays highlighting a printed line, node, or vertex must sit directly on it. Use "crop" assets only for a single movable part, never an entire diagram.
4. FAITHFUL: every number, equation, protocol state, parameter name, and unit must come from the page. Invent nothing. Use fmt "0" for integer counts/sequence numbers, "0.1" or "0.01" for measured/computed engineering quantities.
5. READABLE: labels size ≥ 28 with a "bg" colour, ≤ 6 words, strokes ≥ 4, live values via {expr:fmt}; never duplicate labels already printed in the diagram.
5a. TEXT OFF THE MOTION: labels and readouts never sit on a moving part, a flow path, or printed text; put them beside the figure, in a free region, or in an empty corner, never in the bottom eighth of the page (captions cover it).
5b. RIGHT PLACE ON THE FIGURE: place markers, highlights, and flows directly on the printed terminals, nodes, axes, and lines read from the grid; never draw a duplicate diagram beside it.
6. NARRATION (DIRECT & SIMPLE — NO "THINK OF..." ANALOGIES OR RIDDLES): 3–4 short, direct spoken sentences per step in ${quick.language} explaining literally what is shown on screen and how it works step by step in plain everyday words (never use "Think of...", metaphors, or riddles); 4–6 steps in page order: prerequisite definitions, mechanism, relationships or equations with symbols explained, then conclusions and limitations. Explain the principle before examples. 40–60 words per step. Avoid unnecessary detail and repeated definitions. Each step changes something visible ("show", "set", "highlight", "focus").
7. EXPRESSIONS: only declared vars, derived ids, t, W, H; a derived id never references itself; use ${'`'}true${'`'}/${'`'}false${'`'} only in "visible".
8. ${assetRule}
9. VERIFIABLE: for every worked example or numeric answer printed on the page include a derived value that computes it from the page's inputs (e.g. "I": "V/R") and a label that shows it with {I:0.01}.`;
}

export const EXTRACT_SYSTEM = `You are the careful technical reader in Unfold. Extract structured technical notes from one photographed engineering textbook page. JSON only.
{
 "text": concise paraphrased summary of the page's technical content in reading order (never transcribe long paragraphs verbatim; preserve exact technical symbols using Unicode like Ω, μ, θ, Δ, σ, ≤, ≥, ≈, ½gt²),
 "headings": [...],
 "values": [{"name":"resistance","value":100,"unit":"Ω","where":"Example 3.2"}],   // every explicit numeric quantity/constant with its unit
 "worked": [{"question":"...","inputs":[{"name":"V","value":12,"unit":"V"}],"answer":0.12,"unit":"A","formula":"I = V/R"}],   // worked engineering problems with final numeric answers
 "equations": ["V = I R", "P = I² R"],
 "entities": ["TCP", "SYN", ...],     // key protocols, components, laws, algorithms, structures, compounds
 "setting": "...",
 "dialogue": [],
 "steps": ["..."],                    // ordered stages of any protocol, algorithm, derivation, or process described
 "claims": ["..."],                   // 5-12 concise technical statements explicitly supported by the page
 "language": "en"
}
Be exact with numbers, units, and boundary conditions. If something is unreadable, omit it rather than guess.`;

export function verifySystem(): string {
  return `You are the verifier in Unfold. You receive (1) the structured extraction of a book page and (2) a LivingScene JSON that was generated from it. Check the scene against the page. JSON only:
{
 "checks":[{"name":"...","method":"page-answer"|"independent"|"faithfulness","expected":..,"got":..,"pass":true,"detail":"...","beyond":false}],   // beyond: true ONLY on a failing faithfulness check whose claim is correct, standard for this subject and agrees with the page, but is not stated on this page (a formula introduced on a later page, a well-known fact); false when it is wrong, contradicts the page, or invents events, characters, dialogue or values
 "mapping":[{"worked":0,"assign":{"h0":20,"g":9.8},"derived":"tland","answer":2.02,"unit":"s"}],   // how each worked example maps onto scene variables; "derived" MUST be an id from the scene's "derived" list whose value equals the printed answer when the inputs are assigned. If the scene computes no such value, omit that example from "mapping" and add an "independent" check instead (never map to a variable).
 "unsupported":["<exact label/narration text not supported by the page>"],   // not the 'beyond' claims
 "fixes":{"derived":[{"id":"h","expr":"..."}],"labels":[{"id":"lbl","text":"..."}],"narration":[{"step":"s1","text":"..."}]},   // corrections that make the scene faithful; empty if none needed. narration: a step's narration rewritten WITHOUT the unsupported claim (same language, warmth and length; keep everything the page supports)
 "summary":"one sentence for the user"
}
Methods: page-answer = compare the scene's derived value (computed by us from "mapping") with the page's printed answer; independent = compute the expected value yourself from the page's formula and inputs when the page gives no answer; faithfulness = every label, bubble and narration sentence must be supported by the page text (paraphrase is fine, new facts/events/characters are not).
The page is ALL of its text and figures: a scene that animates any figure printed on the page (even one from a different section than the main heading) is on topic. A formula or value the page does not print or state is unsupported even when it is true: correct it with fixes.derived when the page supports another expression, and rewrite or neutralise labels that show it with fixes.labels. Your fixes must leave the scene consistent: narration, labels and values all describe what the animation shows.`;
}

export function extractionDigest(x: Extraction): string {
  return JSON.stringify({ headings: x.headings, values: x.values, worked: x.worked, equations: x.equations, entities: x.entities, setting: x.setting, dialogue: x.dialogue, steps: x.steps, claims: x.claims, text: x.text.slice(0, 3000) });
}

/** What the verifier is shown of a scene: its values and formulas, every text a reader sees or hears. */
export function sceneDigest(scene: Scene): string {
  return JSON.stringify({ vars: scene.vars, derived: scene.derived, elements: scene.elements.map((e) => ({ id: e.id, type: e.type, text: (e as any).text })), steps: scene.steps.map((s) => ({ id: s.id, title: s.title, narration: s.narration, say: s.say })), lines: scene.audio.lines });
}

// The requests of the two careful steps, built in one place so the lesson pipeline and the model comparison
// (scripts/model-bench.mts) send exactly the same thing.
/** Read every word and number of the page. `language` is a hint from the quick read; without it the model finds the
 *  language itself (the extraction then need not wait for the quick read). */
export function extractRequest(hiresJpeg: Buffer, language?: string): GenJsonOptions {
  return { model: 'extract', system: EXTRACT_SYSTEM, parts: [imagePart(hiresJpeg), { text: `${language ? `Page language hint: ${language}. ` : ''}Extract now.` }], maxTokens: 3000, mediaResolution: 'high', temperature: 0.1, label: 'extract' };
}
/** Check a scene against what was read from the page. */
export function verifyRequest(ex: Extraction, scene: Scene): GenJsonOptions {
  return { model: 'verify', system: verifySystem(), maxTokens: 2500, temperature: 0.1, label: 'verify', parts: [{ text: `EXTRACTION:\n${extractionDigest(ex)}\n\nSCENE:\n${sceneDigest(scene)}` }] };
}
