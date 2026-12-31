import { expect, test, vi } from 'vitest';
import { SMALLEST, sizeToFit, textWidth } from './which-earth-fit';

vi.stubGlobal('getComputedStyle', () => ({ fontFamily: 'sans-serif' }));
/** A font where every letter is 0.6 times as wide as it is high. */
const fake = {
  canvas: {}, font: '', save() {}, restore() {},
  measureText(text: string): { width: number } {
    return { width: text.length * 0.6 * Number(/([\d.]+)px/.exec(fake.font)![1]) };
  },
};
const ctx = fake as unknown as CanvasRenderingContext2D;

test('words that fit keep their size', () => {
  expect(sizeToFit(16, 100, (size) => textWidth(ctx, '1234567890', size))).toBe(16);
});

test('words that are too wide shrink until they fit', () => {
  const size = sizeToFit(16, 84, (each) => textWidth(ctx, '1234567890', each));
  expect(size).toBeLessThan(16);
  expect(textWidth(ctx, '1234567890', size)).toBeLessThanOrEqual(84);
});

test('words never get too small to read', () => {
  expect(sizeToFit(16, 10, (size) => textWidth(ctx, '1234567890', size))).toBe(SMALLEST);
});
