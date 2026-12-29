import type { Spot } from './letters';

/** A way down: a round door in one picture that holds the whole next picture. */
export interface Door extends Spot {
  readonly radius: number;
}

export interface Zoom {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Where to draw a picture while falling into its door, `t` from 0 to 1. `share` is the size of the
 * next picture inside this one. At 1, the next picture sits exactly where this one sat at 0, so
 * the change from one to the other can't be seen.
 */
export function zoomInto(door: Spot, share: number, t: number): Zoom {
  const scale = share ** -t;
  // The one spot that stays still during the whole fall.
  const still = { x: door.x / (1 - share), y: door.y / (1 - share) };
  return { scale, x: still.x * (1 - scale), y: still.y * (1 - scale) };
}

const TOP_SPEED = 0.62;
const CLIMB_SPEED = 2.4;
const PICK_UP = 1.4;
const SLOW_DOWN = 3.2;
/** Never slower than this, or the last bit would take seconds. */
const ARRIVE_SPEED = 0.06;

export interface Fall {
  readonly depth: number;
  readonly speed: number;
}

/** Falls gently, climbs back quickly, and slows down before the goal. */
export function fallTowards({ depth, speed }: Fall, goal: number, dt: number): Fall {
  const left = goal - depth;
  if (Math.abs(left) < 0.0015) return { depth: goal, speed: 0 };
  const eager = Math.sign(left) * Math.max(ARRIVE_SPEED, Math.abs(left) * SLOW_DOWN);
  const wanted = Math.max(-CLIMB_SPEED, Math.min(TOP_SPEED, eager));
  const pickUp = PICK_UP * (wanted < 0 ? 4 : 1) * dt;
  const isBraking = Math.abs(wanted) < Math.abs(speed) && wanted * speed > 0;
  const next = isBraking ? wanted : speed + Math.max(-pickUp, Math.min(pickUp, wanted - speed));
  const move = next * dt;
  return move * left > 0 && Math.abs(move) >= Math.abs(left) ? { depth: goal, speed: 0 } : { depth: depth + move, speed: next };
}
