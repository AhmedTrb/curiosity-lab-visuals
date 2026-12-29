import { MathsFigure } from './maths-figure';
import { compareRuns, type Run } from './maths-runs';
import type { Finding, Quad } from './types';

const SIDES = ["The page's top border", "The page's right border", "The page's bottom border", "The page's left border"] as const;
/** Room above the highest point, so that its line isn't cut. */
const HEADROOM = 1.05;

export class LongestRunFigure extends MathsFigure {
  protected show(finding: Finding, corners: Quad) {
    const { border, text } = compareRuns(finding, corners);
    const highest = Math.max(1, border.longest, text?.longest ?? 0) * HEADROOM;
    this.#fill('border', SIDES[border.side], border, highest);
    this.find<HTMLElement>('[data-part="text"]').hidden = !text;
    if (text) this.#fill('text', 'A line through the text', text, highest);
  }

  #fill(part: 'border' | 'text', name: string, { line, scores, longest }: Run, highest: number) {
    this.setText(`${part}-name`, name);
    this.setText(`${part}-votes`, `${line.votes} votes`);
    this.setText(`${part}-longest`, `best score ${longest}`);
    const points = scores.map((score, i) => `${((i / scores.length) * 100).toFixed(2)} ${(100 - (score / highest) * 100).toFixed(2)}`);
    this.find(`[data-part="${part}"] path`).setAttribute('d', points.length > 0 ? `M${points.join('L')}` : '');
  }
}
