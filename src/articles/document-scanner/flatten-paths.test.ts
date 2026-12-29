import { describe, expect, test } from 'vitest';
import { cropBox, gridFor, lineSizes, posesBetween, stretchedPlace } from './flatten-paths';
import { applyHomography, homographyBetween, rectangle, stretch, stretchSpot } from './homography';
import { cornersInPhoto, EXAMPLE_CAMERA } from './sample-photo';
import type { Pixels, Quad } from './types';

const TILTED = cornersInPhoto(EXAMPLE_CAMERA, 560, 1000);
const STRONG: Quad = [{ x: 200, y: 100 }, { x: 330, y: 90 }, { x: 620, y: 700 }, { x: 20, y: 640 }];
const LANDED = rectangle(280, 500);

describe('the wrong way, followed spot by spot', () => {
  test('finds the place a stretched spot came from', () => {
    for (const quad of [TILTED, STRONG]) {
      for (const [across, down] of [[0, 0], [1, 1], [0.5, 0.5], [0.9, 0.1], [0.13, 0.77]] as const) {
        const place = stretchedPlace(quad, stretchSpot(quad, across, down));
        expect(place.x).toBeCloseTo(across, 8);
        expect(place.y).toBeCloseTo(down, 8);
      }
    }
  });

  test('a line on the page lands where the real stretch puts it', () => {
    // A photo of a page that is dark above its middle and light below it.
    const [width, height] = [700, 760];
    const toPage = homographyBetween(STRONG, rectangle(1, 1));
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const { y } = applyHomography(toPage, { x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 });
      data.fill(y < 0.5 ? 0 : 255, i * 4, i * 4 + 4);
    }
    const photo: Pixels = { width, height, data };
    const flat = stretch(photo, STRONG, 200, 400);
    let edge = 0;
    while (flat.data[(edge * 200 + 100) * 4]! < 128) edge++;
    const middle = applyHomography(homographyBetween(rectangle(1, 1), STRONG), { x: 0.5, y: 0.5 });
    expect(Math.abs(edge / 400 - stretchedPlace(STRONG, middle).y)).toBeLessThan(0.02);
  });

  test('squeezes the far row and spreads the near one', () => {
    const { rows } = lineSizes(TILTED, { columns: 5, rows: 9 });
    expect(rows.reduce((sum, size) => sum + size, 0)).toBeCloseTo(9, 6);
    expect(rows[0]).toBeLessThan(0.85);
    expect(rows[8]).toBeGreaterThan(1.2);
  });

  test('changes nothing when the page was seen straight on', () => {
    const { rows, columns } = lineSizes(rectangle(300, 400), { columns: 3, rows: 4 });
    [...rows, ...columns].forEach((size) => expect(size).toBeCloseTo(1, 6));
  });
});

describe('from the photo to the flat page', () => {
  test('both ways start as the page in the photo', () => {
    const { undo, stretched } = posesBetween(TILTED, LANDED, 0);
    const seen = applyHomography(homographyBetween(rectangle(1, 1), TILTED), { x: 0.3, y: 0.7 });
    for (const pose of [undo, stretched]) {
      expect(pose(0.3, 0.7).x).toBeCloseTo(seen.x, 6);
      expect(pose(0.3, 0.7).y).toBeCloseTo(seen.y, 6);
    }
  });

  test('undoing the tilt ends evenly spaced, and stretching does not', () => {
    const { undo, stretched } = posesBetween(TILTED, LANDED, 1);
    expect(undo(0.5, 0.5).x).toBeCloseTo(140, 6);
    expect(undo(0.5, 0.5).y).toBeCloseTo(250, 6);
    expect(stretched(0.5, 0.5).y).toBeLessThan(230);
    expect(stretched(1, 1).x).toBeCloseTo(280, 6);
    expect(stretched(1, 1).y).toBeCloseTo(500, 6);
  });
});

test('the grid is made of squares', () => {
  for (const ratio of [0.56, 0.707, 1, 1.414, 0.3]) {
    const { columns, rows } = gridFor(ratio);
    expect(Math.abs(columns / rows / ratio - 1)).toBeLessThan(0.05);
    expect(Math.max(columns, rows)).toBeLessThanOrEqual(12);
  }
});

test('a crop is the smallest upright box around the page', () => {
  expect(cropBox(STRONG)).toEqual({ x: 20, y: 90, width: 600, height: 610 });
});
