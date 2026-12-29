import { INITIAL_PAIR, subscribe, type Pair } from './points-store';

export const PINS = 'pins';

export const EXAMPLES = {
  'london-vancouver': {
    label: 'London to Vancouver',
    pair: { a: { lat: 51.5072, lng: -0.1276 }, b: { lat: 49.2827, lng: -123.1207 } },
  },
  'lagos-london': {
    label: 'Lagos to London',
    pair: { a: { lat: 6.5244, lng: 3.3792 }, b: { lat: 51.5072, lng: -0.1276 } },
  },
  'lagos-new-york': {
    label: 'Lagos to New York',
    pair: { a: { lat: 6.5244, lng: 3.3792 }, b: { lat: 40.7128, lng: -74.006 } },
  },
  'oslo-helsinki': {
    label: 'Oslo to Helsinki',
    pair: { a: { lat: 59.9139, lng: 10.7522 }, b: { lat: 60.1699, lng: 24.9384 } },
  },
  'fiji-samoa': {
    label: 'Fiji to Samoa, across 180°',
    pair: { a: { lat: -18.1416, lng: 178.4419 }, b: { lat: -13.8333, lng: -171.7667 } },
  },
} as const satisfies Record<string, { label: string; pair: Pair }>;

export type ExampleId = keyof typeof EXAMPLES;

/**
 * Connects the buttons from ExamplePicker.astro. A visual opens on its own example, then follows
 * the map as soon as the reader moves a pin.
 */
export function followExamples(root: HTMLElement, signal: AbortSignal, onPick: (pair: Pair) => void) {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[data-example]')];
  let pins = INITIAL_PAIR;

  const pick = (id: string) => {
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.example === id)));
    onPick(id === PINS ? pins : EXAMPLES[id as ExampleId].pair);
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => pick(button.dataset.example ?? PINS), { signal });
  });

  let isFirstCall = true;
  const unsubscribe = subscribe((pair) => {
    pins = pair;
    if (!isFirstCall) pick(PINS);
    isFirstCall = false;
  });
  signal.addEventListener('abort', unsubscribe);

  pick(buttons.find((button) => button.getAttribute('aria-pressed') === 'true')?.dataset.example ?? PINS);
}
