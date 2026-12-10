// The page's corners and the CSS that puts a layer on them. No tracker here: lessons and stories import this without
// loading the AR tracker and its maths libraries.
export type MV = number[][];
export type TrackerState = 'idle' | 'prewarming' | 'ready' | 'tracking' | 'lost' | 'searching';
export type Corners = [number, number, number, number, number, number, number, number]; // x0,y0 … x3,y3 in video pixels

/** Is MindAR detection data (its `matchingData`: one entry per pyramid level) all of a target of this size? Each level
 *  is the target scaled by its own `scale` (MindAR's buildImageList). Lessons compiled while other pages compiled at
 *  the same time got levels of those pages (fixed in apps/server/src/tracking.ts on 2026-11-20); such data never
 *  matches the page in the camera. */
export function detectionLevelsFit(levels: { width: number; height: number; scale: number }[] | null | undefined, w: number, h: number): boolean {
  if (!Array.isArray(levels) || !levels.length || !(w > 0) || !(h > 0)) return false;
  return levels.every((k) => !!k && Math.abs(k.width - Math.round(w * k.scale)) <= 1 && Math.abs(k.height - Math.round(h * k.scale)) <= 1);
}

/** Solve the homography (h8 = 1) mapping the rectangle (0,0)-(W,H) onto four screen points; returns a CSS matrix3d. */
export function cornersToMatrix3d(W: number, H: number, p: number[]): string | null {
  const src = [[0, 0], [W, 0], [W, H], [0, H]];
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = src[i]![0]!, y = src[i]![1]!, X = p[i * 2]!, Y = p[i * 2 + 1]!;
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X]);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-9) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r]![c]! / A[c]![c]!; for (let k = c; k < 9; k++) A[r]![k]! -= f * A[c]![k]!; }
  }
  const h = A.map((row, i) => row[8]! / row[i]!);
  return `matrix3d(${h[0]},${h[3]},0,${h[6]}, ${h[1]},${h[4]},0,${h[7]}, 0,0,1,0, ${h[2]},${h[5]},0,1)`;
}
