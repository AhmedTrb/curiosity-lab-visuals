import { edgesAbove } from './edges';
import { castVotes, findLines, fromMiddle, lineEnds, votesFor } from './hough';
import { isInside } from './maths-edges';
import type { Finding, Line, Quad, Spot } from './types';

/** A dot backs a line when it is this close, in pixels, and brightness changes across the line. */
const NEAR = 2;
const SAME_WAY = Math.cos((22 * Math.PI) / 180);
const LINES_TO_TRY = 60;
/** A line through the text has at least this share of its length on the page, and stays this far from its sides. */
const ON_PAGE = 0.6;
const FROM_SIDE = { turn: (4 * Math.PI) / 180, distance: 8 } as const;

export interface Run {
  readonly line: Line;
  /** The running score after each pixel along the line. */
  readonly scores: readonly number[];
  readonly longest: number;
}

/** Walks along a line: one point for each pixel with edge under it, one off for each without, and never below 0. */
export function runScores(hits: readonly boolean[]): number[] {
  let score = 0;
  return hits.map((isHit) => (score = Math.max(0, score + (isHit ? 1 : -1))));
}

/** The line through two spots of the small copy, measured from its middle like every line. */
export function lineThrough(from: Spot, to: Spot, width: number, height: number): Line {
  const a = fromMiddle(from, width, height);
  const b = fromMiddle(to, width, height);
  const turned = Math.atan2(b.x - a.x, a.y - b.y);
  const angle = turned < 0 ? turned + Math.PI : turned >= Math.PI ? turned - Math.PI : turned;
  return { angle, distance: a.x * Math.cos(angle) + a.y * Math.sin(angle), votes: 0 };
}

export function runAlong({ edges }: Finding, dots: Uint8Array, line: Line): Run {
  const { width, height, angle } = edges;
  const ends = lineEnds(line, width, height);
  if (!ends) return { line, scores: [], longest: 0 };
  const [cos, sin] = [Math.cos(line.angle), Math.sin(line.angle)];
  const length = Math.floor(Math.hypot(ends[1].x - ends[0].x, ends[1].y - ends[0].y));
  // Light to dark and dark to light are two different edges, so each is walked by itself.
  const walks = [1, -1].map((way) => {
    const hits = Array.from({ length }, (_, i) => {
      for (let off = -NEAR; off <= NEAR; off++) {
        const x = Math.floor(ends[0].x - sin * i + cos * off);
        const y = Math.floor(ends[0].y + cos * i + sin * off);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const at = y * width + x;
        if (dots[at] && Math.cos(angle[at]! - line.angle) * way > SAME_WAY) return true;
      }
      return false;
    });
    const scores = runScores(hits);
    return { line, scores, longest: scores.reduce((most, score) => Math.max(most, score), 0) };
  });
  return walks[0]!.longest >= walks[1]!.longest ? walks[0]! : walks[1]!;
}

function shareOnPage(line: Line, quad: Quad, width: number, height: number): number {
  const ends = lineEnds(line, width, height);
  if (!ends) return 0;
  const steps = 100;
  let on = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    if (isInside(quad, { x: ends[0].x + (ends[1].x - ends[0].x) * t, y: ends[0].y + (ends[1].y - ends[0].y) * t })) on++;
  }
  return on / steps;
}

function isNear(a: Line, b: Line): boolean {
  const turn = Math.abs(a.angle - b.angle);
  const isOver = turn > Math.PI / 2;
  return (isOver ? Math.PI - turn : turn) < FROM_SIDE.turn && Math.abs(a.distance - (isOver ? -b.distance : b.distance)) < FROM_SIDE.distance;
}

export interface TwoRuns {
  /** The side of the page with the fewest votes, so that the comparison is a hard one. */
  readonly border: Run & { readonly side: 0 | 1 | 2 | 3 };
  /** The most popular line that runs through the page's inside, if there is one. */
  readonly text: Run | undefined;
}

export function compareRuns(finding: Finding, corners: Quad): TwoRuns {
  const { width, height } = finding.small;
  const dots = edgesAbove(finding.edges, finding.cutoff);
  const board = castVotes(dots, width, height);
  const sides = ([0, 1, 2, 3] as const).map((side) => {
    const line = lineThrough(corners[side], corners[(side + 1) % 4]!, width, height);
    return { side, line: { ...line, votes: votesFor(board, line) } };
  });
  const weakest = sides.reduce((least, next) => (next.line.votes < least.line.votes ? next : least));
  const throughText = findLines(board, LINES_TO_TRY).find(
    (line) => !sides.some((side) => isNear(line, side.line)) && shareOnPage(line, corners, width, height) >= ON_PAGE,
  );
  return {
    border: { ...runAlong(finding, dots, weakest.line), side: weakest.side },
    text: throughText && runAlong(finding, dots, throughText),
  };
}
