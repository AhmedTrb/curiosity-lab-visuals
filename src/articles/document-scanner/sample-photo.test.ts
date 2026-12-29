import { beforeAll, describe, expect, test } from 'vitest';
import { cleanUp } from './clean';
import { shrink, toGray } from './edges';
import { flatten, flattenPage, moveToCopy, pageRatio } from './homography';
import { hasGlyph } from './pixel-font';
import { savePng } from './preview-png';
import { findPage } from './quads';
import { CASH, CHANGE, ITEMS, TOTAL } from './sample-photo-receipt';
import { takeExamplePhoto, type Example } from './sample-photo';

const PREVIEW: string | undefined = import.meta.env.SCAN_PREVIEW;
let example: Example;
beforeAll(() => {
  example = takeExamplePhoto();
});

describe('the receipt', () => {
  test('adds up', () => {
    expect(ITEMS.reduce((sum, { pence }) => sum + pence, 0)).toBe(TOTAL);
    expect(CASH - TOTAL).toBe(CHANGE);
  });

  test('only uses letters the printer has', () => {
    for (const { name } of ITEMS) for (const letter of name) expect(hasGlyph(letter), letter).toBe(true);
  });
});

describe('the example photo', () => {
  test('is a portrait photo with the whole page in it', () => {
    expect([example.photo.width, example.photo.height]).toEqual([1200, 1600]);
    for (const { x, y } of example.corners) {
      expect(x).toBeGreaterThan(40);
      expect(x).toBeLessThan(1160);
      expect(y).toBeGreaterThan(40);
      expect(y).toBeLessThan(1560);
    }
  });

  test('is the same every time', () => {
    const again = takeExamplePhoto().photo.data;
    expect(again.every((value, i) => value === example.photo.data[i])).toBe(true);
  });

  test('gives the true proportions back from its corners', () => {
    const { ratio, ratioFrom } = pageRatio(example.corners, 1200, 1600);
    expect(ratioFrom).toBe('tilt');
    expect(ratio).toBeCloseTo(example.page.width / example.page.height, 6);
  });

  test('flattened and cleaned, matches the page that was printed', () => {
    const { width, height } = example.page;
    const clean = cleanUp(flatten(example.photo, example.corners, width, height)).page;
    const [a, b] = [toGray(clean).data, toGray(example.page).data];
    const middle = (data: Float32Array): number => data.reduce((sum, v) => sum + v, 0) / data.length;
    const [ma, mb] = [middle(a), middle(b)];
    let [ab, aa, bb] = [0, 0, 0];
    for (let i = 0; i < a.length; i++) {
      ab += (a[i]! - ma) * (b[i]! - mb);
      aa += (a[i]! - ma) ** 2;
      bb += (b[i]! - mb) ** 2;
    }
    expect(ab / Math.sqrt(aa * bb)).toBeGreaterThan(0.9);
  });

  test.skipIf(!PREVIEW)('saves pictures to look at', async () => {
    const small = shrink(example.photo, 500);
    const { candidates } = findPage(small);
    const flat = flattenPage(example.photo, moveToCopy(candidates[0]!.quad, small, example.photo), 1000).page;
    const clean = cleanUp(flat);
    await savePng(PREVIEW!, 'example', example.photo);
    await savePng(PREVIEW!, 'flat', flat);
    await savePng(PREVIEW!, 'light', clean.light);
    await savePng(PREVIEW!, 'clean', clean.page);
  });
});
