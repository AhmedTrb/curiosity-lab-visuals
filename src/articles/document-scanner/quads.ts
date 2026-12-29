import { edgesAbove, findEdges, pickCutoff, toGray } from './edges';
import { castOwnVotes, castVotes, findLines, votesFor } from './hough';
import type { Candidate, EdgeMap, Finding, Line, Pixels, Quad, Spot, VoteBoard } from './types';

/** How many of the board's peaks are looked at, and how many of those are tried as sides of the page. */
const PEAKS = 120;
const LINES = 84;
/** Rows of text all run one way. No more than this many lines within 25° of each other, so the other sides get a chance. */
const LINES_ONE_WAY = 48;
const ONE_WAY = Math.cos((25 * Math.PI) / 180);
const MOST_CANDIDATES = 8;
/** An edge dot belongs to a line when it is this close, in pixels, and its brightness changes across the line. */
const NEAR = 2;
/** Before a line is fitted, it may be a little further off. */
const ROUGHLY_NEAR = 3;
const FEWEST_DOTS = 8;
const SAME_WAY = Math.cos((22 * Math.PI) / 180);
/** Opposite sides may lean towards each other this much, and corners may be this sharp. */
const MOST_LEAN = (42 * Math.PI) / 180;
const SHARPEST = Math.sin((48 * Math.PI) / 180);
/** Sizes compared with the photo. */
const SMALLEST_AREA = 0.04;
const SHORTEST_SIDE = 0.1;
/** A corner may be this far outside the photo, because edges are smoothed near the border. */
const OUTSIDE = 0.012;
/** Around a corner the two edges blur into each other, so the last few pixels are not counted. */
const CORNER_GAP = 3;
/** Shapes whose corners are on average this close, compared with the photo's diagonal, are the same shape. */
const SAME_SHAPE = 0.08;
/** What makes one shape better than another with the same amount of edge. */
const WEAKEST_SIDE_WEIGHT = 0.4;
const SIZE_BONUS = 0.55;
const DARK_PAGE_PENALTY = 0.2;
/** A side needs at least this much edge to be tried. */
const LEAST_EDGE = 0.12;
/** Shapes with less edge than this are not worth showing. */
const WORTH_KEEPING = 0.4;
/** With a side less complete than this, a second look at fainter edges is worth the time. */
const COMPLETE_SIDE = 0.8;
const LOOK_AGAIN = 0.45;
const FAINTEST_CUTOFF = 9;
const CLEARLY_BETTER = 0.03;
/** When the scanner says it is sure. */
const SURE = { score: 0.6, weakestSide: 0.5 } as const;

const distance = (a: Spot, b: Spot): number => Math.hypot(b.x - a.x, b.y - a.y);

/** Twice the signed area of the turn a → b → c. Positive when it turns clockwise on the screen. */
const turn = (a: Spot, b: Spot, c: Spot): number => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);

export function areaOf([p, q, r, s]: Quad): number {
  return ((r.x - p.x) * (s.y - q.y) - (r.y - p.y) * (s.x - q.x)) / 2;
}

/** Whether the corners go clockwise around a shape without dents or crossings. */
export function isConvex(quad: Quad): boolean {
  return quad.every((corner, i) => turn(corner, quad[(i + 1) % 4]!, quad[(i + 2) % 4]!) > 0);
}

/** Puts four corners in order: top left, top right, bottom right, bottom left. */
export function orderCorners(corners: Quad): Quad {
  const middle = { x: corners.reduce((sum, c) => sum + c.x, 0) / 4, y: corners.reduce((sum, c) => sum + c.y, 0) / 4 };
  const around = [...corners].sort(
    (a, b) => Math.atan2(a.y - middle.y, a.x - middle.x) - Math.atan2(b.y - middle.y, b.x - middle.x),
  );
  // Of the four ways to start, take the one whose top and bottom sides run most nearly to the right.
  const ways = [0, 1, 2, 3].map((start): Quad => {
    const at = (i: number): Spot => around[(start + i) % 4]!;
    return [at(0), at(1), at(2), at(3)];
  });
  const rightward = ([p, q, r, s]: Quad): number => (q.x - p.x) / (distance(p, q) || 1) + (r.x - s.x) / (distance(s, r) || 1);
  return ways.reduce((best, way) => (rightward(way) > rightward(best) + 1e-9 ? way : best));
}

const LEAST_SIDE = 12;

function isUsable(quad: Quad): boolean {
  return isConvex(quad) && quad.every((corner, i) => distance(corner, quad[(i + 1) % 4]!) >= LEAST_SIDE);
}

/** Moves the corners as far as they go while the shape stays inside the picture and without dents. */
export function keepShape(before: Quad, wanted: Quad, width: number, height: number): Quad {
  const clamp = ({ x, y }: Spot): Spot => ({ x: Math.min(width, Math.max(0, x)), y: Math.min(height, Math.max(0, y)) });
  const target: Quad = [clamp(wanted[0]), clamp(wanted[1]), clamp(wanted[2]), clamp(wanted[3])];
  if (isUsable(target)) return target;
  const part = (t: number): Quad => {
    const mix = (i: 0 | 1 | 2 | 3): Spot => ({
      x: before[i].x + (target[i].x - before[i].x) * t,
      y: before[i].y + (target[i].y - before[i].y) * t,
    });
    return [mix(0), mix(1), mix(2), mix(3)];
  };
  let [good, bad] = [0, 1];
  for (let i = 0; i < 12; i++) {
    const t = (good + bad) / 2;
    if (isUsable(part(t))) good = t;
    else bad = t;
  }
  return good === 0 ? before : part(good);
}

/** The whole picture, slightly inset: where to start when no page was found. */
export function wholePicture(width: number, height: number): Quad {
  const inset = Math.min(width, height) * 0.04;
  return [
    { x: inset, y: inset },
    { x: width - inset, y: inset },
    { x: width - inset, y: height - inset },
    { x: inset, y: height - inset },
  ];
}

/**
 * A line with the edge under it. `growing[k]` counts, up to place k along the line, where there is
 * edge that gets brighter in the direction (cos, sin). `fading` counts where it gets darker.
 */
interface Track {
  readonly line: Line;
  readonly cos: number;
  readonly sin: number;
  readonly growing: Uint16Array;
  readonly fading: Uint16Array;
}

interface Dots {
  readonly edges: EdgeMap;
  readonly on: Uint8Array;
}

/** Walks along the line and calls `visit` for every edge dot that belongs to it. */
function alongLine(
  { edges, on }: Dots,
  line: Line,
  near: number,
  visit: (place: number, x: number, y: number, way: number) => void,
): void {
  const { width, height, angle } = edges;
  const [cos, sin] = [Math.cos(line.angle), Math.sin(line.angle)];
  const reach = Math.ceil(Math.hypot(width, height) / 2);
  const startX = width / 2 + line.distance * cos;
  const startY = height / 2 + line.distance * sin;
  for (let place = 0; place <= reach * 2; place++) {
    const t = place - reach;
    for (let off = -near; off <= near; off++) {
      const x = Math.floor(startX - t * sin + off * cos);
      const y = Math.floor(startY + t * cos + off * sin);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      if (!on[i]) continue;
      const way = Math.cos(angle[i]! - line.angle);
      if (Math.abs(way) >= SAME_WAY) visit(place, x + 0.5, y + 0.5, way);
    }
  }
}

/**
 * Shifts and turns a line to fit the dots under it best. `way` is 1 to follow the dots that get
 * brighter along the line's normal and -1 for darker. A page and its shadow make one of each, side by side.
 */
function fitLine(dots: Dots, line: Line, way: 1 | -1, near: number): Line {
  const same: Spot[] = [];
  alongLine(dots, line, near, (_, x, y, dotWay) => {
    if (dotWay * way > 0) same.push({ x, y });
  });
  if (same.length < FEWEST_DOTS) return line;
  const x = same.reduce((sum, dot) => sum + dot.x, 0) / same.length;
  const y = same.reduce((sum, dot) => sum + dot.y, 0) / same.length;
  let [xx, xy, yy] = [0, 0, 0];
  for (const dot of same) {
    xx += (dot.x - x) ** 2;
    xy += (dot.x - x) * (dot.y - y);
    yy += (dot.y - y) ** 2;
  }
  let angle = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2;
  // Stay on the same side as before: a line has two normals.
  if (Math.cos(angle - line.angle) < 0) angle -= Math.PI;
  if (Math.abs(angle - line.angle) > 0.06) return line;
  const { width, height } = dots.edges;
  return { ...line, angle, distance: (x - width / 2) * Math.cos(angle) + (y - height / 2) * Math.sin(angle) };
}

function track(dots: Dots, line: Line): Track {
  const reach = Math.ceil(Math.hypot(dots.edges.width, dots.edges.height) / 2);
  const growing = new Uint16Array(reach * 2 + 2);
  const fading = new Uint16Array(reach * 2 + 2);
  alongLine(dots, line, NEAR, (place, _x, _y, way) => {
    if (way > 0) growing[place + 1] = 1;
    else fading[place + 1] = 1;
  });
  for (let i = 1; i < growing.length; i++) {
    growing[i]! += growing[i - 1]!;
    fading[i]! += fading[i - 1]!;
  }
  return { line, cos: Math.cos(line.angle), sin: Math.sin(line.angle), growing, fading };
}

/** The best unbroken-looking stretch of edge under a line: each pixel with edge adds one, and each gap takes one away. */
function bestStretch({ growing, fading }: Track): number {
  let best = 0;
  for (const counts of [growing, fading]) {
    let run = 0;
    for (let i = 1; i < counts.length; i++) {
      run = Math.max(0, run + (counts[i]! > counts[i - 1]! ? 1 : -1));
      best = Math.max(best, run);
    }
  }
  return best;
}

const peakTracks = (dots: Dots, board: VoteBoard, way: 1 | -1): Track[] =>
  findLines(board, PEAKS).map((line) => track(dots, fitLine(dots, fitLine(dots, line, way, ROUGHLY_NEAR), way, NEAR)));

/** Same line twice, after fitting. */
function isSameLine(a: Track, b: Track): boolean {
  const way = a.cos * b.cos + a.sin * b.sin;
  return Math.abs(way) > 0.9995 && Math.abs(a.line.distance - Math.sign(way) * b.line.distance) < 1.5;
}

interface Shape extends Candidate {
  readonly rank: number;
}

/** Where any two lines cross, measured from the middle, if that is a possible corner. */
function findCrossings(tracks: readonly Track[], width: number, height: number): (Spot | undefined)[] {
  const margin = OUTSIDE * Math.max(width, height);
  return tracks.flatMap((a) =>
    tracks.map((b): Spot | undefined => {
      const size = a.cos * b.sin - a.sin * b.cos;
      if (Math.abs(size) < SHARPEST) return undefined;
      const x = (a.line.distance * b.sin - b.line.distance * a.sin) / size;
      const y = (b.line.distance * a.cos - a.line.distance * b.cos) / size;
      return Math.abs(x) > width / 2 + margin || Math.abs(y) > height / 2 + margin ? undefined : { x, y };
    }),
  );
}

/** A possible side of a page: the part of a line between two corners. */
interface Side {
  readonly track: Track;
  readonly from: Spot;
  readonly to: Spot;
  readonly length: number;
  /** The share of it with edge that gets brighter along the line's normal, and darker. */
  readonly growing: number;
  readonly fading: number;
}

function sideBetween(track: Track, from: Spot, to: Spot, reach: number): Side {
  const a = from.y * track.cos - from.x * track.sin + reach;
  const b = to.y * track.cos - to.x * track.sin + reach;
  const start = Math.max(0, Math.round(Math.min(a, b)) + CORNER_GAP);
  const end = Math.min(reach * 2 + 1, Math.round(Math.max(a, b)) - CORNER_GAP);
  const length = Math.max(1, end - start);
  const growing = Math.max(0, track.growing[end]! - track.growing[start]!) / length;
  const fading = Math.max(0, track.fading[end]! - track.fading[start]!) / length;
  return { track, from, to, length, growing, fading };
}

/** How good four sides are as a page, or undefined when they can't be one. They go around the shape in order. */
function judge(sides: readonly [Side, Side, Side, Side], width: number, height: number): Shape | undefined {
  const [p, q, r, s] = [sides[0].from, sides[1].from, sides[2].from, sides[3].from];
  const area = Math.abs(areaOf([p, q, r, s]));
  if (area < SMALLEST_AREA * width * height) return undefined;
  const way = Math.sign(turn(p, q, r));
  if (turn(q, r, s) * way <= 0 || turn(r, s, p) * way <= 0 || turn(s, p, q) * way <= 0) return undefined;
  const x = (p.x + q.x + r.x + s.x) / 4;
  const y = (p.y + q.y + r.y + s.y) / 4;
  const total = sides[0].length + sides[1].length + sides[2].length + sides[3].length;
  /** The four shares, for a page that is brighter than the table or for one that is darker. */
  const shares = (isDark: boolean): [number, number, number, number] => {
    const share = ({ track: { cos, sin, line }, growing, fading }: Side): number =>
      x * cos + y * sin > line.distance !== isDark ? growing : fading;
    return [share(sides[0]), share(sides[1]), share(sides[2]), share(sides[3])];
  };
  const sum = (parts: readonly number[]): number => parts.reduce((all, part, i) => all + part * sides[i]!.length, 0) / total;
  const [bright, dark] = [shares(false), shares(true)];
  const isDark = sum(dark) - DARK_PAGE_PENALTY > sum(bright);
  const best = isDark ? dark : bright;
  const score = sum(best);
  if (score < WORTH_KEEPING) return undefined;
  const rank =
    score * (1 - WEAKEST_SIDE_WEIGHT) +
    Math.min(...best) * WEAKEST_SIDE_WEIGHT +
    SIZE_BONUS * Math.sqrt(area / (width * height)) -
    (isDark ? DARK_PAGE_PENALTY : 0);
  const place = (spot: Spot): Spot => ({
    x: Math.min(width, Math.max(0, spot.x + width / 2)),
    y: Math.min(height, Math.max(0, spot.y + height / 2)),
  });
  return { quad: [place(p), place(q), place(r), place(s)], score, sides: best, rank };
}

/** Tries every four lines that could be a page, and measures how much edge lies under each outline. */
function tryShapes(tracks: readonly Track[], width: number, height: number): Shape[] {
  const reach = Math.ceil(Math.hypot(width, height) / 2);
  const count = tracks.length;
  const shortest = SHORTEST_SIDE * Math.min(width, height);
  const crossings = findCrossings(tracks, width, height);
  const isOpposite = (a: Track, b: Track): boolean => Math.abs(a.cos * b.cos + a.sin * b.sin) > Math.cos(MOST_LEAN);
  const shapes: Shape[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (!isOpposite(tracks[i]!, tracks[j]!)) continue;
      // Lines that join these two with at least a little edge on the way. Every shape is met twice,
      // once from each pair of opposite sides, so only the time with the lowest number counts.
      const joins: Side[] = [];
      for (let k = i + 1; k < count; k++) {
        const from = crossings[i * count + k];
        const to = crossings[j * count + k];
        if (!from || !to || distance(from, to) < shortest) continue;
        const side = sideBetween(tracks[k]!, from, to, reach);
        if (Math.max(side.growing, side.fading) >= LEAST_EDGE) joins.push(side);
      }
      for (let a = 0; a < joins.length; a++) {
        for (let b = a + 1; b < joins.length; b++) {
          const [left, right] = [joins[a]!, joins[b]!];
          if (!isOpposite(left.track, right.track)) continue;
          if (distance(left.from, right.from) < shortest || distance(left.to, right.to) < shortest) continue;
          const first = sideBetween(tracks[i]!, left.from, right.from, reach);
          const second = sideBetween(tracks[j]!, right.to, left.to, reach);
          if (Math.max(first.growing, first.fading) < LEAST_EDGE || Math.max(second.growing, second.fading) < LEAST_EDGE) continue;
          const shape = judge([first, right, second, { ...left, from: left.to, to: left.from }], width, height);
          if (shape) shapes.push(shape);
        }
      }
    }
  }
  return shapes;
}

/** Turns the corners and their sides into the order top left, top right, bottom right, bottom left. */
function inOrder({ quad, score, sides }: Candidate): Candidate {
  const ordered = orderCorners(quad);
  const shareOf = (a: Spot, b: Spot): number => {
    const [i, j] = [quad.indexOf(a), quad.indexOf(b)];
    return sides[(i + 1) % 4 === j ? i : j]!;
  };
  const [p, q, r, s] = ordered;
  return { quad: ordered, score, sides: [shareOf(p, q), shareOf(q, r), shareOf(r, s), shareOf(s, p)] };
}

/** The best shapes that are clearly different from each other. `shapes` are sorted, best first. */
function pickDifferent(shapes: readonly Shape[], diagonal: number): Candidate[] {
  const kept: Candidate[] = [];
  for (const shape of shapes) {
    if (kept.length === MOST_CANDIDATES) break;
    const candidate = inOrder(shape);
    const isNew = kept.every(
      ({ quad }) => quad.reduce((sum, corner, i) => sum + distance(corner, candidate.quad[i]!), 0) / 4 > SAME_SHAPE * diagonal,
    );
    if (isNew) kept.push(candidate);
  }
  return kept;
}

/**
 * The lines with the most real edge under them. Dense text makes high peaks from dots that happen
 * to be in a row but don't run along it, so the lines come from a count where a dot only backs
 * lines it runs along.
 */
function pickTracks(dots: Dots): Track[] {
  const [growing, fading] = castOwnVotes(dots.on, dots.edges);
  return [...peakTracks(dots, growing, 1), ...peakTracks(dots, fading, -1)]
    .map((found) => ({ found, stretch: bestStretch(found) }))
    .sort((a, b) => b.stretch - a.stretch)
    .map(({ found }) => found)
    .reduce<Track[]>((kept, next) => {
      const sameWay = kept.filter((other) => Math.abs(next.cos * other.cos + next.sin * other.sin) > ONE_WAY);
      const isWanted = kept.length < LINES && sameWay.length < LINES_ONE_WAY && !sameWay.some((other) => isSameLine(next, other));
      return isWanted ? [...kept, next] : kept;
    }, []);
}

/** Puts a fitted line on the board everyone sees: its angle back between 0 and π, and the votes it got there. */
function withVotes(board: VoteBoard, line: Line): Line {
  const turns = Math.floor(line.angle / Math.PI);
  const placed = { angle: line.angle - turns * Math.PI, distance: turns % 2 === 0 ? line.distance : -line.distance, votes: 0 };
  return { ...placed, votes: votesFor(board, placed) };
}

interface Search {
  readonly cutoff: number;
  readonly on: Uint8Array;
  readonly tracks: readonly Track[];
  readonly shapes: readonly Shape[];
}

/** Looks for lines and shapes among the edges above one cut-off. */
function searchAbove(edges: EdgeMap, cutoff: number): Search {
  const on = edgesAbove(edges, cutoff);
  const tracks = pickTracks({ edges, on });
  const shapes = tryShapes(tracks, edges.width, edges.height).sort((a, b) => b.rank - a.rank);
  return { cutoff, on, tracks, shapes };
}

const bestRank = ({ shapes }: Search): number => shapes[0]?.rank ?? 0;

/** Searches above the usual cut-off, and again below it when part of the border may be fainter than that. */
function searchTwice(edges: EdgeMap): Search {
  const usual = pickCutoff(edges);
  const first = searchAbove(edges, usual);
  const weakest = Math.min(...(first.shapes[0]?.sides ?? [0]));
  const lower = Math.max(FAINTEST_CUTOFF, Math.round(usual * LOOK_AGAIN));
  if (weakest >= COMPLETE_SIDE || lower >= usual) return first;
  const second = searchAbove(edges, lower);
  return bestRank(second) > bestRank(first) + CLEARLY_BETTER ? second : first;
}

/** The whole search, on the small copy: edges, votes, lines, shapes. */
export function findPage(small: Pixels): Finding {
  const { width, height } = small;
  const edges = findEdges(toGray(small));
  const { cutoff, on, tracks, shapes } = searchTwice(edges);
  const board = castVotes(on, width, height);
  const lines = tracks.map(({ line }) => withVotes(board, line));
  const candidates = pickDifferent(shapes, Math.hypot(width, height));
  const best = candidates[0];
  const isSure = best !== undefined && best.score >= SURE.score && Math.min(...best.sides) >= SURE.weakestSide;
  return { small, edges, cutoff, board, lines, candidates, isSure };
}
