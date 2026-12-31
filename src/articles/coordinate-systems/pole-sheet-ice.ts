import { mix } from './earth-shape';
import type { Ring } from './types';

/** Where the ice ends, every 15° from 180° west: late summer, then late winter. Drawn by eye, not measured. */
const EDGES: readonly (readonly [number, number])[] = [
  [75, 61], [76, 59], [76, 59], [76, 60], [77, 62], [78, 58], [80, 53], [81, 53],
  [80, 56], [75, 62], [76, 68], [79, 74], [81, 77], [82, 77], [81, 75], [81, 69],
  [82, 66], [82, 66], [81, 66], [80, 66], [79, 64], [78, 62], [77, 60], [76, 60],
];
const DEGREES_APART = 15;
const POINTS_BETWEEN = 5;

/** The ice around the pole, from its smallest (0) to its largest (1). The land has to be drawn over it. */
export function iceEdge(growth: number): Ring {
  const latAt = (i: number) => {
    const [least, most] = EDGES[((i % EDGES.length) + EDGES.length) % EDGES.length]!;
    return mix(least, most, growth);
  };
  return Array.from({ length: EDGES.length * POINTS_BETWEEN + 1 }, (_, k) => {
    const i = Math.floor(k / POINTS_BETWEEN);
    const share = (k % POINTS_BETWEEN) / POINTS_BETWEEN;
    const [a, b, c, d] = [latAt(i - 1), latAt(i), latAt(i + 1), latAt(i + 2)];
    // A curve through all of the points (Catmull-Rom), so that the edge has no corners.
    const lat = b + 0.5 * share * (c - a + share * (2 * a - 5 * b + 4 * c - d + share * (3 * (b - c) + d - a)));
    return { lat, lng: -180 + (k * DEGREES_APART) / POINTS_BETWEEN };
  });
}
