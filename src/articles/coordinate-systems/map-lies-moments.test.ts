import { expect, test } from 'vitest';
import { momentAt, timesOnWebMap, webMapSouth } from './map-lies-moments';
import { describeSize, NORTHMOST, SOUTHMOST, STEPS } from './map-lies-steps';
import { countryShape, loadShapes } from './country-shapes';
import { MIDDLES } from './facts';
import { carry, webHeight } from './flat-maps';

const words = ['names', 'compared', 'areas', 'hand'];

test('every step begins with the picture that the last one ended with', () => {
  for (let step = 1; step < STEPS.length; step++) {
    expect(momentAt(step, 0), `step ${step}`).toEqual(momentAt(step - 1, 1));
  }
});

test('Greenland ends on Algeria, close up, and then back home on a globe', () => {
  expect(momentAt(0, 1)).toMatchObject({ slide: 0, zoom: 0, curl: 0, names: 1 });
  expect(momentAt(1, 1)).toMatchObject({ slide: 1, zoom: 1, curl: 0, compared: 1, hand: 0 });
  expect(momentAt(2, 1)).toMatchObject({ slide: 0, zoom: 0, curl: 1, areas: 1, compared: 0 });
});

test('every number stays between 0 and 1', () => {
  for (let step = 0; step < STEPS.length; step++) {
    for (let p = 0; p <= 1; p += 0.05) {
      for (const value of Object.values(momentAt(step, p))) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(Object.keys(momentAt(0, 0))).toEqual(expect.arrayContaining(words));
});

test('Greenland is 16 times too big at home, 1.3 times at Algeria, and right at the Equator', async () => {
  await loadShapes();
  const greenland = countryShape('Greenland');
  const at = (place: { lat: number; lng: number }) => timesOnWebMap(greenland.map((ring) => carry(ring, MIDDLES.Greenland, place)));
  expect(timesOnWebMap(greenland)).toBeCloseTo(16.44, 1);
  expect(at(MIDDLES.Algeria)).toBeCloseTo(1.3, 1);
  expect(at({ lat: 0, lng: 0 })).toBeCloseTo(1, 1);
});

test('the slider never says more than 16 times, and its northern end is home', async () => {
  await loadShapes();
  const sentenceAt = (lat: number) =>
    describeSize(false, timesOnWebMap(countryShape('Greenland').map((ring) => carry(ring, MIDDLES.Greenland, { lat, lng: MIDDLES.Greenland.lng }))));
  expect(sentenceAt(NORTHMOST)).toContain(' 16 times');
  expect(sentenceAt(NORTHMOST - 1)).toMatch(/ 1[456] times/);
  expect(NORTHMOST).toBe(MIDDLES.Greenland.lat);
  expect(NORTHMOST - SOUTHMOST).toBe(100);
});

test('the map shows down to 60° south on a wide canvas, and is the whole square on a square one', () => {
  expect(webMapSouth(400, 400)).toBeCloseTo(-85.05, 1);
  expect(webMapSouth(800, 300)).toBeCloseTo(-60, 0);
  const south = webMapSouth(400, 300);
  expect(Math.PI - webHeight((south * Math.PI) / 180)).toBeCloseTo(2 * Math.PI * 0.75, 2);
});

test('says how big Greenland is where the reader left it', () => {
  expect(describeSize(false, 16.44)).toBe('Here, the map draws Greenland 16 times too big.');
  expect(describeSize(false, 3.42)).toBe('Here, the map draws Greenland 3.4 times too big.');
  expect(describeSize(false, 1.02)).toContain('real size');
  expect(describeSize(true, 16.44)).toContain('keeps its size');
});
