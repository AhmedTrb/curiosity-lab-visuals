import { expect, test } from 'vitest';
import { coastLines, countryShape, landShapes, loadShapes } from './country-shapes';
import { FACTS } from './facts';
import { flatten, stripOf } from './flat-maps';
import type { CountryName, Ring, SystemName } from './types';

const NAMES = Object.keys(FACTS) as CountryName[];
const EARTH_KM2 = 6371.0072 ** 2;

/** Signed area of a flat outline. */
function flatArea(ring: Ring, system: SystemName): number {
  const spots = ring.map((place) => flatten(place, system));
  return spots.reduce((sum, a, i) => {
    const b = spots[(i + 1) % spots.length]!;
    return sum + (a.x * b.y - b.x * a.y) / 2;
  }, 0);
}

/** Signed area on a ball of radius 1, adding up the ground below every side. */
function ballArea(ring: Ring): number {
  const RADIANS = Math.PI / 180;
  return ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return sum - ((b.lng - a.lng) * RADIANS * (Math.sin(a.lat * RADIANS) + Math.sin(b.lat * RADIANS))) / 2;
  }, 0);
}

const total = (rings: readonly Ring[], area: (ring: Ring) => number) => Math.abs(rings.reduce((sum, ring) => sum + area(ring), 0));

test('says so when the outlines are asked for too early', () => {
  expect(() => landShapes()).toThrow(/loadShapes/);
});


test('gives closed rings without jumps', async () => {
  await loadShapes();
  for (const ring of [...landShapes(), ...NAMES.flatMap(countryShape)]) {
    expect(ring[0]).toEqual(ring.at(-1));
    for (let i = 1; i < ring.length; i++) {
      const isAlongPole = ring[i]!.lat === -90 && ring[i - 1]!.lat === -90;
      if (!isAlongPole) expect(Math.abs(ring[i]!.lng - ring[i - 1]!.lng)).toBeLessThan(5);
    }
  }
});

test('leaves the line along the South Pole out of the coasts', () => {
  expect(coastLines().flat().every(({ lat }) => lat > -89)).toBe(true);
  expect(coastLines().length).toBeGreaterThanOrEqual(landShapes().length);
});

test('covers as much land as there is', () => {
  expect((total(landShapes(), ballArea) * EARTH_KM2) / 1e6).toBeGreaterThan(144);
  expect((total(landShapes(), ballArea) * EARTH_KM2) / 1e6).toBeLessThan(151);
});

test.each(NAMES)('%s has the true size and the stretch in the table', (name) => {
  const rings = countryShape(name);
  const real = total(rings, ballArea);
  expect(Math.abs((real * EARTH_KM2) / 1e6 - FACTS[name].millionKm2)).toBeLessThan(0.02 * FACTS[name].millionKm2 + 0.005);
  for (const [system, times] of Object.entries(FACTS[name].timesTooBig)) {
    const ratio = total(rings, (ring) => flatArea(ring, system as SystemName)) / real;
    expect(Math.abs(ratio / times - 1), `${system}: ${ratio}`).toBeLessThan(0.02);
  }
  expect(total(rings, (ring) => flatArea(ring, 'equalArea')) / real).toBeCloseTo(1, 3);
});

test.each(NAMES)('%s lies in as many strips as the table says', (name) => {
  // The outlines are rounded to about 0.004°, which pushes Algeria 80 metres into a strip it isn't in.
  const inside = (lng: number) => Math.abs(lng / 6 - Math.round(lng / 6)) * 6 > 0.01;
  const strips = new Set(countryShape(name).flat().filter(({ lng }) => inside(lng)).map(({ lng }) => stripOf(lng)));
  expect(strips.size).toBe(FACTS[name].strips);
  expect(strips.has(FACTS[name].strip)).toBe(true);
});
