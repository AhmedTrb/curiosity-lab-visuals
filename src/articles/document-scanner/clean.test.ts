import { describe, expect, test } from 'vitest';
import { blackOrWhite, cleanUp } from './clean';
import { toGray } from './edges';
import { flatten } from './homography';
import { takeExamplePhoto } from './sample-photo';
import type { Pixels } from './types';

const PAPER = 235;
const WIDTH = 360;
const HEIGHT = 480;
const isInk = (x: number, y: number): boolean => y % 24 < 5 && x % 11 < 6 && x > 30 && x < 330;

/** Lines of ink on paper, under light that falls off and a soft shadow. */
function shadedPage(ink: number): Pixels {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
    const light = (1 - 0.25 * (x / WIDTH)) * (1 - 0.45 / (1 + Math.exp((260 - y - x * 0.2) / 22)));
    data.fill((isInk(x, y) ? ink : PAPER) * light, i * 4, i * 4 + 3);
    data[i * 4 + 3] = 255;
  }
  return { width: WIDTH, height: HEIGHT, data };
}

describe('removing the light', () => {
  test('leaves paper white within a few levels, and ink dark', () => {
    const { data } = toGray(cleanUp(shadedPage(50)).page);
    let [darkestPaper, lightestInk] = [255, 0];
    data.forEach((value, i) => {
      if (isInk(i % WIDTH, Math.floor(i / WIDTH))) lightestInk = Math.max(lightestInk, value);
      else darkestPaper = Math.min(darkestPaper, value);
    });
    expect(darkestPaper).toBeGreaterThan(247);
    expect(lightestInk).toBeLessThan(75);
  });

  test('gives the light back as its own layer, without the text', () => {
    const page = shadedPage(50);
    const { light } = cleanUp(page);
    expect([light.width, light.height]).toEqual([WIDTH, HEIGHT]);
    const at = (x: number, y: number): number => light.data[(y * WIDTH + x) * 4]!;
    expect(Math.abs(at(60, 40) - page.data[(40 * WIDTH + 24) * 4]!)).toBeLessThan(12);
    expect(at(300, 460)).toBeLessThan(at(60, 40) * 0.6);
  });

  test('keeps a big dark patch dark', () => {
    const page = shadedPage(50);
    for (let y = 60; y < 100; y++) page.data.fill(40, (y * WIDTH + 80) * 4, (y * WIDTH + 140) * 4);
    expect(toGray(cleanUp(page).page).data[80 * WIDTH + 110]).toBeLessThan(80);
  });
});

describe('one black-or-white cut-off', () => {
  test('makes every pixel black or white', () => {
    const { data } = blackOrWhite(shadedPage(50), 120);
    expect(data.every((value) => value === 0 || value === 255)).toBe(true);
  });

  test('never works on the example, and works once the light is gone', () => {
    const { photo, corners, page } = takeExamplePhoto();
    const flat = flatten(photo, corners, page.width, page.height);
    const printed = toGray(page).data;
    /** The share of ink that turns white or of paper that turns black, whichever is worse. */
    const wrongAt = (picture: Pixels, cutoff: number): number => {
      const { data } = blackOrWhite(picture, cutoff);
      let [ink, lostInk, paper, blackPaper] = [0, 0, 0, 0];
      for (let i = 0; i < printed.length; i += 3) {
        if (printed[i]! < 160) {
          ink++;
          if (data[i * 4] === 255) lostInk++;
        } else if (printed[i]! > 246) {
          paper++;
          if (data[i * 4] === 0) blackPaper++;
        }
      }
      return Math.max(lostInk / ink, blackPaper / paper);
    };
    const cutoffs = Array.from({ length: 17 }, (_, i) => 15 + i * 14);
    const cleaned = cleanUp(flat).page;
    expect(Math.min(...cutoffs.map((cutoff) => wrongAt(flat, cutoff)))).toBeGreaterThan(0.1);
    expect(Math.min(...cutoffs.map((cutoff) => wrongAt(cleaned, cutoff)))).toBeLessThan(0.05);
  }, 30_000);
});
