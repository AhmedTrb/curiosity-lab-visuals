import { describe, expect, test } from 'vitest';
import { FACTS } from './facts';
import { aboutPiece, HERO, LONGEST_SENTENCES, setsToTry, stepsFor } from './four-sides-steps';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

const sentence = (step: number, ...args: Parameters<typeof stepsFor>) => stepsFor(...args)[step]!.sentence;

test('the sentences say what the piece has', () => {
  expect(sentence(3, HERO)).toBe('Where are the corners? The outline bends sharply in ten places, also on the tab and around the holes.');
  expect(sentence(5, HERO)).toBe('Cut there. One side sticks out: a tab. Two go in: blanks. And the flat one is the edge of the puzzle.');
  expect(sentence(3, { bends: 13, kinds: ['tab', 'blank', 'blank', 'blank'] })).toContain('in 13 places');
  expect(sentence(5, { bends: 13, kinds: ['tab', 'blank', 'blank', 'blank'] })).toBe(
    'Cut there. One side sticks out: a tab. Three go in: blanks. None is flat, so this piece comes from the middle of the puzzle.',
  );
  const corner = { bends: 10, kinds: ['tab', 'flat', 'flat', 'tab'] } as const;
  expect(sentence(3, corner)).toBe('Where are the corners? The outline bends sharply in ten places, also on the tabs.');
  expect(sentence(5, corner)).toBe('Cut there. Two sides stick out: tabs. And two are flat, so this is a corner of the whole puzzle.');
});

test('a piece is described in words for a button', () => {
  expect(aboutPiece(HERO.kinds)).toBe('1 tab, 2 blanks and 1 flat side');
  expect(aboutPiece(['tab', 'blank', 'blank', 'blank'])).toBe('1 tab and 3 blanks');
});

test('sets to try are four different bends in order, and never the right one', () => {
  for (const count of [10, 13]) {
    const sets = setsToTry(count, [0, 3, 6, 8]);
    expect(sets.length).toBeGreaterThan(2);
    for (const set of sets) {
      expect(new Set(set).size).toBe(4);
      expect([...set].sort((a, b) => a - b)).toEqual(set);
      expect(Math.max(...set)).toBeLessThan(count);
      expect(set).not.toEqual([0, 3, 6, 8]);
    }
  }
});

describe.skipIf(!hasPuzzle('small'))('the scanned pieces (needs puzzles/small.json)', async () => {
  const { pieces, scanned, story } = hasPuzzle('small') ? await loadPuzzle('small') : ({} as never);

  test('what the page says before the data arrives is true of the piece to follow', () => {
    const hero = scanned.find(({ piece }) => piece === story.tab >> 2)!;
    expect(hero.bends.length).toBe(FACTS.bends);
    expect(stepsFor({ bends: hero.bends.length, kinds: pieces[hero.piece]!.kinds })).toEqual(stepsFor(HERO));
  });

  test('room is kept for the longest sentences of every piece', () => {
    for (const { piece, bends } of scanned) {
      for (const { sentence: words } of stepsFor({ bends: bends.length, kinds: pieces[piece]!.kinds })) {
        expect([...LONGEST_SENTENCES, ...stepsFor(HERO).map((step) => step.sentence)].some((longest) => longest.length >= words.length)).toBe(true);
      }
    }
  });
});
