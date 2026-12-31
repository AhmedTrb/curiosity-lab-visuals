import { countryShape, landShapes } from './country-shapes';
import { COAST_EDGES, DISKO_COAST } from './disko-bay';
import { line, meridian, type Spot } from './earth-marks';
import { HOME_STRIP } from './facts';
import { flatten, middleOfStrip } from './flat-maps';
import { MIDDLE_LINE, placeFromMetres } from './one-strip-grid';
import type { EarthView, Place } from './types';

/** The close-up of Disko Bay, on the flat strip 22. */

type Context = CanvasRenderingContext2D;
export type Colour = (name: string) => string;
/** How a flat strip lies on the canvas. */
export type Camera = Pick<EarthView, 'centre' | 'radius'>;

export const HOME_MIDDLE = middleOfStrip(HOME_STRIP);
/** The edge between the home strip and the next one. */
export const SEAM = HOME_MIDDLE + 3;

export const flatHome = (place: Place): Spot => flatten(place, 'strip', HOME_MIDDLE);

export function onCanvas({ x, y }: Spot, { centre, radius }: Camera): Spot {
  return { x: centre.x + x * radius, y: centre.y - y * radius };
}

const { west: WEST, east: EAST, south: SOUTH, north: NORTH } = COAST_EDGES;
const isOnEdge = (a: Place, b: Place) =>
  (a.lat === b.lat && (a.lat === SOUTH || a.lat === NORTH)) || (a.lng === b.lng && (a.lng === WEST || a.lng === EAST));

/** The straight cuts get extra places, so that they bend like the lines of latitude and longitude that they follow. */
const CUT_PARTS = 40;
const between = (a: Place, b: Place): readonly Place[] =>
  Array.from({ length: CUT_PARTS }, (_, i) => ({ lat: a.lat + ((b.lat - a.lat) * i) / CUT_PARTS, lng: a.lng + ((b.lng - a.lng) * i) / CUT_PARTS }));

const LAND = DISKO_COAST.map((ring) => ring.slice(1).flatMap((to, k) => (isOnEdge(ring[k]!, to) ? between(ring[k]!, to) : [ring[k]!])).map(flatHome));
/** The coast without the straight cuts around the piece. */
const SHORES = DISKO_COAST.flatMap((ring) => ring.slice(1).flatMap((to, k) => (isOnEdge(ring[k]!, to) ? [] : [[flatHome(ring[k]!), flatHome(to)] as const])));

const SMALL_STEP = 0.25;
const side = (lng: number): readonly Spot[] =>
  Array.from({ length: Math.round((NORTH - SOUTH) / SMALL_STEP) + 1 }, (_, i) => flatHome({ lat: SOUTH + i * SMALL_STEP, lng }));
const regionOf = (west: number, east: number): readonly Spot[] => {
  const top = Array.from({ length: 20 }, (_, i) => flatHome({ lat: NORTH, lng: west + ((east - west) * i) / 19 }));
  const bottom = Array.from({ length: 20 }, (_, i) => flatHome({ lat: SOUTH, lng: east + ((west - east) * i) / 19 }));
  return [...side(west), ...top, ...[...side(east)].reverse(), ...bottom];
};
const HOME_REGION = regionOf(SEAM - 6, SEAM);
const NEXT_REGION = regionOf(SEAM, EAST);
const WHOLE_REGION = regionOf(WEST, EAST);

function trace(ctx: Context, camera: Camera, shape: readonly Spot[]) {
  shape.forEach((spot, i) => {
    const { x, y } = onCanvas(spot, camera);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

function inside(ctx: Context, camera: Camera, region: readonly Spot[], alpha: number, draw: () => void) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  trace(ctx, camera, region);
  ctx.closePath();
  ctx.clip();
  draw();
  ctx.restore();
}

/** Fills the current clip with sea, land and coast. `amber` is how much Greenland still has its colour from the globe. */
function drawGround(ctx: Context, camera: Camera, colour: Colour, amber: number) {
  const alpha = ctx.globalAlpha;
  const fill = (name: string, share: number) => {
    ctx.globalAlpha = alpha * share;
    ctx.fillStyle = colour(name);
    ctx.fill();
  };
  ctx.beginPath();
  trace(ctx, camera, WHOLE_REGION);
  fill('sea', 1);
  ctx.beginPath();
  for (const shape of LAND) trace(ctx, camera, shape);
  fill('land', 1);
  fill('ink', 0.08);
  if (amber > 0) fill('touch', amber);
  ctx.beginPath();
  for (const piece of SHORES) trace(ctx, camera, piece);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = colour('sea-deep');
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export interface MapLook {
  readonly colour: Colour;
  /** Each is 0 to 1. */
  readonly amber?: number;
  readonly around?: number;
  readonly next?: number;
}

const FAINT = 0.4;

/** The home strip at full strength. What lies around it is faint, until the next strip lights up. */
export function drawMap(ctx: Context, camera: Camera, { colour, amber = 0, around = 1, next = 0 }: MapLook) {
  const ground = () => drawGround(ctx, camera, colour, amber);
  inside(ctx, camera, WHOLE_REGION, around * FAINT, ground);
  inside(ctx, camera, NEXT_REGION, next, ground);
  inside(ctx, camera, HOME_REGION, 1, ground);
}

const EDGES = [SEAM - 6, SEAM].map((lng) => [
  ...meridian(lng, -80, SOUTH).map(flatHome),
  ...side(lng),
  ...meridian(lng, NORTH, 84).map(flatHome),
]);

/** The two long sides of the home strip. */
export function drawSides(ctx: Context, camera: Camera, colour: string, width: number) {
  for (const edge of EDGES) line(ctx, edge.map((spot) => onCanvas(spot, camera)), { colour, width });
}

const WHOLE_STRIP = [...EDGES[0]!, ...[...EDGES[1]!].reverse()];

/** Only what is near the strip in the north. Continents reach places that a flat strip can't show. */
const isNearby = (ring: readonly Place[]) => ring.every(({ lat, lng }) => lat > 20 && Math.abs(lng - HOME_MIDDLE) < 45);
let coarse: { readonly land: readonly (readonly Spot[])[]; readonly greenland: readonly (readonly Spot[])[] } | undefined;

/**
 * The home strip north of the Equator with the globe's own coast, drawn as shapes. It looks the same as the painted globe,
 * but stays sharp when it is enlarged. `loadShapes()` must have finished.
 */
export function drawCoarseMap(ctx: Context, camera: Camera, colour: Colour) {
  coarse ??= { land: landShapes().filter(isNearby).map((ring) => ring.map(flatHome)), greenland: countryShape('Greenland').map((ring) => ring.map(flatHome)) };
  const { land, greenland } = coarse;
  inside(ctx, camera, WHOLE_STRIP, 1, () => {
    const { width, height } = ctx.canvas;
    ctx.fillStyle = colour('sea');
    ctx.fillRect(0, 0, width, height);
    ctx.beginPath();
    for (const shape of land) trace(ctx, camera, shape);
    ctx.fillStyle = colour('land');
    ctx.fill();
    ctx.beginPath();
    for (const shape of greenland) trace(ctx, camera, shape);
    ctx.fillStyle = colour('touch');
    ctx.fill();
    ctx.strokeStyle = colour('ink');
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
}

const GRID_STEP = 50_000;
const EASTS = Array.from({ length: 9 }, (_, i) => MIDDLE_LINE + (i - 4) * GRID_STEP);
const NORTHS = Array.from({ length: 13 }, (_, i) => 7_350_000 + i * GRID_STEP);

/** Lines of equal metres, read in one strip and drawn on the flat home strip. In the next strip that tilts and bends them. */
const gridOf = (strip: number) => {
  const spot = (east: number, north: number) => flatHome(placeFromMetres({ east, north }, strip));
  return {
    middle: NORTHS.map((north) => spot(MIDDLE_LINE, north)),
    lines: [
      ...EASTS.filter((east) => east !== MIDDLE_LINE).map((east) => NORTHS.map((north) => spot(east, north))),
      ...NORTHS.map((north) => EASTS.map((east) => spot(east, north))),
    ],
  };
};
const HOME_GRID = gridOf(HOME_STRIP);
const NEXT_GRID = gridOf(HOME_STRIP + 1);

/** The metre grid of the home strip, or of the next one: a line every 50 km, and a thick one in the middle. */
export function drawGrid(ctx: Context, camera: Camera, which: 'home' | 'next', colour: string, alpha: number) {
  const { middle, lines } = which === 'home' ? HOME_GRID : NEXT_GRID;
  inside(ctx, camera, which === 'home' ? HOME_REGION : NEXT_REGION, alpha, () => {
    line(ctx, middle.map((spot) => onCanvas(spot, camera)), { colour, width: 3 });
    ctx.globalAlpha *= 0.45;
    for (const spots of lines) line(ctx, spots.map((spot) => onCanvas(spot, camera)), { colour, width: 1.25 });
  });
}
