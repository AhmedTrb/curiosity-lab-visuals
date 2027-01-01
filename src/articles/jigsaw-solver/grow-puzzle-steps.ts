import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';

export const STEPS: readonly Step[] = [
  { sentence: 'The most convincing loop becomes the first block.', seconds: 6 },
  { sentence: "Two more pieces, and the next loop closes. Every time two blocks become one, that is called a merge.", seconds: 5 },
  { sentence: 'Small blocks grow on their own, then join. This is the order the computer really used.', seconds: 11 },
  {
    sentence: `All ${FACTS.smallJoins} joins are right. And the pen marks? Somebody had numbered the backs. The computer never read them, yet they run from 1 to ${FACTS.smallPieces}.`,
    seconds: 5,
  },
];

const inPieces = (count: number) => (count === 1 ? '1 piece' : `${count} pieces`);
const inLoops = (count: number) => (count === 0 ? 'No new loop yet.' : count === 1 ? 'That closes a loop.' : `That closes ${count} loops at once.`);

/** What the slider says after so many merges. `moving` and `onto` are the sizes of the two blocks. */
export function aboutMerge(done: number, all: number, moving = 0, onto = 0, loops = 0): string {
  if (done === 0) return `Before the first merge: ${all + 1} loose pieces.`;
  const joins = `${inPieces(moving)} ${moving === 1 ? 'joins' : 'join'} ${onto === 1 ? 'another one' : `a block of ${onto}`}`;
  return `Merge ${done} of ${all}: ${joins}. ${inLoops(loops)}`;
}

/** The longest sentence of the slider, so that its room can be kept free. */
export const LONGEST_MERGE = aboutMerge(FACTS.smallMerges, FACTS.smallMerges, 10, 10, 10);
