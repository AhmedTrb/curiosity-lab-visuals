import { FLATTEST_BEND, type RankedSet } from './corners';
import type { Point } from './types';

/** A stretch of the outline where every angle is sharp. `to` is past the last point when it crosses the start. */
export interface Run { readonly from: number; readonly to: number }

export function sharpRuns(angles: readonly number[], limit: number): readonly Run[] {
  const count = angles.length;
  const isSharp = (index: number) => angles[(index + count) % count]! <= limit;
  return angles.flatMap((_, from) => {
    if (!isSharp(from) || isSharp(from - 1)) return [];
    let to = from;
    while (isSharp(to + 1) && to - from < count) to++;
    return [{ from, to }];
  });
}

/** The straightest spot with both arms before `index`, which is a bend just after the start of the outline. */
export function straightestBefore(angles: readonly number[], index: number, arm: number): number {
  const last = angles.length + index - arm - 1;
  const spots = Array.from({ length: arm }, (_, k) => (last - k) % angles.length);
  return spots.reduce((best, spot) => (Math.abs(angles[spot]! - 180) < Math.abs(angles[best]! - 180) ? spot : best));
}

/** The order in which the computer goes through the sets, which comes before sorting them. */
export function inTriedOrder(ranked: readonly RankedSet[]): readonly RankedSet[] {
  return [...ranked].sort((a, b) => {
    const k = a.set.findIndex((index, i) => index !== b.set[i]);
    return k < 0 ? 0 : a.set[k]! - b.set[k]!;
  });
}

/** For every set, the best one so far. */
export function bestUntil(tried: readonly RankedSet[]): readonly RankedSet[] {
  let best = tried[0];
  return tried.map((set) => {
    if (set.score > best!.score) best = set;
    return best!;
  });
}

export function nearestIndex(points: readonly Point[], [x, y]: Point): number {
  const distance = ([u, v]: Point) => Math.hypot(u - x, v - y);
  return points.reduce((best, point, index) => (distance(point) < distance(points[best]!) ? index : best), 0);
}

/** What to say about the place where the reader has put the point. `degrees` is a whole number. */
export function aboutAngle(degrees: number): string {
  if (degrees <= FLATTEST_BEND) return `${degrees}°. That is sharp enough, so it could be a corner.`;
  if (degrees < 170) return `${degrees}°. Too flat for a corner, because the limit is ${FLATTEST_BEND}°.`;
  if (degrees <= 190) return `${degrees}°. Here the outline is straight, or nearly.`;
  return `${degrees}°. More than 180° means that the outline bends inwards.`;
}
