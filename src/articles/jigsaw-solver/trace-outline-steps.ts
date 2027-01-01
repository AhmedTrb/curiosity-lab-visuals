import type { Step } from '../../lib/step-scene';
import { levelLine } from './contour';
import { FACTS } from './facts';
import type { Point } from './types';

const { brighter, cutoff, darker, outlinePoints } = FACTS;

export const STEPS: readonly Step[] = [
  { sentence: 'Zoom in on the edge. Each square is one pixel of the scan, and its number is how bright it is.', seconds: 4.5 },
  { sentence: `Pick a cut-off: ${cutoff}. Brighter squares are piece, darker ones are background.`, seconds: 4 },
  { sentence: "Following the squares would give a staircase. But the edge isn't a staircase.", seconds: 4 },
  {
    sentence: `So look between two neighbours. From ${brighter} down to ${darker}, the brightness passes ${cutoff} about halfway. Put a point there.`,
    seconds: 5.5,
  },
  { sentence: 'Do that along every row and column, and join the points. The line now runs between the pixels.', seconds: 6.5 },
  {
    sentence: `All the way round, that gives ${outlinePoints.toLocaleString('en')} evenly spaced points. A light smoothing takes out the last jitter.`,
    seconds: 5,
  },
];

/** The ends of the slider. Beyond them the line leaves the patch. */
export const LOWEST_CUTOFF = 20;
export const HIGHEST_CUTOFF = 190;

/** What to say about a cut-off. `drift` is how many dots the line has moved into the piece. */
export function aboutCutoff(chosen: number, drift: number): string {
  if (chosen === cutoff) return `Cut-off ${chosen}, the one the computer chose. Move it, and watch the line.`;
  const pixels = Math.abs(drift).toFixed(1);
  if (pixels === '0.0') return `Cut-off ${chosen}: the line hardly moves.`;
  return `Cut-off ${chosen}: the line lies ${pixels} pixels further ${drift > 0 ? 'into the piece' : 'out'}. And a pixel is tiny.`;
}

/** The sides between a bright square and a dark one. Each square reaches half a dot around its middle. */
export function staircase(rows: readonly (readonly number[])[], limit: number): readonly (readonly [Point, Point])[] {
  const isBright = (x: number, y: number) => rows[y]![x]! > limit;
  return rows.flatMap((row, y) =>
    row.flatMap((_, x) => {
      const sides: (readonly [Point, Point])[] = [];
      if (x + 1 < row.length && isBright(x, y) !== isBright(x + 1, y)) sides.push([[x + 0.5, y - 0.5], [x + 0.5, y + 0.5]]);
      if (y + 1 < rows.length && isBright(x, y) !== isBright(x, y + 1)) sides.push([[x - 0.5, y + 0.5], [x + 0.5, y + 0.5]]);
      return sides;
    }),
  );
}

/** The column and row of a `bright` square with a `dark` one right below it. */
export function pairIn(rows: readonly (readonly number[])[], bright: number, dark: number): Point {
  for (const [y, row] of rows.entries()) {
    const x = row.findIndex((value, column) => value === bright && rows[y + 1]?.[column] === dark);
    if (x >= 0) return [x, y];
  }
  throw new Error(`The patch has no ${bright} above a ${dark}`);
}

/** Dots from a point to a part of a line. */
function distanceTo([x, y]: Point, [u, v]: Point, [s, t]: Point): number {
  const [dx, dy] = [s - u, t - v];
  const along = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - u - along * dx, y - v - along * dy);
}

/** Dots from a point to the nearest place on any of the lines. */
export function distanceToLines(point: Point, lines: readonly (readonly Point[])[]): number {
  return Math.min(...lines.flatMap((line) => line.slice(1).map((end, i) => distanceTo(point, line[i]!, end))));
}

/**
 * Dots between the lines of two cut-offs, on average. More than 0 when the line of `chosen` lies further into
 * the bright part. The ends are left out, because there the other line may already have left the patch.
 */
export function driftOf(rows: readonly (readonly number[])[], limit: number, chosen: number): number {
  const from = levelLine(rows, limit).flat();
  const inner = from.length > 6 ? from.slice(2, -2) : from;
  const lines = levelLine(rows, chosen);
  const distances = inner.map((point) => distanceToLines(point, lines));
  const average = distances.reduce((sum, distance) => sum + distance, 0) / distances.length;
  return chosen < limit ? -average : average;
}
