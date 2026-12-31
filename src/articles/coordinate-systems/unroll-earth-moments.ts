import { during, mix } from './earth-shape';
import { clamp } from './flat-maps';

/** Everything that changes in the scene. All numbers are 0 to 1, except where a comment says otherwise. */
export interface Moment {
  /** The four parts of the flattening, as in `Flattening`. */
  readonly barrel: number;
  readonly open: number;
  readonly up: number;
  readonly press: number;
  /** Degrees. */
  readonly tilt: number;
  readonly middleLng: number;
  /** From the whole map to a close look at Greenland and Algeria. */
  readonly close: number;
  /** How often the web map has been split in two both ways, 0 to 2. */
  readonly splits: number;
  /** How many of the squares are filled. */
  readonly counted: number;
  /** How strongly the words and marks show. */
  readonly circles: number;
  readonly guides: number;
  readonly halfAsLong: number;
  readonly equallyLong: number;
  readonly tooWide: number;
  readonly tooBig: number;
  readonly squashed: number;
  readonly realSize: number;
  readonly webName: number;
  readonly equalAreaName: number;
  readonly tiles: number;
  readonly squares: number;
}

const FLAT: Moment = {
  barrel: 1, open: 1, up: 0, press: 0, tilt: 0, middleLng: 0, close: 0, splits: 0, counted: 0,
  circles: 0, guides: 0, halfAsLong: 0, equallyLong: 0, tooWide: 0, tooBig: 0, squashed: 0, realSize: 0,
  webName: 0, equalAreaName: 0, tiles: 0, squares: 0,
};

/** The first half takes the upwards stretch away, and the second half presses. */
const between = (amount: number) => ({ up: clamp(1 - 2 * amount), press: clamp(2 * amount - 1) });

export function momentAt(step: number, progress: number): Moment {
  const from = (start: number, end: number) => during(progress, start, end);
  const leaving = 1 - from(0, 0.08);
  switch (step) {
    case 0: {
      const barrel = from(0.2, 0.8);
      const [tilt, middleLng] = [mix(26, 12, barrel), mix(-20, 0, barrel)];
      return { ...FLAT, barrel, open: 0, tilt, middleLng, circles: 1, guides: 1 - from(0.8, 0.95), halfAsLong: 1 - from(0.2, 0.35), equallyLong: from(0.8, 0.95) };
    }
    case 1: {
      const open = from(0.08, 0.72);
      return { ...FLAT, open, tilt: mix(12, 0, open), equallyLong: 1 - from(0.7, 0.8), circles: 1 - from(0.7, 0.8), tooWide: from(0.82, 0.95) };
    }
    case 2:
      return { ...FLAT, tooWide: leaving, up: from(0.08, 0.6), webName: from(0.55, 0.7), tooBig: from(0.62, 0.76), realSize: from(0.8, 0.95) };
    case 3:
      return {
        ...FLAT, up: 1, webName: leaving, tooBig: leaving, realSize: leaving,
        tiles: from(0.08, 0.2), splits: from(0.32, 0.5) + from(0.66, 0.84),
      };
    case 4: {
      const tiles = 1 - from(0, 0.1);
      return { ...FLAT, ...between(from(0.1, 0.65)), tiles, splits: 2, equalAreaName: from(0.6, 0.75), squashed: from(0.66, 0.8), realSize: from(0.82, 0.96) };
    }
    default:
      return {
        ...FLAT, press: 1, splits: 2, equalAreaName: leaving, squashed: leaving, realSize: leaving,
        close: from(0.05, 0.36), squares: from(0.34, 0.46), counted: clamp((progress - 0.48) / 0.46),
      };
  }
}

/** The picture behind the switch: 0 keeps the shape, 1 keeps the size. `close` is what is left of the last step's close look. */
export function keptMoment(amount: number, close: number): Moment {
  const [tooBig, squashed] = [1 - during(amount, 0, 0.15), during(amount, 0.85, 1)];
  const isThere = 1 - close;
  return {
    ...FLAT, ...between(amount), close,
    squares: during(close, 0.6, 1), counted: 1,
    tooBig: tooBig * isThere, webName: tooBig * isThere,
    squashed: squashed * isThere, equalAreaName: squashed * isThere,
    realSize: Math.max(tooBig, squashed) * isThere,
  };
}
