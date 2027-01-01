import type { LargePuzzle, PreviewPuzzle, Puzzle, SmallPuzzle } from './types';

/** Everything that was made from the scans. The page also builds without these files. */
const FILES = import.meta.glob<{ default: unknown }>('./puzzles/*.json');
type FileName = Puzzle['name'] | 'preview';
const pathOf = (name: string) => `./puzzles/${name}.json`;

/** This copy of the site doesn't have the file with the scanned pieces. */
export class MissingPuzzle extends Error {
  constructor(name: string) {
    super(`The file puzzles/${name}.json is missing, so there are no pieces to draw.`);
    this.name = 'MissingPuzzle';
  }
}

export function hasPuzzle(name: FileName): boolean {
  return pathOf(name) in FILES;
}

export function loadPuzzle(name: 'small'): Promise<SmallPuzzle>;
export function loadPuzzle(name: 'large'): Promise<LargePuzzle>;
export function loadPuzzle(name: 'preview'): Promise<PreviewPuzzle>;
export async function loadPuzzle(name: FileName): Promise<PreviewPuzzle> {
  const load = FILES[pathOf(name)];
  if (!load) throw new MissingPuzzle(name);
  return (await load()).default as PreviewPuzzle;
}

/** What to tell the reader when loading has failed. */
export function puzzleProblem(error: unknown): string {
  return error instanceof MissingPuzzle
    ? "The scans of this puzzle aren't part of this copy of the site, so there is no picture."
    : "The puzzle pieces couldn't be downloaded, so there is no picture. Check your connection and reload the page.";
}

/** Gets a picture ready to draw, such as `puzzle.picture.src`. */
export async function loadPicture(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
