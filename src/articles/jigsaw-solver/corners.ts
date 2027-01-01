import type { Point } from './types';

/** Degrees. A bend that is flatter than this can't be a corner. */
export const FLATTEST_BEND = 140;
export const MOST_BENDS = 16;

/** A place where the outline turns sharply. `index` is its point on the outline. */
export interface Bend { readonly index: number; readonly angle: number }

export interface SetScore {
  readonly score: number;
  /** The area inside the four points, compared with the area of the piece. */
  readonly area: number;
  /** 0 when all four angles are right angles. */
  readonly skew: number;
  /** 0 when opposite sides have the same length. */
  readonly mismatch: number;
  /** 0 when the outline leaves and reaches every corner along the edges between the four points. */
  readonly offEdge: number;
}

export interface RankedSet extends SetScore { readonly set: readonly number[] }

const at = (outline: readonly Point[], index: number): Point => outline[(index + outline.length) % outline.length]!;
const from = ([x, y]: Point, [u, v]: Point): Point => [u - x, v - y];
const lengthOf = ([x, y]: Point) => Math.hypot(x, y);
const unit = (arrow: Point): Point => [arrow[0] / lengthOf(arrow), arrow[1] / lengthOf(arrow)];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** More than 0 for points that run clockwise on the screen. */
function areaOf(points: readonly Point[]): number {
  return points.reduce((sum, [x, y], i) => sum + x * at(points, i + 1)[1] - y * at(points, i + 1)[0], 0) / 2;
}

/**
 * Degrees between two arms, which reach `arm` points back and `arm` points ahead along the outline.
 * 180 on a straight stretch, and less where the piece sticks out. Above 180 it goes inwards.
 */
export function angleAt(outline: readonly Point[], index: number, arm: number): number {
  const here = at(outline, index);
  const [back, ahead] = [from(here, at(outline, index - arm)), from(here, at(outline, index + arm))];
  const degrees = (Math.atan2(ahead[0] * back[1] - ahead[1] * back[0], dot(ahead, back)) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** The sharpest spot of each bend, in the order of the outline. Two of them are always more than one arm apart. */
export function bends(outline: readonly Point[], arm: number): readonly Bend[] {
  const sharpestFirst = outline
    .map((_, index): Bend => ({ index, angle: angleAt(outline, index, arm) }))
    .filter(({ angle }) => angle <= FLATTEST_BEND)
    .sort((a, b) => a.angle - b.angle);
  const kept: Bend[] = [];
  for (const bend of sharpestFirst) {
    if (kept.length === MOST_BENDS) break;
    const apart = (other: Bend) => Math.min(Math.abs(bend.index - other.index), outline.length - Math.abs(bend.index - other.index));
    if (kept.every((other) => apart(other) > arm)) kept.push(bend);
  }
  return kept.sort((a, b) => a.index - b.index);
}

function scoreWith(outline: readonly Point[], wholeArea: number, arm: number, set: readonly number[]): SetScore {
  const quad = set.map((index) => at(outline, index));
  const edges = quad.map((corner, k) => from(corner, at(quad, k + 1)));
  const units = edges.map(unit);
  const lengths = edges.map(lengthOf);

  const area = areaOf(quad) / wholeArea;
  const skew = average(units.map((edge, k) => Math.abs(dot(edge, at(units, k + 1)))));
  const mismatch = average([0, 1].map((k) => 1 - Math.min(lengths[k]!, lengths[k + 2]!) / Math.max(lengths[k]!, lengths[k + 2]!)));
  const offEdge = average(
    set.map((index, k) => {
      const leaving = unit(from(quad[k]!, at(outline, index + arm)));
      const arriving = unit(from(at(outline, index - arm), quad[k]!));
      return 1 - (dot(leaving, units[k]!) + dot(arriving, at(units, k - 1))) / 2;
    }),
  );
  return { score: 0.5 * area - 2 * skew - mismatch - 4 * offEdge, area, skew, mismatch, offEdge };
}

/** How much four points of the outline, in its order, look like the corners of a piece. */
export function scoreSet(outline: readonly Point[], arm: number, set: readonly number[]): SetScore {
  return scoreWith(outline, areaOf(outline), arm, set);
}

/** Every set of four bends with its score, best first. The first one holds the corners. */
export function rankSets(outline: readonly Point[], arm: number): readonly RankedSet[] {
  const spots = bends(outline, arm).map(({ index }) => index);
  const area = areaOf(outline);
  const sets = spots.flatMap((a, i) =>
    spots.slice(i + 1).flatMap((b, j) => spots.slice(i + j + 2).flatMap((c, k) => spots.slice(i + j + k + 3).map((d) => [a, b, c, d]))),
  );
  return sets.map((set) => ({ set, ...scoreWith(outline, area, arm, set) })).sort((a, b) => b.score - a.score);
}
