import { clamp, combine, placed } from './moves';
import type { Move } from './types';

/**
 * Where the reader has put the blank, measured from its best fit: pixels to the right and down, and degrees clockwise.
 * It turns around the point 0, 0, the middle of the tab's side.
 */
export interface Hand { readonly x: number; readonly y: number; readonly turn: number }

export const MOST = { x: 80, y: 60, turn: 25 } as const;
/** Mostly sideways, so that the way home is sideways too. Up and down would scroll the page on a phone. */
export const START: Hand = { x: -52, y: -3, turn: 14 };
export const HOME: Hand = { x: 0, y: 0, turn: 0 };
const SPEED = 7;
/** Pixels and degrees that nobody can see. */
const TINY = 0.02;

const within = (value: number, most: number) => clamp(value, -most, most);

export const toMove = ({ x, y, turn }: Hand, fit: Move): Move => combine(placed([0, 0], [x, y], (turn * Math.PI) / 180, 1), fit);

export const dragged = (hand: Hand, x: number, y: number): Hand => ({ ...hand, x: within(hand.x + x, MOST.x), y: within(hand.y + y, MOST.y) });
export const turnedTo = (hand: Hand, turn: number): Hand => ({ ...hand, turn: within(turn, MOST.turn) });
/** For the slider. It moves along a line through the best fit, so that two sliders are enough. */
export const slidTo = (hand: Hand, x: number): Hand => ({ ...hand, x: within(x, MOST.x), y: within((x * START.y) / START.x, MOST.y) });

export function isHome(hand: Hand, goal: Hand): boolean {
  return Math.abs(hand.x - goal.x) < TINY && Math.abs(hand.y - goal.y) < TINY && Math.abs(hand.turn - goal.turn) < TINY;
}

/** A little closer to the goal, `dt` seconds later. */
export function easedTo(hand: Hand, goal: Hand, dt: number): Hand {
  if (isHome(hand, goal)) return goal;
  const t = 1 - Math.exp(-SPEED * dt);
  return { x: hand.x + (goal.x - hand.x) * t, y: hand.y + (goal.y - hand.y) * t, turn: hand.turn + (goal.turn - hand.turn) * t };
}
