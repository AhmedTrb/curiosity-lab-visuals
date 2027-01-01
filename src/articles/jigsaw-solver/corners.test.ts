import { describe, expect, test } from 'vitest';
import { angleAt, bends, rankSets, scoreSet } from './corners';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { Point } from './types';

/** A rectangle of 60 by 40 with a point every pixel, clockwise from the top left. */
const RECTANGLE: readonly Point[] = [
  ...Array.from({ length: 60 }, (_, i): Point => [i, 0]),
  ...Array.from({ length: 40 }, (_, i): Point => [60, i]),
  ...Array.from({ length: 60 }, (_, i): Point => [60 - i, 40]),
  ...Array.from({ length: 40 }, (_, i): Point => [0, 40 - i]),
];

test('the arms make 180 degrees on a straight stretch, 90 at a corner and 270 at a dent', () => {
  expect(angleAt(RECTANGLE, 30, 5)).toBeCloseTo(180);
  expect(angleAt(RECTANGLE, 0, 5)).toBeCloseTo(90);
  expect(angleAt([...RECTANGLE].reverse(), 199, 5)).toBeCloseTo(270);
});

test('a rectangle has four bends, and they get the best possible score', () => {
  expect(bends(RECTANGLE, 5).map(({ index }) => index)).toEqual([0, 60, 100, 160]);
  const [best] = rankSets(RECTANGLE, 5);
  expect(best).toEqual({ set: [0, 60, 100, 160], score: 0.5, area: 1, skew: 0, mismatch: 0, offEdge: 0 });
});

describe.skipIf(!hasPuzzle('small'))('the amber piece (needs puzzles/small.json)', async () => {
  const { theory } = hasPuzzle('small') ? await loadPuzzle('small') : ({} as never);

  test('has ten bends, at the places and angles that the solver finds', () => {
    const { arm, outline } = theory;
    expect([outline.length, arm]).toEqual([2228, 40]);
    const found = bends(outline, arm);
    expect(found.map(({ index }) => index)).toEqual([26, 242, 350, 568, 753, 1029, 1241, 1585, 1805, 2083]);
    expect(found.map(({ angle }) => Math.round(angle))).toEqual([91, 112, 111, 100, 105, 100, 98, 107, 111, 106]);
  });

  test.each([
    [[26, 568, 1241, 1585], 0.458, 1.019, 0.006, 0.001, 0.01],
    [[26, 568, 753, 2083], -0.144, 0.365, 0.06, 0.058, 0.037],
    [[753, 1029, 1805, 2083], -5.805, 0.178, 0.084, 0.034, 1.423],
  ] as const)('the set %j gets the score of the solver', (set, score, area, skew, mismatch, offEdge) => {
    const found = scoreSet(theory.outline, theory.arm, set);
    Object.entries({ score, area, skew, mismatch, offEdge }).forEach(([name, value]) => {
      expect(Math.abs(found[name as keyof typeof found] - value), name).toBeLessThan(0.001);
    });
  });

  test('the four corners win from 210 sets', () => {
    const ranked = rankSets(theory.outline, theory.arm);
    expect(ranked).toHaveLength(210);
    expect(ranked[0]!.set).toEqual([26, 568, 1241, 1585]);
    expect(ranked[1]!.set).toEqual([26, 568, 753, 2083]);
    expect(ranked.at(-1)!.set).toEqual([753, 1029, 1805, 2083]);
  });
});
