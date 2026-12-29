import { subscribe } from './scan-store';
import type { Finding, Quad, Scan } from './types';

/** Numbers from the scan inside a closed <details>. They are only worked out once the reader opens it. */
export abstract class MathsFigure extends HTMLElement {
  #abort = new AbortController();
  #scan: Scan | undefined;
  #finding: Finding | undefined;
  #corners: Quad | undefined;

  /** The photo or its corners are new. */
  protected abstract show(finding: Finding, corners: Quad): void;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.querySelectorAll<HTMLButtonElement>('button[data-choice]').forEach((button) =>
      button.addEventListener('click', () => this.#choose(button), { signal }),
    );
    this.closest('details')?.addEventListener('toggle', () => this.#update(), { signal });
    signal.addEventListener('abort', subscribe((scan) => {
      this.#scan = scan;
      this.#update();
    }));
  }

  disconnectedCallback() {
    this.#abort.abort();
  }

  /** The value of the pressed button. */
  protected get choice(): string {
    return this.find('button[aria-pressed="true"]').getAttribute('data-choice') ?? '';
  }

  protected find<T extends Element>(selector: string): T {
    const element = this.querySelector<T>(selector);
    if (!element) throw new Error(`${this.localName}: missing element "${selector}"`);
    return element;
  }

  protected setText(part: string, text: string) {
    this.find(`[data-text="${part}"]`).textContent = text;
  }

  #choose(chosen: HTMLButtonElement) {
    this.querySelectorAll('button[data-choice]').forEach((button) => button.setAttribute('aria-pressed', String(button === chosen)));
    if (this.#finding && this.#corners) this.show(this.#finding, this.#corners);
  }

  #update() {
    const { finding, corners } = this.#scan ?? {};
    if (!finding || !corners || this.closest('details')?.open === false) return;
    if (finding === this.#finding && corners === this.#corners) return;
    this.#finding = finding;
    this.#corners = corners;
    this.show(finding, corners);
  }
}

/** A number as people write it, with a real minus sign. */
export const written = (value: number, digits = 0): string => {
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `−${text}` : text;
};
