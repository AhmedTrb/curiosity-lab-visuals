import { beforeAll, describe, expect, test } from 'vitest';
import { findEdges, shrink, toGray } from './edges';
import { moveToCopy } from './homography';
import { takeExamplePhoto } from './sample-photo';
import type { Gray, Pixels, Quad } from './types';
import { findByCorners, type CornerFinding } from './corner-sets';
import { cornerScores, findPeaks, measureSlopes, refine } from './harris';

const SIZE = 120;
/** A bright square on a dark table, from 30 to 90. */
const square: Gray = {
  width: SIZE,
  height: SIZE,
  data: Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    return x >= 30 && x < 90 && y >= 30 && y < 90 ? 220 : 60;
  }),
};
const TRUE_CORNERS: Quad = [{ x: 30, y: 30 }, { x: 90, y: 30 }, { x: 90, y: 90 }, { x: 30, y: 90 }];
const furthest = (found: Quad, wanted: Quad): number =>
  Math.max(...found.map(({ x, y }, i) => Math.hypot(x - wanted[i]!.x, y - wanted[i]!.y)));

describe('Harris corners', () => {
  const slopes = measureSlopes(square);
  const scores = cornerScores(slopes);
  const at = (x: number, y: number): number => scores[y * SIZE + x]!;

  test('score high at a corner, below zero on a side, and zero on bare paper', () => {
    expect(at(30, 30)).toBeGreaterThan(0);
    expect(at(30, 60)).toBeLessThan(0);
    expect(Math.abs(at(60, 60))).toBeLessThan(at(30, 30) * 1e-6);
  });

  test('gives the four corners of a square and nothing else', () => {
    const peaks = findPeaks(scores, SIZE, SIZE, 100);
    expect(peaks).toHaveLength(4);
    for (const corner of TRUE_CORNERS) {
      const nearest = Math.min(...peaks.map((peak) => Math.hypot(peak.x - corner.x, peak.y - corner.y)));
      expect(nearest).toBeLessThan(3);
    }
  });

  test('refining moves a corner to within half a pixel of the true one', () => {
    const fine = findPeaks(scores, SIZE, SIZE, 4).map((peak) => refine(slopes, peak));
    for (const corner of TRUE_CORNERS) {
      expect(Math.min(...fine.map(({ x, y }) => Math.hypot(x - corner.x, y - corner.y)))).toBeLessThan(0.5);
    }
  });

  test('refining leaves a spot alone when there is no corner', () => {
    expect(refine(slopes, { x: 60, y: 60 })).toEqual({ x: 60, y: 60 });
  });
});

describe('sets of corners', () => {
  // Edge dots sit on whole pixels, so an upright border can be half a pixel off, across and down.
  test('finds a plain square within a pixel', () => {
    const { sets } = findByCorners(findEdges(square), measureSlopes(square));
    expect(furthest(sets[0]!.corners, TRUE_CORNERS)).toBeLessThan(0.75);
    expect(sets[0]!.isGuessed).toBe(false);
  });

  test('finds nothing in an even grey', () => {
    const grey = { ...square, data: new Float32Array(SIZE * SIZE).fill(140) };
    const { peaks, sets } = findByCorners(findEdges(grey), measureSlopes(grey));
    expect(peaks).toHaveLength(0);
    expect(sets).toHaveLength(0);
  });

  describe('on the receipt', () => {
    let small: Pixels;
    let corners: Quad;
    const search = (pixels: Pixels): CornerFinding => {
      const gray = toGray(pixels);
      return findByCorners(findEdges(gray), measureSlopes(gray));
    };
    beforeAll(() => {
      const example = takeExamplePhoto();
      small = shrink(example.photo, 500);
      corners = moveToCopy(example.corners, example.photo, small);
    });

    test('finds the page within 1% of the width', () => {
      const { sets, peaks, longEdged } = search(small);
      expect(furthest(sets[0]!.corners, corners) / small.width).toBeLessThan(0.01);
      expect(longEdged.length).toBeLessThan(peaks.length / 4);
    });

    test('works out a corner that is covered', () => {
      const [hidden] = corners;
      const data = new Uint8ClampedArray(small.data);
      for (let i = 0; i < small.width * small.height; i++) {
        const isCovered = Math.hypot((i % small.width) - hidden.x, Math.floor(i / small.width) - hidden.y) < 22;
        if (isCovered) data.set([196, 146, 118], i * 4);
      }
      const { sets } = search({ ...small, data });
      expect(sets[0]!.isGuessed).toBe(true);
      expect(furthest(sets[0]!.corners, corners) / small.width).toBeLessThan(0.01);
    });
  });
});
