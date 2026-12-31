import type { Place, Vec3 } from './types';

const RADIANS = Math.PI / 180;
const ARC_SECOND = RADIANS / 3600;

/** A squashed ball. */
interface Model {
  /** From the middle to the Equator, in metres. */
  readonly radius: number;
  readonly flattening: number;
}

/** The model that GPS uses. */
const WGS84: Model = { radius: 6_378_137, flattening: 1 / 298.257223563 };
/** The shape used for Greenland's west coast in 1927. The registry calls it International 1924. */
const MODEL_1927: Model = { radius: 6_378_388, flattening: 1 / 297 };

/** How the middle of the 1927 model lies from the middle of WGS 84. */
export interface Shift {
  /** Metres: towards the Equator at Greenwich, towards the Equator at 90° east, and towards the North Pole. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Turn around the axis, in seconds of an angle. */
  readonly turn: number;
  /** Growth, in millionths. */
  readonly growth: number;
}

/** EPSG:1797, only a move. */
export const OLDER_SHIFT: Shift = { x: 164, y: 138, z: -189, turn: 0, growth: 0 };
/** EPSG:1798, which also turns and shrinks a tiny bit. The drawing uses this one. */
export const NEWER_SHIFT: Shift = { x: 163.511, y: 127.533, z: -159.789, turn: 0.814, growth: -0.6 };

const squareness = ({ flattening }: Model) => flattening * (2 - flattening);

/** Metres from the axis, divided by the cosine of the latitude. */
const reachAt = (sine: number, model: Model) => model.radius / Math.sqrt(1 - squareness(model) * sine ** 2);

/** Two angles on a model become three distances from its middle, in metres. */
function toPoint({ lat, lng }: Place, model: Model): Vec3 {
  const [sine, cosine] = [Math.sin(lat * RADIANS), Math.cos(lat * RADIANS)];
  const reach = reachAt(sine, model);
  return {
    x: reach * cosine * Math.cos(lng * RADIANS),
    y: reach * cosine * Math.sin(lng * RADIANS),
    z: reach * (1 - squareness(model)) * sine,
  };
}

/** The way back. The latitude has no direct formula, so a guess is improved until it no longer changes. */
function toPlace({ x, y, z }: Vec3, model: Model): Place {
  const out = Math.hypot(x, y);
  const squashed = squareness(model);
  let latitude = Math.atan2(z, out * (1 - squashed));
  for (let i = 0; i < 6; i++) {
    const sine = Math.sin(latitude);
    latitude = Math.atan2(z + squashed * reachAt(sine, model) * sine, out);
  }
  return { lat: latitude / RADIANS, lng: Math.atan2(y, x) / RADIANS };
}

/** Where numbers that belong to the 1927 model really are, in WGS 84. */
export function afterShift(numbers: Place, { x, y, z, turn, growth }: Shift): Place {
  const old = toPoint(numbers, MODEL_1927);
  const scale = 1 + growth / 1e6;
  const angle = turn * ARC_SECOND;
  return toPlace({ x: x + scale * (old.x - angle * old.y), y: y + scale * (old.y + angle * old.x), z: z + scale * old.z }, WGS84);
}

/** How far it is between two places that are close together, along the ground. */
export function moveBetween(from: Place, to: Place) {
  const sine = Math.sin(((from.lat + to.lat) / 2) * RADIANS);
  const reach = reachAt(sine, WGS84);
  const squashed = squareness(WGS84);
  const north = ((to.lat - from.lat) * RADIANS * reach * (1 - squashed)) / (1 - squashed * sine ** 2);
  const east = (to.lng - from.lng) * RADIANS * reach * Math.sqrt(1 - sine ** 2);
  const bearing = (Math.atan2(east, north) / RADIANS + 360) % 360;
  return { east, north, metres: Math.hypot(east, north), bearing };
}

/** The gap between the middles of the two models, as seen on a globe that has `middleLng` in front. The Earth's radius is 1. */
export function slideInRadii(middleLng: number, { x, y, z }: Shift = NEWER_SHIFT): Vec3 {
  const [sine, cosine] = [Math.sin(middleLng * RADIANS), Math.cos(middleLng * RADIANS)];
  return { x: (y * cosine - x * sine) / WGS84.radius, y: z / WGS84.radius, z: (x * cosine + y * sine) / WGS84.radius };
}
