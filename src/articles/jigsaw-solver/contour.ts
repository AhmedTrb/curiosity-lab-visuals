import type { Point } from './types';

/** How far along the way from `a` to `b` the brightness passes the cut-off, from 0 to 1. */
export function crossing(a: number, b: number, cutoff: number): number {
  return (cutoff - a) / (b - a);
}

interface Piece { readonly to: string; readonly at: Point }

/**
 * The line where the brightness is exactly `cutoff`, drawn between the dots. The method is called marching squares:
 * it looks at four neighbouring dots at a time, and joins the places where their sides are crossed.
 * x counts columns and y counts rows. Bright dots are on the right of the line, so a bright spot is circled clockwise.
 * A closed line ends with its first point.
 */
export function levelLine(rows: readonly (readonly number[])[], cutoff: number): Point[][] {
  /** From each crossed side between two dots to the next one. */
  const steps = new Map<string, Piece>();
  for (let y = 0; y + 1 < rows.length; y++) {
    for (let x = 0; x + 1 < rows[y]!.length; x++) addSquare(rows, cutoff, x, y, steps);
  }

  const arrivals = new Set([...steps.values()].map(({ to }) => to));
  const lines: Point[][] = [];
  const walk = (start: string) => {
    const line: Point[] = [];
    let here = start;
    for (let step = steps.get(here); step; step = steps.get(here)) {
      line.push(step.at);
      steps.delete(here);
      here = step.to;
    }
    line.push(here === start ? line[0]! : placeOf(rows, cutoff, here));
    lines.push(line);
  };
  // Lines that come in over the border first. What is left goes round in circles.
  [...steps.keys()].filter((side) => !arrivals.has(side)).forEach(walk);
  while (steps.size > 0) walk(steps.keys().next().value!);
  return lines;
}

/** The point on a side, which is named by its first dot and by its direction. */
function placeOf(rows: readonly (readonly number[])[], cutoff: number, side: string): Point {
  const [x, y, direction] = side.split(' ');
  const [column, row] = [Number(x), Number(y)];
  const here = rows[row]![column]!;
  return direction === 'across'
    ? [column + crossing(here, rows[row]![column + 1]!, cutoff), row]
    : [column, row + crossing(here, rows[row + 1]![column]!, cutoff)];
}

function addSquare(rows: readonly (readonly number[])[], cutoff: number, x: number, y: number, steps: Map<string, Piece>) {
  // Clockwise from the top left. Side k lies between corner k and the next one.
  const corners = [rows[y]![x]!, rows[y]![x + 1]!, rows[y + 1]![x + 1]!, rows[y + 1]![x]!];
  const sides = [`${x} ${y} across`, `${x + 1} ${y} down`, `${x} ${y + 1} across`, `${x} ${y} down`];
  const isBright = corners.map((value) => value > cutoff);
  const isCrossed = (k: number) => isBright[k] !== isBright[(k + 1) % 4];
  // With two bright corners opposite each other, the middle decides whether they belong together.
  const isJoined = [0, 1, 2, 3].every(isCrossed) && corners.reduce((sum, value) => sum + value, 0) / 4 > cutoff;

  for (let k = 0; k < 4; k++) {
    // The line leaves a run of bright corners behind its last one, and ends before its first one.
    if (!isBright[k] || !isCrossed(k)) continue;
    let end = (k + 3) % 4;
    if (isJoined) end = (k + 1) % 4;
    else while (!isCrossed(end)) end = (end + 3) % 4;
    steps.set(sides[k]!, { to: sides[end]!, at: placeOf(rows, cutoff, sides[k]!) });
  }
}
