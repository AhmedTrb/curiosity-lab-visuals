import { beforeAll, expect, test } from 'vitest';
import { countryShape, loadShapes } from './country-shapes';
import { MIDDLES } from './facts';
import { flatShape, KM2_PER_SQUARE, squaresIn } from './unroll-earth-areas';
import type { Spot } from './earth-marks';

const EARTH_KM = 6371;
beforeAll(() => loadShapes());

const areaOf = (spots: readonly Spot[]) =>
  Math.abs(spots.reduce((sum, { x, y }, i) => sum + x * spots[(i + 1) % spots.length]!.y - spots[(i + 1) % spots.length]!.x * y, 0)) / 2;

test('the real-size outline has the true area', () => {
  const [ring] = flatShape(countryShape('Greenland'), MIDDLES.Greenland);
  expect((areaOf(ring!) * EARTH_KM ** 2) / 2.21e6).toBeGreaterThan(0.98);
  expect((areaOf(ring!) * EARTH_KM ** 2) / 2.21e6).toBeLessThan(1.02);
});

test('counting squares comes close to the true area of both countries', () => {
  for (const [name, km2] of [['Greenland', 2.21e6], ['Algeria', 2.32e6]] as const) {
    const counted = squaresIn(countryShape(name)).length * KM2_PER_SQUARE;
    expect(Math.abs(counted / km2 - 1), `${name}: ${counted}`).toBeLessThan(0.035);
  }
});

test('squares are filled row by row from the top', () => {
  const squares = squaresIn(countryShape('Algeria'));
  squares.slice(1).forEach(({ y }, i) => expect(y).toBeLessThanOrEqual(squares[i]!.y + 1e-9));
});
