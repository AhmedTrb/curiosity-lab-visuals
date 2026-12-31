import { expect, test } from 'vitest';
import { carry, epsgOfStrip, flatten, middleOfStrip, stripOf } from './flat-maps';
import type { Place } from './types';

const EARTH_METRES = 6_378_137;
const ILULISSAT: Place = { lat: 69.2198, lng: -51.0986 };
const RADIANS = Math.PI / 180;

/** The angle between two places, seen from the middle of the ball. */
function angle(a: Place, b: Place): number {
  const [p, q] = [a.lat * RADIANS, b.lat * RADIANS];
  const half = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b.lng - a.lng) * RADIANS) / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(half));
}

const isWithin = (value: number, right: number, share: number) =>
  expect(Math.abs(value / right - 1), `${value} against ${right}`).toBeLessThan(share);

test('puts Ilulissat close to where the exact systems put it', () => {
  const [web, area, polar, strip] = (['web', 'equalArea', 'polar', 'strip'] as const).map((system) => flatten(ILULISSAT, system, -51));
  isWithin(web!.x * EARTH_METRES, -5_688_270.13, 1e-6);
  isWithin(web!.y * EARTH_METRES, 10_819_406.42, 0.005);
  isWithin(area!.x * EARTH_METRES, -4_930_313.84, 0.002);
  isWithin(area!.y * EARTH_METRES, 6_860_723.12, 0.005);
  isWithin(polar!.x * EARTH_METRES, -241_702.96, 0.01);
  isWithin(polar!.y * EARTH_METRES, -2_262_194.66, 0.01);
  isWithin(strip!.x * EARTH_METRES, 496_095.98 - 500_000, 0.005);
  isWithin(strip!.y * EARTH_METRES, 7_678_874.29, 0.005);
});

test('draws degrees as squares', () => {
  const { x, y } = flatten({ lat: 45, lng: 90 }, 'degrees');
  expect(x).toBeCloseTo(Math.PI / 2, 12);
  expect(y).toBeCloseTo(Math.PI / 4, 12);
});

test('makes the web map a square', () => {
  const corner = flatten({ lat: 85.0511287798, lng: 180 }, 'web');
  expect(corner.x).toBeCloseTo(Math.PI, 9);
  expect(corner.y).toBeCloseTo(Math.PI, 9);
});

test('keeps lengths in a strip as right as the real one', () => {
  const scaleAt = (lng: number) => {
    const [a, b] = [flatten({ lat: 0, lng }, 'strip', 0), flatten({ lat: 0.001, lng }, 'strip', 0)];
    return Math.hypot(b.x - a.x, b.y - a.y) / (0.001 * RADIANS);
  };
  expect(scaleAt(0)).toBeCloseTo(0.9996, 5);
  expect(scaleAt(3)).toBeCloseTo(1.00098, 4);
});

test('stays finite at both poles', () => {
  for (const system of ['degrees', 'web', 'strip', 'equalArea', 'polar'] as const) {
    for (const lat of [-90, 90]) {
      const { x, y } = flatten({ lat, lng: 20 }, system, 21);
      expect(Number.isFinite(x) && Number.isFinite(y), `${system} at ${lat}`).toBe(true);
    }
  }
});

test('finds the strip of a longitude', () => {
  expect([-180, -51.0986, -0.1, 0, 12, 179.9, 180, 540].map(stripOf)).toEqual([1, 22, 30, 31, 33, 60, 1, 1]);
  expect([1, 22, 60].map(middleOfStrip)).toEqual([-177, -51, 177]);
});

test('names the strips', () => {
  expect(epsgOfStrip(22, 69)).toBe('EPSG:32622');
  expect(epsgOfStrip(38, -19)).toBe('EPSG:32738');
  expect(epsgOfStrip(3, 10)).toBe('EPSG:32603');
});

const TRIANGLE: readonly Place[] = [{ lat: 60, lng: -50 }, { lat: 80, lng: -20 }, { lat: 70, lng: -70 }, { lat: 60, lng: -50 }];

test('carrying a shape to where it already is changes nothing', () => {
  carry(TRIANGLE, ILULISSAT, ILULISSAT).forEach((place, i) => {
    expect(place.lat).toBeCloseTo(TRIANGLE[i]!.lat, 9);
    expect(place.lng).toBeCloseTo(TRIANGLE[i]!.lng, 9);
  });
});

test('carrying a shape keeps every length', () => {
  const moved = carry(TRIANGLE, { lat: 74.8, lng: -41.5 }, { lat: 28.2, lng: 175 });
  for (let i = 1; i < TRIANGLE.length; i++) {
    expect(angle(moved[i - 1]!, moved[i]!)).toBeCloseTo(angle(TRIANGLE[i - 1]!, TRIANGLE[i]!), 9);
  }
  expect(moved.every((place, i) => i === 0 || Math.abs(place.lng - moved[i - 1]!.lng) < 180)).toBe(true);
});

test('carrying a place takes it to the new middle', () => {
  const [place] = carry([ILULISSAT], ILULISSAT, { lat: -20, lng: 47 });
  expect(place!.lat).toBeCloseTo(-20, 9);
  expect(place!.lng).toBeCloseTo(47, 9);
});
