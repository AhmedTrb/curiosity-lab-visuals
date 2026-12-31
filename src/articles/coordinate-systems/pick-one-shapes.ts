import { countryShape } from './country-shapes';
import type { Spot } from './earth-marks';
import { mix } from './earth-shape';
import { FACTS, MIDDLES, SYSTEMS } from './facts';
import { epsgOfStrip, flatten, middleOfStrip, RADIANS } from './flat-maps';
import type { CountryName, Place, SystemName } from './types';

type Outline = readonly Spot[];

/** One country in one system. Lengths are in Earth radii, y points up, and 0, 0 is the middle of the card. */
export interface Shape {
  /** The outlines at their true size, and in the system. North is up in both. */
  readonly real: readonly Outline[];
  readonly drawn: readonly Outline[];
  /** Radians that the system turns the country, counterclockwise. Only the polar sheet does. */
  readonly turn: number;
  /** Where a place of the finished drawing is. */
  readonly spotOf: (place: Place) => Spot;
}

const POLAR_DOWN = -45;
const SYSTEM_NAMES = Object.keys(SYSTEMS) as SystemName[];

function rotate({ x, y }: Spot, turn: number): Spot {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

function middleOf(outlines: readonly Outline[]): Spot {
  const spots = outlines.flat();
  const [xs, ys] = [spots.map(({ x }) => x), spots.map(({ y }) => y)];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

const less = (a: Spot, b: Spot): Spot => ({ x: a.x - b.x, y: a.y - b.y });

/** A place as seen from straight above `middle`, spread out so that every area is right (Lambert's equal-area map). */
function fromAbove({ lat, lng }: Place, middle: Place): Spot {
  const [latitude, centre, turned] = [lat * RADIANS, middle.lat * RADIANS, (lng - middle.lng) * RADIANS];
  const up = Math.sin(centre) * Math.sin(latitude) + Math.cos(centre) * Math.cos(latitude) * Math.cos(turned);
  const spread = Math.sqrt(2 / (1 + up));
  return {
    x: spread * Math.cos(latitude) * Math.sin(turned),
    y: spread * (Math.cos(centre) * Math.sin(latitude) - Math.sin(centre) * Math.cos(latitude) * Math.cos(turned)),
  };
}

function shapeIn(name: CountryName, system: SystemName): Shape {
  const rings = countryShape(name);
  const place = (from: Place) => flatten(from, system, middleOfStrip(FACTS[name].strip));
  const centre = middleOf(rings.map((ring) => ring.map(place)));
  const spotOf = (from: Place) => less(place(from), centre);
  const turn = system === 'polar' ? (MIDDLES[name].lng - POLAR_DOWN) * RADIANS : 0;
  const real = rings.map((ring) => ring.map((from) => fromAbove(from, MIDDLES[name])));
  const realCentre = middleOf(real);
  return {
    real: real.map((outline) => outline.map((spot) => less(spot, realCentre))),
    drawn: rings.map((ring) => ring.map((from) => rotate(spotOf(from), -turn))),
    turn,
    spotOf,
  };
}

export type Shapes = Readonly<Record<SystemName, Shape>>;
const known = new Map<CountryName, Shapes>();

/** A country in all five systems. `loadShapes()` must have finished. */
export function shapesOf(name: CountryName): Shapes {
  const made = known.get(name) ?? (Object.fromEntries(SYSTEM_NAMES.map((system) => [system, shapeIn(name, system)])) as Record<SystemName, Shape>);
  known.set(name, made);
  return made;
}

/** The outlines on their way from the true size (0) to the system's drawing (1). */
export function grow({ real, drawn, turn }: Shape, amount: number): readonly Outline[] {
  return real.map((outline, i) =>
    outline.map((spot, j) => {
      const goal = drawn[i]![j]!;
      return rotate({ x: mix(spot.x, goal.x, amount), y: mix(spot.y, goal.y, amount) }, turn * amount);
    }),
  );
}

/** The outlines at their true size, turned along with the drawing. */
export function trueSize({ real, turn }: Shape, amount: number): readonly Outline[] {
  return real.map((outline) => outline.map((spot) => rotate(spot, turn * amount)));
}

export interface Card {
  readonly system: SystemName;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** What is left for the country between the words. */
  readonly room: { readonly width: number; readonly height: number; readonly middle: Spot };
}

const GAP = 8;
const SIDE_ROOM = 8;
/** Room for the title and code above a country, and for its size below. */
export const TOP_ROOM = 42;
export const BOTTOM_ROOM = 28;
/** On a wide drawing, the card of the web map takes this share of the width. */
const WEB_SHARE = 0.36;
/** On a high drawing, the two maps that swell the most share an upper row this high. */
const UPPER_SHARE = 0.6;
/** Widths of the cards in the lower row. A strip needs the least. */
const LOWER: readonly (readonly [SystemName, number])[] = [['degrees', 0.34], ['strip', 0.32], ['equalArea', 0.34]];

function card(system: SystemName, x: number, y: number, width: number, height: number): Card {
  const inside = height - TOP_ROOM - BOTTOM_ROOM;
  return { system, x, y, width, height, room: { width: width - 2 * SIDE_ROOM, height: inside, middle: { x: x + width / 2, y: y + TOP_ROOM + inside / 2 } } };
}

const SMALL_CARDS: readonly SystemName[] = ['degrees', 'strip', 'equalArea', 'polar'];

/** Below this height, two cards on top of each other have no room for a country. */
const LOW_PX = 340;
const LOW_ORDER: readonly SystemName[] = ['web', 'degrees', 'strip', 'equalArea', 'polar'];

/** All five side by side, for a phone that is held sideways. */
function lowCards(width: number, height: number): readonly Card[] {
  const each = (width - GAP * (LOW_ORDER.length - 1)) / LOW_ORDER.length;
  return LOW_ORDER.map((system, i) => card(system, i * (each + GAP), 0, each, height));
}

/** The web map at the left with the others beside it. */
function wideCards(width: number, height: number): readonly Card[] {
  const webWidth = (width - GAP) * WEB_SHARE;
  const left = webWidth + GAP;
  const small = { width: (width - left - GAP) / 2, height: (height - GAP) / 2 };
  return [
    card('web', 0, 0, webWidth, height),
    ...SMALL_CARDS.map((system, i) =>
      card(system, left + (i % 2) * (small.width + GAP), Math.floor(i / 2) * (small.height + GAP), small.width, small.height),
    ),
  ];
}

/** Two cards above three. */
function highCards(width: number, height: number): readonly Card[] {
  const upper = (height - GAP) * UPPER_SHARE;
  const [half, top] = [(width - GAP) / 2, upper + GAP];
  const room = width - GAP * (LOWER.length - 1);
  let left = 0;
  const lower = LOWER.map(([system, share]) => {
    const made = card(system, left, top, room * share, height - top);
    left += made.width + GAP;
    return made;
  });
  return [card('web', 0, 0, half, upper), card('polar', half + GAP, 0, half, upper), ...lower];
}

export function cardsFor(width: number, height: number): readonly Card[] {
  if (width > height && height < LOW_PX) return lowCards(width, height);
  return width > height ? wideCards(width, height) : highCards(width, height);
}

/** Pixels for one Earth radius: the largest scale at which the country fits all five cards. */
export function fitScale(cards: readonly Card[], shapes: Shapes): number {
  const scales = cards.flatMap(({ system, room }) =>
    [0, 1].map((amount) => {
      const spots = grow(shapes[system], amount).flat();
      const [across, up] = [Math.max(...spots.map(({ x }) => Math.abs(x))), Math.max(...spots.map(({ y }) => Math.abs(y)))];
      return Math.min(room.width / 2 / across, room.height / 2 / up);
    }),
  );
  return Math.min(...scales);
}

/** The words below a country. */
export function sizeWords(name: CountryName, system: SystemName): string {
  const { strips, timesTooBig } = FACTS[name];
  if (system === 'strip') return `1 of ${strips} strips`;
  const times = timesTooBig[system];
  if (Math.abs(times - 1) < 0.015) return 'right size';
  if (times < 1.05) return 'almost right';
  return `${times < 10 ? times.toFixed(1) : Math.round(times)} × too big`;
}

export function stripCode(name: CountryName): string {
  return epsgOfStrip(FACTS[name].strip, MIDDLES[name].lat);
}
