import { expect, test } from 'vitest';
import { cutAtEdge, cutToPart, meridian, parallel } from './earth-marks';
import type { EarthView } from './types';

test('a parallel goes all the way round at one latitude', () => {
  const places = parallel(60);
  expect(places[0]).toEqual({ lat: 60, lng: -180 });
  expect(places.at(-1)).toEqual({ lat: 60, lng: 180 });
  expect(places.every(({ lat }) => lat === 60)).toBe(true);
});

test('a meridian can cover a part of the way', () => {
  const places = meridian(-54, -80, 84);
  expect(places[0]).toEqual({ lat: -80, lng: -54 });
  expect(places.at(-1)).toEqual({ lat: 84, lng: -54 });
});

test('a line that fits on the map stays whole', () => {
  expect(cutAtEdge(parallel(0), 0)).toHaveLength(1);
});

test('a line that leaves the map on one side comes back on the other', () => {
  const pieces = cutAtEdge([{ lat: 10, lng: 170 }, { lat: 20, lng: 190 }], 0);
  expect(pieces).toHaveLength(2);
  expect(pieces[0]!.at(-1)).toEqual({ lat: 15, lng: 180 });
  expect(pieces[1]![0]).toEqual({ lat: 15, lng: -180 });
  expect(pieces[1]!.at(-1)).toEqual({ lat: 20, lng: -170 });
});

test('works around any middle', () => {
  const pieces = cutAtEdge(parallel(0), -45);
  expect(pieces).toHaveLength(2);
  expect(pieces.flat().every(({ lng }) => lng >= -225 && lng <= 135)).toBe(true);
});

test('keeps only the part of a line that a view shows', () => {
  const view: EarthView = { flattening: { kind: 'round' }, middleLng: -51, tilt: 0, centre: { x: 0, y: 0 }, radius: 1, lats: [-10, 10], lngs: [-54, -48] };
  expect(cutToPart(parallel(0), view).flat().every(({ lng }) => lng >= -54 && lng <= -48)).toBe(true);
  expect(cutToPart(parallel(0), view)).toHaveLength(1);
  expect(cutToPart(parallel(20), view)).toHaveLength(0);
});
