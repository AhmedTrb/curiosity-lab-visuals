import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';

/** The scene waits at the question until the reader picks, or asks for the answer with Next. Then Next leads to the ending. */
export const STEPS: readonly Step[] = [
  { sentence: `One piece of the big puzzle, and its four best candidates out of ${FACTS.largeCandidates}. Which one would you pick?`, seconds: 1 },
  { sentence: `The computer got all ${FACTS.largeJoins} joins right, without ever seeing a picture.`, seconds: 3.6 },
];

export const QUESTION = 'Which one fits onto the amber piece? Look closely at the shapes.';

export interface Pick { readonly letter: string; readonly gap: string }

/** What is said after an answer. Gaps are in pixels, in words such as "0.3". */
export function remarkOn(reader: Pick, computer: Pick): string {
  return reader.letter === computer.letter
    ? `Yes, ${reader.letter}. You and the computer agree: only ${reader.gap} pixels of gap.`
    : `You picked ${reader.letter}, with ${reader.gap} pixels of gap. The computer found ${computer.letter}, with ${computer.gap}.`;
}

/** What is said when the reader asks for the answer. */
export function answerWords(computer: Pick, next: Pick): string {
  return `The computer picks ${computer.letter}, with ${computer.gap} pixels of gap. ${next.letter} is the next best: ${next.gap}.`;
}

export function scoreWords({ reader, computer, left }: { reader: number; computer: number; left: number }): string {
  // On a small phone the score breaks between its parts, and not inside them.
  return [`You ${reader}`, `Computer ${computer}`, left === 0 ? 'all done' : `${left} left`].map((part) => part.replace(' ', '\u00a0')).join(' · ');
}

/** Everything that the scene may say later, so that the page can keep room for it. */
const SAMPLES = [{ letter: 'A', gap: '0.9' }, { letter: 'B', gap: '0.9' }] as const;
export const OTHER_SENTENCES = [QUESTION, remarkOn(...SAMPLES), answerWords(...SAMPLES)];
