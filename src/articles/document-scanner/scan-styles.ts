import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { applyLook, RANGES, type Look, type Style } from './page-styles';
import { fileName } from './pdf';
import { fitInside } from './pictures';
import { hasNoPage, makePdf, NO_PAGE_WORDS, subscribe } from './scan-store';
import type { Pixels, Scan } from './types';

const WIPE_SPEED = 5;
/** How long the browser gets to save the file before its memory is given back. */
const KEEP_FILE_MS = 60_000;
const ORIGINAL_WORDS = 'The flat page, exactly as the camera saw it. The shadow is still there.';
/** Around the text above the slider. */
const LABELS: Readonly<Record<Exclude<Style, 'original'>, readonly [string, string, string]>> = {
  bw: ['Darker than', '', 'turns black'],
  enhanced: ['Strength', '%', ''],
};

/** One flat page in the three styles a scanning app offers, with a slider for each, and as a PDF. */
export class ScanStyles extends CanvasFigure {
  #scan: Scan | undefined;
  /** The last finished page. It stays while the corners move. */
  #page: { readonly flat: Pixels; readonly clean: Pixels } | undefined;
  #style: Style = 'enhanced';
  /** Each style remembers where its slider was left. */
  #amounts: Readonly<Record<Style, number>> = { original: 0, bw: RANGES.bw.start, enhanced: RANGES.enhanced.start };
  /** The page as chosen, redrawn only when something about it changed. */
  #picture = document.createElement('canvas');
  #isStale = true;
  /** The style before, while the new one wipes over it. */
  #before: HTMLCanvasElement | undefined;
  #wipe = 1;
  #isMaking = false;

  protected setup() {
    const { signal } = this;
    this.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((button) =>
      button.addEventListener('click', () => this.#choose(button.dataset.style as Style), { signal }),
    );
    this.#slider.addEventListener('input', () => this.#adjust(Number(this.#slider.value)), { signal });
    this.#button.addEventListener('click', () => void this.#download(), { signal });
    signal.addEventListener('abort', subscribe((scan) => this.#follow(scan)));
  }

  get #button(): HTMLButtonElement {
    return this.find('[data-part="download"]');
  }

  get #slider(): HTMLInputElement {
    return this.find('[data-slider="amount"]');
  }

  get #look(): Look {
    return { style: this.#style, amount: this.#amounts[this.#style] };
  }

  get #canDownload(): boolean {
    return this.#page !== undefined && !this.#isMaking && this.#scan?.stage === 'ready';
  }

  #follow(scan: Scan) {
    const before = this.#scan;
    this.#scan = scan;
    if (scan.photo !== before?.photo) this.#page = undefined;
    if (scan.corners !== before?.corners) this.#forgetMessage();
    if (scan.flat && scan.clean && scan.clean.page !== this.#page?.clean) {
      this.#page = { flat: scan.flat.page, clean: scan.clean.page };
      this.#before = undefined;
      this.#isStale = true;
    }
    this.#describe();
  }

  #choose(style: Style) {
    if (style === this.#style) return;
    if (this.#page) {
      this.#refresh();
      this.#before = this.#picture;
      this.#picture = document.createElement('canvas');
      this.#wipe = 0;
    }
    this.#style = style;
    this.#isStale = true;
    this.#forgetMessage();
    this.#describe();
  }

  #adjust(amount: number) {
    this.#amounts = { ...this.#amounts, [this.#style]: amount };
    this.#isStale = true;
    this.#forgetMessage();
    this.#describe();
  }

  /** The message is about the last file, which no longer matches the picture. */
  #forgetMessage() {
    if (!this.#isMaking) this.setText('download', '');
  }

  #describe() {
    this.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.style === this.#style)),
    );
    this.#describeSlider();
    this.setText('words', this.#words());
    this.#button.setAttribute('aria-disabled', String(!this.#canDownload));
    this.#button.textContent = this.#isMaking ? 'Making the PDF' : 'Download PDF';
  }

  #describeSlider() {
    const { style, amount } = this.#look;
    this.find('[data-part="amount"]').classList.toggle('invisible', style === 'original');
    if (style === 'original') return;
    const [before, unit, after] = LABELS[style];
    this.setText('before', before);
    this.setText('amount', `${amount}${unit}`);
    this.setText('after', after);
    // The ends come first, or the browser would clip the value to the old ones.
    this.#slider.min = String(RANGES[style].min);
    this.#slider.max = String(RANGES[style].max);
    this.#slider.value = String(amount);
  }

  #words(): string {
    if (!this.#page || !this.#scan) return 'Getting the page ready.';
    if (hasNoPage(this.#scan)) return NO_PAGE_WORDS;
    if (this.#style === 'original') return ORIGINAL_WORDS;
    if (this.#style === 'bw') return 'The light is divided out first, so one cut-off works. Slide up to keep paler ink, and down to drop smudges.';
    return this.#amounts.enhanced > 100
      ? 'All the light is divided out, and the ink is made darker too.'
      : 'The light is divided out, and the colours stay. Slide down to keep some of the shadow, or past 100% for darker ink.';
  }

  async #download() {
    if (!this.#canDownload) return;
    this.#isMaking = true;
    this.#describe();
    this.setText('download', 'Scanning again from the full-size photo.');
    let message: string;
    try {
      const pdf = await makePdf(this.#look);
      const name = fileName(new Date());
      save(pdf, name);
      message = `Done. Look for ${name} in your downloads.`;
    } catch (error) {
      console.error('The PDF could not be made.', error);
      message = error instanceof Error ? error.message : "The PDF couldn't be made. Try again.";
    }
    this.#isMaking = false;
    if (!this.isConnected) return;
    this.setText('download', message);
    this.#describe();
  }

  #refresh() {
    if (!this.#page || !this.#isStale) return;
    this.#isStale = false;
    const { width, height, data } = applyLook(this.#page.flat, this.#page.clean, this.#look);
    if (this.#picture.width !== width) this.#picture.width = width;
    if (this.#picture.height !== height) this.#picture.height = height;
    this.#picture.getContext('2d')?.putImageData(new ImageData(data, width, height), 0, 0);
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    if (!this.#page) return;
    this.#refresh();
    this.#wipe = this.ease(this.#wipe, 1, dt, WIPE_SPEED);
    if (this.#wipe > 0.995) this.#before = undefined;
    ctx.imageSmoothingQuality = 'high';
    const box = fitInside(this.#picture, { x: 0, y: 0, width, height });
    if (!this.#before) {
      ctx.drawImage(this.#picture, box.x, box.y, box.width, box.height);
      return;
    }
    ctx.drawImage(this.#before, box.x, box.y, box.width, box.height);
    const reach = box.width * this.#wipe;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, reach, box.height);
    ctx.clip();
    ctx.drawImage(this.#picture, box.x, box.y, box.width, box.height);
    ctx.restore();
    ctx.fillStyle = this.colour('ellipsoid');
    ctx.fillRect(box.x + reach - 1.5, box.y, 3, box.height);
  }
}

function save(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_FILE_MS);
}
