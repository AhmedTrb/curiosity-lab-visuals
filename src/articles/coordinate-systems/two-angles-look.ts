import { mix } from './earth-shape';
import { ILULISSAT } from './facts';
import { clamp, RADIANS } from './flat-maps';
import type { EarthView, Place } from './types';

/** Which way the globe faces. */
export interface Facing {
  readonly middleLng: number;
  readonly tilt: number;
}

/** Everything about how the round Earth is seen. */
export interface Camera extends Facing {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export const ANGLES_VIEW: Facing = { middleLng: -22, tilt: 24 };
/** The 10° wide band. It lies just east of the town, so that the town's dot doesn't cover it. */
export const BAND = { west: -36, east: -26 };

export function viewOf({ middleLng, tilt, x, y, radius }: Camera): EarthView {
  return { flattening: { kind: 'round' }, middleLng, tilt, centre: { x, y }, radius };
}

/** The whole globe, with a little room under it for the two numbers. */
export function wholeView(width: number, height: number, facing: Facing = ANGLES_VIEW): Camera {
  return { ...facing, x: width / 2, y: height * 0.48, radius: Math.min(width, height) * 0.42 };
}

/** Room for the two straight bars. */
const BARS_HEIGHT = 92;

/** Close to the band, from the Equator up to the pole. Below `floor` is the room for the straight bars. */
export function bandView(width: number, height: number): { readonly camera: Camera; readonly floor: number } {
  const floor = height - BARS_HEIGHT;
  const { tilt } = ANGLES_VIEW;
  const [pole, equator] = [Math.cos(tilt * RADIANS), -Math.sin(tilt * RADIANS)];
  const [top, bottom] = [floor * 0.09, floor * 0.9];
  const radius = (bottom - top) / (pole - equator);
  return { camera: { middleLng: (BAND.west + BAND.east) / 2, tilt, x: width / 2, y: top + pole * radius, radius }, floor };
}

export function mixCamera(from: Camera, to: Camera, amount: number): Camera {
  const part = (key: keyof Camera) => mix(from[key], to[key], amount);
  return { middleLng: part('middleLng'), tilt: part('tilt'), x: part('x'), y: part('y'), radius: part('radius') };
}

/** How far from the middle of the globe the dot may be, in degrees, before the globe turns. */
const MOST_ACROSS = 62;
const MOST_UP = 50;

/** Turns the globe just enough to show the dot well. */
export function follow({ middleLng, tilt }: Facing, { lat, lng }: Place): Facing {
  const across = ((((lng - middleLng + 180) % 360) + 360) % 360) - 180;
  return {
    middleLng: middleLng + across - clamp(across, -MOST_ACROSS, MOST_ACROSS),
    tilt: clamp(tilt, lat - MOST_UP, lat + MOST_UP),
  };
}

/** Another place some degrees away. Going north stops at the pole, and going east goes round. */
export function moved({ lat, lng }: Place, north: number, east: number): Place {
  return { lat: clamp(lat + north, -90, 90), lng: ((((lng + east + 180) % 360) + 360) % 360) - 180 };
}

const EQUATOR_KM = 6378.137;
const SQUASHED = 0.00669437999014;

/** The length of 10° of longitude on the slightly squashed Earth that GPS uses. */
export function kmPerTenDegrees(lat: number): number {
  const sine = Math.sin(lat * RADIANS);
  return (10 * RADIANS * EQUATOR_KM * Math.cos(lat * RADIANS)) / Math.sqrt(1 - SQUASHED * sine ** 2);
}

export const latitudeText = (lat: number) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'south' : 'north'}`;
export const longitudeText = (lng: number) => `${Math.abs(lng).toFixed(2)}° ${lng <= 0 ? 'west' : 'east'}`;

export function signed(angle: number): string {
  const digits = Math.abs(angle).toFixed(2);
  return angle < 0 && Number(digits) > 0 ? `−${digits}` : digits;
}

export const chipText = ({ lat, lng }: Place) => `${signed(lat)}, ${signed(lng)}`;

export function sentenceFor(place: Place): string {
  const km = Math.round(kmPerTenDegrees(place.lat)).toLocaleString('en-US');
  return `Your dot is at ${latitudeText(place.lat)}, ${longitudeText(place.lng)}. Here, 10° of longitude is ${km} km.`;
}

/** The numbers printed in the last step. */
export const EQUATOR_BAR_KM = Math.round(kmPerTenDegrees(0));
export const TOWN_BAR_KM = Math.round(kmPerTenDegrees(ILULISSAT.lat));
