import { HOME_STRIP, ILULISSAT } from './facts';
import { flatten, middleOfStrip, RADIANS, STRIP_SCALE } from './flat-maps';
import type { Place } from './types';

/** An address inside a strip. The strip's middle line is 500,000 metres east. */
export interface Metres {
  readonly east: number;
  readonly north: number;
}

export const EARTH_METRES = 6_378_137;
export const MIDDLE_LINE = 500_000;
/** Ilulissat in EPSG:32622, calculated with PROJ. */
export const TOWN_METRES: Metres = { east: 496_096, north: 7_678_874 };

const TOWN_HEIGHT = flatten(ILULISSAT, 'strip', middleOfStrip(HOME_STRIP)).y;

/**
 * Where an address lies on any flat strip, on a ball of radius 1. The numbers belong to the real, slightly squashed Earth,
 * and the drawings use a ball, so heights are measured from the town. Around it, both agree.
 */
export function metresOnFlat({ east, north }: Metres): { x: number; y: number } {
  return { x: (east - MIDDLE_LINE) / EARTH_METRES, y: TOWN_HEIGHT + (north - TOWN_METRES.north) / EARTH_METRES };
}

/** Reads an address in a strip: the opposite of `flatten`. */
export function placeFromMetres(metres: Metres, strip: number): Place {
  const { x, y } = metresOnFlat(metres);
  const across = Math.tanh(x / STRIP_SCALE);
  const along = y / STRIP_SCALE;
  const rest = Math.sqrt(1 - across ** 2);
  return { lat: Math.asin(Math.sin(along) * rest) / RADIANS, lng: middleOfStrip(strip) + Math.atan2(across, Math.cos(along) * rest) / RADIANS };
}
