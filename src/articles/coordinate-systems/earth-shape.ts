import { clamp, EQUAL_AREA_WIDTH, polarDistance, RADIANS, STRIP_SCALE, stripWidth, WEB_EDGE, webHeight } from './flat-maps';
import type { EarthView, Flattening, Place, Placed, Vec3 } from './types';

/** Dividing by exactly 0 is avoided: a sheet this close to flat looks flat. */
const ALMOST_FLAT = 1e-4;

export const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount;

/** Turns steady progress into a movement with a soft start and end. */
export function smooth(amount: number): number {
  const t = clamp(amount);
  return t * t * (3 - 2 * t);
}

/** Smooth progress of a movement that fills only a part of a step: 0 before `from`, 1 after `to`. */
export function during(progress: number, from: number, to: number): number {
  return smooth((progress - from) / (to - from));
}

/** 0 for anything still curved like a ball or a barrel, 1 for a flat map. */
export function flatness(flattening: Flattening): number {
  if (flattening.kind === 'round') return 0;
  return flattening.kind === 'roll' ? flattening.open : flattening.flat;
}

/** True when the Earth is still an untouched ball, whatever it is about to become. */
export function isRound(flattening: Flattening): boolean {
  if (flattening.kind !== 'roll') return flatness(flattening) === 0;
  return flattening.barrel === 0 && flattening.open === 0 && flattening.up === 0 && flattening.press === 0;
}

/** Everything about a place that only depends on its latitude. A mesh has many places on few latitudes. */
interface Row {
  /** Distance from the Earth's axis, and height above the Equator, on the ball. */
  readonly out: number;
  readonly height: number;
  /** The same two on the barrel or the unrolled map. */
  readonly radius: number;
  readonly mapHeight: number;
  /** Distance from the pole on the polar sheet. */
  readonly distance: number;
}

/** Everything that only depends on the longitude. */
interface Column {
  readonly sin: number;
  readonly cos: number;
  /** Across and towards the viewer on a barrel of radius 1 that is being unrolled. */
  readonly across: number;
  readonly towards: number;
}

/** Unrolling keeps the front where it is and bends the rest back less and less. */
const bendOf = (flat: number) => Math.max(ALMOST_FLAT, 1 - flat);

function rowAt(lat: number, flattening: Flattening): Row {
  const latitude = lat * RADIANS;
  const [out, height] = [Math.cos(latitude), Math.sin(latitude)];
  const row = { out, height, radius: out, mapHeight: height, distance: 0 };
  if (flattening.kind === 'cap') return { ...row, distance: polarDistance(latitude) };
  if (flattening.kind !== 'roll') return row;
  const { barrel, up, press } = flattening;
  const flatHeight = mix(mix(latitude, webHeight(latitude), up), height / EQUAL_AREA_WIDTH, press);
  return { ...row, radius: mix(out, mix(1, EQUAL_AREA_WIDTH, press), barrel), mapHeight: mix(height, flatHeight, barrel) };
}

function columnAt(lng: number, { flattening, middleLng }: EarthView): Column {
  const longitude = (lng - middleLng) * RADIANS;
  const [sin, cos] = [Math.sin(longitude), Math.cos(longitude)];
  if (flattening.kind !== 'roll') return { sin, cos, across: sin, towards: cos };
  const bend = bendOf(flattening.open);
  return { sin, cos, across: Math.sin(longitude * bend) / bend, towards: (Math.cos(longitude * bend) - 1) / bend + 1 };
}

function shapeFrom({ out, height, radius, mapHeight, distance }: Row, { sin, cos, across, towards }: Column, flattening: Flattening): Vec3 {
  if (flattening.kind === 'roll') return { x: radius * across, y: mapHeight, z: radius * towards };
  const [x, z] = [out * sin, out * cos];
  if (flattening.kind === 'round') return { x, y: height, z };
  const { flat } = flattening;
  if (flattening.kind === 'cap') return { x: mix(x, distance * sin, flat), y: mix(height, 1, flat), z: mix(z, distance * cos, flat) };
  const bend = bendOf(flat);
  const along = STRIP_SCALE * Math.atan2(height, z);
  return {
    x: mix(x, stripWidth(x), flat),
    y: mix(height, Math.sin(along * bend) / bend, flat),
    z: mix(z, (Math.cos(along * bend) - 1) / bend + 1, flat),
  };
}

/** One place on the half-flattened Earth, before tilting. */
export function shapeAt({ lat, lng }: Place, view: EarthView): Vec3 {
  return shapeFrom(rowAt(lat, view.flattening), columnAt(lng, view), view.flattening);
}

/** Tips the north pole towards the viewer. */
function tip({ x, y, z }: Vec3, tilt: number): Vec3 {
  const [cos, sin] = [Math.cos(tilt * RADIANS), Math.sin(tilt * RADIANS)];
  return { x, y: y * cos - z * sin, z: y * sin + z * cos };
}

/** Canvas pixels of any point, such as a sheet above the pole. The Earth's middle is 0, 0, 0 and its radius is 1. */
export function vecOnCanvas(point: Vec3, { centre, radius, tilt }: EarthView): { x: number; y: number } {
  const tipped = tip(point, tilt);
  return { x: centre.x + tipped.x * radius, y: centre.y - tipped.y * radius };
}

/** Tells whether the outside of the surface faces the viewer, by looking at two tiny steps along it. */
function facesViewer(place: Place, view: EarthView): boolean {
  const STEP = 0.01;
  // Lines of longitude meet at the poles, and the web map has nothing beyond its edge.
  const edge = view.flattening.kind === 'roll' && view.flattening.up > 0 ? WEB_EDGE - 2 * STEP : 90 - 2 * STEP;
  const lat = clamp(place.lat, -edge, edge);
  const here = tip(shapeAt({ lat, lng: place.lng }, view), view.tilt);
  const east = tip(shapeAt({ lat, lng: place.lng + STEP }, view), view.tilt);
  const north = tip(shapeAt({ lat: lat + STEP, lng: place.lng }, view), view.tilt);
  return (east.x - here.x) * (north.y - here.y) - (east.y - here.y) * (north.x - here.x) >= 0;
}

/** Canvas pixels of a place. On a barrel or a half-open sheet, `isNear` is false where its back faces the viewer. */
export function placeOnCanvas(place: Place, view: EarthView): Placed {
  const { x, y, z } = tip(shapeAt(place, view), view.tilt);
  const isNear = isRound(view.flattening) ? z >= 0 : facesViewer(place, view);
  return { x: view.centre.x + x * view.radius, y: view.centre.y - y * view.radius, isNear };
}

const wrapped = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/**
 * The place under a finger, for dragging. Works on a round Earth and on an unrolled map without tilt.
 * Beside the Earth it gives the nearest place on the edge. Any other shape gives `undefined`.
 */
export function placeAt({ x, y }: { readonly x: number; readonly y: number }, view: EarthView): Place | undefined {
  const { flattening, centre, radius, tilt, middleLng } = view;
  const [right, up] = [(x - centre.x) / radius, (centre.y - y) / radius];
  if (isRound(flattening)) {
    const far = Math.max(1, Math.hypot(right, up));
    const seen = { x: right / far, y: up / far };
    const towards = Math.sqrt(Math.max(0, 1 - seen.x ** 2 - seen.y ** 2));
    const ball = tip({ ...seen, z: towards }, -tilt);
    return { lat: Math.asin(clamp(ball.y, -1, 1)) / RADIANS, lng: wrapped(middleLng + Math.atan2(ball.x, ball.z) / RADIANS) };
  }
  if (flattening.kind !== 'roll' || flattening.open < 1 || tilt !== 0) return undefined;
  const width = mix(1, EQUAL_AREA_WIDTH, flattening.press);
  const lng = wrapped(middleLng + clamp(right / width / RADIANS, -180, 179.999));
  const edge = flattening.up > 0 ? WEB_EDGE : 90;
  let [south, north] = [-edge, edge];
  // Every map is higher further north, so halving the gap finds the latitude for all of them.
  for (let i = 0; i < 30; i++) {
    const middle = (south + north) / 2;
    if (shapeAt({ lat: middle, lng }, view).y < up) south = middle;
    else north = middle;
  }
  return { lat: (south + north) / 2, lng };
}

/** Squares in the mesh that is drawn, across and up. */
export const MESH_COLUMNS = 144;
export const MESH_ROWS = 90;
export const MESH_PLACES = (MESH_COLUMNS + 1) * (MESH_ROWS + 1);
/** For every place: x, y and depth from -1 to 1, light, and x and y in the painted map from 0 to 1. */
export const MESH_FLOATS = 6;

/** Nothing that is drawn comes further than this from the middle. */
const DEEPEST = 8;

/** The part of the Earth that a view shows. */
export function partShown({ lats = [-90, 90], lngs, middleLng }: EarthView) {
  return { south: lats[0], north: lats[1], west: lngs?.[0] ?? middleLng - 180, east: lngs?.[1] ?? middleLng + 180 };
}

/** Writes the visible Earth into `mesh`, which is used again for every frame. */
export function fillMesh(mesh: Float32Array, view: EarthView, width: number, height: number): Float32Array {
  const { south, north, west, east } = partShown(view);
  const { centre, radius, flattening } = view;
  const [cosTilt, sinTilt] = [Math.cos(view.tilt * RADIANS), Math.sin(view.tilt * RADIANS)];
  const flat = flatness(flattening);
  const lngs = Array.from({ length: MESH_COLUMNS + 1 }, (_, i) => mix(west, east, i / MESH_COLUMNS));
  const columns = lngs.map((lng) => columnAt(lng, view));
  let at = 0;
  for (let i = 0; i <= MESH_ROWS; i++) {
    const lat = mix(south, north, i / MESH_ROWS);
    const row = rowAt(lat, flattening);
    for (let j = 0; j <= MESH_COLUMNS; j++) {
      const shape = shapeFrom(row, columns[j]!, flattening);
      // The same as `tip`, written out because this runs thousands of times a frame.
      const x = shape.x;
      const y = shape.y * cosTilt - shape.z * sinTilt;
      const z = shape.y * sinTilt + shape.z * cosTilt;
      // Light comes from the upper left, and evenly once the map is flat.
      const lit = 0.62 + 0.46 * clamp((z * 0.8 + y * 0.35 - x * 0.35) / (Math.sqrt(x * x + y * y + z * z) || 1));
      mesh[at++] = ((centre.x + x * radius) / width) * 2 - 1;
      mesh[at++] = 1 - ((centre.y - y * radius) / height) * 2;
      mesh[at++] = clamp(-z / DEEPEST, -0.99, 0.99);
      mesh[at++] = mix(lit, 1, flat);
      mesh[at++] = (lngs[j]! + 180) / 360;
      mesh[at++] = (90 - lat) / 180;
    }
  }
  return mesh;
}
