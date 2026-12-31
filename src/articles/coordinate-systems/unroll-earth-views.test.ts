import { expect, test } from 'vitest';
import { placeOnCanvas } from './earth-shape';
import { fitView, mixViews } from './unroll-earth-views';
import type { Flattening } from './types';

const BOX = { x: 10, y: 20, width: 300, height: 200 };
const roll = (barrel: number, open: number, up: number, press: number): Flattening => ({ kind: 'roll', barrel, open, up, press });

test('a ball touches the box and sits in its middle', () => {
  const view = fitView(BOX, { flattening: { kind: 'round' }, middleLng: -20, tilt: 26 });
  expect(view.radius).toBeGreaterThan(99);
  expect(view.radius).toBeLessThan(102);
  expect(view.centre.x).toBeCloseTo(160, 0);
  expect(view.centre.y).toBeCloseTo(120, 0);
});

test('every shape on the way stays inside the box', () => {
  for (const flattening of [roll(0.5, 0, 0, 0), roll(1, 0, 0, 0), roll(1, 0.4, 0, 0), roll(1, 0.8, 0, 0), roll(1, 1, 0.5, 0), roll(1, 1, 0, 1)]) {
    const view = fitView(BOX, { flattening, middleLng: 0, tilt: 12 });
    for (let lat = -90; lat <= 90; lat += 9) {
      for (let lng = -180; lng < 180; lng += 9) {
        const { x, y } = placeOnCanvas({ lat, lng }, view);
        expect(x).toBeGreaterThan(BOX.x - 2);
        expect(x).toBeLessThan(BOX.x + BOX.width + 2);
        expect(y).toBeGreaterThan(BOX.y - 2);
        expect(y).toBeLessThan(BOX.y + BOX.height + 2);
      }
    }
  }
});

test('halfway between two views, a place is halfway between its two spots', () => {
  const shape = { flattening: roll(1, 1, 0, 1), middleLng: 0, tilt: 0 };
  const [a, b] = [fitView(BOX, shape), { ...fitView(BOX, shape), centre: { x: -50, y: 400 }, radius: 700 }];
  const place = { lat: 70, lng: -40 };
  const [from, to, middle] = [a, b, mixViews(a, b, 0.5)].map((view) => placeOnCanvas(place, view));
  expect(middle!.x).toBeCloseTo((from!.x + to!.x) / 2, 6);
  expect(middle!.y).toBeCloseTo((from!.y + to!.y) / 2, 6);
});
