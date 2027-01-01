import type { Move, Point } from './types';

export const NO_MOVE: Move = { a: 1, b: 0, x: 0, y: 0 };
const WHOLE_TURN = 2 * Math.PI;

export const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));

/** Goes from 0 to 1 while `progress` goes from `start` to `end`, gently at both ends. */
export function during(progress: number, start: number, end: number): number {
  const t = clamp((progress - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export function apply({ a, b, x, y }: Move, [px, py]: Point): Point {
  return [a * px - b * py + x, b * px + a * py + y];
}

/** One move that does `second` first, and then `first`. */
export function combine(first: Move, second: Move): Move {
  const [x, y] = apply(first, [second.x, second.y]);
  return { a: first.a * second.a - first.b * second.b, b: first.a * second.b + first.b * second.a, x, y };
}

export function undo({ a, b, x, y }: Move): Move {
  const squared = a * a + b * b;
  const [backA, backB] = [a / squared, -b / squared];
  return { a: backA, b: backB, x: -(backA * x - backB * y), y: -(backB * x + backA * y) };
}

/** Radians, clockwise on the screen. */
export const angleOf = ({ a, b }: Move) => Math.atan2(b, a);
/** How much bigger the move makes things. */
export const sizeOf = ({ a, b }: Move) => Math.hypot(a, b);

/** Turns by `angle`, resizes, and brings the point `middle` to `to`. */
export function placed(middle: Point, to: Point, angle: number, size: number): Move {
  const turned: Move = { a: Math.cos(angle) * size, b: Math.sin(angle) * size, x: 0, y: 0 };
  const [x, y] = apply(turned, middle);
  return { ...turned, x: to[0] - x, y: to[1] - y };
}

/**
 * Part of the way from one move to another, `t` from 0 to 1. The point `middle`, such as the middle of a piece,
 * goes along a straight line, and the turn takes the short way round.
 */
export function between(from: Move, to: Move, middle: Point, t: number): Move {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const [start, end] = [apply(from, middle), apply(to, middle)];
  const turn = angleOf(to) - angleOf(from);
  const shortest = turn - WHOLE_TURN * Math.round(turn / WHOLE_TURN);
  return placed(middle, [mix(start[0], end[0], t), mix(start[1], end[1], t)], angleOf(from) + shortest * t, mix(sizeOf(from), sizeOf(to), t));
}
