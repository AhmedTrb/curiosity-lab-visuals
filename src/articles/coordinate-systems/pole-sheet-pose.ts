import type { Spot } from './earth-marks';
import { during, mix } from './earth-shape';
import { polarDistance, RADIANS } from './flat-maps';

/** Everything that moves in the polar scene. */
export interface Pose {
  readonly tilt: number;
  /** The Earth's radius, and how far its middle lies below the middle of the drawing, as shares of the drawing's shorter side. */
  readonly radius: number;
  readonly sink: number;
  /** 0: the top is still a part of the ball. 1: it lies on the sheet. */
  readonly flat: number;
  /** The latitude where the flat map ends. */
  readonly south: number;
  readonly ballAlpha: number;
  /** The Earth's middle is 0 and the pole is 1. */
  readonly sheetHeight: number;
  /** Degrees that the sheet is turned on the pole. Standing on its corner, like a tile in a floor, it reads as lying flat. */
  readonly sheetTurn: number;
  readonly sheetAlpha: number;
  /** 1: the Earth is seen through the sheet. 0: the top of the Earth is drawn in front of it, so that its shape can be seen. */
  readonly sheetOver: number;
  /** Lines on the top of the Earth that show how curved it still is. */
  readonly ribsAlpha: number;
  readonly stripsAlpha: number;
  readonly iceAlpha: number;
  readonly iceGrowth: number;
}

/** Where the cap that gets flattened ends. */
export const CAP_EDGE = 50;
/** How much further than the map the sheet reaches. */
const SHEET_MARGIN = 1.1;
/** Half of the finished sheet, as shares of the drawing's shorter side: around the pole, and when it reaches the Equator. */
const [NEAR_SHARE, FAR_SHARE] = [0.39, 0.45];
/** From here, the top of the globe is seen from the side, and still a little from above. */
const LOW_TILT = 15;
/** The steps that need more than a list of changes. */
export const [FLATTEN, ICE, SWELL] = [2, 3, 4];
/** Past the southern end of DR Congo. */
const FAR_EDGE = -15;

/** Half the side of the sheet that a map down to this latitude lies on. */
export function sheetHalf(south: number): number {
  return polarDistance(south * RADIANS) * SHEET_MARGIN;
}

const BEGIN: Pose = {
  tilt: 24, radius: 0.43, sink: 0, flat: 0, south: CAP_EDGE, ballAlpha: 1, sheetHeight: 1.95, sheetTurn: 60, sheetAlpha: 0, sheetOver: 1, ribsAlpha: 0, stripsAlpha: 1, iceAlpha: 0, iceGrowth: 0,
};

type Change = { readonly [Key in keyof Pose]?: readonly [to: number, from: number, until: number] };

/** What changes in each step, and during which part of it. */
const CHANGES: readonly Change[] = [
  { tilt: [90, 0.05, 0.7], radius: [1.4, 0.3, 0.9] },
  {
    tilt: [40, 0, 0.45], radius: [0.33, 0, 0.45], sink: [0.13, 0, 0.45], stripsAlpha: [0, 0, 0.3],
    sheetAlpha: [1, 0.4, 0.55], sheetHeight: [1, 0.42, 0.95], sheetTurn: [45, 0.42, 0.95],
  },
  // First down beside the sheet, where the top is seen to be curved. Then it is pressed flat, and only then back up.
  {
    ballAlpha: [0, 0.66, 0.8], flat: [1, 0.26, 0.6], sheetOver: [0, 0.02, 0.2], ribsAlpha: [1, 0.1, 0.24],
    tilt: [LOW_TILT, 0, 0.22], radius: [0.43, 0, 0.22], sink: [0.12, 0, 0.22],
  },
  { iceAlpha: [1, 0, 0.15], iceGrowth: [1, 0.1, 0.9], ribsAlpha: [0, 0, 0.1] },
  { iceAlpha: [0, 0, 0.2], south: [FAR_EDGE, 0.05, 0.85] },
];

function changed(pose: Pose, change: Change, progress: number): Pose {
  const moved = Object.entries(change).map(([key, [to, from, until]]) => [key, mix(pose[key as keyof Pose], to, during(progress, from, until))]);
  return { ...pose, ...Object.fromEntries(moved) };
}

/** The camera's way back up, after the top has been pressed flat. */
const RISE: Change = { tilt: [90, 0.64, 0.92], radius: [NEAR_SHARE / sheetHalf(CAP_EDGE), 0.8, 0.95], sink: [-0.045, 0.74, 0.95], sheetTurn: [0, 0.6, 0.82] };

/**
 * The sheet grows, and the camera backs off just fast enough to keep it in the picture.
 * Its edge only ever moves outwards on the screen, so that it never seems to shrink.
 */
function growing(pose: Pose, progress: number): Pose {
  return { ...pose, radius: mix(NEAR_SHARE, FAR_SHARE, during(progress, 0.05, 0.85)) / sheetHalf(pose.south) };
}

function poseFrom(start: Pose, step: number, progress: number): Pose {
  const pose = changed(start, CHANGES[step]!, progress);
  if (step === FLATTEN) return changed(pose, RISE, progress);
  return step === SWELL ? growing(pose, progress) : pose;
}

const ENDS = CHANGES.reduce<readonly Pose[]>((poses, _, step) => [...poses, poseFrom(poses.at(-1)!, step, 1)], [BEGIN]);

export function poseAt(step: number, progress: number): Pose {
  return poseFrom(ENDS[step]!, step, progress);
}

/** Closer to the middle than this, a small move of the finger would spin the map round. */
const LEAST_REACH = 60;

/** Degrees clockwise that a finger turned something around `centre`. */
export function turnBetween(from: Spot, to: Spot, centre: Spot): number {
  const [x, y] = [from.x - centre.x, from.y - centre.y];
  const reach = Math.max(LEAST_REACH, Math.hypot(x, y));
  return (x * (to.y - from.y) - y * (to.x - from.x)) / reach ** 2 / RADIANS;
}

/** The same longitude, from -180 up to 180. */
export function wrapLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Such as "45° W". */
export function nameLongitude(lng: number): string {
  const degrees = Math.round(Math.abs(lng));
  if (degrees === 0 || degrees === 180) return `${degrees}°`;
  return `${degrees}° ${lng < 0 ? 'W' : 'E'}`;
}

/** A fingertip covers about this much around the spot that it means. */
const FINGER_PX = 28;

/** True when a finger comes down on something small, such as the knob of the map. */
export function isTouching(finger: Spot, thing: Spot): boolean {
  return Math.hypot(finger.x - thing.x, finger.y - thing.y) <= FINGER_PX;
}
