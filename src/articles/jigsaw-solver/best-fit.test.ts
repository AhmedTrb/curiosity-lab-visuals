import { describe, expect, test } from 'vitest';
import { carefulFit, gapAt, quickFit } from './best-fit';
import { angleOf, apply, placed } from './moves';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { Point } from './types';

/** A made-up tab of 128 points. */
const TAB: readonly Point[] = Array.from({ length: 128 }, (_, i) => {
  const t = i / 127;
  return [230 * t, -60 * Math.exp(-(((t - 0.45) / 0.13) ** 2)) + 6 * Math.sin(9 * t)];
});
const AWAY = placed([110, -20], [400, 300], 2.2, 1);
/** The blank that fits it: the same curve, walked the other way round, somewhere else. */
const BLANK = TAB.map((point) => apply(AWAY, point)).reverse();

const offBy = (fit: ReturnType<typeof quickFit>) => Math.max(...BLANK.map((p, i) => Math.hypot(...difference(apply(fit.move, p), TAB[127 - i]!))));
const difference = (a: Point, b: Point): [number, number] => [a[0] - b[0], a[1] - b[1]];

test('a curve fits its own reverse perfectly, wherever it lies', () => {
  const quick = quickFit(TAB, BLANK);
  expect(quick.rms).toBeCloseTo(0, 4);
  expect(offBy(quick)).toBeCloseTo(0, 4);
  const careful = carefulFit(TAB, BLANK);
  expect(careful.error).toBeCloseTo(0, 4);
  expect(angleOf(careful.move)).toBeCloseTo(-2.2, 6);
  expect(gapAt(TAB, BLANK, careful.move)).toBeCloseTo(0, 4);
});

test('the gap grows when the blank is pulled away', () => {
  const { move } = quickFit(TAB, BLANK);
  const gaps = [0, 1, 5, 20, 80].map((y) => gapAt(TAB, BLANK, { ...move, y: move.y + y }));
  expect([...gaps].sort((a, b) => a - b)).toEqual(gaps);
  expect(gaps.at(-1)).toBeGreaterThan(20);
});

describe.skipIf(!hasPuzzle('small'))('the real sides (needs puzzles/small.json)', async () => {
  const { fits, story } = hasPuzzle('small') ? await loadPuzzle('small') : ({} as never);
  const sideOf = (side: number) => story.fine[side]!;
  const tab = () => sideOf(story.tab);

  test.each([
    ['the real partner', 'partner', 0.68, 0.28],
    ['the look-alike', 'lookAlike', 2.24, 1.42],
  ] as const)('%s gets the same numbers as in the solver', (_, who, rms, error) => {
    const blank = sideOf(story[who]);
    expect(quickFit(tab(), blank).rms).toBeCloseTo(rms, 2);
    const careful = carefulFit(tab(), blank);
    expect(careful.error).toBeCloseTo(error, 2);

    const solver = fits.find((fit) => fit.tab === story.tab && fit.blank === story[who])!;
    for (const point of [blank[0]!, blank[64]!, blank[127]!]) {
      expect(Math.hypot(...difference(apply(careful.move, point), apply(solver.move, point)))).toBeLessThan(0.05);
    }
    expect(Math.abs(gapAt(tab(), blank, solver.move) - error)).toBeLessThan(0.1);
  });
});
