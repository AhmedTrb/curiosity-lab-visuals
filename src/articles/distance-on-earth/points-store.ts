import type { Point } from './coordinates';

export interface Pair {
  readonly a: Point;
  readonly b: Point;
}

/** Lagos and Abuja. */
export const INITIAL_PAIR: Pair = {
  a: { lat: 6.5244, lng: 3.3792 },
  b: { lat: 9.0765, lng: 7.3986 },
};

type Listener = (pair: Pair) => void;

let current = INITIAL_PAIR;
const listeners = new Set<Listener>();

export function getPair(): Pair {
  return current;
}

export function setPair(next: Pair): void {
  current = next;
  listeners.forEach((listener) => listener(current));
}

/** Calls the listener now and after every change. Returns a function that stops it. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}
