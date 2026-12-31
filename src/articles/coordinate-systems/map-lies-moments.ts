import { FACTS } from './facts';
import { clamp, flatten, RADIANS } from './flat-maps';
import { during } from './earth-shape';
import type { Ring, SystemName } from './types';

/** Everything that changes in the scene. All numbers are 0 to 1. */
export interface Moment {
  /** Greenland's way from home to Algeria. */
  readonly slide: number;
  /** From the whole map to a close look at Algeria. */
  readonly zoom: number;
  /** From the flat map to the globe. */
  readonly curl: number;
  /** How strongly the words and marks show. */
  readonly names: number;
  readonly algeriaName: number;
  readonly bigger: number;
  /** The dot by which Greenland is pulled. */
  readonly hand: number;
  readonly compared: number;
  readonly areas: number;
}

const NOTHING: Moment = { slide: 0, zoom: 0, curl: 0, names: 0, algeriaName: 0, bigger: 0, hand: 0, compared: 0, areas: 0 };

export function momentAt(step: number, progress: number): Moment {
  const from = (start: number, end: number) => during(progress, start, end);
  if (step === 0) return { ...NOTHING, names: from(0.1, 0.3), algeriaName: from(0.35, 0.55), bigger: from(0.65, 0.9) };
  if (step === 1) {
    const words = 1 - from(0, 0.08);
    return {
      ...NOTHING,
      names: words,
      algeriaName: words,
      bigger: words,
      hand: Math.min(from(0.02, 0.1), 1 - from(0.55, 0.6)),
      slide: from(0.1, 0.56),
      zoom: from(0.6, 0.85),
      compared: from(0.86, 0.98),
    };
  }
  return {
    ...NOTHING,
    compared: 1 - from(0, 0.06),
    zoom: 1 - from(0.05, 0.3),
    slide: 1 - from(0.05, 0.32),
    curl: from(0.34, 0.86),
    areas: from(0.87, 0.98),
  };
}

/** Area on a finished flat map of a ball of radius 1. */
export function areaOn(rings: readonly Ring[], system: SystemName): number {
  return rings.reduce((total, ring) => {
    const spots = ring.map((place) => flatten(place, system));
    const twice = spots.reduce((sum, { x, y }, i) => {
      const next = spots[(i + 1) % spots.length]!;
      return sum + x * next.y - next.x * y;
    }, 0);
    return total + Math.abs(twice) / 2;
  }, 0);
}

/** The drawing's ball gives 16.53 for Greenland, and the real, slightly squashed Earth 16.44. This takes the difference out. */
const BALL_TO_EARTH = FACTS.Greenland.timesTooBig.web / 16.53;

/** Area on the web map divided by the true area. */
export function timesOnWebMap(rings: readonly Ring[]): number {
  return (areaOn(rings, 'web') / areaOn(rings, 'equalArea')) * BALL_TO_EARTH;
}

const FURTHEST_SOUTH = -60;
const heightOf = (lat: number) => Math.asinh(Math.tan(lat * RADIANS));
const LEAST_SPAN = Math.PI - heightOf(FURTHEST_SOUTH);

/** Where the web map is cut off in the south to fill a canvas. Like most web maps, it may lose Antarctica. */
export function webMapSouth(width: number, height: number): number {
  const span = clamp((2 * Math.PI * height) / width, LEAST_SPAN, 2 * Math.PI);
  return Math.atan(Math.sinh(Math.PI - span)) / RADIANS;
}
