import type { Spot } from './earth-marks';

/** Movement in pixels before a press counts as a drag and not as a tap. */
const DRAG_PIXELS = 6;

export interface Touchable {
  /** The spot that would be moved, when the press lands on it. */
  grab(at: Spot): Spot | undefined;
  /** Moves it there during a drag. `at` is where its middle belongs. */
  move(at: Spot): void;
  /** Sends it to a place that was tapped. */
  tap(at: Spot): void;
  /** The drag is over. `isCancelled` when the browser took it, for scrolling. */
  end(isCancelled: boolean): void;
}

/**
 * Drags and taps on a canvas. The canvas needs `touch-action: pan-y`: a finger that starts off
 * up or down scrolls the page and changes nothing, and one that starts off sideways may then go anywhere.
 */
export function listenForTouch(canvas: HTMLCanvasElement, target: Touchable, signal: AbortSignal) {
  let press: { readonly start: Spot; readonly held: Spot | undefined; isDragging: boolean } | undefined;
  const spotOf = ({ clientX, clientY }: PointerEvent): Spot => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  };

  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const start = spotOf(event);
    press = { start, held: target.grab(start), isDragging: false };
  };
  const onMove = (event: PointerEvent) => {
    const at = spotOf(event);
    if (!press) {
      canvas.style.cursor = target.grab(at) ? 'grab' : '';
      return;
    }
    if (!event.isPrimary) return;
    const [dx, dy] = [at.x - press.start.x, at.y - press.start.y];
    if (!press.isDragging) {
      if (Math.hypot(dx, dy) < DRAG_PIXELS) return;
      const isScroll = event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx);
      if (isScroll || !press.held) {
        press = undefined;
        return;
      }
      press.isDragging = true;
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
    }
    if (press.held) target.move({ x: press.held.x + dx, y: press.held.y + dy });
  };
  const onEnd = (event: PointerEvent) => {
    if (!event.isPrimary || !press) return;
    const { isDragging, start } = press;
    press = undefined;
    canvas.style.cursor = '';
    if (isDragging) target.end(event.type === 'pointercancel');
    else if (event.type === 'pointerup') target.tap(start);
  };

  canvas.addEventListener('pointerdown', onDown, { signal });
  canvas.addEventListener('pointermove', onMove, { signal });
  canvas.addEventListener('pointerup', onEnd, { signal });
  canvas.addEventListener('pointercancel', onEnd, { signal });
}
