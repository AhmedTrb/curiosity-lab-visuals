import { expect, test } from 'vitest';
import { ILULISSAT } from './facts';
import { flatten } from './flat-maps';
import { metresOnFlat, placeFromMetres, TOWN_METRES } from './one-strip-grid';
import type { Place } from './types';

const RADIANS = Math.PI / 180;
const KM = 6378.137;

function kmBetween(a: Place, b: Place): number {
  const [p, q] = [a.lat * RADIANS, b.lat * RADIANS];
  const half = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b.lng - a.lng) * RADIANS) / 2) ** 2;
  return 2 * KM * Math.asin(Math.sqrt(half));
}

/** Degrees that a grid's upward lines lean to the right of strip 22's, near one spot. */
function lean(strip: number, { east, north }: { east: number; north: number }): number {
  const [low, high] = [north, north + 1000].map((n) => flatten(placeFromMetres({ east, north: n }, strip), 'strip', -51));
  return Math.atan2(high!.x - low!.x, high!.y - low!.y) / RADIANS;
}

test('the town’s numbers lead back to the town', () => {
  const place = placeFromMetres(TOWN_METRES, 22);
  expect(kmBetween(place, ILULISSAT)).toBeLessThan(0.05);
});

test('the same numbers in the next strip are 6 degrees and 238 km further east', () => {
  const wrong = placeFromMetres(TOWN_METRES, 23);
  expect(wrong.lng - ILULISSAT.lng).toBeCloseTo(6, 2);
  expect(wrong.lat).toBeCloseTo(ILULISSAT.lat, 2);
  expect(Math.abs(kmBetween(ILULISSAT, wrong) / 237.6 - 1)).toBeLessThan(0.005);
});

test('the grids of strips 22 and 23 are tilted by 5.61 degrees where they meet', () => {
  // The shared edge is 3° west of strip 23's middle line, about 118 km.
  expect(Math.abs(lean(23, { east: 500_000 - 118_400, north: 7_678_874 }))).toBeCloseTo(5.61, 1);
  expect(lean(22, { east: 500_000 + 118_400, north: 7_678_874 })).toBeCloseTo(0, 9);
});

test('the middle line is called 500,000', () => {
  expect(placeFromMetres({ east: 500_000, north: 7_600_000 }, 22).lng).toBeCloseTo(-51, 9);
  expect(placeFromMetres({ east: 500_000, north: 7_600_000 }, 23).lng).toBeCloseTo(-45, 9);
  expect(metresOnFlat({ east: 500_000, north: 7_600_000 }).x).toBe(0);
});

test('metres are where the flat strip puts their place', () => {
  const metres = { east: 612_345, north: 7_712_345 };
  const [direct, viaBall] = [metresOnFlat(metres), flatten(placeFromMetres(metres, 22), 'strip', -51)];
  expect(viaBall.x).toBeCloseTo(direct.x, 9);
  expect(viaBall.y).toBeCloseTo(direct.y, 9);
});
