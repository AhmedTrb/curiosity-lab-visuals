/** How far a finger has to go sideways before it moves the slider, in pixels. */
const SIDEWAYS_PIXELS = 6;

/**
 * Tells `onChange` the value of a slider. A finger that lands on it and then scrolls the page changes nothing,
 * although the browser moves the slider as soon as it is touched.
 */
export function listenToSlider(slider: HTMLInputElement, signal: AbortSignal, onChange: (value: number) => void) {
  /** While a finger is down and may still turn out to scroll. */
  let touch: { readonly x: number; readonly value: string } | undefined;

  const settle = () => {
    const before = touch?.value;
    touch = undefined;
    if (before !== undefined && before !== slider.value) onChange(slider.valueAsNumber);
  };
  const listen = (name: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', action: (event: PointerEvent) => void) =>
    slider.addEventListener(name, action, { signal });

  listen('pointerdown', ({ pointerType, clientX }) => {
    if (pointerType === 'touch') touch = { x: clientX, value: slider.value };
  });
  listen('pointermove', ({ clientX }) => {
    if (touch && Math.abs(clientX - touch.x) >= SIDEWAYS_PIXELS) settle();
  });
  listen('pointerup', settle);
  listen('pointercancel', () => {
    if (touch) slider.value = touch.value;
    touch = undefined;
  });
  slider.addEventListener('input', () => !touch && onChange(slider.valueAsNumber), { signal });
  // A tap can move the slider after the finger is already up.
  slider.addEventListener('change', () => !touch && onChange(slider.valueAsNumber), { signal });
}
