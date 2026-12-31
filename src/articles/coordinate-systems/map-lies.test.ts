import { beforeAll, expect, test, vi } from 'vitest';

/** Just enough of an element for the scene. There are none outside a browser. */
class FakeElement extends EventTarget {
  textContent = '';
  disabled = false;
  value = '';
  readonly style = {};
  readonly dataset = {};
  readonly classList = { remove() {} };
  readonly parts = new Map<string, FakeElement>();
  get valueAsNumber() {
    return Number(this.value);
  }
  setAttribute() {}
  removeAttribute() {}
  querySelectorAll = () => [];
  querySelector = (selector: string): FakeElement => {
    if (!this.parts.has(selector)) this.parts.set(selector, new FakeElement());
    return this.parts.get(selector)!;
  };
}

vi.mock('./earth-sheet', () => ({ warmSkin() {}, drawEarth() {} }));
vi.stubGlobal('HTMLElement', FakeElement);
vi.stubGlobal('document', {});
vi.stubGlobal('matchMedia', () => ({ matches: false }));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

const { MapLies } = await import('./map-lies');
const { loadShapes } = await import('./country-shapes');
beforeAll(() => loadShapes());

test('the first move of the slider counts, also when the reader has gone back', () => {
  const scene = new MapLies();
  scene.connectedCallback();
  const page = scene as unknown as FakeElement;
  const slider = page.querySelector('[data-part="north-south"]');
  slider.value = '20';
  slider.dispatchEvent(new Event('input'));
  expect(slider.valueAsNumber).toBe(20);
  expect(page.querySelector('[data-text="sentence"]').textContent).toMatch(/^Here, the map draws Greenland 1\.\d times too big\.$/);
});
