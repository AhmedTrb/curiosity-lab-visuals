import { expect, test } from 'vitest';
import { blackOrWhite } from './clean';
import { cutter } from './clean-up-cutter';

test('gives exactly what blackOrWhite gives, for every kind of colour', () => {
  const [width, height] = [64, 64];
  const data = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 7919) % 256));
  const cut = cutter({ width, height, data });
  for (const cutoff of [0, 1, 77, 128, 200, 255]) {
    expect(cut(cutoff)).toEqual(blackOrWhite({ width, height, data }, cutoff));
  }
});
