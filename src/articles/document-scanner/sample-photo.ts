import { homographyBetween, invert, type Homography } from './homography';
import { printReceipt } from './sample-photo-receipt';
import { noise, woodenTable, type Table } from './sample-photo-table';
import type { Pixels, Quad, Spot } from './types';

/** A made-up camera above a table. The page lies on the table with its middle at (0, 0). */
export interface Camera {
  readonly width: number;
  readonly height: number;
  /** In pixels. */
  readonly focal: number;
  /** How the page is turned on the table, in radians. */
  readonly turn: number;
  /** How the camera leans, away from looking straight down, in radians. */
  readonly pitch: number;
  readonly yaw: number;
  /** From the camera to the middle of the page. */
  readonly distance: number;
  /** Where the middle of the page ends up, in pixels from the middle of the photo. */
  readonly shiftX: number;
  readonly shiftY: number;
}

export interface Scene {
  readonly camera: Camera;
  readonly page?: Pixels;
  readonly table: Table;
  /** How much light falls on a spot of the photo, given from 0 to 1 across and down. */
  readonly light: (across: number, down: number) => number;
  /** How much warmer bright light is than shade. 0 is white light everywhere. */
  readonly warmth?: number;
  /** How far the camera's noise strays, in levels. */
  readonly noise: number;
}

export interface Example {
  readonly photo: Pixels;
  /** The page's true corners, in pixels of the photo. */
  readonly corners: Quad;
  /** What was printed. */
  readonly page: Pixels;
}

const smooth = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where the camera sees a spot of the table. */
function throughLens(camera: Camera, turn: number, { x, y }: Spot): Spot {
  const [flatX, flatY] = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  // Yaw turns the table around the vertical line in the photo, then pitch around the horizontal one.
  const sideX = flatX * Math.cos(camera.yaw);
  const sideZ = -flatX * Math.sin(camera.yaw);
  const upY = flatY * Math.cos(camera.pitch) + sideZ * Math.sin(camera.pitch);
  const upZ = -flatY * Math.sin(camera.pitch) + sideZ * Math.cos(camera.pitch);
  const depth = upZ + camera.distance;
  // The page is off to the side in space, and the middle of the lens stays in the middle of the photo.
  const spaceX = sideX + (camera.shiftX * camera.distance) / camera.focal;
  const spaceY = upY + (camera.shiftY * camera.distance) / camera.focal;
  return {
    x: camera.width / 2 + (camera.focal * spaceX) / depth,
    y: camera.height / 2 + (camera.focal * spaceY) / depth,
  };
}

function around(width: number, height: number): Quad {
  const [x, y] = [width / 2, height / 2];
  return [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }];
}

export function cornersInPhoto(camera: Camera, width: number, height: number): Quad {
  const [p, q, r, s] = around(width, height);
  const see = (spot: Spot): Spot => throughLens(camera, camera.turn, spot);
  return [see(p), see(q), see(r), see(s)];
}

/** From the photo back to the table (turn 0) or to the page (turned with it). */
function backToTable(camera: Camera, turn: number): Homography {
  const square = around(1000, 1000);
  const [p, q, r, s] = square;
  const see = (spot: Spot): Spot => throughLens(camera, turn, spot);
  return invert(homographyBetween(square, [see(p), see(q), see(r), see(s)]));
}

/** Repeatable noise around 0, mostly between -1 and 1. */
function grain(n: number): number {
  let a = Math.imul(n ^ 0x5bd1e995, 1540483477);
  a = Math.imul(a ^ (a >>> 15), 2246822519);
  a ^= a >>> 13;
  return ((a & 0xff) + ((a >>> 8) & 0xff) + ((a >>> 16) & 0xff) - 382.5) / 220;
}

const SHADOW_SHIFT = { x: 9, y: 15 } as const;
/** Further than this from the page, its shadow is too faint to see. */
const SHADOW_REACH = 130;

/** The page's own shadow on the table: tight where it touches, and wide on the side away from the light. */
function contactShadow(x: number, y: number, halfWide: number, halfTall: number): number {
  const [besideX, besideY] = [Math.max(0, Math.abs(x) - halfWide), Math.max(0, Math.abs(y) - halfTall)];
  if (besideX > SHADOW_REACH || besideY > SHADOW_REACH) return 1;
  const castX = Math.max(0, Math.abs(x - SHADOW_SHIFT.x) - halfWide);
  const castY = Math.max(0, Math.abs(y - SHADOW_SHIFT.y) - halfTall);
  const touching = Math.exp(-Math.sqrt(besideX * besideX + besideY * besideY) / 5);
  const cast = Math.exp(-Math.sqrt(castX * castX + castY * castY) / 20);
  return (1 - 0.12 * touching) * (1 - 0.34 * cast);
}

/** Light changes slowly, so it is worked out once per this many pixels and blended between. */
const LIGHT_STEP = 8;

/** Works like a camera backwards: for each pixel, find what it looks at, and how much light falls there. */
export function takePhoto({ camera, page, table, light, warmth = 0, noise: stray }: Scene): Pixels {
  const { width, height } = camera;
  const data = new Uint8ClampedArray(width * height * 4);
  const [a, b, c, d, e, f, g, h, k] = backToTable(camera, camera.turn);
  const [cos, sin] = [Math.cos(camera.turn), Math.sin(camera.turn)];
  const halfWide = (page?.width ?? 0) / 2;
  const halfTall = (page?.height ?? 0) / 2;
  // Pixels per unit of the page, to blend the border over one pixel.
  const pixelsPerUnit = camera.focal / camera.distance;
  const lit = new Float32Array(Math.ceil(width / LIGHT_STEP) + 2);
  const litBelow = new Float32Array(lit.length);
  const colour = new Float64Array(3);
  const paper = new Float64Array(3);
  for (let y = 0; y < height; y++) {
    const lightRow = Math.floor(y / LIGHT_STEP) * LIGHT_STEP;
    if (y === lightRow) {
      for (let i = 0; i < lit.length; i++) {
        lit[i] = light((i * LIGHT_STEP) / width, y / height);
        litBelow[i] = light((i * LIGHT_STEP) / width, (y + LIGHT_STEP) / height);
      }
    }
    const down = (y - lightRow) / LIGHT_STEP;
    for (let x = 0; x < width; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const depth = g * px + h * py + k;
      const onX = (a * px + b * py + c) / depth;
      const onY = (d * px + e * py + f) / depth;
      const toBorder = Math.min(halfWide - Math.abs(onX), halfTall - Math.abs(onY));
      const inside = page ? Math.min(1, Math.max(0, toBorder * pixelsPerUnit + 0.5)) : 0;
      if (inside < 1) {
        table(onX * cos - onY * sin, onX * sin + onY * cos, colour);
        const shade = page ? contactShadow(onX, onY, halfWide, halfTall) : 1;
        for (let i = 0; i < 3; i++) colour[i]! *= shade;
      }
      if (page && inside > 0) {
        pageColour(page, onX + halfWide, onY + halfTall, paper);
        for (let i = 0; i < 3; i++) colour[i] = paper[i]! * inside + (inside < 1 ? colour[i]! * (1 - inside) : 0);
      }
      const cell = Math.floor(x / LIGHT_STEP);
      const across = x / LIGHT_STEP - cell;
      const glow =
        (lit[cell]! * (1 - across) + lit[cell + 1]! * across) * (1 - down) +
        (litBelow[cell]! * (1 - across) + litBelow[cell + 1]! * across) * down;
      const at = (y * width + x) * 4;
      for (let i = 0; i < 3; i++) {
        const tint = 1 + warmth * (glow - 0.8) * (1 - i);
        data[at + i] = colour[i]! * glow * tint + stray * grain(at + i);
      }
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
}

/** The page's colour at a spot, blended from the four nearest dots. */
function pageColour({ width, height, data }: Pixels, x: number, y: number, colour: Float64Array): void {
  const px = Math.min(Math.max(x - 0.5, 0), width - 1.001);
  const py = Math.min(Math.max(y - 0.5, 0), height - 1.001);
  const [left, top] = [Math.floor(px), Math.floor(py)];
  const [tx, ty] = [px - left, py - top];
  const at = (top * width + left) * 4;
  const below = at + width * 4;
  for (let i = 0; i < 3; i++) {
    const upper = data[at + i]! * (1 - tx) + data[at + 4 + i]! * tx;
    const lower = data[below + i]! * (1 - tx) + data[below + 4 + i]! * tx;
    colour[i] = upper * (1 - ty) + lower * ty;
  }
}

/** Daylight from the top left, and the soft shadow of whoever holds the phone over the lower right. */
export function eveningLight(across: number, down: number): number {
  const daylight = 1.04 - 0.2 * Math.hypot(across * 0.8, down * 0.75);
  const edge = 0.42 + 0.5 * across + 0.05 * Math.sin(across * 5) + 0.04 * (noise(across * 4, down * 4) - 0.5);
  const shadow = smooth(-0.075, 0.075, down - (1.24 - edge));
  return daylight * (1 - 0.43 * shadow);
}

export const EXAMPLE_CAMERA: Camera = {
  width: 1200,
  height: 1600,
  focal: 1300,
  turn: -0.2,
  pitch: 0.42,
  yaw: -0.16,
  distance: 1510,
  shiftX: -20,
  shiftY: -50,
};

/** A receipt lying crooked on a wooden table. */
export function takeExamplePhoto(): Example {
  const page = printReceipt();
  const camera = EXAMPLE_CAMERA;
  return {
    photo: takePhoto({ camera, page, table: woodenTable, light: eveningLight, warmth: 0.14, noise: 3 }),
    corners: cornersInPhoto(camera, page.width, page.height),
    page,
  };
}
