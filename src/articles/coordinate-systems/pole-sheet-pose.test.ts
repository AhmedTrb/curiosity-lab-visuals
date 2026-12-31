import { expect, test } from 'vitest';
import { polarDistance, RADIANS } from './flat-maps';
import { isTouching, nameLongitude, poseAt, sheetHalf, turnBetween, wrapLongitude } from './pole-sheet-pose';
import { iceEdge } from './pole-sheet-ice';
import { STEPS } from './pole-sheet-steps';

test('every step starts where the one before it ended', () => {
  for (let step = 1; step < STEPS.length; step++) expect(poseAt(step, 0)).toEqual(poseAt(step - 1, 1));
});

test('the sheet comes down onto the pole before the top is flattened', () => {
  expect(poseAt(1, 1)).toMatchObject({ sheetHeight: 1, flat: 0, sheetAlpha: 1 });
  expect(poseAt(2, 1)).toMatchObject({ flat: 1, tilt: 90 });
});

test('the sheet looks as if it lies down: much less deep than wide', () => {
  const { tilt } = poseAt(1, 1);
  expect(Math.sin(tilt * RADIANS)).toBeGreaterThan(0.5);
  expect(Math.sin(tilt * RADIANS)).toBeLessThan(0.75);
});

test('the top is pressed flat while it is seen from the side and in front of the sheet', () => {
  const moments = Array.from({ length: 101 }, (_, i) => poseAt(2, i / 100)).filter(({ flat }) => flat > 0 && flat < 1);
  expect(moments.length).toBeGreaterThan(25);
  for (const { tilt, sheetOver, ballAlpha, ribsAlpha } of moments) {
    expect(tilt).toBeLessThanOrEqual(20);
    expect([sheetOver, ballAlpha, ribsAlpha]).toEqual([0, 1, 1]);
  }
});

test('the growing sheet only ever moves outwards on the screen, and never leaves it', () => {
  let before = 0;
  for (let i = 0; i <= 100; i++) {
    const { radius, south } = poseAt(4, i / 100);
    const edge = radius * sheetHalf(south);
    expect(edge).toBeGreaterThanOrEqual(before - 1e-12);
    expect(edge).toBeLessThan(0.5);
    before = edge;
  }
  expect(before).toBeGreaterThan(0.44);
});

test('a finger near the knob holds it, and one elsewhere does not', () => {
  expect(isTouching({ x: 120, y: 100 }, { x: 100, y: 100 })).toBe(true);
  expect(isTouching({ x: 100, y: 140 }, { x: 100, y: 100 })).toBe(false);
});

test('the map always fits on the sheet, and reaches past the Equator at the end', () => {
  for (const p of [0, 0.5, 1]) {
    const { south } = poseAt(4, p);
    expect(sheetHalf(south)).toBeGreaterThan(polarDistance(south * RADIANS));
  }
  // DR Congo's southern end is at 13.5° south.
  expect(poseAt(4, 1).south).toBeLessThan(-13.5);
});

test('dragging clockwise turns clockwise', () => {
  const centre = { x: 100, y: 100 };
  // From the bottom towards the left is clockwise.
  expect(turnBetween({ x: 100, y: 200 }, { x: 95, y: 200 }, centre)).toBeCloseTo(2.86, 1);
  expect(turnBetween({ x: 100, y: 0 }, { x: 105, y: 0 }, centre)).toBeCloseTo(2.86, 1);
  expect(Math.abs(turnBetween({ x: 101, y: 100 }, { x: 101, y: 110 }, centre))).toBeLessThan(5);
});

test('names the longitude at the bottom', () => {
  expect([-45, 45, 0, 180, -180, -45.4].map(nameLongitude)).toEqual(['45° W', '45° E', '0°', '180°', '180°', '45° W']);
  expect([190, -190, 540].map(wrapLongitude)).toEqual([-170, 170, -180]);
});

test('the ice grows everywhere, goes all the way round, and stays on the sheet', () => {
  const [small, large] = [iceEdge(0), iceEdge(1)];
  small.forEach(({ lat, lng }, i) => {
    expect(large[i]!.lng).toBe(lng);
    expect(large[i]!.lat).toBeLessThan(lat);
    expect(large[i]!.lat).toBeGreaterThanOrEqual(50);
  });
  expect(large.at(-1)!.lng - large[0]!.lng).toBe(360);
  expect(large.at(-1)!.lat).toBe(large[0]!.lat);
});
