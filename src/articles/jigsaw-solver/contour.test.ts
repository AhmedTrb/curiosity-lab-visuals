import { describe, expect, test } from 'vitest';
import { crossing, levelLine } from './contour';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

test('finds the exact place between two neighbours', () => {
  expect(crossing(112, 49, 78.4)).toBeCloseTo(0.533, 3);
  expect(crossing(0, 100, 25)).toBe(0.25);
});

test('goes round a bright spot, clockwise, and closes', () => {
  const line = levelLine([[0, 0, 0], [0, 100, 0], [0, 0, 0]], 50);
  expect(line).toHaveLength(1);
  expect(line[0]).toHaveLength(5);
  expect(line[0]![0]).toEqual(line[0]!.at(-1));
  const area = line[0]!.slice(1).reduce((sum, [x, y], i) => sum + line[0]![i]![0] * y - x * line[0]![i]![1], 0) / 2;
  expect(area).toBeCloseTo(0.5);
});

test('a straight edge gives one straight line between the dots', () => {
  expect(levelLine([[90, 90, 10], [90, 90, 10], [90, 90, 10]], 50)).toEqual([[[1.5, 0], [1.5, 1], [1.5, 2]]]);
});

test('two bright dots that only touch at a corner stay apart, unless the middle is bright', () => {
  expect(levelLine([[100, 0], [0, 100]], 60)).toHaveLength(2);
  const joined = levelLine([[100, 0], [0, 100]], 40);
  expect(joined).toHaveLength(2);
  // The lines now cut off the two dark corners instead: here the top right one.
  expect(joined).toContainEqual([[0.6, 0], [1, 0.4]]);
});

test('nothing to draw when every dot is on the same side', () => {
  expect(levelLine([[1, 2], [3, 4]], 50)).toEqual([]);
});

describe.skipIf(!hasPuzzle('small'))('the patch from the scan (needs puzzles/small.json)', () => {
  test('one line crosses it, and lies on the outline that the solver found', async () => {
    const { theory } = await loadPuzzle('small');
    const { corner, rows } = theory.patch;
    const lines = levelLine(rows, theory.cutoff);
    expect(lines).toHaveLength(1);
    for (const [x, y] of lines[0]!) {
      const away = Math.min(...theory.outline.map(([u, v]) => Math.hypot(u - corner[0] - x, v - corner[1] - y)));
      // The outline is one point per pixel, and lightly smoothed.
      expect(away).toBeLessThan(0.6);
    }
  });
});
