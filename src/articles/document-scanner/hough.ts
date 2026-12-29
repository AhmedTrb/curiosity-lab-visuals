import type { EdgeMap, Line, Spot, VoteBoard } from './types';

/** One column per degree. */
const ANGLES = 180;
/** Peaks closer than this belong to the same line. */
const APART = { columns: 2, rows: 4 } as const;
const FEWEST_VOTES = 12;
/** How many columns to either side of its own direction a dot backs in `castOwnVotes`. */
const OWN_SPREAD = 12;

/** A spot of the small copy, measured from its middle, which is how lines and the board measure. */
export function fromMiddle({ x, y }: Spot, width: number, height: number): Spot {
  return { x: x - width / 2, y: y - height / 2 };
}

export function emptyBoard(width: number, height: number): VoteBoard {
  const reach = Math.ceil(Math.hypot(width, height) / 2);
  const distances = reach * 2 + 1;
  return { angles: ANGLES, distances, reach, votes: new Float32Array(ANGLES * distances) };
}

/** The angle, in radians, that a column stands for. */
export const angleOf = (board: VoteBoard, column: number): number => (column * Math.PI) / board.angles;

/**
 * The curve one dot draws on the board: for each column, the row of the line through the dot at
 * that angle. Rows are not rounded. `spot` is measured from the middle of the small copy.
 */
export function voteAt(board: VoteBoard, spot: Spot): Float32Array {
  return Float32Array.from({ length: board.angles }, (_, column) => {
    const angle = angleOf(board, column);
    return spot.x * Math.cos(angle) + spot.y * Math.sin(angle) + board.reach;
  });
}

/** Adds one dot's votes to the board, one per angle. Changes `board`. */
export function addVote(board: VoteBoard, spot: Spot): void {
  voteAt(board, spot).forEach((row, column) => {
    board.votes[Math.round(row) * board.angles + column]!++;
  });
}

/** Lets every dot vote. `dots` has a 1 for each edge pixel, as `edgesAbove` gives it. */
export function castVotes(dots: Uint8Array, width: number, height: number): VoteBoard {
  const board = emptyBoard(width, height);
  const { angles, reach, votes } = board;
  const cos = Float32Array.from({ length: angles }, (_, column) => Math.cos(angleOf(board, column)));
  const sin = Float32Array.from({ length: angles }, (_, column) => Math.sin(angleOf(board, column)));
  for (let i = 0; i < dots.length; i++) {
    if (!dots[i]) continue;
    const x = (i % width) + 0.5 - width / 2;
    const y = Math.floor(i / width) + 0.5 - height / 2;
    for (let column = 0; column < angles; column++) {
      votes[Math.round(x * cos[column]! + y * sin[column]! + reach) * angles + column]!++;
    }
  }
  return board;
}

/**
 * The same vote, but each dot only backs lines it runs along, so a page full of text no longer
 * drowns its own border. Gives two boards: one for dots where brightness grows along the line's
 * normal (cos, sin), and one for dots where it fades.
 */
export function castOwnVotes(dots: Uint8Array, { width, height, angle }: EdgeMap): readonly [VoteBoard, VoteBoard] {
  const boards = [emptyBoard(width, height), emptyBoard(width, height)] as const;
  const { angles, reach } = boards[0];
  const cos = Float32Array.from({ length: angles }, (_, column) => Math.cos(angleOf(boards[0], column)));
  const sin = Float32Array.from({ length: angles }, (_, column) => Math.sin(angleOf(boards[0], column)));
  for (let i = 0; i < dots.length; i++) {
    if (!dots[i]) continue;
    const x = (i % width) + 0.5 - width / 2;
    const y = Math.floor(i / width) + 0.5 - height / 2;
    const own = Math.round((angle[i]! / Math.PI) * angles) + 2 * angles;
    for (let turned = own - OWN_SPREAD; turned <= own + OWN_SPREAD; turned++) {
      const column = turned % angles;
      const { votes } = boards[Math.floor(turned / angles) % 2 === 0 ? 0 : 1];
      votes[Math.round(x * cos[column]! + y * sin[column]! + reach) * angles + column]!++;
    }
  }
  return boards;
}

/** The line a cell of the board stands for. */
export function lineAt(board: VoteBoard, column: number, row: number): Line {
  return {
    angle: angleOf(board, column),
    distance: row - board.reach,
    votes: board.votes[row * board.angles + column] ?? 0,
  };
}

/** How many votes the board holds for a line, wherever between cells it lies. */
export function votesFor(board: VoteBoard, line: Line): number {
  const { column, row } = cellOf(board, line);
  let most = 0;
  for (const c of [Math.floor(column), Math.ceil(column)]) {
    for (const r of [Math.floor(row), Math.ceil(row)]) {
      const isOver = c >= board.angles;
      most = Math.max(most, lineAt(board, isOver ? 0 : c, isOver ? board.distances - 1 - r : r).votes);
    }
  }
  return most;
}

/** Where a line sits on the board. Not rounded. */
export function cellOf(board: VoteBoard, { angle, distance }: Line): { column: number; row: number } {
  return { column: (angle / Math.PI) * board.angles, row: distance + board.reach };
}

/** The part of a line inside the picture, in pixels of the small copy, or undefined if it misses. */
export function lineEnds({ angle, distance }: Line, width: number, height: number): readonly [Spot, Spot] | undefined {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const middle = { x: width / 2 + distance * cos, y: height / 2 + distance * sin };
  // The line is middle + t·(-sin, cos). Each pair of borders allows a range of t.
  let [from, to] = [-Infinity, Infinity];
  for (const [start, step, size] of [[middle.x, -sin, width], [middle.y, cos, height]] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start < 0 || start > size) return undefined;
      continue;
    }
    const [a, b] = [-start / step, (size - start) / step];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  if (from >= to) return undefined;
  const at = (t: number): Spot => ({ x: middle.x - t * sin, y: middle.y + t * cos });
  return [at(from), at(to)];
}

/** The peaks of the board, most votes first, with room between them. */
export function findLines(board: VoteBoard, limit: number): Line[] {
  const { angles, distances, votes } = board;
  // A dot's vote may land one row off, so a cell counts with its neighbours above and below.
  const near = new Float32Array(votes.length);
  for (let i = angles; i < votes.length - angles; i++) {
    near[i] = votes[i]! + 0.5 * (votes[i - angles]! + votes[i + angles]!);
  }
  const at = (column: number, row: number): number => {
    // Past the last angle the board goes on at the first one, upside down.
    const isOver = column < 0 || column >= angles;
    const c = isOver ? (column + angles) % angles : column;
    const r = isOver ? distances - 1 - row : row;
    return r < 0 || r >= distances ? 0 : near[r * angles + c]!;
  };
  const isPeak = (column: number, row: number): boolean => {
    const here = near[row * angles + column]!;
    for (let dr = -APART.rows / 2; dr <= APART.rows / 2; dr++) {
      for (let dc = -APART.columns / 2; dc <= APART.columns / 2; dc++) {
        const there = at(column + dc, row + dr);
        if (there > here || (there === here && (dr < 0 || (dr === 0 && dc < 0)))) return false;
      }
    }
    return true;
  };
  const peaks: { column: number; row: number; size: number }[] = [];
  for (let i = 0; i < near.length; i++) {
    if (near[i]! < FEWEST_VOTES) continue;
    const column = i % angles;
    const row = Math.floor(i / angles);
    if (isPeak(column, row)) peaks.push({ column, row, size: near[i]! });
  }
  peaks.sort((a, b) => b.size - a.size);
  const kept: typeof peaks = [];
  for (const peak of peaks) {
    if (kept.length === limit) break;
    const isTaken = kept.some((other) => {
      const turn = Math.abs(peak.column - other.column);
      const isOver = turn > angles / 2;
      const row = isOver ? distances - 1 - other.row : other.row;
      return (isOver ? angles - turn : turn) <= APART.columns && Math.abs(peak.row - row) <= APART.rows;
    });
    if (!isTaken) kept.push(peak);
  }
  return kept.map(({ column, row }) => lineAt(board, column, row));
}
