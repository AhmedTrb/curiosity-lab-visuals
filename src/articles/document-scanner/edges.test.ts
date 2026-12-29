import { describe, expect, test } from 'vitest';
import { edgesAbove, findEdges, pickCutoff, shrink, toGray } from './edges';
import type { EdgeMap, Gray, Pixels } from './types';

function gray(width: number, height: number, at: (x: number, y: number) => number): Gray {
  return { width, height, data: Float32Array.from({ length: width * height }, (_, i) => at(i % width, Math.floor(i / width))) };
}

describe('edges', () => {
  test('a step of 100 levels makes one thin line of strength about 100, pointing to the bright side', () => {
    const { strength, angle } = findEdges(gray(40, 30, (x) => (x < 20 ? 60 : 160)));
    const row = 15 * 40;
    const hits = Array.from({ length: 40 }, (_, x) => x).filter((x) => strength[row + x]! > 0);
    expect(hits.length).toBe(1);
    expect(Math.abs(hits[0]! + 0.5 - 20)).toBeLessThanOrEqual(0.5);
    expect(strength[row + hits[0]!]).toBeGreaterThan(85);
    expect(strength[row + hits[0]!]).toBeLessThan(110);
    expect(angle[row + hits[0]!]).toBeCloseTo(0, 5);
  });

  test('an even picture has no edges', () => {
    expect(Math.max(...findEdges(gray(30, 30, () => 90)).strength)).toBe(0);
  });

  test('a weak edge survives only when it is joined to a strong one', () => {
    const strength = new Float32Array(100);
    for (let x = 0; x < 10; x++) strength[20 + x] = x < 5 ? 100 : 60;
    for (let x = 0; x < 10; x++) strength[70 + x] = 60;
    const edges: EdgeMap = { width: 10, height: 10, strength, angle: new Float32Array(100) };
    const on = edgesAbove(edges, 80);
    expect(on[22]).toBe(1);
    expect(on[29]).toBe(1);
    expect(on[72]).toBe(0);
    expect(edgesAbove(edges, 101).some(Boolean)).toBe(false);
  });

  test('a noisier picture gets a higher cut-off', () => {
    const at = (noise: number) => {
      let seed = 1;
      return pickCutoff(findEdges(gray(200, 200, (x) => {
        seed = (seed * 16807) % 2147483647;
        return (x < 100 ? 60 : 200) + ((seed / 2147483647) - 0.5) * noise;
      })));
    };
    expect(at(90)).toBeGreaterThan(at(6) * 1.5);
    expect(at(6)).toBeLessThan(60);
  });
});

test('brightness follows the eye: green counts most', () => {
  const pixels: Pixels = { width: 3, height: 1, data: Uint8ClampedArray.of(255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255) };
  const [red, green, white] = toGray(pixels).data;
  expect(green!).toBeGreaterThan(red!);
  expect(white).toBeCloseTo(255, 3);
});

test('shrinking averages, keeps the shape and never enlarges', () => {
  const data = Uint8ClampedArray.from({ length: 8 * 4 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 2 === 0 ? 0 : 200));
  const small = shrink({ width: 8, height: 4, data }, 4);
  expect([small.width, small.height]).toEqual([4, 2]);
  expect(small.data[0]).toBe(100);
  expect(shrink({ width: 8, height: 4, data }, 500).width).toBe(8);
});
