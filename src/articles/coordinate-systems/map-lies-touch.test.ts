import { expect, test, vi } from 'vitest';
import { listenForTouch } from './map-lies-touch';

function setUp(held: { x: number; y: number } | undefined) {
  const canvas = Object.assign(new EventTarget(), {
    style: { cursor: '' },
    setPointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 100, top: 50 }),
  });
  const target = { grab: () => held, move: vi.fn(), tap: vi.fn(), end: vi.fn() };
  listenForTouch(canvas as unknown as HTMLCanvasElement, target, new AbortController().signal);
  const send = (type: string, x: number, y: number, pointerType = 'touch') =>
    canvas.dispatchEvent(Object.assign(new Event(type), { clientX: x + 100, clientY: y + 50, isPrimary: true, button: 0, pointerId: 1, pointerType }));
  return { target, send };
}

test('a sideways drag keeps the finger where it took hold', () => {
  const { target, send } = setUp({ x: 20, y: 20 });
  send('pointerdown', 25, 22);
  send('pointermove', 45, 24);
  send('pointermove', 45, 90);
  send('pointerup', 45, 90);
  expect(target.move).toHaveBeenNthCalledWith(1, { x: 40, y: 22 });
  expect(target.move).toHaveBeenLastCalledWith({ x: 40, y: 88 });
  expect(target.end).toHaveBeenCalledWith(false);
  expect(target.tap).not.toHaveBeenCalled();
});

test('a finger that moves up or down changes nothing', () => {
  const { target, send } = setUp({ x: 20, y: 20 });
  send('pointerdown', 25, 22);
  send('pointermove', 26, 40);
  send('pointermove', 60, 60);
  send('pointercancel', 60, 60);
  for (const action of [target.move, target.tap, target.end]) expect(action).not.toHaveBeenCalled();
});

test('a mouse may drag in any direction', () => {
  const { target, send } = setUp({ x: 20, y: 20 });
  send('pointerdown', 20, 20, 'mouse');
  send('pointermove', 20, 60, 'mouse');
  expect(target.move).toHaveBeenCalledWith({ x: 20, y: 60 });
});

test('a press without movement is a tap, also beside the thing to drag', () => {
  const { target, send } = setUp(undefined);
  send('pointerdown', 80, 30);
  send('pointerup', 82, 31);
  expect(target.tap).toHaveBeenCalledWith({ x: 80, y: 30 });
});
