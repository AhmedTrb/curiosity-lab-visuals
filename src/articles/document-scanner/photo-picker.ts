import { openExample, openPhoto, subscribe } from './scan-store';
import type { Scan } from './types';

const carriesFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false;

function doubtAbout({ stage, finding, isMoved }: Scan): string {
  if (stage === 'opening' || stage === 'finding' || !finding || finding.isSure || isMoved) return '';
  return finding.candidates.length > 0
    ? "I'm not sure I found the right page. This is my best guess."
    : "I couldn't find a page in this photo.";
}

/** Several pickers can be on one page. They all follow the same scan. */
export class PhotoPicker extends HTMLElement {
  #abort = new AbortController();

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    const input = this.#find<HTMLInputElement>('input');
    const example = this.#find<HTMLButtonElement>('[data-part="example"]');
    const choose = this.#find<HTMLButtonElement>('[data-part="choose"]');

    choose.addEventListener('click', () => input.click(), { signal });
    input.addEventListener(
      'change',
      () => {
        const file = input.files?.[0];
        if (file) this.#open(file);
        // Without this, choosing the same file again would do nothing.
        input.value = '';
      },
      { signal },
    );
    example.addEventListener(
      'click',
      () => {
        this.#speak();
        openExample();
        // This button is about to disappear, so the keyboard needs somewhere to stay.
        choose.focus({ preventScroll: true });
      },
      { signal },
    );
    this.#acceptDrops(signal);
    signal.addEventListener('abort', subscribe((scan) => this.#show(scan)));
  }

  disconnectedCallback() {
    this.#abort.abort();
  }

  #open(file: File) {
    this.#speak();
    void openPhoto(file);
  }

  /** Only the picker used last reads its messages out loud. */
  #speak() {
    document.querySelectorAll<PhotoPicker>(this.localName).forEach((picker) => {
      picker.#find('[data-part="message"]').setAttribute('aria-live', picker === this ? 'polite' : 'off');
    });
  }

  #show(scan: Scan) {
    const doubt = doubtAbout(scan);
    const message = this.#find('[data-text="message"]');
    const text = scan.problem ?? doubt;
    if (message.textContent !== text) message.textContent = text;
    this.querySelector('[data-part="fix"]')?.toggleAttribute('hidden', scan.problem !== undefined || doubt === '');
    this.#find('[data-part="example"]').classList.toggle('invisible', scan.source === 'example');
  }

  #acceptDrops(signal: AbortSignal) {
    const zone = this.closest<HTMLElement>('[data-photo-drop]') ?? this;
    const mark = (isOver: boolean) => zone.toggleAttribute('data-dropping', isOver);
    document.addEventListener(
      'dragover',
      (event) => {
        if (!carriesFiles(event) || !event.dataTransfer) return;
        const isOver = zone.contains(event.target as Node);
        mark(isOver);
        // Stops a file that misses the picture from replacing the whole page.
        if (!event.defaultPrevented) event.dataTransfer.dropEffect = 'none';
        event.preventDefault();
        if (isOver) event.dataTransfer.dropEffect = 'copy';
      },
      { signal },
    );
    document.addEventListener('dragleave', (event) => !event.relatedTarget && mark(false), { signal });
    document.addEventListener(
      'drop',
      (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        mark(false);
        const file = event.dataTransfer?.files[0];
        if (file && zone.contains(event.target as Node)) this.#open(file);
      },
      { signal },
    );
  }

  #find<T extends Element>(selector: string): T {
    const element = this.querySelector<T>(selector);
    if (!element) throw new Error(`${this.localName}: missing element "${selector}"`);
    return element;
  }
}
