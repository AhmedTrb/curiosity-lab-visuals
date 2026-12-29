import { beforeAll, describe, expect, test } from 'vitest';
import { shrink } from './edges';
import { homographyBetween } from './homography';
import { cornerEquations, crossing, PAGE_CORNERS, solve } from './maths-corners';
import { patchAt, pickPlaces, smoothed, sobel } from './maths-edges';
import { compareRuns, lineThrough, runScores } from './maths-runs';
import { findPage } from './quads';
import { takeExamplePhoto } from './sample-photo';
import type { Finding, Quad } from './types';

let finding: Finding;
let corners: Quad;

beforeAll(() => {
  finding = findPage(shrink(takeExamplePhoto().photo, 500));
  corners = finding.candidates[0]!.quad;
});

describe('sobel', () => {
  test('a straight step of 100 across gives 4 times 100 and nothing down', () => {
    const { across, down } = sobel([50, 50, 150, 50, 50, 150, 50, 50, 150]);
    expect(across).toBe(400);
    expect(down).toBe(0);
  });

  test('gives the scanner its own strength at the border and on a letter', () => {
    const gray = smoothed(finding);
    const { border, letter } = pickPlaces(finding, gray, corners);
    for (const { x, y } of [border, letter]) {
      const real = finding.edges.strength[y * finding.small.width + x]!;
      // The reader sees whole numbers, so the last digits differ.
      expect(Math.abs(sobel(patchAt(gray, x, y)).jump - real)).toBeLessThan(2);
      expect(real).toBeGreaterThan(finding.cutoff);
    }
  });

  test('bare paper is bright and has no edge', () => {
    const gray = smoothed(finding);
    const { paper } = pickPlaces(finding, gray, corners);
    const patch = patchAt(gray, paper.x, paper.y);
    expect(sobel(patch).jump).toBeLessThan(finding.cutoff / 2);
    expect(patch[4]).toBeGreaterThan(150);
  });
});

describe('runs', () => {
  test('gaps cost points, but never more than there are', () => {
    expect(runScores([false, true, true, false, true, false, false, false, true])).toEqual([0, 1, 2, 1, 2, 1, 0, 0, 1]);
  });

  test('the border with the fewest votes still has a far longer run than the text', () => {
    const { border, text } = compareRuns(finding, corners);
    expect(text).toBeDefined();
    expect(border.longest).toBeGreaterThan(4 * text!.longest);
    expect(border.line.votes).toBeLessThan(2 * text!.line.votes);
  });
});

describe('corners', () => {
  test('the sides cross at the corners', () => {
    const { width, height } = finding.small;
    corners.forEach((corner, i) => {
      const before = lineThrough(corners[(i + 3) % 4]!, corner, width, height);
      const after = lineThrough(corner, corners[(i + 1) % 4]!, width, height);
      const met = crossing(before, after)!;
      expect(met.x + width / 2).toBeCloseTo(corner.x, 6);
      expect(met.y + height / 2).toBeCloseTo(corner.y, 6);
    });
  });

  test('parallel lines have no crossing', () => {
    expect(crossing({ angle: 1, distance: 5, votes: 0 }, { angle: 1, distance: 9, votes: 0 })).toBeUndefined();
  });

  test('the eight equations give the homography the scanner uses', () => {
    const solved = solve(cornerEquations(corners))!;
    const real = homographyBetween(PAGE_CORNERS, corners);
    solved.forEach((value, i) => expect(value).toBeCloseTo(real[i]! / real[8], 6));
  });

  test('corners on one line settle nothing', () => {
    const flat: Quad = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
    expect(solve(cornerEquations(flat))?.some((value) => !Number.isFinite(value)) ?? true).toBe(true);
  });
});
