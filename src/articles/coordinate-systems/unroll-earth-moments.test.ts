import { expect, test } from 'vitest';
import { keptMoment, momentAt } from './unroll-earth-moments';
import { STEPS } from './unroll-earth-steps';

test('every step begins with the picture that the last one ended with', () => {
  for (let step = 1; step < STEPS.length; step++) {
    expect(momentAt(step, 0), `step ${step}`).toEqual(momentAt(step - 1, 1));
  }
});

test('the Earth goes from a ball to a barrel, a sheet, the web map and the equal-area map', () => {
  expect(momentAt(0, 0)).toMatchObject({ barrel: 0, open: 0, up: 0, press: 0 });
  expect(momentAt(0, 1)).toMatchObject({ barrel: 1, open: 0 });
  expect(momentAt(1, 1)).toMatchObject({ barrel: 1, open: 1, tilt: 0, up: 0, tooWide: 1 });
  expect(momentAt(2, 1)).toMatchObject({ up: 1, press: 0, tooBig: 1 });
  expect(momentAt(3, 1)).toMatchObject({ up: 1, splits: 2, tiles: 1 });
  expect(momentAt(4, 1)).toMatchObject({ up: 0, press: 1, squashed: 1 });
  expect(momentAt(5, 1)).toMatchObject({ press: 1, close: 1, counted: 1 });
});

test('the map is never stretched up and pressed down at once', () => {
  for (let p = 0; p <= 1; p += 0.01) {
    for (const { up, press } of [momentAt(4, p), keptMoment(p, 0)]) expect(Math.min(up, press)).toBe(0);
  }
});

test('the switch ends on the two maps from the story', () => {
  expect(keptMoment(0, 0)).toMatchObject({ up: 1, press: 0, tooBig: 1, squashed: 0 });
  expect(keptMoment(1, 0)).toMatchObject({ up: 0, press: 1, tooBig: 0, squashed: 1 });
});
