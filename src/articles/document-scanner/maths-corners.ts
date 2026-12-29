import type { Line, Quad, Spot } from './types';

/** Where two lines cross, or undefined when they run the same way. */
export function crossing(one: Line, two: Line): Spot | undefined {
  // Cramer's rule. The bottom is the sine of the angle between the lines, so it is 0 for parallel ones.
  const bottom = Math.sin(two.angle - one.angle);
  if (Math.abs(bottom) < 1e-6) return undefined;
  return {
    x: (one.distance * Math.sin(two.angle) - two.distance * Math.sin(one.angle)) / bottom,
    y: (two.distance * Math.cos(one.angle) - one.distance * Math.cos(two.angle)) / bottom,
  };
}

/** The page's own corners, with 1 as its full width and full height. Same order as a Quad. */
export const PAGE_CORNERS: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

/** One equation: the eight numbers that a to h are multiplied by, and what they must add up to. */
export interface Equation {
  readonly factors: readonly number[];
  readonly total: number;
}

/** Two equations per corner, one for x and one for y, in the order of the corners. */
export function cornerEquations(photo: Quad): Equation[] {
  return PAGE_CORNERS.flatMap(({ x: u, y: v }, i) => {
    const { x, y } = photo[i]!;
    // `|| 0` turns -0 into 0.
    return [
      { factors: [u, v, 1, 0, 0, 0, -u * x || 0, -v * x || 0], total: x },
      { factors: [0, 0, 0, u, v, 1, -u * y || 0, -v * y || 0], total: y },
    ];
  });
}

/** Solves as many equations as there are unknowns, by Gaussian elimination. Undefined if they don't settle it. */
export function solve(equations: readonly Equation[]): number[] | undefined {
  const rows = equations.map(({ factors, total }) => [...factors, total]);
  const size = rows.length;
  for (let column = 0; column < size; column++) {
    const best = rows.slice(column).reduce((most, row, i) => (Math.abs(row[column]!) > Math.abs(rows[most]![column]!) ? column + i : most), column);
    [rows[column], rows[best]] = [rows[best]!, rows[column]!];
    const pivot = rows[column]!;
    if (Math.abs(pivot[column]!) < 1e-9) return undefined;
    for (let i = 0; i < size; i++) {
      if (i === column) continue;
      const times = rows[i]![column]! / pivot[column]!;
      rows[i] = rows[i]!.map((value, k) => value - times * pivot[k]!);
    }
  }
  return rows.map((row, i) => row[size]! / row[i]!);
}
