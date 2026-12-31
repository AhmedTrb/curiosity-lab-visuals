import type { Place, Ring, SystemName } from './types';

export const RADIANS = Math.PI / 180;
/** Where a web map stops, so that it is exactly square. */
export const WEB_EDGE = 85.0511287798;
/** The equal-area map keeps shapes right at 30° north and south, so it is this much narrower than the Equator is long. */
export const EQUAL_AREA_WIDTH = Math.cos(30 * RADIANS);
/** The polar sheet is exact at 70° north, which makes everything 0.97 times as long at the pole. */
export const POLAR_SCALE = 0.97;
/** A strip's middle line is drawn a little short, so that its edges aren't too long. */
export const STRIP_SCALE = 0.9996;
const POLAR_MIDDLE = -45;
/** The South Pole is infinitely far away on the polar sheet, and the strip has two such places as well. */
const POLAR_EDGE = -89;
const STRIP_EDGE = 0.999999;

export const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));

/** Height on a web map. The angle is in radians. */
export function webHeight(latitude: number): number {
  const edge = WEB_EDGE * RADIANS;
  return Math.log(Math.tan(Math.PI / 4 + clamp(latitude, -edge, edge) / 2));
}

/** Distance from the pole on the polar sheet. The angle is in radians. */
export function polarDistance(latitude: number): number {
  return 2 * POLAR_SCALE * Math.tan(Math.PI / 4 - Math.max(latitude, POLAR_EDGE * RADIANS) / 2);
}

/** Distance from a strip's middle line. `across` is the same distance through the ball. */
export function stripWidth(across: number): number {
  return STRIP_SCALE * Math.atanh(clamp(across, -STRIP_EDGE, STRIP_EDGE));
}

/** The finished flat maps of a ball of radius 1. `middleLng` is only for the strip. */
export function flatten({ lat, lng }: Place, system: SystemName, middleLng = 0): { x: number; y: number } {
  const [latitude, longitude] = [lat * RADIANS, lng * RADIANS];
  switch (system) {
    case 'degrees':
      return { x: longitude, y: latitude };
    case 'web':
      return { x: longitude, y: webHeight(latitude) };
    case 'equalArea':
      return { x: longitude * EQUAL_AREA_WIDTH, y: Math.sin(latitude) / EQUAL_AREA_WIDTH };
    case 'strip': {
      const turned = longitude - middleLng * RADIANS;
      const x = stripWidth(Math.cos(latitude) * Math.sin(turned));
      return { x, y: STRIP_SCALE * Math.atan2(Math.sin(latitude), Math.cos(latitude) * Math.cos(turned)) };
    }
    case 'polar': {
      const distance = polarDistance(latitude);
      const turned = longitude - POLAR_MIDDLE * RADIANS;
      return { x: distance * Math.sin(turned), y: -distance * Math.cos(turned) };
    }
  }
}

/** Adds whole turns, so that no place is more than half a turn from the one before it. */
export function withoutJumps(places: readonly Place[]): Ring {
  let turns = 0;
  return places.map(({ lat, lng }, i) => {
    const step = i > 0 ? lng - places[i - 1]!.lng : 0;
    if (Math.abs(step) > 180) turns -= Math.round(step / 360);
    return { lat, lng: lng + turns * 360 };
  });
}

/**
 * Picks an outline up at `from` and puts it down at `to`, over the ball and at its true size. North stays up.
 * The new outline mustn't have a pole inside it, or it can't be drawn on a map that ends at the poles.
 */
export function carry(ring: Ring, from: Place, to: Place): Ring {
  const [oldLat, newLat] = [from.lat * RADIANS, to.lat * RADIANS];
  const moved = ring.map((place) => {
    const latitude = place.lat * RADIANS;
    const turned = (place.lng - from.lng) * RADIANS;
    // The place as seen from `from`: towards the east, towards the north, and up.
    const east = Math.cos(latitude) * Math.sin(turned);
    const north = Math.cos(oldLat) * Math.sin(latitude) - Math.sin(oldLat) * Math.cos(latitude) * Math.cos(turned);
    const up = Math.sin(oldLat) * Math.sin(latitude) + Math.cos(oldLat) * Math.cos(latitude) * Math.cos(turned);
    // The same three steps, taken from `to`.
    const height = Math.sin(newLat) * up + Math.cos(newLat) * north;
    const outwards = Math.cos(newLat) * up - Math.sin(newLat) * north;
    return { lat: Math.asin(clamp(height, -1, 1)) / RADIANS, lng: to.lng + Math.atan2(east, outwards) / RADIANS };
  });
  return withoutJumps(moved);
}

/** The UTM strip of a longitude, 1 to 60. The few exceptions near Norway and Svalbard are left out. */
export function stripOf(lng: number): number {
  const fromEdge = (((lng + 180) % 360) + 360) % 360;
  return Math.floor(fromEdge / 6) + 1;
}

/** The longitude of a strip's middle line. Its edges are 3° to each side. */
export function middleOfStrip(strip: number): number {
  return strip * 6 - 183;
}

/** A strip's code. The latitude only decides between north and south. */
export function epsgOfStrip(strip: number, lat: number): string {
  return `EPSG:${lat < 0 ? 327 : 326}${String(strip).padStart(2, '0')}`;
}
