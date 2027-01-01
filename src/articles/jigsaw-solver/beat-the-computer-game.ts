import type { SideId } from './types';

/** Where the best partner goes in each question: C first, and then no pattern that a reader would notice. */
const RIGHT_PLACES = [2, 0, 3, 1, 3, 2, 0, 1, 2, 1, 0, 3];
const LETTER_COUNT = 4;

export interface Options { readonly options: readonly SideId[]; readonly right: number }

/** Puts four partners, best first, in the order A, B, C, D. The next best one goes just before the best, and the others follow. */
export function optionsFor(partners: readonly { readonly side: SideId }[], question: number): Options {
  const right = RIGHT_PLACES[question % RIGHT_PLACES.length]!;
  const options = partners.map((_, letter) => partners[(right - letter + LETTER_COUNT) % LETTER_COUNT]!.side);
  return { options, right };
}

/** `questions` is how many there are. `answers` holds one entry for each answered question: was the reader right? */
export interface Game {
  readonly questions: number;
  readonly at: number;
  readonly answers: readonly boolean[];
}

export function newGame(rounds: number): Game {
  return { questions: rounds, at: 0, answers: [] };
}

export const isAnswered = ({ at, answers }: Game) => answers.length > at;
export const isOver = ({ questions, answers }: Game) => answers.length === questions;

/** Only the first answer to a question counts. */
export function answer(game: Game, isRight: boolean): Game {
  return isAnswered(game) ? game : { ...game, answers: [...game.answers, isRight] };
}

/** The next question, or the same one while it has no answer. */
export function nextQuestion(game: Game): Game {
  return isAnswered(game) && !isOver(game) ? { ...game, at: game.at + 1 } : game;
}

/** The computer's pick is the partner with the smallest gap. In these questions that is always the true one. */
export function scoreOf({ questions, answers }: Game) {
  return { reader: answers.filter(Boolean).length, computer: answers.length, left: questions - answers.length };
}
