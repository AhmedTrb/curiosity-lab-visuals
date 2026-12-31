import { expect, test } from 'vitest';
import { GRID_CELLS, middleOf, nearestPixel, PHOTO_CELLS, SLANT, SOURCES, squaresFilled, turnPhoto } from './one-strip-photo';

const cells = Array.from({ length: GRID_CELLS }, (_, i) => i);

test('without a slant, a square copies the pixel under it', () => {
  const gap = (PHOTO_CELLS - GRID_CELLS) / 2;
  for (const row of cells) for (const column of cells) expect(nearestPixel(column, row, 0)).toEqual({ column: column + gap, row: row + gap });
});

test('every square copies the pixel whose middle is nearest', () => {
  for (const row of cells) {
    for (const column of cells) {
      const square = { x: middleOf(column, GRID_CELLS), y: middleOf(row, GRID_CELLS) };
      let best = { distance: Infinity, column: -1, row: -1 };
      for (let r = 0; r < PHOTO_CELLS; r++) {
        for (let c = 0; c < PHOTO_CELLS; c++) {
          const pixel = turnPhoto({ x: middleOf(c, PHOTO_CELLS), y: middleOf(r, PHOTO_CELLS) }, SLANT);
          const distance = Math.hypot(pixel.x - square.x, pixel.y - square.y);
          if (distance < best.distance) best = { distance, column: c, row: r };
        }
      }
      expect(nearestPixel(column, row, SLANT)).toEqual({ column: best.column, row: best.row });
    }
  }
});

test('the photo covers the whole grid', () => {
  expect(SOURCES).toHaveLength(GRID_CELLS ** 2);
  for (const { column, row } of SOURCES) {
    expect(Math.min(column, row)).toBeGreaterThanOrEqual(0);
    expect(Math.max(column, row)).toBeLessThan(PHOTO_CELLS);
  }
});

test('the first squares fill slowly, and all are filled at the end', () => {
  expect(squaresFilled(0)).toBe(0);
  expect(squaresFilled(0.2)).toBeLessThan(8);
  expect(squaresFilled(1)).toBe(GRID_CELLS ** 2);
});
