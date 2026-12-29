export type Axis = 'lat' | 'lng';

export interface Point {
  readonly lat: number;
  readonly lng: number;
}

export type ParsedCoordinate =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly error: string };

const AXES = {
  lat: { name: 'Latitude', limit: 90 },
  lng: { name: 'Longitude', limit: 180 },
} as const;

const DECIMAL_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const DECIMAL_COMMA = /^[+-]?\d+,\d+$/;

/** Reads one typed coordinate in decimal degrees. Errors are ready to show to the reader. */
export function parseCoordinate(axis: Axis, text: string): ParsedCoordinate {
  const { name, limit } = AXES[axis];
  const typed = text.trim().replace('−', '-');

  if (typed === '') {
    return { ok: false, error: `Enter a ${name.toLowerCase()}.` };
  }
  if (DECIMAL_COMMA.test(typed)) {
    return { ok: false, error: 'Use a dot for decimals, like 6.5244.' };
  }
  if (!DECIMAL_NUMBER.test(typed)) {
    return { ok: false, error: 'Use a number in degrees, like 6.5244 or -0.1276.' };
  }

  const value = Number(typed);
  if (Math.abs(value) > limit) {
    return { ok: false, error: `${name} must be between -${limit} and ${limit}.` };
  }
  return { ok: true, value };
}

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

export function clampPoint({ lat, lng }: Point): Point {
  return { lat: clamp(lat, AXES.lat.limit), lng: clamp(lng, AXES.lng.limit) };
}
