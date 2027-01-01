import { expect, test } from 'vitest';
import { RACE_SPEEDS, raceLength, stepsFor, totalOf, aboutSpeed } from './big-puzzle-steps';

const SECONDS = { outlines: 10, trim: 28, matching: 6, assembly: 0.1, positions: 0.9 };

test('adds up all stages', () => {
  expect(totalOf(SECONDS)).toBeCloseTo(45);
});

test('the race plays at the speed that its sentence promises, and a little longer to put the pieces together', () => {
  const last = stepsFor(SECONDS).at(-1)!;
  expect(last.sentence).toContain(`${RACE_SPEEDS.fast} times faster`);
  expect(last.sentence).toContain('about a tenth of a second');
  expect(last.seconds).toBeCloseTo(raceLength(SECONDS, RACE_SPEEDS.fast) / RACE_SPEEDS.fast);
  expect(raceLength(SECONDS, RACE_SPEEDS.real)).toBeGreaterThan(totalOf(SECONDS));
});

test('has the same number of steps, and no clock time, when nothing is known about the seconds', () => {
  expect(stepsFor()).toHaveLength(stepsFor(SECONDS).length);
  expect(stepsFor().at(-1)!.sentence).not.toMatch(/second/);
});

test('says how long the reader waits', () => {
  expect(aboutSpeed('real', SECONDS, false)).toContain('45 seconds');
  expect(aboutSpeed('fast', SECONDS, false)).toContain('9 seconds');
});
