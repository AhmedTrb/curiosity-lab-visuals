import { expect, test } from 'vitest';
import { angleOf, apply, between, combine, during, NO_MOVE, placed, sizeOf, undo } from './moves';
import type { Move, Point } from './types';

const turned = placed([10, 20], [100, -40], 2.5, 1.5);

function expectSame(a: Move, b: Move) {
  for (const key of ['a', 'b', 'x', 'y'] as const) expect(a[key]).toBeCloseTo(b[key], 9);
}

test('a move turns, resizes and shifts a point', () => {
  expect(apply({ a: 0, b: 2, x: 5, y: 1 }, [3, 0])).toEqual([5, 7]);
});

test('combining does the second move first', () => {
  const shift: Move = { a: 1, b: 0, x: 10, y: 0 };
  const quarterTurn: Move = { a: 0, b: 1, x: 0, y: 0 };
  expect(apply(combine(quarterTurn, shift), [0, 0])).toEqual([0, 10]);
});

test('a move and its opposite are no move', () => {
  expectSame(combine(turned, undo(turned)), NO_MOVE);
  expectSame(combine(undo(turned), turned), NO_MOVE);
});

test('placed brings the middle where it should be', () => {
  const [x, y] = apply(turned, [10, 20]);
  expect(x).toBeCloseTo(100);
  expect(y).toBeCloseTo(-40);
  expect(angleOf(turned)).toBeCloseTo(2.5);
  expect(sizeOf(turned)).toBeCloseTo(1.5);
});

test('between starts and ends exactly at its two moves', () => {
  expect(between(turned, NO_MOVE, [1, 2], 0)).toEqual(turned);
  expect(between(turned, NO_MOVE, [1, 2], 1)).toEqual(NO_MOVE);
});

test('between turns the short way, and carries the middle along a straight line', () => {
  const middle: Point = [7, 3];
  const [from, to] = [placed(middle, [0, 0], 3, 1), placed(middle, [10, 20], -3, 1)];
  const half = between(from, to, middle, 0.5);
  expect(Math.abs(angleOf(half))).toBeCloseTo(Math.PI);
  const [x, y] = apply(half, middle);
  expect([x, y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, 10]);
});

test('during eases from 0 to 1 within its part of a step', () => {
  expect([0, 0.2, 0.4, 0.6, 1].map((progress) => during(progress, 0.2, 0.6))).toEqual([0, 0, expect.closeTo(0.5), 1, 1]);
});
