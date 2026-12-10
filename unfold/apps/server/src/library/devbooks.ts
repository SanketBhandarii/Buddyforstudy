// Development only. Builds a few pretend books in the library's layout (see files.ts) from a handful of sample
// pages, so that the shelves, the book page and the reader can be built before the real books are ingested.
// The same pages repeat through every chapter and the words about them are written by hand: nothing here is real
// data, and nothing here runs on the server. Every page image is stamped "dev copy" so nobody takes it for the book.
//
//   cd apps/server && pnpm exec tsx src/library/devbooks.ts <out folder> <folder with sample pages> [ncert-scope.json]
//
// Then start the server with LIBRARY_DIR=<out folder>.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { pageIdOf, type FracBox, type LibBook, type LibCatalog, type LibChapter, type LibChapterRef, type LibFigure, type LibFigureKind, type LibPage, type LibPageKind, type LibSubject } from '@living-book/scene';

const [out, samples, scopeFile] = process.argv.slice(2);
if (!out || !samples) { console.error('usage: devbooks.ts <out folder> <folder with sample pages> [ncert-scope.json]'); process.exit(1); }

type Fig = { label?: string; caption?: string; kind: LibFigureKind; shows: string; concepts: string[]; box: FracBox; simScore: number; simIdea?: string };
type Sample = { file: string; printed: string; kind: LibPageKind; title: string; summary: string; concepts: string[]; text: string; figures: Fig[] };

const S: Record<string, Sample> = {
  ohm: {
    file: 'ncert-c10-science-ohms-law.jpg', printed: '176', kind: 'content', title: "Ohm's law",
    summary: 'The current through a wire grows in step with the potential difference across it. Their ratio is the resistance of the wire.',
    concepts: ["Ohm's law", 'resistance', 'V-I graph'],
    text: "In this Activity, you will find that approximately the same value for V/I is obtained in each case. Thus the V-I graph is a straight line that passes through the origin of the graph, as shown in Fig. 11.3. Thus, V/I is a constant ratio.\n\nIn 1827, a German physicist Georg Simon Ohm found out the relationship between the current I, flowing in a metallic wire and the potential difference across its terminals. This is called Ohm's law.\n\nV = IR",
    figures: [{ label: 'Figure 11.3', caption: 'V-I graph for a nichrome wire. A straight line plot shows that as the current through a wire increases, the potential difference across the wire increases linearly.', kind: 'graph', shows: 'A straight line graph of potential difference against current for a nichrome wire.', concepts: ["Ohm's law", 'V-I graph'], box: { x: 0.098, y: 0.106, w: 0.284, h: 0.194 }, simScore: 4, simIdea: 'Change the voltage and watch the current climb along the line.' }],
  },
  series: {
    file: 'ncert-c10-science-resistors-series.jpg', printed: '184', kind: 'content', title: 'Resistors in series',
    summary: 'When resistors are joined in series, the same current flows through each and their resistances add up.',
    concepts: ['resistors in series', 'equivalent resistance', 'electric circuit'],
    text: 'We can conclude that when several resistors are joined in series, the resistance of the combination Rs equals the sum of their individual resistances, R1, R2, R3, and is thus greater than any individual resistance.\n\nExample 11.7. An electric lamp, whose resistance is 20 Ω, and a conductor of 4 Ω resistance are connected to a 6 V battery. Calculate the total resistance of the circuit, the current through the circuit, and the potential difference across the electric lamp and conductor.',
    figures: [{ label: 'Figure 11.9', caption: 'An electric lamp connected in series with a resistor of 4 Ω to a 6 V battery', kind: 'circuit', shows: 'A circuit with a 6 V battery, a 4 ohm resistor, a lamp, an ammeter and a key in one loop.', concepts: ['series circuit', 'current'], box: { x: 0.284, y: 0.428, w: 0.412, h: 0.2 }, simScore: 4, simIdea: 'Change the battery voltage and see the current and the lamp change.' }],
  },
  slab: {
    file: 'ncert-c10-science-refraction-slab.jpg', printed: '147', kind: 'activity', title: 'Refraction through a glass slab',
    summary: 'A ray of light bends towards the normal when it enters glass and away from it when it leaves. The ray that comes out is parallel to the ray that went in.',
    concepts: ['refraction', 'glass slab', 'angle of incidence'],
    text: 'Activity 9.10. Fix a sheet of white paper on a drawing board using drawing pins. Place a rectangular glass slab over the sheet in the middle. Draw the outline of the slab with a pencil.\n\nIn this Activity, you will note, the light ray has changed its direction at points O and O′. The emergent ray is parallel to the direction of the incident ray.',
    figures: [{ label: 'Figure 9.10', caption: 'Refraction of light through a rectangular glass slab', kind: 'diagram', shows: 'A ray of light entering a rectangular glass slab, bending inside it and leaving parallel to its first direction.', concepts: ['refraction', 'lateral shift'], box: { x: 0.505, y: 0.468, w: 0.392, h: 0.275 }, simScore: 4, simIdea: 'Turn the incoming ray and watch the ray inside the glass bend.' }],
  },
  pendulum: {
    file: 'ncert-c7-science-pendulum.jpg', printed: '95', kind: 'content', title: 'A simple pendulum',
    summary: 'A bob on a thread swings to and fro. The time for one full swing is its time period.',
    concepts: ['simple pendulum', 'oscillation', 'time period'],
    text: 'A simple pendulum consists of a small metallic ball or a piece of stone suspended from a rigid stand by a thread. The metallic ball is called the bob of the pendulum.\n\nThe pendulum is said to have completed one oscillation when its bob, starting from its mean position O, moves to A, to B and back to O. The time taken by the pendulum to complete one oscillation is called its time period.',
    figures: [
      { label: 'Fig. 9.4 (a)', caption: 'A simple pendulum', kind: 'apparatus', shows: 'A bob hanging at rest from a stand by a thread.', concepts: ['simple pendulum'], box: { x: 0.114, y: 0.117, w: 0.129, h: 0.351 }, simScore: 3, simIdea: 'Pull the bob to one side and let it go.' },
      { label: 'Fig. 9.4 (b)', caption: 'Different positions of the bob of an oscillating simple pendulum', kind: 'diagram', shows: 'A pendulum drawn at its mean position and at its two extreme positions.', concepts: ['oscillation', 'time period'], box: { x: 0.238, y: 0.117, w: 0.319, h: 0.355 }, simScore: 4, simIdea: 'Change the length of the thread and time the swings.' },
    ],
  },
  graph: {
    file: 'ncert-c7-science-distance-time-graph.jpg', printed: '103', kind: 'content', title: 'Distance-time graph',
    summary: 'A straight distance-time graph shows that the bus moves at a steady speed.',
    concepts: ['distance-time graph', 'speed', 'choosing a scale'],
    text: 'Generally, the choice of scales is not as simple as in the example given in Fig. 9.12 and 9.13. We may have to choose two different scales to represent the desired quantities on the x-axis and the y-axis.\n\nDistance-time graphs provide a variety of information about the motion.',
    figures: [{ label: 'Fig. 9.14', caption: 'Distance-time graph of the bus', kind: 'graph', shows: 'A straight line graph of the distance a bus has covered against the time of day.', concepts: ['distance-time graph', 'uniform speed'], box: { x: 0.217, y: 0.115, w: 0.559, h: 0.268 }, simScore: 4, simIdea: 'Change the speed of the bus and see the line become steeper.' }],
  },
  bpt: {
    file: 'ncert-c10-maths-proportionality.jpg', printed: '80', kind: 'content', title: 'Basic proportionality theorem',
    summary: 'A line drawn parallel to one side of a triangle divides the other two sides in the same ratio.',
    concepts: ['basic proportionality theorem', 'similar triangles', 'ratio'],
    text: 'Theorem 6.1: If a line is drawn parallel to one side of a triangle to intersect the other two sides in distinct points, the other two sides are divided in the same ratio.\n\nProof: We are given a triangle ABC in which a line parallel to side BC intersects other two sides AB and AC at D and E respectively. We need to prove that AD/DB = AE/EC.',
    figures: [{ label: 'Fig. 6.10', kind: 'geometry', shows: 'Triangle ABC with a line DE parallel to BC, and the perpendiculars used in the proof.', concepts: ['basic proportionality theorem'], box: { x: 0.575, y: 0.212, w: 0.305, h: 0.14 }, simScore: 4, simIdea: 'Slide the line DE up and down and watch the two ratios stay equal.' }],
  },
  lamp: {
    file: 'ncert-c10-maths-lamppost-shadow.jpg', printed: '93', kind: 'exercise', title: 'Medians of similar triangles',
    summary: 'A worked example with a lamp-post and a shadow, then a proof about the medians of two similar triangles.',
    concepts: ['similar triangles', 'AA similarity', 'medians'],
    text: 'So, the shadow of the girl after walking for 4 seconds is 1.6 m long.\n\nExample 8: In Fig. 6.33, CM and RN are respectively the medians of triangle ABC and triangle PQR. If triangle ABC is similar to triangle PQR, prove that triangle AMC is similar to triangle PNR.',
    figures: [{ label: 'Fig. 6.33', kind: 'geometry', shows: 'Two similar triangles ABC and PQR with their medians CM and RN.', concepts: ['similar triangles', 'medians'], box: { x: 0.53, y: 0.515, w: 0.345, h: 0.165 }, simScore: 3, simIdea: 'Stretch one triangle and see the other keep the same shape.' }],
  },
  hands: {
    file: 'ncert-c1-english-two-little-hands.jpg', printed: '1', kind: 'content', title: 'Two Little Hands',
    summary: 'A poem to sing and act out: hands clap, legs tap, eyes open wide.',
    concepts: ['parts of the body', 'action words', 'rhyme'],
    text: 'Two little hands go clap, clap, clap.\nTwo little legs go tap, tap, tap.\nTwo little eyes are open wide.\nOne little head goes side to side.',
    figures: [
      { kind: 'illustration', shows: 'A girl in a red skirt clapping her hands.', concepts: ['clap'], box: { x: 0.123, y: 0.319, w: 0.297, h: 0.348 }, simScore: 2, simIdea: 'The girl claps in time with the poem.' },
      { kind: 'illustration', shows: 'A girl in a yellow dress waving her arms and tapping her feet.', concepts: ['tap'], box: { x: 0.557, y: 0.501, w: 0.349, h: 0.421 }, simScore: 2 },
    ],
  },
  fair: {
    file: 'ncert-c3-english-picture-story-1.jpg', printed: '1', kind: 'content', title: 'Fun with Friends',
    summary: 'A picture story: a duck asks a hen to come to the village fair.',
    concepts: ['picture reading', 'talking politely', 'animals'],
    text: 'Look at this picture story.\n\nCome dear hen, let us go to the village fair.\nAll right. Let me bring my chicks.',
    figures: [{ kind: 'illustration', shows: 'A duck in a scarf talks to a hen in a green field, with ducklings and chicks around them.', concepts: ['picture story'], box: { x: 0.01, y: 0.32, w: 0.98, h: 0.65 }, simScore: 1 }],
  },
  fair2: {
    file: 'ncert-c3-english-picture-story-2.jpg', printed: '2', kind: 'content', title: 'Fun with Friends',
    summary: 'The picture story goes on.', concepts: ['picture reading'], text: 'Look at the pictures and tell the story in your own words.', figures: [],
  },
  letter: {
    file: 'ncert-c10-english-letter-to-god.jpg', printed: '3', kind: 'content', title: 'A Letter to God',
    summary: 'Lencho hopes for rain for his field of ripe corn.', concepts: ['faith', 'story'],
    text: 'The house, the only one in the entire valley, sat on the crest of a low hill. From this height one could see the river and the field of ripe corn dotted with the flowers that always promised a good harvest.', figures: [],
  },
  chanda: {
    file: 'ncert-c1-hindi-chanda-mama.jpg', printed: '7', kind: 'content', title: 'चंदा मामा दूर के',
    summary: 'A play song about the moon, and a maze to find the way to school.',
    concepts: ['कविता', 'चंदा मामा', 'पहेली'],
    text: 'चंदा मामा दूर के,\nपुए पकाएँ बूर के;\nआप खाएँ थाली में,\nमुन्ने को दें प्याली में।\n\nदो बच्चे अपने स्कूल का रास्ता भूल गए हैं। स्कूल तक पहुँचने में उनकी सहायता कीजिए।',
    figures: [
      { kind: 'illustration', shows: 'A mother lifts her child towards a smiling moon in the night sky.', concepts: ['चंदा मामा'], box: { x: 0.415, y: 0.08, w: 0.476, h: 0.45 }, simScore: 1 },
      { kind: 'diagram', shows: 'A maze of hedges between two children and their school.', concepts: ['पहेली'], box: { x: 0.132, y: 0.631, w: 0.656, h: 0.203 }, simScore: 3, simIdea: 'Trace a path through the maze from the children to the school.' },
    ],
  },
  meena: {
    file: 'ncert-c1-hindi-meena-family.jpg', printed: '1', kind: 'content', title: 'मीना का परिवार',
    summary: 'Meena tells us about the people in her family.', concepts: ['परिवार'], text: 'मीना का परिवार\n\nयह मीना है। यह मीना का परिवार है।', figures: [],
  },
  seekho: {
    file: 'ncert-c3-hindi-seekho-poem.jpg', printed: '1', kind: 'content', title: 'सीखो',
    summary: 'A poem about what flowers, bees and trees can teach us.', concepts: ['कविता'], text: 'फूलों से नित हँसना सीखो,\nभौंरों से नित गाना।', figures: [],
  },
};

type Fake = { id: string; cover: boolean; title?: string; spineTitle?: string; pages: string[]; chapters: [title: string, summary: string, topics: string[], samples?: string[]][] };
const ch = (title: string, summary = '', topics: string[] = [], samples?: string[]): Fake['chapters'][number] => [title, summary, topics, samples];
const FAKES: Fake[] = [
  { id: 'jesc1', cover: true, pages: ['ohm', 'series', 'slab'], chapters: [
    ch('Chemical Reactions and Equations', 'How substances change into new ones, and how to write that change as a balanced equation.', ['chemical equation', 'balancing', 'oxidation']),
    ch('Acids, Bases and Salts', 'What makes a substance acidic or basic, and what forms when the two meet.', ['indicators', 'pH scale', 'neutralisation']),
    ch('Metals and Non-metals', 'How metals and non-metals look, behave and react.', ['reactivity series', 'ionic compounds', 'corrosion']),
    ch('Carbon and its Compounds', 'Why carbon forms so many compounds, and the families they belong to.', ['covalent bond', 'homologous series', 'soaps']),
    ch('Life Processes', 'How living things feed, breathe, move materials around and remove waste.', ['nutrition', 'respiration', 'transport']),
    ch('Control and Coordination', 'How nerves and hormones carry messages in animals and plants.', ['neuron', 'reflex action', 'hormones']),
    ch('How do Organisms Reproduce?', 'The ways in which living things make more of their own kind.', ['asexual reproduction', 'pollination']),
    ch('Heredity', 'How features pass from parents to their young.', ['traits', "Mendel's experiments"]),
    ch('Light: Reflection and Refraction', 'How light bounces off mirrors and bends when it enters glass or water.', ['spherical mirrors', 'refraction', 'lenses'], ['slab', 'ohm']),
    ch('The Human Eye and the Colourful World', 'How the eye sees, and why the sky is blue and a rainbow has colours.', ['power of accommodation', 'dispersion', 'scattering']),
    ch('Electricity', 'What makes charge flow in a circuit, and how voltage, current and resistance are tied together.', ['electric current', "Ohm's law", 'resistors in series', 'heating effect'], ['ohm', 'series']),
    ch('Magnetic Effects of Electric Current', 'A wire that carries current behaves like a magnet.', ['magnetic field', 'electric motor']),
    ch('Our Environment', 'How living things depend on each other and what our waste does to them.', ['food chains', 'ozone layer']),
  ] },
  { id: 'gecu1', cover: true, pages: ['pendulum', 'graph'], chapters: [
    ch('The Ever-Evolving World of Science'), ch('Exploring Substances: Acidic, Basic, and Neutral', 'Testing everyday substances with indicators.', ['indicators', 'litmus']),
    ch('Electricity: Circuits and their Components', 'What a circuit needs so that a lamp glows.', ['electric cell', 'switch', 'conductors']), ch('The World of Metals and Non-metals'),
    ch('Changes Around Us: Physical and Chemical'), ch('Adolescence: A Stage of Growth and Change'), ch('Heat Transfer in Nature', 'How heat moves by conduction, convection and radiation.', ['conduction', 'convection', 'sea breeze']),
    ch('Measurement of Time and Motion', 'From sundials to pendulums: how we measure time, and how speed is found from distance and time.', ['simple pendulum', 'time period', 'speed', 'distance-time graph'], ['pendulum', 'graph']),
    ch('Life Processes in Animals'), ch('Life Processes in Plants'), ch('Light: Shadows and Reflections'), ch('Earth, Moon, and the Sun'),
  ] },
  { id: 'jemh1', cover: false, pages: ['bpt', 'lamp'], chapters: [
    ch('Real Numbers'), ch('Polynomials'), ch('Pair of Linear Equations in Two Variables'), ch('Quadratic Equations'), ch('Arithmetic Progressions'),
    ch('Triangles', 'When two triangles have the same shape, and what follows from it.', ['similar figures', 'basic proportionality theorem', 'criteria for similarity'], ['bpt', 'lamp']),
    ch('Coordinate Geometry'), ch('Introduction to Trigonometry'), ch('Some Applications of Trigonometry'), ch('Circles'), ch('Areas Related to Circles'), ch('Surface Areas and Volumes'), ch('Statistics'), ch('Probability'),
  ] },
  { id: 'aemr1', cover: true, pages: ['hands', 'fair', 'fair2'], chapters: [
    ch('Two Little Hands', 'A poem to sing and act out.', ['rhyme', 'parts of the body'], ['hands']), ch('Greetings'), ch('Fun with Friends', 'A picture story about a duck, a hen and a village fair.', ['picture reading'], ['fair', 'fair2']),
    ch('The Cap-seller and the Monkeys'), ch('A Farm'), ch('Fun with Pictures'), ch('The Food We Eat'), ch('The Four Seasons'), ch("Anandi's Rainbow"),
  ] },
  { id: 'ahsr1', cover: false, pages: ['chanda', 'meena'], chapters: [
    ch('मीना का परिवार', '', [], ['meena']), ch('दादा-दादी'), ch('रीना का दिन'), ch('रानी भी'), ch('मिठाई'), ch('तीन साथी'), ch('वाह, मेरे घोड़े!'), ch('खतरे में साँप'), ch('आलू की सड़क'), ch('झूलम-झूली'),
    ch('भुट्टे'), ch('फूली रोटी'), ch('मेला'), ch('बरखा और मेघा'), ch('होली'), ch('जन-गण-मन'), ch('चंदा मामा', 'A play song about the moon.', ['कविता'], ['chanda']), ch('गिरे ताल में चंदा मामा'), ch('सबसे बड़ा छाता'),
  ] },
];

type Scope = { id: string; classLevel: number; subject: LibSubject; subjectLabel: string; title: string; language: 'en' | 'hi'; chapters: number; pageUrl: string };
const scope: Scope[] = scopeFile && fs.existsSync(scopeFile) ? JSON.parse(fs.readFileSync(scopeFile, 'utf8')).books : [];
const fallbackScope: Scope[] = [
  { id: 'jesc1', classLevel: 10, subject: 'science', subjectLabel: 'Science', title: 'Science', language: 'en', chapters: 13, pageUrl: 'https://ncert.nic.in/textbook.php?jesc1=0-13' },
  { id: 'gecu1', classLevel: 7, subject: 'science', subjectLabel: 'Science', title: 'Curiosity', language: 'en', chapters: 12, pageUrl: 'https://ncert.nic.in/textbook.php?gecu1=0-12' },
  { id: 'jemh1', classLevel: 10, subject: 'maths', subjectLabel: 'Mathematics', title: 'Mathematics', language: 'en', chapters: 14, pageUrl: 'https://ncert.nic.in/textbook.php?jemh1=0-14' },
  { id: 'aemr1', classLevel: 1, subject: 'english', subjectLabel: 'English', title: 'Mridang', language: 'en', chapters: 9, pageUrl: 'https://ncert.nic.in/textbook.php?aemr1=0-9' },
  { id: 'ahsr1', classLevel: 1, subject: 'hindi', subjectLabel: 'Hindi', title: 'Sarangi', language: 'hi', chapters: 19, pageUrl: 'https://ncert.nic.in/textbook.php?ahsr1=0-19' },
];
const books: Scope[] = scope.length ? scope : fallbackScope;

const url = (rel: string) => `/api/lib/files/${rel}`;
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const write = (rel: string, data: Buffer | string) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
/** The same pretend-random number for the same words, so that a rebuild gives the same books. */
const pick = (seed: string, mod: number) => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return Math.abs(h) % mod; };
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const W = 1400;
const base = new Map<string, { jpg: Buffer; w: number; h: number }>();
async function sampleImage(key: string) {
  let b = base.get(key);
  if (!b) {
    const jpg = await sharp(path.join(samples!, S[key]!.file)).resize({ width: W }).jpeg({ quality: 80 }).toBuffer();
    const m = await sharp(jpg).metadata();
    b = { jpg, w: m.width!, h: m.height! };
    base.set(key, b);
  }
  return b;
}

async function cover(b: Scope): Promise<Buffer> {
  const hue = pick(b.id, 360);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="1100"><rect width="840" height="1100" fill="hsl(${hue} 55% 42%)"/><rect x="40" y="40" width="760" height="1020" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="6"/>
    <circle cx="420" cy="640" r="210" fill="hsl(${(hue + 40) % 360} 70% 62%)"/><circle cx="330" cy="560" r="120" fill="hsl(${(hue + 180) % 360} 60% 70%)" fill-opacity="0.8"/>
    <text x="420" y="230" font-family="Georgia, serif" font-size="${b.title.length > 16 ? 64 : 96}" font-weight="700" fill="#fff" text-anchor="middle">${xml(b.title.slice(0, 26))}</text>
    <text x="420" y="320" font-family="Georgia, serif" font-size="44" fill="#fff" text-anchor="middle">${xml(b.subjectLabel)} · Class ${b.classLevel}</text>
    <text x="420" y="1010" font-family="Helvetica, sans-serif" font-size="30" fill="#fff" fill-opacity="0.85" text-anchor="middle">DEV COPY, NOT THE REAL COVER</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

async function build() {
  fs.rmSync(path.join(out!, 'books'), { recursive: true, force: true });
  const catalog: LibCatalog = { version: 'dev', updatedAt: new Date().toISOString(), books: [] };
  let pagesMade = 0;
  for (const [index, b] of books.entries()) {
    const fake = FAKES.find((f) => f.id === b.id);
    const common = { id: b.id, source: 'ncert' as const, title: b.title, publisher: 'NCERT', classLevel: b.classLevel, subject: b.subject, subjectLabel: b.subjectLabel, language: b.language, board: 'CBSE', edition: 'current' as const, sourceUrl: b.pageUrl, credit: '© NCERT' };
    if (!fake) {
      // not processed yet: on the shelf, pencilled in. Half of them come with no chapter list at all, half with bare numbers.
      const chapters: LibChapterRef[] = index % 2 ? [] : Array.from({ length: b.chapters }, (_, i) => ({ n: i + 1, title: `Chapter ${i + 1}`, pageCount: 0 }));
      catalog.books.push({ ...common, chapters, pageCount: 0, ready: false });
      continue;
    }
    const refs: LibChapterRef[] = [];
    let bookPages = 0;
    for (const [ci, [title, summary, topics, own]] of fake.chapters.entries()) {
      const n = ci + 1, dir = `books/${b.id}/ch${pad(n, 2)}`;
      const count = 4 + pick(`${b.id}-${n}`, 9);
      const cycle = own ?? fake.pages;
      const pages: LibPage[] = [];
      for (let p = 1; p <= count; p++) {
        const key = cycle[(p - 1) % cycle.length]!, s = S[key]!, img = await sampleImage(key);
        const id = pageIdOf(b.id, n, p), name = `${dir}/p${pad(p, 3)}`;
        const stamp = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${img.w}" height="70"><rect width="${img.w}" height="70" fill="#fff9c4" fill-opacity="0.92"/><text x="${img.w / 2}" y="46" font-family="Helvetica, sans-serif" font-size="30" fill="#2d2d2d" text-anchor="middle">dev copy · ${b.id} · chapter ${n} · page ${p} of ${count}</text></svg>`);
        const jpg = await sharp(img.jpg).composite([{ input: stamp, top: img.h - 70, left: 0 }]).jpeg({ quality: 74 }).toBuffer();
        write(`${name}.jpg`, jpg);
        write(`${name}.t.webp`, await sharp(jpg).resize({ width: 320 }).webp({ quality: 70 }).toBuffer());
        write(`${name}.txt`, s.text);
        const first = p === 1 && !own;
        const figures: LibFigure[] = [];
        for (const [k, f] of (first ? [] : s.figures).entries()) {
          const box = { left: Math.round(f.box.x * img.w), top: Math.round(f.box.y * img.h), width: Math.round(f.box.w * img.w), height: Math.round(f.box.h * img.h) };
          const crop = await sharp(img.jpg).extract(box).jpeg({ quality: 82 }).toBuffer();
          write(`${name}-f${k + 1}.jpg`, crop);
          write(`${name}-f${k + 1}.t.webp`, await sharp(crop).resize({ width: 320, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer());
          figures.push({ id: `${id}-f${k + 1}`, pageId: id, bookId: b.id, chapter: n, label: f.label, caption: f.caption, kind: f.kind, shows: f.shows, concepts: f.concepts, box: f.box, imageUrl: url(`${name}-f${k + 1}.jpg`), thumbUrl: url(`${name}-f${k + 1}.t.webp`), w: box.width, h: box.height, simScore: f.simScore, simIdea: f.simIdea });
        }
        // the printed numbers run on through the book; the first page of a chapter with borrowed pages is its opener
        pages.push({ id, bookId: b.id, chapter: n, n: p, printed: String(bookPages + p), kind: first ? 'other' : s.kind, title: first ? title : s.title, summary: first ? summary || undefined : s.summary, concepts: first ? topics : s.concepts, imageUrl: url(`${name}.jpg`), thumbUrl: url(`${name}.t.webp`), w: img.w, h: img.h, figures });
      }
      bookPages += count; pagesMade += count;
      const chapter: LibChapter = { n, title, pageCount: count, summary: summary || undefined, topics: topics.length ? topics : undefined, bookId: b.id, pages, pdfUrl: b.pageUrl };
      write(`books/${b.id}/ch${pad(n, 2)}.json`, JSON.stringify(chapter));
      refs.push({ n, title, pageCount: count, summary: summary || undefined, topics: topics.length ? topics : undefined });
    }
    const book: LibBook = { ...common, chapters: refs, pageCount: bookPages, ready: true, ...(fake.cover ? { coverUrl: url(`books/${b.id}/cover.jpg`) } : {}) };
    if (fake.cover) write(`books/${b.id}/cover.jpg`, await cover(b));
    write(`books/${b.id}/book.json`, JSON.stringify(book));
    catalog.books.push(book);
    console.log(`${b.id}: ${refs.length} chapters, ${bookPages} pages`);
  }
  write('catalog.json', JSON.stringify(catalog));
  console.log(`catalog.json: ${catalog.books.length} books, ${catalog.books.filter((b) => b.ready).length} ready, ${pagesMade} pages, in ${out}`);
}

await build();
