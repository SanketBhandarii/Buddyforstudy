import { describe, expect, it } from 'vitest';
import { SceneRuntime, SceneSchema } from '@living-book/scene';
import { tracePath } from './lessonMotion';
import { prepareLessonScene } from './lessonScene';

describe('instructional overlays', () => {
  it('keeps the marker moving at a consistent speed across an unevenly sampled path', () => {
    const path: [number, number][] = [[0, 0], [20, 0], [20, 0], [20, 80]];
    expect(tracePath(path, 0.5).at(-1)).toEqual([20, 30]);
    expect(tracePath(path, 0.6).at(-1)).toEqual([20, 40]);
    expect(tracePath(path, 1)).toEqual(path);
    expect(tracePath(path, 0)).toEqual([[0, 0]]);
  });

  it('keeps printed diagram text visible despite the generic pulse in earlier saved lessons', () => {
    const highlight = {
      id: 'layer7', type: 'shape', shape: 'rect', x: 20, y: 5, w: 240, h: 25, fill: '#2a6cdf', opacity: 0.3,
      anim: [{ prop: 'opacity', from: 0.55, to: 1, dur: 1.6, loop: 'pingpong' }],
    };
    const scene = SceneSchema.parse({
      v: 1, kind: 'explainer', page: { w: 1000, h: 1400 },
      elements: [highlight, { ...highlight, id: 'layer4', opacity: 't > 2 ? 0.3 : 0' },
        { ...highlight, id: 'fade', anim: [{ prop: 'opacity', from: 0, to: 0.2, dur: 1 }] }],
    });
    const prepared = prepareLessonScene(scene, {} as HTMLImageElement);
    const runtime = new SceneRuntime(prepared);
    runtime.tick(1.6);
    expect(runtime.frame().map(r => r.opacity)).toEqual([0.3, 0, 0.2]);
    runtime.tick(1);
    expect(runtime.frame()[1]?.opacity).toBe(0.3);
    expect(scene.elements[0]?.anim).toHaveLength(1);
  });
});
