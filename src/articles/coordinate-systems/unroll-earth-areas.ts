import type { Spot } from './earth-marks';
import { flatten, RADIANS } from './flat-maps';
import type { Place, Ring } from './types';

/** All lengths are for an Earth of radius 1, with y to the north. */

const EARTH_KM = 6371;
/** Small enough for a good count, and large enough to be seen as squares. */
export const KM2_PER_SQUARE = 20_000;
export const SQUARE_SIDE = Math.sqrt(KM2_PER_SQUARE) / EARTH_KM;
/** Height of the North Pole on the equal-area map. The squares start there. */
export const EQUAL_AREA_TOP = flatten({ lat: 90, lng: 0 }, 'equalArea').y;

/** An outline laid flat around its own middle: exactly its true size, and hardly out of shape. */
export function flatShape(rings: readonly Ring[], middle: Place): readonly (readonly Spot[])[] {
  const [sinMiddle, cosMiddle] = [Math.sin(middle.lat * RADIANS), Math.cos(middle.lat * RADIANS)];
  return rings.map((ring) =>
    ring.map(({ lat, lng }) => {
      const [sin, cos] = [Math.sin(lat * RADIANS), Math.cos(lat * RADIANS)];
      const turned = (lng - middle.lng) * RADIANS;
      const scale = Math.sqrt(2 / (1 + sinMiddle * sin + cosMiddle * cos * Math.cos(turned)));
      return { x: scale * cos * Math.sin(turned), y: scale * (cosMiddle * sin - sinMiddle * cos * Math.cos(turned)) };
    }),
  );
}

function isInside({ x, y }: Spot, shapes: readonly (readonly Spot[])[]): boolean {
  let inside = false;
  for (const shape of shapes) {
    shape.forEach((a, i) => {
      const b = shape[(i + 1) % shape.length]!;
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
    });
  }
  return inside;
}

/** The upper left corners of the squares on the equal-area map whose middle is in the country, row by row from the top. */
export function squaresIn(rings: readonly Ring[]): readonly Spot[] {
  const shapes = rings.map((ring) => ring.map((place) => flatten(place, 'equalArea')));
  const spots = shapes.flat();
  const cellsOf = (values: readonly number[]) => [Math.floor(Math.min(...values) / SQUARE_SIDE), Math.ceil(Math.max(...values) / SQUARE_SIDE)] as const;
  const [west, east] = cellsOf(spots.map(({ x }) => x));
  const [first, last] = cellsOf(spots.map(({ y }) => EQUAL_AREA_TOP - y));
  const rows = Array.from({ length: last - first }, (_, i) => first + i);
  const columns = Array.from({ length: east - west }, (_, i) => west + i);
  return rows
    .flatMap((row) => columns.map((column) => ({ x: column * SQUARE_SIDE, y: EQUAL_AREA_TOP - row * SQUARE_SIDE })))
    .filter(({ x, y }) => isInside({ x: x + SQUARE_SIDE / 2, y: y - SQUARE_SIDE / 2 }, shapes));
}
