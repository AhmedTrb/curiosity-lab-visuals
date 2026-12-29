import { expect, test } from 'vitest';
import { GLYPH_HEIGHT, GLYPH_WIDTH, hasGlyph, isInked, textWidth } from './pixel-font';

const picture = (letter: string): string[] =>
  Array.from({ length: GLYPH_HEIGHT }, (_, row) =>
    Array.from({ length: GLYPH_WIDTH }, (_, column) => (isInked(letter, column, row) ? '#' : '.')).join(''),
  );

test('draws a letter the right way up', () => {
  expect(picture('F').slice(0, 7)).toEqual(['#####', '#....', '#....', '####.', '#....', '#....', '#....']);
});

test('has every character of plain English text', () => {
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;!?'-/()&%+*") {
    expect(hasGlyph(letter), letter).toBe(true);
  }
});

test('an unknown character is blank', () => {
  expect(picture('é').join('')).not.toContain('#');
});

test('measures text without the gap after the last letter', () => {
  expect(textWidth('AB', 4)).toBe(44);
  expect(textWidth('', 4)).toBe(0);
});
