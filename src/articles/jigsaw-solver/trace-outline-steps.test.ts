import { describe, expect, test } from 'vitest';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import { aboutCutoff, driftOf, HIGHEST_CUTOFF, LOWEST_CUTOFF, pairIn, staircase } from './trace-outline-steps';

/** Gets 20 darker with every dot to the right. */
const SLOPE = [0, 1, 2].map(() => [100, 80, 60, 40, 20, 0]);

test('the staircase follows the sides of the squares', () => {
  expect(staircase([[90, 10], [90, 90]], 50)).toEqual([
    [[0.5, -0.5], [0.5, 0.5]],
    [[0.5, 0.5], [1.5, 0.5]],
  ]);
});

test('measures how far the line moves with another cut-off', () => {
  expect(driftOf(SLOPE, 50, 50)).toBeCloseTo(0);
  expect(driftOf(SLOPE, 50, 70)).toBeCloseTo(1);
  expect(driftOf(SLOPE, 50, 30)).toBeCloseTo(-1);
});

test('finds two neighbours, the brighter one above the darker one', () => {
  expect(pairIn([[1, 112], [112, 2], [49, 3]], 112, 49)).toEqual([0, 1]);
  expect(() => pairIn([[112, 49]], 112, 49)).toThrow('112');
});

test('says which way the line went', () => {
  expect(aboutCutoff(78, 0)).toContain('the computer chose');
  expect(aboutCutoff(120, 0.551)).toContain('0.6 pixels further into the piece');
  expect(aboutCutoff(40, -0.66)).toContain('0.7 pixels further out');
  expect(aboutCutoff(79, 0.02)).toContain('hardly moves');
});

describe.skipIf(!hasPuzzle('small'))('on the scan (needs puzzles/small.json)', () => {
  test('every cut-off on the slider gives one line, and a higher one never moves it out', async () => {
    const { cutoff, patch } = (await loadPuzzle('small')).theory;
    let before = -Infinity;
    for (let chosen = LOWEST_CUTOFF; chosen <= HIGHEST_CUTOFF; chosen += 5) {
      const drift = driftOf(patch.rows, cutoff, chosen);
      expect(Math.abs(drift)).toBeLessThan(2.5);
      expect(drift).toBeGreaterThanOrEqual(before);
      before = drift;
    }
  });

  test('the point between 112 and 49 is one of the points on the line', async () => {
    const { patch } = (await loadPuzzle('small')).theory;
    expect(pairIn(patch.rows, 112, 49)).toEqual([5, 2]);
  });
});
