import { toGray } from './edges';
import { MathsFigure, written } from './maths-figure';
import type { Finding, Quad, Spot } from './types';
import { HARRIS_K, measureSlopes, scoreOf, sumWindows, type WindowSums } from './harris';

interface Known {
  readonly finding: Finding;
  readonly sums: WindowSums;
}

/** The window adds up 49 pixels, 49 times over, so dividing by this gives an average pixel. */
const PIXELS = 49 * 49;
const PAPER_AT = 0.5;

const mix = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The numbers in M and the score R, at three places of the reader's photo. */
export class CornerSumFigure extends MathsFigure {
  #known: Known | undefined;

  protected show(finding: Finding, corners: Quad) {
    if (this.#known?.finding !== finding) this.#known = { finding, sums: sumWindows(measureSlopes(toGray(finding.small))) };
    const { sums } = this.#known;
    const i = this.#pick(finding, corners, sums);
    const [xx, xy, yy] = [sums.acrossAcross[i]! / PIXELS, sums.acrossDown[i]! / PIXELS, sums.downDown[i]! / PIXELS];
    const half = (xx + yy) / 2;
    const reach = Math.hypot((xx - yy) / 2, xy);
    const [big, small] = [half + reach, Math.max(0, half - reach)];
    const score = scoreOf(xx, xy, yy);
    this.setText('xx', written(xx, 1));
    this.setText('xy', written(xy, 1));
    this.setText('xy-again', written(xy, 1));
    this.setText('yy', written(yy, 1));
    this.setText('big', written(big, 1));
    this.setText('small', written(small, 1));
    this.setText('score', `${written(big, 1)} × ${written(small, 1)} − ${HARRIS_K} × ${written(big + small, 1)}² = ${written(score, 1)}`);
    this.setText(
      'verdict',
      score < -0.5
        ? 'Below zero, so this is an edge.'
        : score > 0.5
          ? 'Well above zero, so this is a corner.'
          : 'Close to zero, so nothing happens here.',
    );
  }

  /** The best example of the chosen place: on a corner or a side, or the calmest spot inside the page. */
  #pick({ small: { width, height } }: Finding, corners: Quad, { acrossAcross: xx, acrossDown: xy, downDown: yy }: WindowSums): number {
    const middle = mix(mix(corners[0], corners[1], 0.5), mix(corners[3], corners[2], 0.5), PAPER_AT);
    const near = (spot: Spot, reach: number): number[] => {
      const found: number[] = [];
      for (let y = Math.max(5, Math.floor(spot.y) - reach); y <= Math.min(height - 6, spot.y + reach); y++) {
        for (let x = Math.max(5, Math.floor(spot.x) - reach); x <= Math.min(width - 6, spot.x + reach); x++) found.push(y * width + x);
      }
      return found;
    };
    const score = (i: number): number => scoreOf(xx[i]!, xy[i]!, yy[i]!);
    const lowest = (places: readonly number[], value: (i: number) => number): number =>
      places.reduce((best, i) => (value(i) < value(best) ? i : best), places[0] ?? 0);
    if (this.choice === 'corner') return lowest(near(corners[0], 3), (i) => -score(i));
    if (this.choice === 'side') return lowest(near(mix(corners[0], corners[3], 0.3), 3), score);
    return lowest(near(middle, Math.round(width / 10)), (i) => xx[i]! + yy[i]!);
  }
}
