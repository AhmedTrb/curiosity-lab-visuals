import type { Point } from './coordinates';
import { add, scale, slerp, toPoint, toVector } from './vectors';

/** Straight line on a map whose degrees are all the same size, as flat Pythagoras sees it. */
export function flatPath(a: Point, b: Point, steps = 128): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  });
}

/**
 * Shortest path on a sphere. Longitudes run on past ±180° instead of jumping, so that a map can
 * draw one unbroken line.
 */
export function greatCirclePath(a: Point, b: Point, steps = 128): Point[] {
  const from = toVector(a);
  const to = toVector(b);
  let turns = 0;
  let previous = a.lng;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const { lat, lng } = i === 0 ? a : i === steps ? b : toPoint(slerp(from, to, i / steps));
    if (lng + turns - previous > 180) turns -= 360;
    if (lng + turns - previous < -180) turns += 360;
    previous = lng + turns;
    return { lat, lng: previous };
  });
}

/** Middle of the shortest path. */
export function midpoint(a: Point, b: Point): Point {
  return toPoint(scale(add(toVector(a), toVector(b)), 0.5));
}
