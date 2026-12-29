import { beforeAll, describe, expect, test } from 'vitest';
import { edgesAbove, shrink } from './edges';
import { edgeUpTo, traceOutline, unroll } from './page-picker-outline';
import { findPage } from './quads';
import { takeExamplePhoto } from './sample-photo';
import type { EdgeMap, Finding, Quad } from './types';

const SQUARE: Quad = [{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 80 }, { x: 20, y: 80 }];

/** Edge dots under the square's outline, brighter inside. The bottom only has its right half. */
function squareEdges(): { edges: EdgeMap; on: Uint8Array } {
  const [width, height] = [100, 100];
  const strength = new Float32Array(width * height);
  const angle = new Float32Array(width * height);
  const put = (x: number, y: number, towards: number) => {
    strength[y * width + x] = 100;
    angle[y * width + x] = towards;
  };
  for (let i = 20; i < 80; i++) {
    put(i, 20, Math.PI / 2);
    put(79, i, Math.PI);
    if (i >= 50) put(i, 79, -Math.PI / 2);
    put(20, i, 0);
  }
  const edges = { width, height, strength, angle };
  return { edges, on: edgesAbove(edges, 50) };
}

describe('an outline with half of one side missing', () => {
  const { edges, on } = squareEdges();
  const outline = traceOutline(edges, on, SQUARE);

  test('gives three full sides and one half side', () => {
    const [top, right, bottom, left] = outline.sides.map(({ share }) => share);
    expect(top).toBe(1);
    expect(right).toBe(1);
    expect(bottom).toBeCloseTo(0.5, 1);
    expect(left).toBe(1);
    expect(outline.score).toBeCloseTo(0.875, 1);
  });

  test('shows where the gap is, going clockwise', () => {
    expect(outline.sides[2].pieces.map(({ hasEdge }) => hasEdge)).toEqual([true, false]);
    expect(outline.sides[2].pieces[0]!.to).toBeCloseTo(0.5, 1);
  });

  test('unrolls into one strip without holes', () => {
    const strip = unroll(outline);
    expect(strip[0]!.from).toBe(0);
    expect(strip.at(-1)!.to).toBeCloseTo(1);
    strip.slice(1).forEach(({ from }, i) => expect(from).toBeCloseTo(strip[i]!.to));
  });

  test('the score grows along the strip and ends at the full score', () => {
    const strip = unroll(outline);
    expect(edgeUpTo(strip, 0)).toBe(0);
    expect(edgeUpTo(strip, 0.5)).toBeCloseTo(0.5, 1);
    expect(edgeUpTo(strip, 1)).toBeCloseTo(outline.score, 1);
  });

  test('finds nothing where there is no edge', () => {
    const moved = SQUARE.map(({ x, y }) => ({ x: x + 8, y: y + 8 })) as unknown as Quad;
    expect(traceOutline(edges, on, moved).score).toBeLessThan(0.1);
  });
});

describe('the example', () => {
  let finding: Finding;
  beforeAll(() => {
    finding = findPage(shrink(takeExamplePhoto().photo, 500));
  });

  test("agrees with the scanner's own score for every side of every shape", () => {
    const on = edgesAbove(finding.edges, finding.cutoff);
    for (const { quad, sides, score } of finding.candidates) {
      const outline = traceOutline(finding.edges, on, quad);
      expect(Math.abs(outline.score - score)).toBeLessThan(0.03);
      outline.sides.forEach(({ share }, i) => expect(Math.abs(share - sides[i]!)).toBeLessThan(0.05));
    }
  });
});
