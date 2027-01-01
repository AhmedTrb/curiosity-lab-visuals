import { describe, expect, test } from 'vitest';
import { angleAt, bends, FLATTEST_BEND, rankSets, type RankedSet } from './corners';
import { FACTS } from './facts';
import { aboutAngle, bestUntil, inTriedOrder, nearestIndex, sharpRuns, straightestBefore } from './find-corners-walk';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { Point } from './types';

const made = (set: readonly number[], score: number): RankedSet => ({ set, score, area: 0, skew: 0, mismatch: 0, offEdge: 0 });

test('finds the sharp stretches, also the one across the start', () => {
  const angles = [100, 180, 130, 120, 180, 180, 110];
  expect(sharpRuns(angles, 140)).toEqual([{ from: 2, to: 3 }, { from: 6, to: 7 }]);
  expect(sharpRuns([180, 180], 140)).toEqual([]);
});

test('tries the sets in the order of the outline, and remembers the best one', () => {
  const ranked = [made([1, 2, 4, 9], 0.4), made([1, 2, 3, 9], 0.1), made([1, 2, 3, 4], -2)];
  const tried = inTriedOrder(ranked);
  expect(tried.map(({ score }) => score)).toEqual([-2, 0.1, 0.4]);
  expect(bestUntil(tried).map(({ score }) => score)).toEqual([-2, 0.1, 0.4]);
  expect(bestUntil([...tried].reverse()).map(({ score }) => score)).toEqual([0.4, 0.4, 0.4]);
});

test('finds the point that the reader touched', () => {
  const points: readonly Point[] = [[0, 0], [10, 0], [10, 10]];
  expect(nearestIndex(points, [9, 2])).toBe(1);
});

test('says what an angle means', () => {
  expect(aboutAngle(104)).toMatch(/^104°.*could be a corner/);
  expect(aboutAngle(150)).toMatch(/^150°.*140°/);
  expect(aboutAngle(180)).toMatch(/^180°.*straight/);
  expect(aboutAngle(230)).toMatch(/^230°.*inwards/);
});

describe.skipIf(!hasPuzzle('small'))('the amber piece (needs puzzles/small.json)', () => {
  test('has one sharp stretch for every bend, and a straight place to begin', async () => {
    const { arm, outline } = (await loadPuzzle('small')).theory;
    const angles = outline.map((_, index) => angleAt(outline, index, arm));
    const found = bends(outline, arm);
    const runs = sharpRuns(angles, FLATTEST_BEND);
    expect(runs).toHaveLength(FACTS.bends);
    for (const { index } of found) {
      expect(runs.filter(({ from, to }) => [index, index + outline.length].some((at) => at >= from && at <= to))).toHaveLength(1);
    }
    expect(Math.round(angles[straightestBefore(angles, found[0]!.index, arm)]!)).toBe(180);
  });

  test('the best set is met on the way, and stays the best until the end', async () => {
    const { arm, outline } = (await loadPuzzle('small')).theory;
    const ranked = rankSets(outline, arm);
    const best = bestUntil(inTriedOrder(ranked));
    expect(best).toHaveLength(FACTS.sets);
    expect(best.at(-1)).toBe(ranked[0]);
  });
});
