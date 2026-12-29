import type { Point } from './coordinates';

/** x points to 0° longitude on the equator, y to 90° east, and z to the North Pole. */
export type Vector = readonly [number, number, number];

const RAD = Math.PI / 180;
const TINY = 1e-9;

export const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vector, by: number): Vector => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vector): number => Math.hypot(...a);
export const mix = (a: Vector, b: Vector, t: number): Vector => add(scale(a, 1 - t), scale(b, t));

/** Length 1 in the same direction, or the fallback when there is no direction. */
export function unit(a: Vector, fallback: Vector = [0, 0, 1]): Vector {
  const size = length(a);
  return size < TINY ? fallback : scale(a, 1 / size);
}

export function toVector({ lat, lng }: Point): Vector {
  const ring = Math.cos(lat * RAD);
  return [ring * Math.cos(lng * RAD), ring * Math.sin(lng * RAD), Math.sin(lat * RAD)];
}

export function toPoint(vector: Vector): Point {
  const [x, y, z] = vector;
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lng: Math.atan2(y, x) / RAD };
}

/** Any direction at a right angle to this one. */
export function perpendicular(a: Vector): Vector {
  return unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
}

/** Turns a vector around a unit axis. */
export function rotate(vector: Vector, axis: Vector, angle: number): Vector {
  const along = scale(axis, dot(axis, vector) * (1 - Math.cos(angle)));
  return add(add(scale(vector, Math.cos(angle)), scale(cross(axis, vector), Math.sin(angle))), along);
}

/** The point a fraction `t` of the way along the shortest arc between two unit vectors. */
export function slerp(a: Vector, b: Vector, t: number): Vector {
  const across = cross(a, b);
  const angle = Math.atan2(length(across), dot(a, b));
  if (angle < TINY) return a;
  // Opposite points have no single shortest arc, so any direction will do.
  const axis = length(across) < TINY ? perpendicular(a) : unit(across);
  const side = cross(axis, a);
  return add(scale(a, Math.cos(angle * t)), scale(side, Math.sin(angle * t)));
}
