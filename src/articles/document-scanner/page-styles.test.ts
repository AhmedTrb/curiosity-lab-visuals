import { describe, expect, test } from 'vitest';
import { applyLook } from './page-styles';
import type { Pixels } from './types';

const grays = (...levels: number[]): Pixels => ({
  width: levels.length,
  height: 1,
  data: Uint8ClampedArray.from(levels.flatMap((level) => [level, level, level, 255])),
});
const levelsOf = ({ data }: Pixels): number[] => [...data].filter((_, i) => i % 4 === 0);

// Dark ink, pale ink and paper, in shadow and then with the light taken away.
const FLAT = grays(20, 90, 120);
const CLEAN = grays(40, 180, 255);
const look = (style: 'original' | 'bw' | 'enhanced', amount: number): number[] => levelsOf(applyLook(FLAT, CLEAN, { style, amount }));

describe('the styles of a scan', () => {
  test('the original is the flat page, whatever the amount', () => {
    expect(look('original', 0)).toEqual([20, 90, 120]);
  });

  test('a higher cut-off keeps paler ink in black and white', () => {
    expect(look('bw', 100)).toEqual([0, 255, 255]);
    expect(look('bw', 200)).toEqual([0, 0, 255]);
  });

  test('enhanced goes from the flat page at 0% to the clean page at 100%', () => {
    expect(look('enhanced', 0)).toEqual([20, 90, 120]);
    expect(look('enhanced', 50)).toEqual([30, 135, 188]);
    expect(look('enhanced', 100)).toEqual([40, 180, 255]);
  });

  test('past 100% ink gets darker and paper stays white', () => {
    const [dark, pale, paper] = look('enhanced', 150);
    expect(dark).toBeLessThan(40);
    expect(pale).toBeLessThan(180);
    expect(paper).toBe(255);
  });

  test('every pixel stays solid', () => {
    for (const style of ['original', 'bw', 'enhanced'] as const) {
      expect([...applyLook(FLAT, CLEAN, { style, amount: 120 }).data].filter((_, i) => i % 4 === 3)).toEqual([255, 255, 255]);
    }
  });
});
