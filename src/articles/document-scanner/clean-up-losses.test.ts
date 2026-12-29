import { expect, test } from 'vitest';
import { cleanUp } from './clean';
import { findLosses } from './clean-up-losses';
import { flattenPage } from './homography';
import { takeExamplePhoto } from './sample-photo';
import type { Pixels } from './types';

function picture(levels: readonly number[], width: number): Pixels {
  const data = new Uint8ClampedArray(levels.length * 4);
  levels.forEach((level, i) => data.set([level, level, level, 255], i * 4));
  return { width, height: levels.length / width, data };
}

/** Wide bands of ink and paper, each 10 rows of 8. */
const bands = (levels: readonly number[]): Pixels => picture(levels.flatMap((level) => Array<number>(80).fill(level)), 8);

test('counts ink that turns white and paper that turns black', () => {
  const losses = findLosses(bands([200, 40, 150, 120]), bands([255, 30, 150, 255]));
  expect(losses.inkGone(41)).toBeCloseTo(0.5);
  expect(losses.inkGone(151)).toBe(0);
  expect(losses.paperGone(120)).toBe(0);
  expect(losses.paperGone(121)).toBeCloseTo(0.5);
  expect(losses.paperGone(201)).toBe(1);
  expect(losses.keepsInkFrom).toBe(151);
  expect(losses.keepsPaperTo).toBe(120);
});

test('an evenly lit page does have a cut-off that works', () => {
  const losses = findLosses(bands([200, 40, 60, 210]), bands([255, 30, 40, 255]));
  expect(losses.keepsInkFrom).toBeLessThan(losses.keepsPaperTo);
});

test('no cut-off works for the example', () => {
  const { photo, corners } = takeExamplePhoto();
  const flat = flattenPage(photo, corners, 600).page;
  const losses = findLosses(flat, cleanUp(flat).page);
  expect(losses.keepsInkFrom).toBeGreaterThan(losses.keepsPaperTo + 10);
});
