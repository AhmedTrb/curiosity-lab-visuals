import { expect, test } from 'vitest';
import { placeOnCanvas } from './earth-shape';
import { viewAt } from './unroll-earth-camera';
import { momentAt } from './unroll-earth-moments';

const SIZES = [[280, 280], [330, 330], [660, 495], [700, 250]] as const;
const STEPS_OF_PROGRESS = Array.from({ length: 21 }, (_, i) => i / 20);

/** How wide a circle round the Earth looks. */
function widthOf(lat: number, [width, height]: readonly [number, number], progress: number, step = 0): number {
  const view = viewAt(width, height, momentAt(step, progress));
  const across = Array.from({ length: 361 }, (_, i) => placeOnCanvas({ lat, lng: view.middleLng - 180 + i }, view).x);
  return Math.max(...across) - Math.min(...across);
}

test('the Equator keeps its length while the upper circle grows to twice its own', () => {
  for (const size of SIZES) {
    const equator = widthOf(0, size, 0);
    const upper = STEPS_OF_PROGRESS.map((progress) => widthOf(60, size, progress));
    for (const progress of STEPS_OF_PROGRESS) expect(widthOf(0, size, progress) / equator).toBeCloseTo(1, 3);
    upper.slice(1).forEach((width, i) => expect(width).toBeGreaterThanOrEqual(upper[i]! - 1e-6));
    expect(upper[0]! / equator).toBeCloseTo(0.5, 2);
    expect(upper.at(-1)! / equator).toBeCloseTo(1, 2);
  }
});

test('the camera does not jump between steps', () => {
  for (const [width, height] of SIZES) {
    for (let step = 1; step < 6; step++) {
      const [before, after] = [viewAt(width, height, momentAt(step - 1, 1)), viewAt(width, height, momentAt(step, 0.001))];
      expect(Math.abs(after.radius - before.radius), `step ${step}`).toBeLessThan(0.1);
      expect(Math.abs(after.centre.y - before.centre.y), `step ${step}`).toBeLessThan(0.1);
    }
  }
});

test('the Earth stays inside the drawing while it is pulled and unrolled', () => {
  for (const [width, height] of SIZES) {
    for (const step of [0, 1]) {
      for (const progress of STEPS_OF_PROGRESS) {
        const view = viewAt(width, height, momentAt(step, progress));
        for (let lat = -90; lat <= 90; lat += 10) {
          for (let lng = -180; lng < 180; lng += 10) {
            const { x, y } = placeOnCanvas({ lat, lng }, view);
            expect(x > 0 && x < width && y > 0 && y < height, `step ${step}, ${progress}`).toBe(true);
          }
        }
      }
    }
  }
});
