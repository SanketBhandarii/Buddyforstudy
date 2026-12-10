# The 3D toolkit

Shared pieces for every 3D picture in Unfold. The library's hall (`views/books/world/`) is built from them; the landing page can be too. Nothing in this folder knows about the library.

The look is the product's own: warm paper, pencil lines along every edge, a few flat tones of shade, hard offset shadows, the handwritten fonts for anything we letter. Stylised, not photo-real.

## House rules

1. **Load 3D only where it is shown.** Files marked "no three.js" below are tiny and may be imported anywhere. Everything else pulls in three.js (about 160 kB gzipped): import it only from a file that is itself loaded with `lazy(() => import(...))` or `import()`.
2. **Ask the device first.** `detectTier()` gives `'full'`, `'light'` or `'plain'`. On `'plain'` (no WebGL, a software renderer) show your plain version and load nothing. Step down when `onSlow` fires.
3. **Draw only when something changes.** Never call `renderer.render` yourself. Change the scene, then call `stage.loop.invalidate()`; things that move register with `stage.loop.add()` or use `stage.motion.to()`. A still scene costs no frames.
4. **Colours come from the CSS variables.** Use `stage.theme` (or `readTheme()`), never a literal colour. The stage tells you when the reader's settings change them (`stage.onTheme`).
5. **Keep a plain version** with the same content and actions, and offer the content as real elements over or beside the canvas (the canvas is `aria-hidden`). Respect `prefersStill()`.

## What is here

| File | What it gives you | three.js |
|---|---|---|
| `support.ts` | `detectTier()`, `glSupport()`, `pixelRatioCap(tier)`, `prefersStill()`, `FrameGovernor`, `rememberTier()` | no |
| `theme.ts` | `readTheme()`, `onThemeChange()`, `rgb()`, `mixRgb()`, `cssOf()`, `contrast()`, `luminance()` | no |
| `loop.ts` | `RenderLoop`: `invalidate()`, `add(ticker)`, `setPaused()`, frame times in `times` | no |
| `motion.ts` | `ease`, `Tween`, `Motion` (`to(seconds, update, easing, end)`), `Timeline` (named stretches: play, reverse, skip), `follow()`, `lerp`, `clamp`, `smooth` | no |
| `pencil.ts` | Drawing by hand on a 2D canvas: `wobblyLine`, `wobblyRect`, `wobblyPath`, `hatch`, `dots`, `fitText`, `drawLines`, `strokeIcon`, `seeded`, `fontsReady` | no |
| `pictures.ts` | `PictureLoader` (a few at a time, most wanted first, made small while decoding), `colorsOf(picture)` | no |
| `book/layout.ts` | `BookLook` (how a book is described), `BookSize`, the skin layout `SKIN` | no |
| `book/skin.ts` | `drawSkin(canvas, { look, theme, cover, scale })`: a real cover or a cover we draw, a matching spine, page edges, the mark for "coming soon"; `skinColors()`; `drawInside()` | no |
| `stage.ts` | `createStage(host, { tier, onLost, onSlow, beforeDraw })`: canvas, renderer, scene, camera, loop, motion, theme, the shared material values; pixel-ratio cap, resize, pause when off screen or hidden, context loss | yes |
| `paper.ts` | `paperMaterial(options)`: the one material of the look (flat colour or picture, toon shade, pencil edges, patterns, fade with distance); `PATTERN` | yes |
| `boxes.ts` | `BoxBatch`: furniture made of boards, any number of them in one draw call | yes |
| `labels.ts` | `LabelSheet` and `LabelBatch`: all the lettering of a scene on one canvas, in one draw call | yes |
| `book/geometry.ts` | `closedBookGeometry(size)` (one piece, for shelves), `openBookGeometry(size)` | yes |
| `ambient.ts` | `DustBeam`: dust turning in a beam of light, moved in the shader from one time value (`step(dt)`, `fade`) | yes |
| `book/model.ts` | `BookModel`: a book that opens (`setBook`, `setSkin`, `setInside`, `setOpen(0..1)`, `setFan(0..1)`, `pageCenter()`) | yes |

## A book on a page, in thirty lines

```ts
// HeroBook.ts: load this file with import() from a component that has already checked detectTier()
import { CanvasTexture } from 'three';
import { createStage } from '../three/stage';
import { BookModel } from '../three/book/model';
import { drawSkin, drawInside, skinColors } from '../three/book/skin';
import { PictureLoader } from '../three/pictures';
import { makeCanvas } from '../three/pencil';
import { ease } from '../three/motion';
import type { BookLook } from '../three/book/layout';
import type { Tier } from '../three/support';

export function mountHeroBook(host: HTMLElement, tier: Tier, coverUrl: string, onLost: () => void) {
  const stage = createStage(host, { tier, onLost, fov: 34 });
  const look: BookLook = { id: 'jesc1', title: 'Science', badge: '10', badgeLabel: 'Class', imprint: 'NCERT', pattern: 'bands', state: 'ready',
    colors: { main: '#e9d77b', dark: '#5c531c', light: '#f6f1d6' } };
  const book = new BookModel(stage.shared);
  book.setBook({ w: 0.2, h: 0.265, t: 0.03 });
  book.setSkin(null, skinColors(look, stage.theme).flat);      // a flat colour until the cover has come
  book.group.position.set(-0.1, -0.13, 0);
  stage.scene.add(book.group);
  stage.camera.position.set(0, 0, 0.75);

  const paint = (cover: CanvasImageSource | null) => {
    const skin = makeCanvas(1, 1), inside = makeCanvas(1, 1);
    drawSkin(skin, { look, theme: stage.theme, cover, scale: 2.5 });
    drawInside(inside, { theme: stage.theme, id: look.id, note: 'Open me', scale: 1.5 });
    book.setSkin(new CanvasTexture(skin), [1, 1, 1]);
    book.setInside(new CanvasTexture(inside), [1, 1, 1]);
    stage.loop.invalidate();                                     // something changed: one frame
  };
  new PictureLoader().load(coverUrl, 512).then(paint, () => paint(null));
  stage.onTheme.add(() => paint(null));                           // colours or fonts changed: paint again

  const open = () => stage.motion.to(0.7, (k) => { book.setOpen(k); book.setFan(k); }, ease.out);
  return { open, dispose: () => { book.dispose(); stage.dispose(); } };
}
```

Fonts: lettering is drawn with the app's fonts, so wait for them once before the first `drawSkin` of a drawn cover or a spine: `await fontsReady(['700 32px ' + theme.fontHead, '400 32px ' + theme.fontBody])`.

## Things to know

- **Colour numbers are plain.** The paper material uses the CSS colour values as they are and shows pictures unchanged, so a face with a tone of 1 has exactly its CSS colour. Set instance colours with `color.setRGB(r, g, b)` from `rgb(theme.x)`; do not convert colour spaces.
- **Pencil edges** need to know a face's size in metres. `BoxBatch` works it out from each box's stretch; your own geometry needs a `face` attribute (see `book/geometry.ts`) and `edges: 'face'`.
- **Patterns** (`PATTERN.grain`, `planks`, `dots`, `floor`, `shade`, `inset`, `glow`) are drawn by the shader per instance: no textures.
- **One skin, one draw call.** A closed book is one mesh with one small texture (272 x 256 units times a scale). Paint on one shared canvas, call `renderer.initTexture(texture)`, and reuse the canvas for the next book (see `views/books/world/books.ts`).
- **Tiers.** `full`: pixel ratio up to 2, antialiasing, extras. `light`: up to 1.5, no antialiasing; give up your extras and use smaller skins. `plain`: no stage at all. A stage does not step down by itself: it calls `onSlow` after two slow runs of frames (average over 30 ms), and the screen decides (see `views/books/view.ts`).
- **Light and drawing in.** `shared.uPool` (x, z, radius, strength) lays a pool of warm lamplight on the floor and dims what is outside it; `shared.uDraw` (pencil height, colour height, softness) draws a scene in from the floor up: pencil lines first, then colour. `earthOf(theme)` gives the warm colour for wood, from the theme.
- **Covers.** `drawSkin` takes `aspect` (the front face's width over height) and never stretches a cover; `spineStrip(picture)` finds the strip of spine many publishers' covers carry, and the skin wears it as the spine. `PictureLoader` never enlarges a picture.
- **In a scrolling page** pass `touch: 'pan-y'` to `createStage`, so a vertical swipe scrolls the page.
- **Calm mode.** `stage.motion.speed = 0` makes every tween end on its first frame.
- **Measuring.** `stage.loop.times` holds the latest frame times in milliseconds, `stage.loop.frames` the frames drawn, `stage.renderer.info` the draw calls and what the graphics chip holds.
- **Disposing.** `stage.dispose()` gives the graphics context back at once (browsers allow only a few). Dispose your own geometries, materials and textures first.
