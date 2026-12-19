type Point = [number, number];

/** Reveal a line by distance. A short bend and a long straight must not take the same time. */
export function tracePath(points: Point[], fraction: number): Point[] {
  if (points.length < 2 || fraction >= 1) return points;
  const shown = [points[0]!];
  if (fraction <= 0) return shown;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  let left = length * fraction;
  for (let i = 1; i < points.length && left > 0; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segment === 0) continue;
    if (left < segment) {
      const t = left / segment;
      shown.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      break;
    }
    shown.push(b);
    left -= segment;
  }
  return shown;
}

/** Ease both ends, measured in seconds on the lesson clock so pause and replay are deterministic. */
export function easeInOut(elapsed: number, seconds: number) {
  const t = Math.min(1, Math.max(0, elapsed / seconds));
  return t * t * (3 - 2 * t);
}
