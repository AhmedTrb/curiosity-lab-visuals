import { beforeAll, expect, test } from 'vitest';
import { loadShapes } from './country-shapes';
import type { Spot } from './earth-marks';
import { FACTS, MIDDLES } from './facts';
import { flatten } from './flat-maps';
import { cardsFor, fitScale, grow, shapesOf, sizeWords, stripCode, type Shape } from './pick-one-shapes';
import type { CountryName, SystemName } from './types';

const NAMES = Object.keys(FACTS) as CountryName[];
const SYSTEM_NAMES: readonly SystemName[] = ['degrees', 'web', 'strip', 'equalArea', 'polar'];

beforeAll(loadShapes);

const area = (rings: readonly (readonly Spot[])[]) =>
  Math.abs(rings.reduce((sum, ring) => sum + ring.reduce((part, a, i) => part + (a.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * a.y) / 2, 0), 0));

test.each(NAMES)('%s starts at its true size and grows to the size in the table', (name) => {
  const shapes = shapesOf(name);
  const real = area(grow(shapes.equalArea, 0));
  expect((real * 6371.0072 ** 2) / 1e6 / FACTS[name].millionKm2).toBeCloseTo(1, 1);
  for (const system of SYSTEM_NAMES) {
    expect(area(grow(shapes[system], 0)) / real).toBeCloseTo(1, 6);
    const times = system === 'strip' ? 1 : FACTS[name].timesTooBig[system];
    // A strip is only right near its middle line, and Brazil reaches far beyond it.
    const allowed = system === 'strip' ? 0.09 : 0.02;
    expect(Math.abs(area(grow(shapes[system], 1)) / real / times - 1), system).toBeLessThan(allowed);
  }
});

test('a grown shape is exactly the map, moved to the middle of its card', () => {
  const { polar } = shapesOf('Madagascar');
  const [a, b] = [MIDDLES.Madagascar, { lat: -25, lng: 45 }];
  const [p, q] = [flatten(a, 'polar'), flatten(b, 'polar')];
  const [m, n] = [polar.spotOf(a), polar.spotOf(b)];
  expect(n.x - m.x).toBeCloseTo(q.x - p.x, 9);
  expect(n.y - m.y).toBeCloseTo(q.y - p.y, 9);
  const spots = grow(polar, 1).flat();
  expect(Math.min(...spots.map(({ x }) => x)) + Math.max(...spots.map(({ x }) => x))).toBeCloseTo(0, 6);
});

test.each([[265, 301], [280, 301], [350, 447], [672, 448], [528, 224], [748, 273]])('every country fits its cards at %i by %i', (width, height) => {
  const cards = cardsFor(width, height);
  expect(cards).toHaveLength(5);
  for (const name of NAMES) {
    const shapes = shapesOf(name);
    const scale = fitScale(cards, shapes);
    expect(scale).toBeGreaterThan(26);
    for (const { system, room } of cards) {
      for (const amount of [0, 1]) {
        const spots = grow(shapes[system] as Shape, amount).flat();
        expect(Math.max(...spots.map(({ x }) => Math.abs(x))) * scale).toBeLessThanOrEqual(room.width / 2 + 0.01);
        expect(Math.max(...spots.map(({ y }) => Math.abs(y))) * scale).toBeLessThanOrEqual(room.height / 2 + 0.01);
      }
    }
  }
});

test('says how wrong each size is', () => {
  expect(sizeWords('Greenland', 'web')).toBe('16 × too big');
  expect(sizeWords('Greenland', 'degrees')).toBe('3.8 × too big');
  expect(sizeWords('Greenland', 'strip')).toBe('1 of 11 strips');
  expect(sizeWords('Greenland', 'polar')).toBe('right size');
  expect(sizeWords('Dem. Rep. Congo', 'web')).toBe('almost right');
  expect(sizeWords('Brazil', 'web')).toBe('1.1 × too big');
});

test('names the strip of each country', () => {
  expect(stripCode('Greenland')).toBe('EPSG:32622');
  expect(stripCode('Madagascar')).toBe('EPSG:32738');
  expect(stripCode('Dem. Rep. Congo')).toBe('EPSG:32734');
});
