import { expect, test } from 'vitest';
import { answer, isOver, newGame, nextQuestion, optionsFor, scoreOf } from './beat-the-computer-game';
import { FACTS } from './facts';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

const PARTNERS = [{ side: 50, gap: 0.3 }, { side: 51, gap: 0.8 }, { side: 52, gap: 2 }, { side: 53, gap: 2.1 }];

test('in the first question C is the best partner and B the next one', () => {
  const { options, right } = optionsFor(PARTNERS, 0);
  expect(options).toHaveLength(4);
  expect(options[2]).toBe(50);
  expect(options[1]).toBe(51);
  expect(right).toBe(2);
});

test('the right letter changes, and every candidate is always there once', () => {
  const rounds = Array.from({ length: 12 }, (_, round) => optionsFor(PARTNERS, round));
  for (const { options, right } of rounds) {
    expect([...options].sort()).toEqual([50, 51, 52, 53]);
    expect(options[right]).toBe(50);
  }
  const letters = rounds.map(({ right }) => right);
  for (const letter of [0, 1, 2, 3]) expect(letters.filter((right) => right === letter)).toHaveLength(3);
  expect(letters.every((letter, i) => i === 0 || letter !== letters[i - 1])).toBe(true);
});

test('a game counts both players, and ends after the last question', () => {
  let game = newGame(2);
  expect(scoreOf(game)).toEqual({ reader: 0, computer: 0, left: 2 });
  game = answer(game, true);
  expect(answer(game, true)).toBe(game);
  game = nextQuestion(game);
  expect(game.at).toBe(1);
  expect(nextQuestion(game)).toBe(game);
  game = answer(game, false);
  expect(scoreOf(game)).toEqual({ reader: 1, computer: 2, left: 0 });
  expect(isOver(game)).toBe(true);
  expect(nextQuestion(game)).toBe(game);
});

test.skipIf(!hasPuzzle('large'))('the best partner is a true join in every question, so the computer never loses', async () => {
  const { rounds, partners, merges } = await loadPuzzle('large');
  const joins = new Set(merges.flatMap(({ joins }) => joins.flatMap(([a, b]) => [`${a} ${b}`, `${b} ${a}`])));
  expect(joins.size / 2).toBe(FACTS.largeJoins);
  for (const side of rounds) expect(joins.has(`${side} ${partners[side]![0]!.side}`)).toBe(true);
  const [first, second] = partners[rounds[0]!]!;
  expect([first!.gap.toFixed(1), second!.gap.toFixed(1)]).toEqual([FACTS.turnBest.toFixed(1), FACTS.turnSecond.toFixed(1)]);
});
