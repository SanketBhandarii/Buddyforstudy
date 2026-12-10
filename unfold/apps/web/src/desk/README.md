# On your desk

3D models of ideas from the books. A reader turns a model on the screen, walks through its short lesson, and puts it on a
real desk or floor through the camera. A model has no place of its own: it lives in the page of its diagram
(`/diagrams/<figureId>?3d=1`), is marked in the gallery and in the search ("Stands on your desk"), and is offered in a
lesson of a page about the same idea, a scanned page too. `/ar/<id>?lab` shows a model alone, for checks.
The live tutor works beside a model and acts on it through tools (`packages/scene/src/desk-tools.ts`).

| Device | What "Put it on my desk" does |
|---|---|
| Android, Chrome (ARCore) | WebXR: the phone finds a surface, a ring shows the place, a tap puts the model down. One finger turns it, two fingers size it, "Floor size" makes it three times as large, "Move it" picks it up. The steps and sliders keep working. |
| iPhone, iPad | Safari has no WebXR. The model opens in Apple's AR viewer from a stored `.usdz` file that holds one loop of the motion (no steps, no sliders there). |
| Computer, other browsers | The model on the screen, and a code to open it on a phone. |

## Files

| File | What it is | three.js |
|---|---|---|
| `types.ts` | What a model is: `DeskMeta`, `DeskStep`, `DeskControl`, `DeskState`, `DeskModel` | no |
| `catalog.ts` | The list of models (it finds the files in `models/`), `deskFor(figureId)` | no |
| `links.ts` | `deskUrl(meta)`, `deskPoster(id)`, `deskUsdz(id)` without the list (the homepage links to a few models and stays small) | no |
| `kit.ts` | The parts a model is built from: colours, materials, solids, tubes, arrows, labels, beads on a path | yes |
| `player.ts` | Shows a model: the view on the screen, AR through WebXR, gestures | yes |
| `usdz.ts` | Writes a model as a file for Apple's AR viewer, with one loop of motion recorded | yes |
| `DeskApp.tsx`, `desk.css` | The two pages | loads the above on demand |
| `models/<id>.meta.ts` | What one model is (loaded with the gallery: keep it small, no three.js) | no |
| `models/<id>.ts` | How one model is built and moves (loaded when it is opened) | yes |

## Writing a model

Copy `models/seasons.meta.ts` and `models/seasons.ts`. The two files are found by themselves.

1. **Metres, on the desk.** `size` 0.30 to 0.50. Centred on the origin, base on y = 0, +y up, seen first from +z.
2. **It moves, and the motion is the lesson.** Each step (`state.step`) changes what is shown, held or pointed out.
   Allocate nothing in `update()`.
3. **Source and match words (required):** `source.figureId` is the library figure whose page shows the model;
   `match` is 4 to 10 phrases that name the idea and nothing else (they offer the model to similar diagrams,
   searches and scanned pages). 3b. **Steps:** 4 to 6; `say` under about 160 characters, plain words, correct for the class the book is for.
4. **Only meshes** with the kit's materials, groups, and `kit.flow` beads. No lines, points, sprites, shaders, textures
   (except `kit.label`) or lights: they cannot go into the Apple file.
5. **Animate by moving things** (position, rotation, scale, `visible`). When `state.exporting` is true the motion must
   depend only on `state.t` and repeat after `loopSeconds`: that loop is what the Apple file plays.
6. **Budget:** about 150 meshes, 80,000 triangles, 12 labels, 40 beads a flow.
7. **Correct science**, at the level of the book. Where a model is not to scale, a step says so.

Then make its stored files (the picture for the gallery and the `.usdz`), with the web app running:

```bash
node apps/web/scripts/desk-store.mjs http://localhost:5183 <id>
```

They go to `apps/web/public/models/` and are part of the site. `src/desk/catalog.test.ts` checks every model's
description.

## Things to know

- AR starts only from a tap, on a page served over https (or localhost).
- In AR the page's own elements lie over the camera picture (WebXR "DOM overlay"). An element with `data-ar-ui` is a
  control: a tap on it does not put the model down.
- Labels turn to the reader on the screen and in WebXR. In the Apple file they face the front and lean back a little.
- A model that needs its own light (a lit half of a planet) draws the dark half as a see-through shell instead: it then
  looks the same in any room and in the Apple file.
- Nothing here calls an AI model. Steps can be read aloud by the device's own voice.
