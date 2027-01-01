import { ArticlePreview } from '../../lib/article-preview';
import type { Frame } from '../../lib/canvas-figure';
import { drawGrowth } from './growth-drawing';
import { readingOrder } from './growth-loops';
import { planGrowth, viewOf, type GrowthPlan } from './growth-plan';
import { clamp, during, mix, placed } from './moves';
import { inSpace, SPACE } from './piece-drawing';
import { loadPicture, loadPuzzle } from './puzzle-data';
import type { Point } from './types';

const DURATION = 4.6;
/** Seconds: the last pieces join, the drawing moves closer, and the numbers appear. */
const MERGES = [0.2, 2.7] as const;
const CLOSER = [2.1, 2.9] as const;
const NUMBERS = [2.8, 4.2] as const;
const NUMBER_SECONDS = 0.3;
/** How many merges are still to come when the scene starts. */
const LAST_MERGES = 9;

const TABLE = { width: 300, height: 200 };
const SLOT_MARGIN = 38;
const FINISHED_ZOOM = 1.5;
const MIDDLE: Point = [SPACE.width / 2, SPACE.height / 2];

/** The last pieces of the small puzzle close their loops, and then the numbers on their backs run in order. */
export class JigsawPreview extends ArticlePreview {
  protected readonly duration = DURATION;
  #scene: { readonly plan: GrowthPlan; readonly image: HTMLImageElement; readonly rank: ReadonlyMap<number, number> } | undefined;

  protected async prepare() {
    const puzzle = await loadPuzzle('preview');
    this.#scene = {
      plan: planGrowth(puzzle, viewOf(puzzle, TABLE), SLOT_MARGIN),
      image: await loadPicture(puzzle.picture.src),
      rank: new Map(readingOrder(puzzle).map((piece, rank) => [piece, rank])),
    };
  }

  protected drawAt({ ctx, width, height }: Frame, time: number) {
    if (!this.#scene) return;
    const { plan, image, rank } = this.#scene;
    const all = plan.puzzle.merges.length;
    const stretch = { from: Math.max(0, all - LAST_MERGES), to: all, progress: clamp((time - MERGES[0]) / (MERGES[1] - MERGES[0])), overlap: 2.5 };
    const shown = (piece: number) => {
      const start = mix(...NUMBERS, rank.get(piece)! / rank.size);
      return during(time, start, start + NUMBER_SECONDS);
    };
    const camera = placed(MIDDLE, MIDDLE, 0, mix(1, FINISHED_ZOOM, during(time, ...CLOSER)));
    const look = { colour: (name: string) => this.colour(name), font: getComputedStyle(this.canvas).fontFamily };
    inSpace(ctx, width, height, () => {
      drawGrowth(ctx, plan, stretch, look, { camera, scans: { image, shown }, rings: 1 - during(time, ...CLOSER) });
    });
  }
}
