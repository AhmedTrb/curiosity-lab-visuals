import { expect, test } from 'vitest';
import { placeOnCanvas } from './earth-shape';
import { cutLines, STRIP_LATS, STRIPS } from './one-strip-cuts';
import type { EarthView } from './types';

const VIEW: EarthView = { flattening: { kind: 'round' }, middleLng: -40, tilt: 24, centre: { x: 150, y: 176 }, radius: 128 };

test('cuts the Earth into 60 strips, where the globe has its lines of longitude', () => {
  const lines = cutLines(VIEW, STRIPS);
  expect(lines).toHaveLength(60);
  lines.forEach((spots, i) => {
    const top = placeOnCanvas({ lat: STRIP_LATS[1], lng: i * 6 - 180 }, VIEW);
    expect(top.isNear).toBe(true);
    expect(spots.at(-1)!.x).toBeCloseTo(top.x, 9);
    expect(spots.at(-1)!.y).toBeCloseTo(top.y, 9);
  });
});

test('no line jumps over a hidden part', () => {
  for (const spots of cutLines(VIEW, STRIPS)) {
    spots.slice(1).forEach(({ x, y }, i) => expect(Math.hypot(x - spots[i]!.x, y - spots[i]!.y)).toBeLessThan(10));
  }
});
