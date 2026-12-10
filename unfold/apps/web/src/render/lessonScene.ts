import { inkMapFromGrey, layoutScene, type QuickRead, type Scene } from '@living-book/scene';

export function prepareLessonScene(scene: Scene, image: HTMLImageElement, figures: QuickRead['figures'] = []): Scene {
  const prepared = structuredClone(scene);
  for (const figure of figures) prepared.anchors[figure.id] = figure.box;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = scene.page.w; canvas.height = scene.page.h;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const grey = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < grey.length; i++) grey[i] = Math.round(pixels[i * 4]! * 0.299 + pixels[i * 4 + 1]! * 0.587 + pixels[i * 4 + 2]! * 0.114);
    layoutScene(prepared, inkMapFromGrey(grey, canvas.width, canvas.height), []);
  } catch {}
  return prepared;
}
