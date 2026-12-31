import { blackOrWhite } from './clean';
import type { Pixels } from './types';

export type Style = 'original' | 'bw' | 'enhanced';

/** A style, and how strong it is. */
export interface Look {
  readonly style: Style;
  /** B&W: brightness below this turns black, 0 to 255. Enhanced: percent. Original ignores it. */
  readonly amount: number;
}

interface Range {
  readonly min: number;
  readonly max: number;
  readonly start: number;
}

/** What the slider offers for each style that has one. */
export const RANGES: Readonly<Record<Exclude<Style, 'original'>, Range>> = {
  // Once the light is gone, bare paper is close to 255, so even pale ink is darker than 200.
  bw: { min: 60, max: 250, start: 200 },
  enhanced: { min: 0, max: 150, start: 100 },
};

/** How quickly ink darkens past 100%. */
const DEEPER = 3;

/** Up to 100%, more and more of the light is taken out. Past that, the ink gets darker and white stays white. */
function enhance(flat: Pixels, clean: Pixels, percent: number): Pixels {
  const share = Math.min(1, percent / 100);
  const power = 1 + Math.max(0, percent / 100 - 1) * DEEPER;
  const deepened = Uint8ClampedArray.from({ length: 256 }, (_, level) => 255 * (level / 255) ** power);
  const data = new Uint8ClampedArray(clean.data.length);
  for (let i = 0; i < data.length; i++) {
    data[i] = i % 4 === 3 ? 255 : flat.data[i]! * (1 - share) + deepened[clean.data[i]!]! * share;
  }
  return { width: clean.width, height: clean.height, data };
}

/** The flat page in one style. `clean` is the same page with the light taken away. */
export function applyLook(flat: Pixels, clean: Pixels, { style, amount }: Look): Pixels {
  if (style === 'original') return flat;
  return style === 'bw' ? blackOrWhite(clean, amount) : enhance(flat, clean, amount);
}
