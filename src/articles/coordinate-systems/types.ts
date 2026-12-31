/** An outline. The first and last places are the same. Longitudes may pass 180, so that neighbours are never a whole turn apart. */
export type Ring = readonly Place[];

/** Degrees. North and east are positive. */
export interface Place { readonly lat: number; readonly lng: number }

/** x to the right, y to the north pole, z towards the viewer. The Earth's radius is 1. */
export interface Vec3 { readonly x: number; readonly y: number; readonly z: number }

/** How far the Earth is on its way to being flat. Every number is 0 to 1. */
export type Flattening =
  | { readonly kind: 'round' }
  /** `barrel`: circles pulled to the Equator's length. `open`: unrolled. `up`: Web Mercator. `press`: equal area. `up` and `press` are never both above 0. */
  | { readonly kind: 'roll'; readonly barrel: number; readonly open: number; readonly up: number; readonly press: number }
  | { readonly kind: 'strip'; readonly flat: number }
  | { readonly kind: 'cap'; readonly flat: number };

export interface EarthView {
  readonly flattening: Flattening;
  /** The longitude that faces the viewer, or the middle of the strip. */
  readonly middleLng: number;
  /** Degrees the north pole is tipped towards the viewer. 90 looks straight down on it. */
  readonly tilt: number;
  /** Canvas pixels. */
  readonly centre: { readonly x: number; readonly y: number };
  readonly radius: number;
  /** The part of the Earth to draw. Everything when left out. */
  readonly lats?: readonly [number, number];
  readonly lngs?: readonly [number, number];
}

/** A place on the canvas. `isNear` is false on the far side of a round Earth. */
export interface Placed { readonly x: number; readonly y: number; readonly isNear: boolean }

export interface Step {
  readonly sentence: string;
  /** Seconds the movement takes. The sentence then stays for at least 2 more. */
  readonly seconds: number;
}

export type SystemName = 'degrees' | 'web' | 'strip' | 'equalArea' | 'polar';
export interface System {
  readonly name: SystemName;
  readonly title: string;
  readonly epsg: string;
  /** A name from global.css. */
  readonly colour: string;
}

export type CountryName = 'Greenland' | 'Algeria' | 'Sweden' | 'Dem. Rep. Congo' | 'Madagascar' | 'Brazil';
export interface CountryFacts {
  /** The words on the button, such as "DR Congo". */
  readonly title: string;
  readonly millionKm2: number;
  /** Drawn area divided by true area. */
  readonly timesTooBig: Readonly<Record<Exclude<SystemName, 'strip'>, number>>;
  readonly strips: number;
  /** The strip to light up. */
  readonly strip: number;
}
