import { describe, expect, test } from 'vitest';
import {
  applyHomography,
  flatSize,
  flatten,
  homographyBetween,
  invert,
  paintOnto,
  pageRatio,
  rectangle,
  scaleQuad,
  stretch,
} from './homography';
import { cornersInPhoto, type Camera } from './sample-photo';
import type { Pixels, Quad } from './types';

const TILTED: Quad = [
  { x: 40, y: 30 },
  { x: 170, y: 55 },
  { x: 190, y: 210 },
  { x: 15, y: 180 },
];

function checks(width: number, height: number, cell: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const isDark = (Math.floor((i % width) / cell) + Math.floor(i / width / cell)) % 2 === 1;
    data.fill(isDark ? 40 : 220, i * 4, i * 4 + 3);
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function averageGap(a: Pixels, b: Pixels): number {
  let sum = 0;
  for (let i = 0; i < a.data.length; i += 4) sum += Math.abs(a.data[i]! - b.data[i]!);
  return sum / (a.data.length / 4);
}

describe('homography', () => {
  test('sends its four corners exactly to their targets and back', () => {
    const from = rectangle(300, 420);
    const there = homographyBetween(from, TILTED);
    const back = invert(there);
    from.forEach((corner, i) => {
      const landed = applyHomography(there, corner);
      expect(landed.x).toBeCloseTo(TILTED[i]!.x, 8);
      expect(landed.y).toBeCloseTo(TILTED[i]!.y, 8);
      const returned = applyHomography(back, landed);
      expect(returned.x).toBeCloseTo(corner.x, 8);
      expect(returned.y).toBeCloseTo(corner.y, 8);
    });
  });

  test('works between two tilted shapes, and keeps straight lines straight', () => {
    const other: Quad = [{ x: 0, y: 9 }, { x: 80, y: 0 }, { x: 99, y: 70 }, { x: 5, y: 88 }];
    const h = homographyBetween(TILTED, other);
    TILTED.forEach((corner, i) => expect(applyHomography(h, corner).x).toBeCloseTo(other[i]!.x, 8));
    const [a, b, c] = [0.1, 0.4, 0.9].map((t) => applyHomography(h, { x: 40 + 100 * t, y: 60 + 90 * t }));
    expect((b!.x - a!.x) * (c!.y - a!.y) - (b!.y - a!.y) * (c!.x - a!.x)).toBeCloseTo(0, 6);
  });

  test('flattening undoes the tilt, and stretching does not', () => {
    const page = checks(160, 200, 20);
    const photo = { width: 480, height: 560, data: new Uint8ClampedArray(480 * 560 * 4) };
    const quad: Quad = [{ x: 150, y: 40 }, { x: 310, y: 60 }, { x: 470, y: 540 }, { x: 10, y: 500 }];
    paintOnto(photo, page, quad);
    expect(averageGap(flatten(photo, quad, 160, 200), page)).toBeLessThan(10);
    expect(averageGap(stretch(photo, quad, 160, 200), page)).toBeGreaterThan(30);
  });

  test('painting leaves everything outside the page alone', () => {
    const photo = checks(200, 220, 200);
    paintOnto(photo, checks(50, 50, 50), TILTED);
    expect(photo.data[0]).toBe(220);
    expect(photo.data[(219 * 200 + 199) * 4]).toBe(40);
  });
});

describe('page proportions', () => {
  const camera: Camera = {
    width: 1200, height: 1600, focal: 1250, turn: 0.2, pitch: 0.5, yaw: 0.15, distance: 1700, shiftX: 0, shiftY: 0,
  };

  test('come out of the tilt', () => {
    const { ratio, ratioFrom } = pageRatio(cornersInPhoto(camera, 700, 1200), 1200, 1600);
    expect(ratioFrom).toBe('tilt');
    expect(ratio).toBeCloseTo(700 / 1200, 6);
  });

  test('come from the sides when the page is seen straight on', () => {
    const quad = cornersInPhoto({ ...camera, pitch: 0, yaw: 0 }, 700, 1200);
    const { ratio, ratioFrom } = pageRatio(quad, 1200, 1600);
    expect(ratioFrom).toBe('sides');
    expect(ratio).toBeCloseTo(700 / 1200, 6);
  });

  test('the flat page is never bigger than the limit or than the photo shows', () => {
    const quad = scaleQuad(rectangle(100, 200), 4);
    expect(flatSize(quad, 0.5, 1000)).toEqual({ width: 400, height: 800 });
    expect(flatSize(quad, 0.5, 500)).toEqual({ width: 250, height: 500 });
  });
});
