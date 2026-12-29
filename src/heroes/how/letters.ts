import type { LetterName } from './words';

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Every letter is this tall. All shapes are in these units, from the letter's own top left corner. */
export const TALL = 14;
export const WIDTHS: Readonly<Record<LetterName, number>> = { H: 8, O: 9.5, W: 12.5, '?': 8 };

/** The middle of the W's strokes, which the light follows. */
export const FIBRE: readonly Spot[] = [
  { x: 1.45, y: -0.6 }, { x: 3.8, y: 13.2 }, { x: 6.25, y: 3.9 }, { x: 8.7, y: 13.2 }, { x: 11.05, y: -0.6 },
];

const arc = (centre: Spot, radius: number, from: number, to: number, pieces = 28): Spot[] =>
  Array.from({ length: pieces + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / pieces) * Math.PI) / 180;
    return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
  });

/** The middle of the question mark's hook, from the short leg over the top to the long leg. */
export const HOOK: readonly Spot[] = [
  { x: 1.4, y: 6 },
  { x: 1.4, y: 5 },
  ...arc({ x: 4, y: 4.05 }, 2.6, 180, 420),
  // Bends the other way with the same roundness, and meets the first bend without a corner.
  ...arc({ x: 6.6, y: 8.55 }, 2.6, 240, 180, 12),
  { x: 4, y: 9.4 },
  { x: 4, y: 10.35 },
];
export const HOOK_WIDTH = 2.8;
export const DOT = { x: 4, y: 12.6, radius: 1.4 } as const;

/** The outline of a band that follows a line. */
export function ribbon(line: readonly Spot[], width: number): Spot[] {
  const side = (sign: 1 | -1) =>
    line.map(({ x, y }, i) => {
      const before = line[Math.max(0, i - 1)]!;
      const after = line[Math.min(line.length - 1, i + 1)]!;
      const long = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      const reach = (sign * width) / 2 / long;
      return { x: x - (after.y - before.y) * reach, y: y + (after.x - before.x) * reach };
    });
  return [...side(1), ...side(-1).reverse()];
}

export interface Placed {
  readonly name: LetterName;
  /** Top left corner, in pixels. */
  readonly x: number;
  readonly y: number;
}

export interface Layout {
  readonly letters: readonly Placed[];
  /** Pixels per unit. */
  readonly unit: number;
  readonly dot: Spot & { readonly radius: number };
}

const GAP = 0.9;
const ROW_GAP = 1.3;
/** Narrower than this, compared with its height, the word goes on two lines. */
const ONE_LINE_FROM = 1.35;

/** Fits HOW? into a space, on one line or two. */
export function layOut(width: number, height: number, margin: number): Layout {
  const rows: LetterName[][] = width / height > ONE_LINE_FROM ? [['H', 'O', 'W', '?']] : [['H', 'O'], ['W', '?']];
  const wide = (row: LetterName[]) => row.reduce((sum, name) => sum + WIDTHS[name], 0) + GAP * (row.length - 1);
  const widest = Math.max(...rows.map(wide));
  const tall = rows.length * TALL + (rows.length - 1) * ROW_GAP;
  const unit = Math.min((width - margin * 2) / widest, (height - margin) / tall);
  const top = (height - tall * unit) / 2;
  const left = (width - widest * unit) / 2;
  const letters = rows.flatMap((row, r) => {
    let x = left;
    return row.map((name): Placed => {
      const placed = { name, x, y: top + r * (TALL + ROW_GAP) * unit };
      x += (WIDTHS[name] + GAP) * unit;
      return placed;
    });
  });
  const mark = letters[3]!;
  return { letters, unit, dot: { x: mark.x + DOT.x * unit, y: mark.y + DOT.y * unit, radius: DOT.radius * unit } };
}

/** The letter at a spot, counting its whole box, so that gaps inside a letter belong to it. */
export function letterAt({ letters, unit }: Layout, { x, y }: Spot): LetterName | undefined {
  return letters.find(
    (letter) => x >= letter.x && x <= letter.x + WIDTHS[letter.name] * unit && y >= letter.y && y <= letter.y + TALL * unit,
  )?.name;
}

/** The text as the ones and zeros a computer sends, eight for each letter. */
export const toBits = (text: string): string =>
  [...text].map((letter) => letter.charCodeAt(0).toString(2).padStart(8, '0')).join('');

/** Lengths of light, dark, light, dark… for a repeating message. It starts at the first flash. */
export function flashes(bits: string): number[] {
  const start = bits.indexOf('01') + 1;
  const turned = bits.slice(start) + bits.slice(0, start);
  return (turned.match(/1+|0+/g) ?? []).map((run) => run.length);
}
