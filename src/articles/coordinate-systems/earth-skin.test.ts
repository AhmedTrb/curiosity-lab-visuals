import { beforeAll, expect, test } from 'vitest';
import { countryShape, loadShapes } from './country-shapes';
import { groundPieces, pieceAround, placeOnMap } from './earth-skin';
import { FACTS } from './facts';
import type { CountryName } from './types';

const WIDTH = 4096;
const NAMES = Object.keys(FACTS) as CountryName[];

beforeAll(() => loadShapes());

test('the pieces cover the whole map once', () => {
  const pieces = groundPieces(WIDTH);
  expect(pieces.reduce((sum, { width, height }) => sum + width * height, 0)).toBe((WIDTH * WIDTH) / 2);
  expect(new Set(pieces.map(({ left, top }) => `${left} ${top}`)).size).toBe(pieces.length);
  expect(pieces.every(({ left, top, width, height }) => left >= 0 && top >= 0 && left + width <= WIDTH && top + height <= WIDTH / 2)).toBe(true);
});

test.each(NAMES)('%s fits inside its own piece, with room for its line', (name) => {
  const piece = pieceAround(countryShape(name), WIDTH);
  for (const { lat, lng } of countryShape(name).flat()) {
    const [x, y] = [((lng + 180) / 360) * WIDTH - piece.left, ((90 - lat) / 180) * (WIDTH / 2) - piece.top];
    expect(Math.min(x, y, piece.width - x, piece.height - y)).toBeGreaterThan(4);
  }
  for (const size of [piece.width, piece.height]) expect(Number.isInteger(Math.log2(size))).toBe(true);
});

test('finds a piece again on the map', () => {
  const [middleX, middleY, timesX, timesY] = placeOnMap({ left: 1024, top: 256, width: 512, height: 256 }, WIDTH);
  expect((1024 / WIDTH - middleX) * timesX + 0.5).toBeCloseTo(0, 9);
  expect((1536 / WIDTH - middleX) * timesX + 0.5).toBeCloseTo(1, 9);
  expect((256 / 2048 - middleY) * timesY + 0.5).toBeCloseTo(0, 9);
  expect((512 / 2048 - middleY) * timesY + 0.5).toBeCloseTo(1, 9);
});
