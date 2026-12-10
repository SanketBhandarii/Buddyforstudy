// Targeted, reversible repair of the two locally saved pages reported in the lesson-flow bug.
// Run from apps/server: npx tsx scripts/repair-captured-lessons.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { SceneSchema, type ExperienceRecord } from '@living-book/scene';
import { config } from '../src/config.js';

const thermal = '3d9040a1-fbb1-4978-b989-3176a27e9a4d';
const electrical = '2cd344b7-55d0-4bb0-bee8-7f6bd8e3fe8f';
const lessons = [
  { id: thermal, title: 'Reversible and Irreversible Processes',
    anchors: { definition: [117, 231, 882, 355], secondLaw: [117, 665, 882, 753], reversible: [117, 921, 881, 1001] },
    steps: [
      ["System, surroundings and reversibility", "A system is the part we are studying; its surroundings are everything that interacts with it. A reversible process can restore both to their original states. Restoring only the system is not enough. If both cannot be restored together, the process is irreversible.", "definition"],
      ["Why ordinary processes are irreversible", "The page contrasts the motion of a single particle with a large collection of particles. In a macroscopic system, countless collisions make the original motions practically impossible to retrace together. Ordinary processes therefore show irreversibility. A finite difference, such as a temperature difference, drives the system away from equilibrium while the process occurs.", "definition"],
      ["Reading the direction of heat flow", "Figure 4.3 shows two objects in thermal contact. T two is hotter than T one, so heat flows from T two to T one. The marker follows the printed arrow Q to show this direction. No numerical temperatures or transfer rate are given, so this is a direction illustration, not a heat calculation.", "fig1"],
      ["The Clausius statement", "The Clausius statement says that heat never flows spontaneously from a colder object to a hotter one. Spontaneously means without an external intervention driving that reverse transfer. Heat naturally moves down a temperature difference, as the figure shows. Transfer across this finite difference is an irreversible process.", "secondLaw"],
      ["The ideal reversible description", "An ideal reversible process passes through equilibrium states, allowing its pressure and volume to be represented along a curve. The sequence can be traversed in either direction in the ideal limit. This differs from ordinary heat transfer across a finite temperature difference. Reversibility requires restoring the surroundings as well as the system.", "reversible"],
      ["Work in the processes listed in the table", "The table lists two process conditions. Isobaric means constant pressure: work equals pressure multiplied by the change in volume, written W equals p delta V. Isochoric means constant volume: the pressure–volume work is zero. These relations describe work; the second law separately describes the natural direction of heat transfer.", "fig2"],
    ],
  },
  { id: electrical, title: 'Conductors and Insulators',
    anchors: { electrons: [117, 525, 880, 661], insulation: [117, 680, 882, 834], induction: [117, 888, 882, 1004], polarization: [117, 1024, 882, 1178] },
    steps: [
      ["What makes a material a conductor?", "A conductor allows electric charge to move through it. In metals such as copper, some outer electrons are loosely bound and can move from atom to atom. These are conduction electrons. Their freedom to move makes copper a good conductor; the atoms themselves do not travel along the wire.", "electrons"],
      ["What makes a material an insulator?", "An insulator has no freely moving conduction electrons under the conditions discussed here. Charge therefore moves through it with great difficulty. Excess charge tends to remain near where it was added, instead of spreading freely. Glass, wood and plastic are examples listed on this page.", "insulation"],
      ["Why a cable uses both kinds of material", "The adapter uses metal wires and connectors to conduct electricity along the intended route. Rubber or plastic covers the wires and acts as insulation, restricting charge from escaping outward. The two materials have different jobs: the metal provides conduction, while the covering provides insulation. The photograph highlights this practical combination.", "fig1"],
      ["A charged object can redistribute electrons", "A neutral conductor has balanced total positive and negative charges, but its electrons can still move. Bring a positively charged object nearby, and it attracts electrons toward the nearer side. The electrons redistribute within the conductor. The nearby object need not touch it for this electric force to act.", "induction"],
      ["Polarization does not change the total charge", "After redistribution, the near side has excess negative charge and the far side has a relative positive charge. The conductor remains neutral overall because its electrons have only changed position. This separation of charge is called polarization. Distinguish it from adding or removing charge: polarization changes where charge is located.", "polarization"],
    ],
  },
];

for (const lesson of lessons) {
  const file = path.resolve(config.dataDir, 'experiences', lesson.id, 'record.json');
  const original = await fs.readFile(file, 'utf8');
  const rec = JSON.parse(original) as ExperienceRecord;
  if (rec.scene.style.mood === 'reviewed-teaching-v4') { console.log(`${lesson.id}: already repaired`); continue; }
  if (!rec.quick.title.includes(lesson.title)) throw new Error(`Unexpected page: ${lesson.id}`);
  const isThermal = lesson.id === thermal;
  const scene = SceneSchema.parse({
    v: 1, page: rec.scene.page, lang: rec.scene.lang, kind: 'explainer', title: lesson.title,
    style: { font: 'sans', mood: 'reviewed-teaching-v4' },
    anchors: { ...Object.fromEntries(rec.quick.figures.map((f) => [f.id, f.box])), ...lesson.anchors },
    vars: isThermal ? [{ id: 't', min: 0, max: 4, init: 0, role: 'time', unit: 's' }] : [],
    elements: isThermal ? [
      { id: 'heat-direction', type: 'path', points: [[411, 489], [493, 489]], stroke: '#c93636', strokeW: 4, draw: true, hidden: true },
      { id: 'heat-marker', type: 'shape', shape: 'circle', x: '411 + 82 * min(t / 4, 1)', y: 489, w: 9, h: 9, fill: '#c93636', hidden: true },
    ] : [],
    steps: lesson.steps.map(([title, narration, anchor], i) => ({ id: `teach-${i + 1}`, title, narration,
      highlight: [anchor], set: isThermal ? { t: 0 } : {}, play: isThermal && i === 2,
      show: isThermal && i === 2 ? ['heat-direction', 'heat-marker'] : [],
      hide: isThermal && i !== 2 ? ['heat-direction', 'heat-marker'] : [], dur: 1.2,
    })),
    audio: { narrator: { style: 'Calm, formal Indian English teacher' }, lines: [], sfx: [] },
  });
  const version = (rec.sceneVersion ?? 1) + 1;
  const updated = { ...rec, scene, sceneVersion: version,
    audio: scene.steps.map((step) => ({ id: `v${version}-${step.id}`, kind: 'narration', stepId: step.id, text: step.narration!, url: '', durationMs: 0, version })),
    verification: { status: 'faithful', repaired: true, checks: [{ name: 'Manual source-page review', method: 'faithfulness', pass: true,
      detail: 'Explanations checked against the saved textbook page. Removed invented quantities and unrelated overlays; diagram coordinates follow the detected page regions.' }], summary: 'Teaching sequence reviewed against the saved textbook page.' },
  };
  await fs.writeFile(file.replace('record.json', 'record.before-teaching-v4.json'), original, { flag: 'wx' });
  await fs.writeFile(file, JSON.stringify(updated));
  console.log(`${lesson.id}: repaired ${scene.steps.length} steps; backup saved`);
}
