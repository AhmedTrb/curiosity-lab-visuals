import type { Spot } from './earth-marks';
import { mix, partShown, placeOnCanvas } from './earth-shape';
import type { EarthView, Ring } from './types';

/** A part of the canvas, in pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type Pose = Omit<EarthView, 'centre' | 'radius'>;

const [ROWS, COLUMNS] = [18, 36];

/** Makes the Earth as large as it can be inside a box, whatever its shape is at the moment. */
export function fitView(box: Box, pose: Pose): EarthView {
  const unit: EarthView = { ...pose, centre: { x: 0, y: 0 }, radius: 1 };
  const { south, north, west, east } = partShown(unit);
  const spots = Array.from({ length: (ROWS + 1) * (COLUMNS + 1) }, (_, i) =>
    placeOnCanvas({ lat: mix(south, north, Math.floor(i / (COLUMNS + 1)) / ROWS), lng: mix(west, east, (i % (COLUMNS + 1)) / COLUMNS) }, unit),
  );
  const { left, right, top, bottom } = around(spots);
  const radius = Math.min(box.width / (right - left), box.height / (bottom - top));
  return {
    ...pose,
    radius,
    centre: { x: box.x + box.width / 2 - ((left + right) / 2) * radius, y: box.y + box.height / 2 - ((top + bottom) / 2) * radius },
  };
}

/** Moves the camera between two views of the same shape. */
export function mixViews(from: EarthView, to: EarthView, amount: number): EarthView {
  return {
    ...from,
    radius: mix(from.radius, to.radius, amount),
    centre: { x: mix(from.centre.x, to.centre.x, amount), y: mix(from.centre.y, to.centre.y, amount) },
  };
}

export interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** The middle between left and right. */
  readonly middle: number;
}

function around(spots: readonly Spot[]): Bounds {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, y } of spots) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom, middle: (left + right) / 2 };
}

/** The room that a country takes on the canvas, for putting words next to it. */
export function boundsOf(rings: readonly Ring[], view: EarthView): Bounds {
  return around(rings.flatMap((ring) => ring.map((place) => placeOnCanvas(place, view))));
}

/** Letters that stay readable on a phone, upright or on its side. */
export const letterSize = (width: number, height: number): number => Math.max(13, Math.min(18, width / 36, height / 25));
