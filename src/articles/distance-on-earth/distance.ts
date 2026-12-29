import geographiclib from 'geographiclib-geodesic';
import type { Point } from './coordinates';

/** Mean Earth radius (IUGG), in km. */
export const EARTH_RADIUS_KM = 6371.0088;

const RAD_PER_DEG = Math.PI / 180;
const METRES_PER_KM = 1000;

export type Method = 'flat' | 'haversine' | 'wgs84';

export interface MethodResult {
  readonly km: number;
  /** This method minus WGS84. */
  readonly differenceKm: number;
  readonly differencePercent: number;
}

export type Comparison = Readonly<Record<Method, MethodResult>>;

/**
 * Pythagoras on raw degrees, as if latitude and longitude were a square grid.
 * Wrong on purpose: it ignores shrinking longitude degrees and the 180° meridian.
 */
export function flatKm(a: Point, b: Point): number {
  const degrees = Math.hypot(b.lat - a.lat, b.lng - a.lng);
  return EARTH_RADIUS_KM * RAD_PER_DEG * degrees;
}

/** Angle between two points as seen from the centre of a sphere (haversine formula). */
export function centralAngleRad(a: Point, b: Point): number {
  const halfLat = ((b.lat - a.lat) * RAD_PER_DEG) / 2;
  const halfLng = ((b.lng - a.lng) * RAD_PER_DEG) / 2;
  const h =
    Math.sin(halfLat) ** 2 +
    Math.cos(a.lat * RAD_PER_DEG) * Math.cos(b.lat * RAD_PER_DEG) * Math.sin(halfLng) ** 2;
  // Rounding can push h just past 1 for opposite points, where asin returns NaN.
  return 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function haversineKm(a: Point, b: Point): number {
  return EARTH_RADIUS_KM * centralAngleRad(a, b);
}

/** Shortest path over the WGS84 ellipsoid. */
export function wgs84Km(a: Point, b: Point): number {
  const { s12 } = geographiclib.Geodesic.WGS84.Inverse(a.lat, a.lng, b.lat, b.lng);
  if (s12 === undefined) {
    throw new Error('GeographicLib returned no distance');
  }
  return s12 / METRES_PER_KM;
}

export function compareDistances(a: Point, b: Point): Comparison {
  const reference = wgs84Km(a, b);
  const compare = (km: number): MethodResult => {
    const differenceKm = km - reference;
    return {
      km,
      differenceKm,
      differencePercent: reference === 0 ? 0 : (differenceKm / reference) * 100,
    };
  };
  return {
    flat: compare(flatKm(a, b)),
    haversine: compare(haversineKm(a, b)),
    wgs84: compare(reference),
  };
}
