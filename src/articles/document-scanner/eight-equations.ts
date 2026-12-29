import { applyHomography, type Homography } from './homography';
import { cornerEquations, PAGE_CORNERS, solve } from './maths-corners';
import { MathsFigure, written } from './maths-figure';
import type { Finding, Quad, Spot } from './types';

const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'] as const;

const place = ({ x, y }: Spot): string => `(${written(x)}, ${written(y)})`;
const atPlace = ({ x, y }: Spot): Spot => ({ x: Math.round(x), y: Math.round(y) });

export class EightEquationsFigure extends MathsFigure {
  protected show(_finding: Finding, corners: Quad) {
    const chosen = Number(this.choice);
    // Whole pixels, so that the reader can check the numbers.
    const photo: Quad = [atPlace(corners[0]), atPlace(corners[1]), atPlace(corners[2]), atPlace(corners[3])];
    const equations = cornerEquations(photo);
    this.querySelectorAll('tbody tr').forEach((row, i) => {
      const { factors, total } = equations[i]!;
      row.toggleAttribute('data-on', Math.floor(i / 2) === chosen);
      [...factors, total].forEach((value, k) => {
        row.children[k]!.textContent = written(value);
      });
    });
    this.setText('pair', `${NAMES[chosen]}: page ${place(PAGE_CORNERS[chosen]!)} goes to photo ${place(photo[chosen]!)}, counted from the photo's top left.`);

    const solved = solve(equations);
    const cells = this.find('[data-part="solved"]').children;
    if (!solved) {
      this.setText('check', "These corners don't settle the eight numbers.");
      return;
    }
    // a to f are in pixels. g and h are small, so they need decimals.
    solved.forEach((value, i) => {
      cells[i]!.textContent = written(value, i < 6 ? 0 : 2);
    });
    const map: Homography = [solved[0]!, solved[1]!, solved[2]!, solved[3]!, solved[4]!, solved[5]!, solved[6]!, solved[7]!, 1];
    const middle = applyHomography(map, { x: 0.5, y: 0.5 });
    const average = { x: photo.reduce((sum, { x }) => sum + x, 0) / 4, y: photo.reduce((sum, { y }) => sum + y, 0) / 4 };
    this.setText(
      'check',
      `The bottom row is the solution. With it, any spot can be looked up. The middle of the page, (0.5, 0.5), is at ${place(middle)} in the photo. Stretch would take the average of the corners, ${place(average)}, and miss.`,
    );
  }
}
