import type { Puzzle, SideId } from './types';

export interface Ring {
  /** Each side and its partner. Four of them when nothing stops the ring early. */
  readonly joins: readonly (readonly [SideId, SideId])[];
  readonly closes: boolean;
}

export const pieceOf = (side: SideId) => side >> 2;
/** The next side of the same piece, clockwise. */
export const nextSide = (side: SideId): SideId => pieceOf(side) * 4 + ((side + 1) % 4);
export const previousSide = (side: SideId): SideId => pieceOf(side) * 4 + ((side + 3) % 4);

/** The best partner of every side that isn't flat. */
export function bestOf({ partners }: Pick<Puzzle, 'partners'>): Readonly<Record<SideId, SideId>> {
  return Object.fromEntries(Object.entries(partners).flatMap(([side, [first]]) => (first ? [[side, first.side]] : [])));
}

/**
 * Goes round the corner at the start of `side`, and adds the best partner each time. The fourth join is the test:
 * it shows the two sides that now lie against each other, and the ring closes if they choose each other too.
 * It stops early at a flat side.
 */
export function ringFrom(side: SideId, best: Readonly<Record<SideId, SideId>>): Ring {
  const joins: [SideId, SideId][] = [];
  let from = side;
  for (let i = 0; i < 3; i++) {
    const partner = best[from];
    if (partner === undefined) return { joins, closes: false };
    joins.push([from, partner]);
    from = nextSide(partner);
  }
  const wanted = previousSide(side);
  const pieces = new Set([side, ...joins.map(([, partner]) => partner)].map(pieceOf));
  return { joins: [...joins, [from, wanted]], closes: pieces.size === 4 && best[from] === wanted };
}
