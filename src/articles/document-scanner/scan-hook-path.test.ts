import { describe, expect, it } from 'vitest';
import { applyHomography, homographyBetween, rectangle } from './homography';
import { cssTransform, FLIGHT, layOut, pageAt, PAGE_LANDED, phase, quadOf } from './scan-hook-path';
import type { Quad } from './types';

const PORTRAIT = { width: 750, height: 1000 };
const TILTED: Quad = [{ x: 0.16, y: 0.19 }, { x: 0.62, y: 0.18 }, { x: 0.88, y: 0.81 }, { x: 0.26, y: 0.92 }];

const isConvex = (quad: Quad): boolean =>
  quad.every((a, i) => {
    const b = quad[(i + 1) % 4]!;
    const c = quad[(i + 2) % 4]!;
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 0;
  });

describe('layOut', () => {
  it('puts the photo and the page side by side, equally tall, when there is room', () => {
    const { before, after, landing, isBeside } = layOut(928, 640, PORTRAIT, 0.56);
    expect(isBeside).toBe(true);
    expect(before).toMatchObject({ y: 0, width: 480, height: 640 });
    expect(after.height).toBeCloseTo(landing.height);
    expect(after.x).toBeGreaterThanOrEqual(0);
    expect(landing.x).toBeGreaterThan(after.x + after.width);
    expect(landing.x + landing.width).toBeLessThanOrEqual(928);
    expect(landing.width / landing.height).toBeCloseTo(0.56);
  });

  it('shrinks a landscape photo to make room for its page', () => {
    const { before, after, landing } = layOut(928, 640, { width: 1000, height: 750 }, 1.41);
    expect(before.height).toBeCloseTo(640);
    expect(after.height).toBeLessThan(400);
    expect(landing.x + landing.width).toBeLessThanOrEqual(928.001);
  });

  it('lands the page on top of the photo on a phone', () => {
    const { before, after, landing, isBeside } = layOut(350, 467, PORTRAIT, 0.56);
    expect(isBeside).toBe(false);
    expect(after).toEqual(before);
    expect(landing.x).toBeGreaterThan(0);
    expect(landing.y + landing.height).toBeLessThan(467);
  });
});

describe('pageAt', () => {
  const plan = layOut(928, 640, PORTRAIT, 0.56);
  const start = rectangle(1, 1).map((_, i) => ({ x: TILTED[i]!.x * 480, y: TILTED[i]!.y * 640 })) as unknown as Quad;

  it('starts on the page in the photo and ends flat', () => {
    expect(pageAt(start, plan.landing, 0)).toEqual(start);
    pageAt(start, plan.landing, 1).forEach((corner, i) => {
      expect(corner.x).toBeCloseTo(quadOf(plan.landing)[i]!.x);
      expect(corner.y).toBeCloseTo(quadOf(plan.landing)[i]!.y);
    });
  });

  it('never folds the page on the way', () => {
    for (let along = 0; along <= 1; along += 0.05) expect(isConvex(pageAt(start, plan.landing, along))).toBe(true);
  });
});

it('phases run from 0 to 1 and stay there', () => {
  expect(phase(0, FLIGHT)).toBe(0);
  expect(phase(PAGE_LANDED, FLIGHT)).toBe(1);
  expect(phase(99, FLIGHT)).toBe(1);
});

it('writes a homography for CSS without changing where corners go', () => {
  const h = homographyBetween(rectangle(300, 500), TILTED);
  const m = cssTransform(h).slice('matrix3d('.length, -1).split(',').map(Number);
  // CSS multiplies columns by (x, y, 0, 1) and divides by the fourth number.
  const row = (i: number, x: number, y: number): number => m[i]! * x + m[4 + i]! * y + m[12 + i]!;
  for (const { x, y } of rectangle(300, 500)) {
    const spot = applyHomography(h, { x, y });
    expect(row(0, x, y) / row(3, x, y)).toBeCloseTo(spot.x);
    expect(row(1, x, y) / row(3, x, y)).toBeCloseTo(spot.y);
  }
});
