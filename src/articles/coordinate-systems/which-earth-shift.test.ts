import { expect, test } from 'vitest';
import { ILULISSAT } from './facts';
import { afterShift, moveBetween, NEWER_SHIFT, OLDER_SHIFT, slideInRadii } from './which-earth-shift';

/** The answers come from PROJ 9.5.1, for the town's numbers read as Qornoq 1927 (EPSG:4194). */
test('the older shift, EPSG:1797, moves the pin 247.4 m towards 120°', () => {
  const place = afterShift(ILULISSAT, OLDER_SHIFT);
  expect(place.lat).toBeCloseTo(69.21869100407487, 8);
  expect(place.lng).toBeCloseTo(-51.09319030816041, 8);
  const { metres, bearing } = moveBetween(ILULISSAT, place);
  expect(metres).toBeCloseTo(247.43, 1);
  expect(bearing).toBeCloseTo(120, 1);
});

test('the newer shift, EPSG:1798, moves it 247.7 m, which is printed as 248 m', () => {
  const place = afterShift(ILULISSAT, NEWER_SHIFT);
  expect(place.lat).toBeCloseTo(69.21871828966442, 8);
  expect(place.lng).toBeCloseTo(-51.09313975436796, 8);
  const { east, north, metres, bearing } = moveBetween(ILULISSAT, place);
  expect(Math.round(metres)).toBe(248);
  expect(bearing).toBeCloseTo(119.15, 1);
  expect(Math.hypot(east, north)).toBeCloseTo(metres, 6);
});

test('a place that does not move is no distance away', () => {
  expect(moveBetween(ILULISSAT, ILULISSAT).metres).toBe(0);
});

test('the 1927 model lies towards the lower right, seen from above Greenland', () => {
  const { x, y, z } = slideInRadii(-38);
  expect(x).toBeGreaterThan(0);
  expect(y).toBeLessThan(0);
  expect(Math.hypot(x, y, z) * 6_378_137).toBeCloseTo(Math.hypot(163.511, 127.533, 159.789), 6);
});
