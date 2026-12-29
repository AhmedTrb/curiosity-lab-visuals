import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { makePdf, subscribe } from './scan-store';
import type { Quad } from './types';
import { drawStage, type Colours } from './your-turn-pictures';
import { describeStage, fileName, isReady, STAGES, type Shown, type StageId } from './your-turn-stages';

/** How long the browser gets to save the file before its memory is given back. */
const KEEP_FILE_MS = 60_000;
const FADE_SPEED = 9;

/** Every step of the current scan in a row, the chosen one large, and the scan as a PDF. */
export class YourTurn extends CanvasFigure {
  #scan: Shown = { source: 'example', stage: 'opening', isMoved: false };
  #chosen: StageId = 'clean';
  #shown: StageId = 'photo';
  #before: { readonly stage: StageId; readonly scan: Shown } | undefined;
  #fade = 1;
  #isMaking = false;
  /** The page the message below the button is about. */
  #saved: Quad | undefined;

  protected override get canvas(): HTMLCanvasElement {
    return this.find('[data-part="large"]');
  }

  protected setup() {
    const { signal } = this;
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-stage]')) {
      button.addEventListener('click', () => this.#choose(button.dataset.stage as StageId), { signal });
    }
    this.find('[data-part="download"]').addEventListener('click', () => void this.#download(), { signal });
    const sizes = new ResizeObserver(() => this.#drawSteps());
    sizes.observe(this.find('[data-stage]'));
    signal.addEventListener('abort', () => sizes.disconnect());
    signal.addEventListener('abort', subscribe((scan) => this.#follow(scan)));
  }

  #follow(scan: Shown) {
    const isSamePhoto = scan.photo === this.#scan.photo;
    const before = this.#scan;
    // While corners move, the last pages stay until the next ones are ready.
    this.#scan = isSamePhoto ? { ...scan, flat: scan.flat ?? before.flat, clean: scan.clean ?? before.clean } : scan;
    if (scan.corners !== this.#saved && !this.#isMaking) this.setText('download', '');
    this.#drawSteps();
    this.#show(before);
  }

  #choose(stage: StageId) {
    this.#chosen = stage;
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-stage]')) {
      button.setAttribute('aria-pressed', String(button.dataset.stage === stage));
    }
    this.#show(this.#scan);
  }

  get #isBusy(): boolean {
    return this.#scan.stage !== 'ready';
  }

  /** Shows the chosen step, or the furthest one that is ready while the scanner works towards it. */
  #show(before: Shown) {
    const upTo = STAGES.slice(0, STAGES.findIndex(({ id }) => id === this.#chosen) + 1);
    const stage = upTo.findLast(({ id }) => isReady(id, this.#scan))?.id ?? 'photo';
    if (stage !== this.#shown || before.photo !== this.#scan.photo) {
      this.#before = before.photo ? { stage: this.#shown, scan: before } : undefined;
      this.#fade = 0;
    }
    this.#shown = stage;
    const isOpening = this.#scan.stage === 'opening' || this.#scan.stage === 'finding';
    const text = isOpening ? 'Looking for the page' : describeStage(stage, this.#scan);
    this.setText('stage', text);
    this.canvas.setAttribute('aria-label', `${STAGES.find(({ id }) => id === stage)?.name ?? ''}. ${text}`);
    this.#showButton();
  }

  #showButton() {
    const button = this.find('[data-part="download"]');
    button.setAttribute('aria-disabled', String(this.#isBusy || this.#isMaking || !this.#scan.clean));
    button.textContent = this.#isMaking ? 'Making the PDF' : 'Download PDF';
  }

  async #download() {
    const { corners } = this.#scan;
    if (this.#isBusy || this.#isMaking || !this.#scan.clean) return;
    this.#isMaking = true;
    this.#showButton();
    this.setText('download', 'Scanning again from the full-size photo.');
    let message: string;
    try {
      const pdf = await makePdf();
      const name = fileName(new Date());
      save(pdf, name);
      message = `Done. Look for ${name} in your downloads.`;
    } catch (error) {
      console.error('The PDF could not be made.', error);
      message = error instanceof Error ? error.message : "The PDF couldn't be made. Try again.";
    }
    this.#isMaking = false;
    this.#saved = corners;
    if (!this.isConnected) return;
    this.setText('download', message);
    this.#showButton();
  }

  get #colours(): Colours {
    return {
      paper: this.colour('paper'),
      edge: this.colour('sphere'),
      line: this.colour('north-south'),
      page: this.colour('ellipsoid'),
    };
  }

  #drawSteps() {
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-stage]')) {
      const canvas = button.querySelector('canvas');
      const pen = canvas?.getContext('2d');
      const id = button.dataset.stage as StageId;
      if (!canvas || !pen || canvas.clientWidth === 0) continue;
      const waits = !isReady(id, this.#scan);
      canvas.toggleAttribute('data-waiting', waits);
      if (waits) continue;
      const [width, height] = [canvas.clientWidth, canvas.clientHeight];
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
      pen.scale(devicePixelRatio, devicePixelRatio);
      drawStage(pen, id, this.#scan, { x: 0, y: 0, width, height }, this.#colours);
    }
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const room = { x: 0, y: 0, width, height };
    this.#fade = this.ease(this.#fade, 1, dt, FADE_SPEED);
    if (this.#before && this.#fade < 0.99) {
      ctx.globalAlpha = 1 - this.#fade;
      drawStage(ctx, this.#before.stage, this.#before.scan, room, this.#colours);
      ctx.globalAlpha = this.#fade;
    } else this.#before = undefined;
    drawStage(ctx, this.#shown, this.#scan, room, this.#colours);
    ctx.globalAlpha = 1;
  }
}

function save(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_FILE_MS);
}
