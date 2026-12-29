/** Writes the colour of a spot on the table to `colour`: red, green, blue, 0 to 255. */
export type Table = (x: number, y: number, colour: Float64Array) => void;

const LATTICE = 256;
/** Repeatable random numbers from 0 to 1. The pattern starts again after this many units, too far to notice. */
const RANDOM = Float32Array.from({ length: LATTICE * LATTICE }, (_, i) => {
  let n = Math.imul(i % LATTICE, 374761393) + Math.imul(i >> 8, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
});

const corner = (x: number, y: number): number => RANDOM[((y & 255) << 8) | (x & 255)]!;

/** Smooth noise from 0 to 1 that changes about once per unit. */
export function noise(x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const fx = x - left;
  const fy = y - top;
  const tx = fx * fx * (3 - 2 * fx);
  const ty = fy * fy * (3 - 2 * fy);
  const upperRow = (top & 255) << 8;
  const lowerRow = ((top + 1) & 255) << 8;
  const column = left & 255;
  const next = (left + 1) & 255;
  const upper = RANDOM[upperRow | column]! * (1 - tx) + RANDOM[upperRow | next]! * tx;
  const lower = RANDOM[lowerRow | column]! * (1 - tx) + RANDOM[lowerRow | next]! * tx;
  return upper * (1 - ty) + lower * ty;
}

const smooth = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Light and dark wood of each plank, from the far side of the table to the near side. */
type Tone = readonly [light: readonly [number, number, number], dark: readonly [number, number, number]];
const OAK: Tone = [[214, 158, 100], [150, 97, 55]];
const WALNUT: Tone = [[176, 118, 72], [112, 69, 40]];
const HONEY: Tone = [[226, 174, 114], [168, 115, 66]];
const PINE: Tone = [[246, 225, 188], [218, 184, 136]];
const PLANKS: readonly Tone[] = [HONEY, OAK, HONEY, WALNUT, HONEY, PINE, OAK, HONEY];
const FIRST_PLANK = -4;
const PLANK = 330;
const SEAM = 3.2;

/** A table of planks that run from left to right. One plank is pale, so a white page nearly disappears against it. */
export const woodenTable: Table = (x, y, colour) => {
  const plank = Math.floor(y / PLANK);
  const across = y - plank * PLANK;
  const [light, dark] = PLANKS[(((plank - FIRST_PLANK) % PLANKS.length) + PLANKS.length) % PLANKS.length]!;
  const shift = plank * 731.7;
  // The grain: rings of a tree cut lengthwise, so long wavy lines, bent around a knot here and there.
  const u = x + shift;
  const cell = Math.floor(u / 1100);
  const knotX = (cell + 0.25 + 0.5 * corner(cell, plank)) * 1100;
  const knotY = PLANK * (0.25 + 0.5 * corner(plank, cell + 9));
  const toKnot = ((u - knotX) / 150) ** 2 + ((across - knotY) / 34) ** 2;
  const knot = toKnot < 9 ? Math.exp(-toKnot) : 0;
  const bend = 74 * noise(u * 0.0016, across * 0.006 + plank * 7) + 26 * knot;
  const rings = 0.5 + 0.5 * Math.sin((across + bend * 1.6) * 0.17 + 3 * noise(u * 0.004, across * 0.03));
  const streaks = noise(u * 0.007, across * 0.33 + plank * 31);
  const pores = noise(u * 0.035, across * 0.95 + plank * 17);
  const patches = noise(u * 0.0035, across * 0.012 + plank * 5);
  let darkness = 0.3 * rings + 0.34 * streaks + 0.4 * patches - 0.1 + 0.55 * smooth(0.45, 1, knot);
  darkness += 0.4 * smooth(0.72, 0.95, pores);
  darkness = Math.min(1.25, Math.max(0, darkness));
  // The gap between planks is dark, and its edges are worn a little rounder.
  const toSeam = Math.min(across, PLANK - across);
  const seam = (0.14 + 0.86 * smooth(SEAM * 0.6, SEAM * 1.5, toSeam)) * (0.86 + 0.14 * smooth(SEAM, SEAM * 5, toSeam));
  for (let i = 0; i < 3; i++) colour[i] = (light[i]! + (dark[i]! - light[i]!) * darkness) * seam;
};
