import type { Candidate } from './types';

/** From here on a side counts as good, and below the other it counts as weak. */
const GOOD_SIDE = 0.85;
const WEAK_SIDE = 0.65;
const SIDE_NAMES = ['top', 'right side', 'bottom', 'left side'] as const;
const COUNT_WORDS = ['No side has', 'One side has', 'Two sides have', 'Three sides have', 'All four sides have'] as const;

export type Role = 'loser' | 'near miss' | 'winner';
export interface Chapter {
  readonly role: Role;
  readonly candidate: Candidate;
  /** The winner isn't always the shape with the most edge: size and the weakest side count too. */
  readonly hasMostEdge: boolean;
}

const weakest = ({ sides }: Candidate): number => Math.min(...sides);
const countGood = ({ sides }: Candidate): number => sides.filter((side) => side >= GOOD_SIDE).length;

/** Shapes with three good sides and a bad one tell the most. After that, the score decides. */
const nearness = (candidate: Candidate): number =>
  candidate.score + (countGood(candidate) === 3 && weakest(candidate) < WEAK_SIDE ? 1 : 0);

/** At most three shapes, in the order that explains the choice: a clear loser, a near miss, the winner. */
export function pickStory(candidates: readonly Candidate[]): Chapter[] {
  const [winner, ...others] = candidates;
  if (!winner) return [];
  const best = (from: readonly Candidate[], by: (candidate: Candidate) => number): Candidate | undefined =>
    from.reduce<Candidate | undefined>((top, next) => (top && by(top) >= by(next) ? top : next), undefined);
  const nearMiss = best(others, nearness);
  const loser = best(others.filter((other) => other !== nearMiss), ({ score }) => -score);
  const most = Math.max(...candidates.map(({ score }) => score));
  const chapter = (role: Role, candidate: Candidate | undefined): Chapter[] =>
    candidate ? [{ role, candidate, hasMostEdge: candidate.score === most }] : [];
  return [...chapter('loser', loser), ...chapter('near miss', nearMiss), ...chapter('winner', winner)];
}

/** 0.984 as "98%". Only a full 1 gives 100%. */
export const percent = (share: number): string => `${share < 1 ? Math.min(99, Math.round(share * 100)) : 100}%`;

/** Says what the reader sees, from the real shares of this shape. `isAlone` when there is nothing to compare it with. */
export function describeShape({ role, candidate, hasMostEdge }: Chapter, isAlone = false): { title: string; body: string } {
  const good = countGood(candidate);
  const low = weakest(candidate);
  const name = SIDE_NAMES[candidate.sides.indexOf(low)] ?? 'top';
  if (role === 'winner') {
    if (isAlone && low < GOOD_SIDE) {
      return { title: 'The only shape found', body: `Its weakest side, the ${name}, has edge under ${percent(low)} of it. Nothing else looked like a page.` };
    }
    const why = hasMostEdge ? 'No other shape has more edge overall.' : 'Another shape has more edge, but size and the weakest side count too.';
    return low >= GOOD_SIDE
      ? { title: 'Edge all the way round', body: `Even its weakest side, the ${name}, has edge under ${percent(low)} of it. This is the page.` }
      : { title: 'The best of them', body: `Its weakest side, the ${name}, has edge under ${percent(low)} of it. ${why}` };
  }
  if (good === 3) {
    return { title: 'Three good sides', body: `But the ${name} has edge under only ${percent(low)} of it. One bad side is enough to lose.` };
  }
  return {
    title: role === 'loser' ? 'Mostly guesswork' : 'Close, but no',
    body: `${COUNT_WORDS[good]} solid edge underneath. The ${name} has the least: ${percent(low)} of it.`,
  };
}
