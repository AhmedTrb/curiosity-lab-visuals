import { apply, combine, placed } from './moves';
import type { Move, Point } from './types';

/** The careful fit leaves out this many points at each end, and then looks at every second one. */
const TRIMMED = 3;
const EVERY = 2;
/** How many points to each side of its own place a point may look for the nearest one. */
const WINDOW = 8;
const ROUNDS = 6;
/** Pixels. A point that is further off than this counts as this far off. */
const WORST_ERROR = 8;
/** Pixels. A point that lies this much further off than its distance across the curve has slid past the end. */
const SLID_OFF = 4;

type Three = [number, number, number];

function averageOf(points: readonly Point[]): Point {
  const sum = points.reduce(([x, y], point) => [x + point[0], y + point[1]] as const, [0, 0] as const);
  return [sum[0] / points.length, sum[1] / points.length];
}

/**
 * The best turn and shift to lay a blank over a tab, in one calculation. Point 1 of the tab belongs to the last point
 * of the blank, and so on, because both pieces are walked clockwise. Both sides need the same number of points.
 */
export function quickFit(tab: readonly Point[], blank: readonly Point[]): { move: Move; rms: number } {
  const count = tab.length;
  if (blank.length !== count) throw new Error(`A side of ${count} points can't be laid over one of ${blank.length}`);
  const [tabMiddle, blankMiddle] = [averageOf(tab), averageOf(blank)];
  let [along, across, energy] = [0, 0, 0];
  tab.forEach(([tabX, tabY], i) => {
    const [x, y] = [tabX - tabMiddle[0], tabY - tabMiddle[1]];
    const [u, v] = [blank[count - 1 - i]![0] - blankMiddle[0], blank[count - 1 - i]![1] - blankMiddle[1]];
    along += u * x + v * y;
    across += u * y - v * x;
    energy += x * x + y * y + u * u + v * v;
  });
  const rms = Math.sqrt(Math.max(0, (energy - 2 * Math.hypot(along, across)) / count));
  return { move: placed(blankMiddle, tabMiddle, Math.atan2(across, along), 1), rms };
}

/** Direction of the curve at every point, with length 1. */
function directionsOf(line: readonly Point[]): readonly Point[] {
  return line.map((_, i) => {
    const [before, after] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const [x, y] = [after[0] - before[0], after[1] - before[1]];
    const length = Math.hypot(x, y);
    return [x / length, y / length];
  });
}

/** One number for many distances: half the RMS plus 0.625 times the average, so that a few bad points count less than in the RMS. */
function summarise(distances: readonly number[]): number {
  const mean = distances.reduce((sum, d) => sum + d, 0) / distances.length;
  const squared = distances.reduce((sum, d) => sum + d * d, 0) / distances.length;
  return 0.5 * Math.sqrt(squared) + 0.625 * mean;
}

/** Solves three equations with three unknowns, by Cramer's rule. */
function solve(rows: readonly [Three, Three, Three], right: Three): Three {
  const determinant = ([[a, b, c], [d, e, f], [g, h, i]]: readonly [Three, Three, Three]) =>
    a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const whole = determinant(rows);
  const withColumn = (column: number) =>
    determinant(rows.map((row, r) => row.map((value, k) => (k === column ? right[r]! : value))) as [Three, Three, Three]) / whole;
  return [withColumn(0), withColumn(1), withColumn(2)];
}

interface Landing {
  /** Where a point of the blank lies now. */
  readonly at: Point;
  /** Straight out of the tab, at the nearest point of it. */
  readonly out: Point;
  /** Distance across the curve, with a sign. */
  readonly across: number;
  readonly away: number;
}

/** The small turn and shift that bring the points closest to the tab. They may slide along it for free. */
function nudge(landings: readonly Landing[]): Move {
  const middle = averageOf(landings.map(({ at }) => at));
  const sums: [Three, Three, Three] = [[1e-6, 0, 0], [0, 1e-6, 0], [0, 0, 1e-6]];
  const right: Three = [0, 0, 0];
  for (const { at, out, across } of landings) {
    const weight = 1 / Math.max(Math.abs(across), 1);
    const row: Three = [out[0], out[1], out[1] * (at[0] - middle[0]) - out[0] * (at[1] - middle[1])];
    row.forEach((value, r) => {
      right[r]! -= weight * value * across;
      row.forEach((other, k) => (sums[r]![k]! += weight * value * other));
    });
  }
  const [x, y, angle] = solve(sums, right);
  return placed(middle, [middle[0] + x, middle[1] + y], angle, 1);
}

/**
 * Starts from the quick fit. Then, six rounds long, every point of the blank looks for the nearest point of the tab,
 * and the blank is turned and shifted a little. This is called ICP, iterative closest point.
 * `error` is in pixels. Made for sides with 128 points.
 */
export function carefulFit(tab: readonly Point[], blank: readonly Point[]): { move: Move; error: number } {
  const last = tab.length - 1;
  const directions = directionsOf(tab);
  const land = (move: Move): readonly Landing[] => {
    const landings: Landing[] = [];
    for (let i = TRIMMED; i < tab.length - TRIMMED; i += EVERY) {
      const at = apply(move, blank[last - i]!);
      let [nearest, away] = [0, Infinity];
      for (let k = Math.max(0, i - WINDOW); k <= Math.min(last, i + WINDOW); k++) {
        const distance = Math.hypot(at[0] - tab[k]![0], at[1] - tab[k]![1]);
        if (distance < away) [nearest, away] = [k, distance];
      }
      const out: Point = [directions[nearest]![1], -directions[nearest]![0]];
      const across = (at[0] - tab[nearest]![0]) * out[0] + (at[1] - tab[nearest]![1]) * out[1];
      landings.push({ at, out, across, away });
    }
    return landings;
  };

  let { move } = quickFit(tab, blank);
  for (let round = 1; round < ROUNDS; round++) move = combine(nudge(land(move)), move);
  const errors = land(move).map(({ across, away }) => Math.min(away > Math.abs(across) + SLID_OFF ? away : Math.abs(across), WORST_ERROR));
  return { move, error: summarise(errors) };
}

/** Written without small arrays, because it runs for every point in every frame while the blank is dragged. */
function distanceToLine(point: Point, line: readonly Point[]): number {
  const x = point[0];
  const y = point[1];
  let nearest = Infinity;
  for (let i = 1; i < line.length; i++) {
    const from = line[i - 1]!;
    const to = line[i]!;
    const stepX = to[0] - from[0];
    const stepY = to[1] - from[1];
    const awayX = x - from[0];
    const awayY = y - from[1];
    const along = (awayX * stepX + awayY * stepY) / (stepX * stepX + stepY * stepY || 1);
    const t = along < 0 ? 0 : along > 1 ? 1 : along;
    const offX = awayX - stepX * t;
    const offY = awayY - stepY * t;
    const squared = offX * offX + offY * offY;
    if (squared < nearest) nearest = squared;
  }
  return Math.sqrt(nearest);
}

/**
 * How far the blank lies from the tab when it is moved by `move`, in pixels, for the live number while it is dragged.
 * It adds the distances up like `carefulFit` does, so the two agree at the best fit.
 */
export function gapAt(tab: readonly Point[], blank: readonly Point[], move: Move): number {
  const trimmed = Math.round((TRIMMED * blank.length) / 128);
  const points = blank.slice(trimmed, blank.length - trimmed);
  return summarise(points.map((point) => distanceToLine(apply(move, point), tab)));
}
