import { expect, test } from 'vitest';
import { FACTS } from './facts';
import { numberLines, shuffled } from './pile-drawing';

test('the number in the picture is the number in the sentence', () => {
  const written = Number(numberLines().join('').replaceAll(',', ''));
  expect(written / 1e36).toBeCloseTo(FACTS.smallWays, 6);
  const factorial = Array.from({ length: 24 }, (_, i) => i + 1).reduce((product, n) => product * n, 1);
  expect((factorial * 4 ** 24) / 1e36).toBeCloseTo(FACTS.smallWays, 0);
});

test('a shuffle uses every place once, and is the same every time', () => {
  expect([...shuffled(24, 3)].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i));
  expect(shuffled(24, 3)).toEqual(shuffled(24, 3));
  expect(shuffled(24, 3)).not.toEqual(shuffled(24, 4));
});
