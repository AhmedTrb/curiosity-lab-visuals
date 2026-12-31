import { expect, test } from 'vitest';
import { placeOnCanvas } from './earth-shape';
import { ILULISSAT } from './facts';
import { ANGLES_VIEW, BAND, bandView, chipText, follow, kmPerTenDegrees, latitudeText, longitudeText, moved, sentenceFor, viewOf } from './two-angles-look';

test('ten degrees of longitude are 1,113 km at the Equator and 396 km at Ilulissat', () => {
  expect(kmPerTenDegrees(0)).toBeCloseTo(1113.19, 1);
  expect(kmPerTenDegrees(ILULISSAT.lat)).toBeCloseTo(396.1, 1);
  expect(kmPerTenDegrees(90)).toBeCloseTo(0, 6);
});

test('angles are written in words, and as signed numbers', () => {
  expect(latitudeText(69.2198)).toBe('69.22° north');
  expect(latitudeText(-12)).toBe('12.00° south');
  expect(longitudeText(-51.0986)).toBe('51.10° west');
  expect(longitudeText(20)).toBe('20.00° east');
  expect(chipText(ILULISSAT)).toBe('69.22, −51.10');
  expect(chipText({ lat: -0.001, lng: 0 })).toBe('0.00, 0.00');
  expect(sentenceFor({ lat: 0, lng: 10 })).toContain('1,113 km');
});

test('the buttons stop at the poles and go round past 180°', () => {
  expect(moved({ lat: 85, lng: 0 }, 10, 0)).toEqual({ lat: 90, lng: 0 });
  expect(moved({ lat: -85, lng: 0 }, -10, 0).lat).toBe(-90);
  expect(moved({ lat: 0, lng: 175 }, 0, 10).lng).toBe(-175);
  expect(moved({ lat: 0, lng: -175 }, 0, -10).lng).toBe(175);
});

test('the globe turns only as far as needed to show the dot, the short way round', () => {
  expect(follow(ANGLES_VIEW, ILULISSAT)).toEqual(ANGLES_VIEW);
  const far = follow({ middleLng: 150, tilt: 24 }, { lat: 0, lng: -120 });
  expect(far.middleLng).toBeGreaterThan(150);
  for (const lat of [-90, -45, 0, 45, 90]) {
    for (let lng = -180; lng < 180; lng += 30) {
      const { middleLng, tilt } = follow(ANGLES_VIEW, { lat, lng });
      expect(placeOnCanvas({ lat, lng }, viewOf({ middleLng, tilt, x: 0, y: 0, radius: 1 })).isNear).toBe(true);
    }
  }
});

test.each([[288, 288], [672, 504], [700, 250]])('at %i by %i, both bars and the pole are in the picture', (width, height) => {
  const { camera, floor } = bandView(width, height);
  for (const lat of [0, ILULISSAT.lat, 90]) {
    for (const lng of [BAND.west, BAND.east]) {
      const { x, y, isNear } = placeOnCanvas({ lat, lng }, viewOf(camera));
      expect(isNear).toBe(true);
      expect(x).toBeGreaterThan(10);
      expect(x).toBeLessThan(width - 10);
      expect(y).toBeGreaterThan(8);
      expect(y).toBeLessThan(floor - 8);
    }
  }
});
