import { MathsFigure, written } from './maths-figure';
import { patchAt, pickPlaces, smoothed, sobel, SOBEL_TO_JUMP, type Places } from './maths-edges';
import type { Finding, Gray, Quad, Spot } from './types';

/** Above this brightness, dark digits are easier to read than light ones. */
const DARK_TEXT_FROM = 120;

export class SobelSumFigure extends MathsFigure {
  #known: { readonly finding: Finding; readonly gray: Gray } | undefined;

  protected show(finding: Finding, corners: Quad) {
    if (this.#known?.finding !== finding) this.#known = { finding, gray: smoothed(finding) };
    const { gray } = this.#known;
    const spot = pickPlaces(finding, gray, corners)[this.choice as keyof Places];
    const patch = patchAt(gray, spot.x, spot.y);
    const { right, left, below, above, across, down, together, jump } = sobel(patch);

    const cells = this.find('[data-part="patch"]');
    cells.setAttribute('aria-label', `Brightness of the nine pixels, row by row: ${patch.join(', ')}`);
    patch.forEach((value, i) => {
      const cell = cells.children[i] as HTMLElement;
      cell.textContent = String(value);
      cell.style.background = `rgb(${value} ${value} ${value})`;
      cell.style.color = `var(--color-${value > DARK_TEXT_FROM ? 'paper' : 'ink'})`;
    });
    this.setText('across', `${right} − ${left} = ${written(across)}`);
    this.setText('down', `${below} − ${above} = ${written(down)}`);
    this.setText('strength', `√(${Math.abs(across)}² + ${Math.abs(down)}²) = ${written(together)}`);
    this.setText('angle', together < 1 ? 'no angle, it’s flat' : `θ = ${written((Math.atan2(down, across) * 180) / Math.PI)}°`);
    this.setText('jump', `${written(together)} × ${SOBEL_TO_JUMP.toFixed(3)} = ${written(jump)}`);
    const isEdge = jump >= finding.cutoff;
    this.setText(
      'verdict',
      isEdge
        ? `More than ${finding.cutoff}, so it's an edge. The scanner chose that cut-off from how grainy this photo is.`
        : `Less than ${finding.cutoff}, so there's no edge here. The scanner chose that cut-off from how grainy this photo is.`,
    );
    this.#drawAround(gray, spot);
  }

  #drawAround({ width, height, data }: Gray, { x, y }: Spot) {
    const canvas = this.find<HTMLCanvasElement>('canvas');
    const pen = canvas.getContext('2d');
    if (!pen) return;
    const reach = (canvas.width - 1) / 2;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height) continue;
        const value = data[(y + dy) * width + x + dx]!;
        // The nine pixels stand out, and the ones around them step back.
        const light = Math.max(Math.abs(dx), Math.abs(dy)) <= 1 ? 1 : 0.45;
        pen.fillStyle = `rgb(${value * light} ${value * light} ${value * light})`;
        pen.fillRect(dx + reach, dy + reach, 1, 1);
      }
    }
  }
}
