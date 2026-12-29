import { describe, expect, test } from 'vitest';
import { countDots, edgeUnder, insideOf, outlineOf, shareOf } from './edge-count';
import { edgesAbove, findEdges, shrink, toGray } from './edges';
import { moveToCopy } from './homography';
import { takeExamplePhoto } from './sample-photo';
import type { EdgeMap, Quad } from './types';

const SQUARE: Quad = [{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 80 }, { x: 20, y: 80 }];

/** Edge dots along the top side of the square, from x = 20 up to `until`. */
function topSide(until: number, angle = Math.PI / 2): { dots: Uint8Array; edges: EdgeMap } {
  const dots = new Uint8Array(100 * 100);
  for (let x = 20; x < until; x++) dots[20 * 100 + x] = 1;
  return { dots, edges: { width: 100, height: 100, strength: new Float32Array(10000), angle: new Float32Array(10000).fill(angle) } };
}

describe('the border', () => {
  const top = outlineOf(SQUARE).filter(({ side }) => side === 0);

  test('counts the part of a side that has an edge under it', () => {
    const { dots, edges } = topSide(50);
    expect(shareOf(edgeUnder(top, dots, edges))).toBeCloseTo(0.5, 1);
  });

  test('ignores edges that cross it', () => {
    const { dots, edges } = topSide(80, 0);
    expect(shareOf(edgeUnder(top, dots, edges))).toBe(0);
  });

  test('knows what is well inside the page', () => {
    const inside = insideOf(SQUARE, 100, 100);
    expect(countDots(inside)).toBe(50 * 50);
    expect(inside[50 * 100 + 50]).toBe(1);
    expect(inside[21 * 100 + 50]).toBe(0);
  });
});

test('in the example, the border has broken up by the time the text is gone', () => {
  const { photo, corners } = takeExamplePhoto();
  const small = shrink(photo, 500);
  const quad = moveToCopy(corners, photo, small);
  const edges = findEdges(toGray(small));
  const places = outlineOf(quad);
  const inside = insideOf(quad, small.width, small.height);
  const at = (cutoff: number) => {
    const dots = edgesAbove(edges, cutoff);
    return { border: shareOf(edgeUnder(places, dots, edges)), text: countDots(dots, inside) };
  };
  expect(at(25).text).toBeGreaterThan(7000);
  expect(at(80).border).toBeGreaterThan(0.97);
  expect(at(110).border).toBeGreaterThan(0.5);
  expect(at(110).border).toBeLessThan(0.7);
  expect(at(180).text).toBeLessThan(250);
  expect(at(180).border).toBeLessThan(0.6);
  expect(at(195).border).toBeLessThan(0.02);
});
