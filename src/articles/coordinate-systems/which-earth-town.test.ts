import { expect, test } from 'vitest';
import { ILULISSAT } from './facts';
import { afterShift, moveBetween, NEWER_SHIFT } from './which-earth-shift';
import { isInSea, townSpot } from './which-earth-town';

test('the pin is on land, and the misread pin is in the water, as the sentence says', () => {
  const { east, north } = moveBetween(ILULISSAT, afterShift(ILULISSAT, NEWER_SHIFT));
  expect(isInSea({ x: 0, y: 0 })).toBe(false);
  expect(isInSea({ x: east, y: north })).toBe(true);
});

test('north is up on the map', () => {
  expect(townSpot({ x: 10, y: 20 }, { pin: { x: 100, y: 100 }, pixelsPerMetre: 2 })).toEqual({ x: 120, y: 60 });
});
