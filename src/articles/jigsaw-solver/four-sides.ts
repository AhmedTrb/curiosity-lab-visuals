import type { Frame } from '../../lib/canvas-figure';
import { StepScene, type Step } from '../../lib/step-scene';
import { drawBends, drawCorners, drawMask, drawOutline, drawScan, drawSides, paintMask, type ScanData } from './four-sides-drawing';
import { aboutPiece, HERO, stepsFor } from './four-sides-steps';
import { inSpace, ringOf } from './piece-drawing';
import { loadPicture, loadPuzzle, puzzleProblem } from './puzzle-data';
import type { Look, ScannedPiece, SmallPuzzle } from './types';

const STAGES = [drawScan, drawMask, drawOutline, drawBends, drawCorners, drawSides];
const SVG = 'http://www.w3.org/2000/svg';

/** One scan becomes four sides. The reader can then send other pieces through the same steps. The markup is in FourSides.astro. */
export class FourSides extends StepScene {
  protected steps: readonly Step[] = stepsFor(HERO);
  #look: Look | undefined;
  /** The piece to follow comes first. */
  #scans: readonly ScanData[] = [];
  #chosen = 0;

  protected override async load() {
    const puzzle = await loadPuzzle('small');
    const look: Look = { colour: (name) => this.colour(name), font: getComputedStyle(this).fontFamily };
    const hero = puzzle.story.tab >> 2;
    const scanned = [...puzzle.scanned].sort((a, b) => Number(b.piece === hero) - Number(a.piece === hero));
    this.#scans = await Promise.all(scanned.map((one) => this.#prepare(puzzle, one, look)));
    this.#look = look;
    this.#showButtons();
    this.#choose(0);
  }

  async #prepare({ pieces }: SmallPuzzle, scanned: ScannedPiece, look: Look): Promise<ScanData> {
    const photo = await loadPicture(scanned.photo);
    const mask = Object.assign(document.createElement('canvas'), { width: photo.naturalWidth, height: photo.naturalHeight });
    const ctx = mask.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('This browser gave no canvas for the black and white picture');
    paintMask(ctx, photo, scanned, look);
    const { sides, kinds } = pieces[scanned.piece]!;
    return { scanned, photo, mask, sides, kinds };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  /** One button for each piece, with its shape on it. */
  #showButtons() {
    const buttons = this.#scans.map(({ sides, kinds }, i) => {
      const points = ringOf(sides);
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', `${left} ${top} ${Math.max(...xs) - left} ${Math.max(...ys) - top}`);
      svg.setAttribute('class', 'h-9 w-full fill-current');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`);
      svg.append(path);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'control flex min-w-0 flex-1 items-center px-1.5 py-1 sm:max-w-24';
      button.setAttribute('aria-label', `A piece with ${aboutPiece(kinds)}`);
      button.append(svg);
      button.addEventListener('click', () => this.#follow(i), { signal: this.signal });
      return button;
    });
    this.find('[data-part="pieces"]').replaceChildren(...buttons);
  }

  #choose(i: number) {
    const { scanned, kinds } = this.#scans[i]!;
    this.#chosen = i;
    this.steps = stepsFor({ bends: scanned.bends.length, kinds });
    this.querySelectorAll('[data-part="pieces"] button').forEach((button, k) => button.setAttribute('aria-pressed', String(k === i)));
  }

  /** The chosen piece goes through all the steps. */
  #follow(i: number) {
    this.#choose(i);
    // The end is where the middle button starts again from the first step.
    this.showEnd();
    if (this.prefersStill) return;
    this.find<HTMLButtonElement>('[data-part="play"]').click();
  }

  protected drawStep({ ctx, width, height }: Frame, step: number, progress: number) {
    const [data, look] = [this.#scans[this.#chosen], this.#look];
    if (data && look) inSpace(ctx, width, height, () => STAGES[step]!(ctx, data, progress, look));
  }
}
