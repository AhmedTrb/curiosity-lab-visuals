import { mix, placeOnCanvas } from './earth-shape';
import { WEB_EDGE } from './flat-maps';
import type { EarthView } from './types';
import { momentAt, type Moment } from './unroll-earth-moments';
import { fitView, mixViews } from './unroll-earth-views';

/** Room under the drawing for the name of the map. */
export const CAPTION_ROOM = 36;
const EDGE = 4;
/** Room above the equal-area map for words about Greenland, which touches its upper edge. */
const PRESSED_TOP = 30;
/** What the last step shows close up: from Greenland to Algeria. */
const CLOSE_UP = { west: -75, east: 16, south: 5, north: 90 };

/** Where the Earth is on the canvas, and how large. */
export function viewAt(width: number, height: number, moment: Moment): EarthView {
  const view = fittedView(width, height, moment);
  if (moment.close > 0) return mixViews(view, closeView(view, width, height), moment.close);
  if (moment.open > 0) return view;
  // While the circles are pulled, the Earth is as large as the finished barrel has room for.
  // Otherwise the camera would step back, and the Equator would seem to shrink.
  return { ...view, radius: fittedView(width, height, momentAt(0, 1)).radius, centre: { x: width / 2, y: (EDGE + height - CAPTION_ROOM) / 2 } };
}

function fittedView(width: number, height: number, { barrel, open, up, press, tilt, middleLng }: Moment): EarthView {
  const top = mix(EDGE, PRESSED_TOP, press);
  const edge = mix(90, WEB_EDGE, up);
  return fitView(
    { x: EDGE, y: top, width: width - 2 * EDGE, height: height - CAPTION_ROOM - top },
    { flattening: { kind: 'roll', barrel, open, up, press }, middleLng, tilt, ...(up > 0 && { lats: [-edge, edge] as const }) },
  );
}

function closeView(view: EarthView, width: number, height: number): EarthView {
  const unit = { ...view, centre: { x: 0, y: 0 }, radius: 1 };
  const [a, b] = [placeOnCanvas({ lat: CLOSE_UP.north, lng: CLOSE_UP.west }, unit), placeOnCanvas({ lat: CLOSE_UP.south, lng: CLOSE_UP.east }, unit)];
  const room = height - CAPTION_ROOM;
  const radius = Math.min(width / (b.x - a.x), room / (b.y - a.y));
  return { ...view, radius, centre: { x: width / 2 - ((a.x + b.x) / 2) * radius, y: room / 2 - ((a.y + b.y) / 2) * radius } };
}
