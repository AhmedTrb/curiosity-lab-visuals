import { describe, expect, test } from 'vitest';
import { FACTS } from './facts';
import { layRing, loopStory, walkAngles, type LaidRing } from './close-loop-rings';
import { apply } from './moves';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import { middleOf, ringOf } from './piece-drawing';

const away = ([x, y]: readonly [number, number], [u, v]: readonly [number, number]) => Math.hypot(x - u, y - v);
const rounded = ({ gaps }: LaidRing) => gaps.map((gap) => Number(gap.toFixed(1)));

test('a ring that stops early, or has no fit, says what is missing', () => {
  const sidesOf = () => undefined;
  expect(() => layRing({ joins: [[0, 5]], closes: false }, sidesOf, [], false, 'any')).toThrow('stops after 1');
  expect(() => layRing({ joins: [[0, 5], [6, 9], [10, 13], [14, 3]], closes: false }, sidesOf, [], false, 'any')).toThrow('0 and 5');
});

describe.skipIf(!hasPuzzle('small'))('the rings of the loop scene (needs puzzles/small.json)', async () => {
  const small = hasPuzzle('small') ? await loadPuzzle('small') : ({} as never);
  const story = loopStory(small);

  test('the look-alike wins with the smaller gap, and its ring stays open', () => {
    const { lookAlike, partner } = story.rings;
    expect(lookAlike.closes).toBe(false);
    expect(rounded(lookAlike)).toEqual([1.6, 1.4, 1.9]);
    expect(partner.gaps[0]).toBeGreaterThan(lookAlike.gaps[0]!);
    expect(lookAlike.pieces[1]!.piece).toBe(small.story.lookAlike >> 2);
  });

  test('the real partner closes the ring, with the wobble and without it', () => {
    const { partner, clean } = story.rings;
    expect([partner.closes, clean.closes]).toEqual([true, true]);
    expect(rounded(clean)).toEqual([0.3, 0.2, 0.3, 0.3]);
    expect(rounded(partner)).toEqual([1.9, 1.5, 2.4, 1.4]);
    expect(partner.pieces.map(({ piece }) => piece)).toEqual(clean.pieces.map(({ piece }) => piece));
  });

  test('all four pieces of a closed ring meet at one point, and lie as in the finished puzzle', () => {
    const { clean } = story.rings;
    const first = small.pieces[clean.pieces[0]!.piece]!.place;
    for (const { piece, sides, move } of clean.pieces) {
      const corners = sides.map((side) => away(apply(move, side[0]!), clean.corner));
      expect(Math.min(...corners)).toBeLessThan(8);
      const middle = middleOf(ringOf(sides));
      expect(away(apply(first, apply(move, middle)), apply(small.pieces[piece]!.place, middle))).toBeLessThan(4);
    }
  });

  test('the walk goes once round the shared corner', () => {
    for (const ring of Object.values(story.rings)) {
      const angles = walkAngles(ring);
      expect(angles).toHaveLength(5);
      expect(Math.abs(angles[4]! - angles[0]!)).toBeCloseTo(2 * Math.PI);
    }
  });

  test('the wobble moves the outline by about as much as we say', () => {
    const { clean, rough } = story.tab;
    const off = clean.map((point, i) => away(point, rough[i]!));
    expect(Math.max(...off)).toBeGreaterThan(FACTS.wobble * 0.5);
    expect(Math.max(...off)).toBeLessThan(FACTS.wobble * 5);
  });
});
