import { describe, expect, test } from 'vitest';
import { fitWithin, problemWith } from './open-photo';

const MB = 1024 * 1024;

describe('which files can be used', () => {
  test.each([
    ['photo.jpg', 'image/jpeg'],
    ['photo.png', 'image/png'],
    ['photo.webp', 'image/webp'],
    ['IMG_1.HEIC', 'image/heic'],
    ['IMG_1.HEIC', ''],
  ])('%s of type "%s" is fine', (name, type) => {
    expect(problemWith({ name, type, size: 3 * MB })).toBeUndefined();
  });

  test('other files, empty files and huge files get a reason', () => {
    expect(problemWith({ name: 'letter.pdf', type: 'application/pdf', size: MB })).toMatch(/JPEG/);
    expect(problemWith({ name: 'a.jpg', type: 'image/jpeg', size: 0 })).toMatch(/empty/);
    expect(problemWith({ name: 'a.jpg', type: 'image/jpeg', size: 26 * MB })).toMatch(/25 MB/);
  });
});

test('big photos shrink to 3,000 pixels, small ones stay', () => {
  expect(fitWithin(6000, 4000, 3000)).toEqual({ width: 3000, height: 2000 });
  expect(fitWithin(800, 600, 3000)).toEqual({ width: 800, height: 600 });
});
