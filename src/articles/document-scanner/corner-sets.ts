import { edgesAbove, pickCutoff } from './edges';
import { areaOf, orderCorners } from './quads';
import type { EdgeMap, Quad, Spot } from './types';
import { cornerScores, findPeaks, refine, type Peak, type Slopes } from './harris';

const MOST_CORNERS = 800;
/** A refined corner that moved further than this may have been pulled off by a shadow, so both places are tried. */
const MOVED = 1.5;
/** Spots this close are the same corner. */
const REPEAT = 6;
/** Directions tried around each corner. */
const BINS = 72;
const BIN = (2 * Math.PI) / BINS;
const COS = Array.from({ length: BINS }, (_, i) => Math.cos(i * BIN));
const SIN = Array.from({ length: BINS }, (_, i) => Math.sin(i * BIN));
/** A page corner has edges that run on for this far, in pixels. Letters are smaller. */
const ARM = 28;
const ARM_STEP = 1.5;
const ARM_SHARE = 0.65;
/** Around a corner the two edges blur into each other. */
const GAP = 3;
const NEAR = 2;
/** The angle between the two sides, seen from inside the page. */
const CORNER_ANGLE = [0.7, 2.45] as const;
const SHARPEST = 0.7;
const SAME_WAY = Math.cos((25 * Math.PI) / 180);
/** How exactly an edge must point at the next corner. */
const AIM = Math.cos((6 * Math.PI) / 180);
const LEAST_EDGE = 0.3;
const WORTH_KEEPING = 0.4;
const SHORTEST_SIDE = 0.1;
const SMALLEST_AREA = 0.04;
/** What makes one set better than another with the same amount of edge. The first three match the line method. */
const WEAKEST_SIDE_WEIGHT = 0.4;
const SIZE_BONUS = 0.55;
const DARK_PAGE_PENALTY = 0.2;
const GUESS_PENALTY = 0.05;
/** Where the search looks again when part of the border may be too faint. */
const COMPLETE_SIDE = 0.8;
const LOOK_AGAIN = 0.45;
const FAINTEST_CUTOFF = 9;
const CLEARLY_BETTER = 0.03;
const SAME_SHAPE = 0.08;
const MOST_SETS = 3;
/** Fitting the sides may move a corner this far. */
const TIDY_REACH = 8;

/** 1 when the page is brighter than the table, and -1 when it is darker. */
type Way = 1 | -1;
type Four = readonly [number, number, number, number];

interface Dots {
  readonly width: number;
  readonly height: number;
  readonly on: Uint8Array;
  readonly cos: Float32Array;
  readonly sin: Float32Array;
}

/** A spot and a direction of length 1. */
interface Ray extends Spot {
  readonly dx: number;
  readonly dy: number;
}

/** The directions in which long edges leave a corner, split by the side they are brighter on. */
interface Arms {
  readonly at: Spot;
  readonly brightRight: readonly number[];
  readonly brightLeft: readonly number[];
}

/** A corner with one edge to the next corner, going clockwise, and one back to the corner before. */
interface Hook {
  readonly at: Spot;
  readonly on: Ray;
  readonly back: Ray;
}

interface Side {
  readonly to: number;
  readonly edge: number;
  readonly length: number;
}

export interface CornerSet {
  readonly corners: Quad;
  /** 0 to 1: how much of the outline has real edge under it. */
  readonly score: number;
  /** True when one corner couldn't be seen, and was worked out from the edges that lead to it. */
  readonly isGuessed: boolean;
}

export interface CornerFinding {
  readonly scores: Float32Array;
  /** Every corner found, strongest first. */
  readonly peaks: readonly Peak[];
  /** The ones with two long edges. */
  readonly longEdged: readonly Spot[];
  /** Best first, clearly different from each other. */
  readonly sets: readonly CornerSet[];
}

interface Shape extends CornerSet {
  readonly weakest: number;
  readonly rank: number;
  readonly way: Way;
}

const rayBetween = (a: Spot, b: Spot): Ray & { readonly length: number } => {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: a.x, y: a.y, dx: (b.x - a.x) / length, dy: (b.y - a.y) / length, length };
};

/** Calls `visit` for every edge dot beside a ray whose brightness changes straight across it. */
function besideRay({ width, height, on, cos, sin }: Dots, ray: Ray, to: number, step: number, near: number, way: Way, visit: (step: number, x: number, y: number) => void): void {
  for (let t = GAP, k = 0; t <= to; t += step, k++) {
    for (let off = -near; off <= near; off++) {
      const x = Math.floor(ray.x + ray.dx * t - ray.dy * off);
      const y = Math.floor(ray.y + ray.dy * t + ray.dx * off);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      if (on[i] && (sin[i]! * ray.dx - cos[i]! * ray.dy) * way >= SAME_WAY) visit(k, x + 0.5, y + 0.5);
    }
  }
}

/** How much of a side has edge under it, 0 to 1. */
function edgeUnder(dots: Dots, ray: Ray, length: number, way: Way): number {
  const step = 2;
  let [hits, last] = [0, -1];
  besideRay(dots, ray, length - GAP, step, NEAR, way, (k) => {
    if (k !== last) hits++;
    last = k;
  });
  return hits / Math.max(1, Math.floor((length - 2 * GAP) / step) + 1);
}

/** The straight line that fits the dots beside a ray best, or undefined when too few of them agree with it. */
function fitRay(dots: Dots, ray: Ray, to: number, near: number, way: Way): Ray | undefined {
  let [count, x, y, xx, xy, yy] = [0, 0, 0, 0, 0, 0];
  besideRay(dots, ray, to, 1, near, way, (_, dotX, dotY) => {
    const [px, py] = [dotX - ray.x, dotY - ray.y];
    count++;
    x += px;
    y += py;
    xx += px * px;
    xy += px * py;
    yy += py * py;
  });
  if (count < 8) return undefined;
  const [mx, my] = [x / count, y / count];
  const angle = 0.5 * Math.atan2(2 * (xy / count - mx * my), xx / count - mx * mx - (yy / count - my * my));
  const sign = Math.cos(angle) * ray.dx + Math.sin(angle) * ray.dy < 0 ? -1 : 1;
  const [dx, dy] = [Math.cos(angle) * sign, Math.sin(angle) * sign];
  return dx * ray.dx + dy * ray.dy < 0.99 ? undefined : { x: ray.x + mx, y: ray.y + my, dx, dy };
}

/** Follows an edge away from a corner, and fits it again each time it gets longer. */
function followEdge(dots: Dots, start: Ray, way: Way): Ray | undefined {
  let line = fitRay(dots, start, 20, NEAR, way);
  for (let far = 40; line && far <= 640; far *= 2) {
    const next = fitRay(dots, { ...line, x: start.x, y: start.y }, far, NEAR, way);
    if (!next) break;
    line = next;
  }
  return line;
}

function crossing(a: Ray, b: Ray): Spot | undefined {
  const size = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(size) < 0.5) return undefined;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / size;
  return { x: a.x + t * a.dx, y: a.y + t * a.dy };
}

const NO_ARM = [0, 0] as const;

/** The shares of one direction out of a corner that have edge, brighter on the right and on the left. Gives up early. */
function armShares({ width, height, on, cos, sin }: Dots, at: Spot, bin: number): readonly [number, number] {
  const dx = COS[bin]!;
  const dy = SIN[bin]!;
  const steps = Math.floor((ARM - GAP) / ARM_STEP) + 1;
  const mostGaps = steps - Math.ceil(ARM_SHARE * steps);
  let right = 0;
  let left = 0;
  for (let k = 0; k < steps; k++) {
    const px = at.x + dx * (GAP + ARM_STEP * k);
    const py = at.y + dy * (GAP + ARM_STEP * k);
    let isRight = 0;
    let isLeft = 0;
    for (let off = -NEAR; off <= NEAR; off++) {
      const x = Math.floor(px - dy * off);
      const y = Math.floor(py + dx * off);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      if (!on[i]) continue;
      const across = sin[i]! * dx - cos[i]! * dy;
      if (across >= SAME_WAY) isRight = 1;
      else if (across <= -SAME_WAY) isLeft = 1;
    }
    right += isRight;
    left += isLeft;
    if (k + 1 - right > mostGaps && k + 1 - left > mostGaps) return NO_ARM;
  }
  return [right / steps, left / steps];
}

/** The corners that long edges run away from. This is what sets a page apart from its letters. */
function findArms(dots: Dots, corners: readonly Spot[]): Arms[] {
  const best = (shares: readonly number[]): number[] =>
    shares.flatMap((share, i) =>
      share >= ARM_SHARE && share > shares[(i + BINS - 1) % BINS]! && share >= shares[(i + 1) % BINS]! ? [i] : [],
    );
  return corners.flatMap((at) => {
    const shares = COS.map((_, bin) => armShares(dots, at, bin));
    const arms = { at, brightRight: best(shares.map(([right]) => right)), brightLeft: best(shares.map(([, left]) => left)) };
    return arms.brightRight.length > 0 && arms.brightLeft.length > 0 ? [arms] : [];
  });
}

function findHooks(arms: readonly Arms[], way: Way): Hook[] {
  return arms.flatMap(({ at, brightRight, brightLeft }) => {
    const [onward, backward] = way === 1 ? [brightRight, brightLeft] : [brightLeft, brightRight];
    const ray = (bin: number): Ray => ({ x: at.x, y: at.y, dx: COS[bin]!, dy: SIN[bin]! });
    return onward.flatMap((on) =>
      backward.flatMap((back) => {
        const angle = ((back - on + BINS) % BINS) * BIN;
        return angle < CORNER_ANGLE[0] || angle > CORNER_ANGLE[1] ? [] : [{ at, on: ray(on), back: ray(back) }];
      }),
    );
  });
}

/** For each corner, the ones its edge points at, if they point back and there is edge on the way. */
function findSides(dots: Dots, hooks: readonly Hook[], way: Way): Side[][] {
  const shortest = SHORTEST_SIDE * Math.min(dots.width, dots.height);
  return hooks.map((a) =>
    hooks.flatMap((b, to) => {
      const ray = rayBetween(a.at, b.at);
      if (!(ray.length >= shortest)) return [];
      if (ray.dx * a.on.dx + ray.dy * a.on.dy < AIM || -(ray.dx * b.back.dx + ray.dy * b.back.dy) < AIM) return [];
      const edge = edgeUnder(dots, ray, ray.length, way);
      return edge >= LEAST_EDGE ? [{ to, edge, length: ray.length }] : [];
    }),
  );
}

/** Scores one set of four corners, or undefined when it can't be a page. */
function judge({ width, height }: Dots, corners: Quad, edges: Four, lengths: Four, way: Way, isGuessed: boolean): Shape | undefined {
  for (let i = 0; i < 4; i++) {
    const a = rayBetween(corners[i]!, corners[(i + 1) % 4]!);
    const b = rayBetween(corners[(i + 1) % 4]!, corners[(i + 2) % 4]!);
    if (!(a.dx * b.dy - a.dy * b.dx > SHARPEST)) return undefined;
  }
  const area = areaOf(corners) / (width * height);
  if (area < SMALLEST_AREA) return undefined;
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const score = edges.reduce((sum, edge, i) => sum + edge * lengths[i]!, 0) / total;
  if (score < WORTH_KEEPING) return undefined;
  const weakest = Math.min(...edges);
  const rank =
    score * (1 - WEAKEST_SIDE_WEIGHT) + weakest * WEAKEST_SIDE_WEIGHT + SIZE_BONUS * Math.sqrt(area) -
    (way === -1 ? DARK_PAGE_PENALTY : 0) - (isGuessed ? GUESS_PENALTY : 0);
  return { corners, score, weakest, rank, way, isGuessed };
}

/** Three corners in a row, and the fourth one hidden: follow their loose edges to where they cross. */
function guessFourth(dots: Dots, [a, b, c]: readonly [Hook, Hook, Hook], [ab, bc]: readonly [Side, Side], way: Way): Shape | undefined {
  const onward = followEdge(dots, c.on, way);
  const backward = followEdge(dots, a.back, way === 1 ? -1 : 1);
  const spot = onward && backward && crossing(onward, backward);
  if (!spot || spot.x < 0 || spot.y < 0 || spot.x > dots.width || spot.y > dots.height) return undefined;
  const [cd, da] = [rayBetween(c.at, spot), rayBetween(spot, a.at)];
  if (Math.min(cd.length, da.length) < SHORTEST_SIDE * Math.min(dots.width, dots.height)) return undefined;
  const [third, fourth] = [edgeUnder(dots, cd, cd.length, way), edgeUnder(dots, da, da.length, way)];
  if (Math.min(third, fourth) < LEAST_EDGE) return undefined;
  return judge(dots, [a.at, b.at, c.at, spot], [ab.edge, bc.edge, third, fourth], [ab.length, bc.length, cd.length, da.length], way, true);
}

/** Joins corners into sets of four, going round clockwise. */
function joinCorners(dots: Dots, hooks: readonly Hook[], way: Way): Shape[] {
  const sides = findSides(dots, hooks, way);
  const shapes: Shape[] = [];
  const keep = (shape: Shape | undefined): void => void (shape && shapes.push(shape));
  sides.forEach((fromA, a) => {
    for (const ab of fromA) {
      for (const bc of sides[ab.to]!) {
        if (bc.to === a) continue;
        const closing = sides[bc.to]!.flatMap((cd) => {
          const da = cd.to === a || cd.to === ab.to ? undefined : sides[cd.to]!.find(({ to }) => to === a);
          return da ? [{ cd, da }] : [];
        });
        const [p, q, r] = [hooks[a]!, hooks[ab.to]!, hooks[bc.to]!];
        if (closing.length === 0) keep(guessFourth(dots, [p, q, r], [ab, bc], way));
        for (const { cd, da } of closing) {
          // Every set is met four times, once from each corner. Only the first one counts.
          if (a > ab.to || a > bc.to || a > cd.to) continue;
          keep(judge(dots, [p.at, q.at, r.at, hooks[cd.to]!.at], [ab.edge, bc.edge, cd.edge, da.edge], [ab.length, bc.length, cd.length, da.length], way, false));
        }
      }
    }
  });
  return shapes;
}

/** Fits a line to each side and crosses them again, so that each corner rests on two whole sides. */
function tidy(dots: Dots, { corners, way }: Shape): Quad {
  const lines = corners.map((corner, i) => {
    const ray = rayBetween(corner, corners[(i + 1) % 4]!);
    const rough = fitRay(dots, ray, ray.length - GAP, 3, way);
    if (!rough) return undefined;
    const back = (corner.x - rough.x) * rough.dx + (corner.y - rough.y) * rough.dy;
    const start = { ...rough, x: rough.x + back * rough.dx, y: rough.y + back * rough.dy };
    return fitRay(dots, start, ray.length - GAP, 1, way) ?? rough;
  });
  const at = (i: 0 | 1 | 2 | 3): Spot => {
    const [before, after] = [lines[(i + 3) % 4], lines[i]];
    const spot = before && after && crossing(before, after);
    return spot && Math.hypot(spot.x - corners[i].x, spot.y - corners[i].y) < TIDY_REACH ? spot : corners[i];
  };
  return orderCorners([at(0), at(1), at(2), at(3)]);
}

/** One spot per corner. The same corner can be here refined and unrefined, and with several pairs of edges. */
function withoutRepeats(hooks: readonly Hook[]): Spot[] {
  const kept: Spot[] = [];
  for (const { at } of hooks) if (kept.every(({ x, y }) => Math.hypot(x - at.x, y - at.y) > REPEAT)) kept.push(at);
  return kept;
}

interface Search {
  readonly dots: Dots;
  readonly longEdged: readonly Spot[];
  readonly shapes: readonly Shape[];
}

/** Which way brightness grows at each edge pixel, as a direction of length 1. */
function directionsOf({ strength, angle }: EdgeMap): Pick<Dots, 'cos' | 'sin'> {
  const cos = new Float32Array(angle.length);
  const sin = new Float32Array(angle.length);
  for (let i = 0; i < angle.length; i++) {
    if (strength[i] === 0) continue;
    cos[i] = Math.cos(angle[i]!);
    sin[i] = Math.sin(angle[i]!);
  }
  return { cos, sin };
}

function searchAbove(edges: EdgeMap, directions: Pick<Dots, 'cos' | 'sin'>, cutoff: number, corners: readonly Spot[]): Search {
  const dots = { width: edges.width, height: edges.height, on: edgesAbove(edges, cutoff), ...directions };
  const arms = findArms(dots, corners);
  const [bright, dark] = [findHooks(arms, 1), findHooks(arms, -1)];
  const shapes = [...joinCorners(dots, bright, 1), ...joinCorners(dots, dark, -1)];
  return { dots, longEdged: withoutRepeats([...bright, ...dark]), shapes: shapes.sort((a, b) => b.rank - a.rank) };
}

/** The best sets that are clearly different from each other. */
function pickDifferent({ dots, shapes }: Search): CornerSet[] {
  const apart = SAME_SHAPE * Math.hypot(dots.width, dots.height);
  const kept: CornerSet[] = [];
  for (const shape of shapes) {
    if (kept.length === MOST_SETS) break;
    const corners = tidy(dots, shape);
    const isNew = kept.every(
      (other) => corners.reduce((sum, { x, y }, i) => sum + Math.hypot(x - other.corners[i]!.x, y - other.corners[i]!.y), 0) / 4 > apart,
    );
    if (isNew) kept.push({ corners, score: Math.min(1, shape.score), isGuessed: shape.isGuessed });
  }
  return kept;
}

/** Finds the page by its corners: every corner, then the ones with long edges, then the best set of four. */
export function findByCorners(edges: EdgeMap, slopes: Slopes): CornerFinding {
  const scores = cornerScores(slopes);
  const peaks = findPeaks(scores, slopes.width, slopes.height, MOST_CORNERS);
  const corners = peaks.flatMap((peak): Spot[] => {
    const fine = refine(slopes, peak);
    return Math.hypot(fine.x - peak.x, fine.y - peak.y) > MOVED ? [fine, peak] : [fine];
  });
  const usual = pickCutoff(edges);
  const directions = directionsOf(edges);
  const first = searchAbove(edges, directions, usual, corners);
  const lower = Math.max(FAINTEST_CUTOFF, Math.round(usual * LOOK_AGAIN));
  const isComplete = (first.shapes[0]?.weakest ?? 0) >= COMPLETE_SIDE || lower >= usual;
  const second = isComplete ? undefined : searchAbove(edges, directions, lower, corners);
  const isBetter = second && (second.shapes[0]?.rank ?? 0) > (first.shapes[0]?.rank ?? 0) + CLEARLY_BETTER;
  const best = isBetter ? second : first;
  return { scores, peaks, longEdged: best.longEdged, sets: pickDifferent(best) };
}
