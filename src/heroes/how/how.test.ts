import { expect, test } from 'vitest';
import { flashes, FIBRE, HOOK, layOut, letterAt, ribbon, TALL, toBits, WIDTHS } from './letters';
import { LETTERS } from './words';
import { fallTowards, zoomInto, type Fall } from './zoom';

test.each([[1440, 600], [1024, 500], [390, 470], [320, 400]])('the word fits inside %i by %i', (width, height) => {
  const layout = layOut(width, height, 16);
  for (const { name, x, y } of layout.letters) {
    expect(x).toBeGreaterThanOrEqual(15.9);
    expect(x + WIDTHS[name] * layout.unit).toBeLessThanOrEqual(width - 15.9);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + TALL * layout.unit).toBeLessThanOrEqual(height);
    expect(letterAt(layout, { x: x + layout.unit, y: y + layout.unit })).toBe(name);
  }
  expect(layout.letters.map(({ name }) => name)).toEqual(LETTERS.map(({ name }) => name));
});

test('the siphon can really run: its way out is lower than its way in', () => {
  expect(HOOK.at(-1)!.y).toBeGreaterThan(HOOK[0]!.y);
  expect(FIBRE).toHaveLength(5);
});

test('a ribbon is as wide as asked', () => {
  const [a, b, c, d] = ribbon([{ x: 0, y: 0 }, { x: 10, y: 0 }], 4);
  expect([a, b, c, d]).toEqual([{ x: 0, y: 2 }, { x: 10, y: 2 }, { x: 10, y: -2 }, { x: 0, y: -2 }]);
});

test('the flashes spell the message', () => {
  expect(toBits('HO')).toBe('0100100001001111');
  const runs = flashes(toBits('HOW?'));
  expect(runs.length % 2).toBe(0);
  expect(runs.reduce((sum, run) => sum + run, 0)).toBe(32);
  const lit = runs.filter((_, i) => i % 2 === 0).reduce((sum, run) => sum + run, 0);
  expect(lit).toBe([...toBits('HOW?')].filter((bit) => bit === '1').length);
});

test('one picture hands over to the next without a jump', () => {
  const [door, share] = [{ x: 0.7, y: -0.3 }, 0.04];
  const start = zoomInto(door, share, 0);
  expect([start.scale, Math.abs(start.x), Math.abs(start.y)]).toEqual([1, 0, 0]);
  const end = zoomInto(door, share, 1);
  // A spot of the next picture, as it is drawn inside the door.
  const place = (u: number, v: number) => ({ x: end.x + end.scale * (door.x + share * u), y: end.y + end.scale * (door.y + share * v) });
  expect(place(0, 0).x).toBeCloseTo(0);
  expect(place(1.5, -0.8).x).toBeCloseTo(1.5);
  expect(place(1.5, -0.8).y).toBeCloseTo(-0.8);
});

test.each([[0, 1], [2, 3], [5.6, 0]])('falls from %f to %f without passing it', (from, goal) => {
  let fall: Fall = { depth: from, speed: 0 };
  let seconds = 0;
  while (fall.depth !== goal && seconds < 20) {
    fall = fallTowards(fall, goal, 1 / 60);
    expect((goal - fall.depth) * (goal - from)).toBeGreaterThanOrEqual(0);
    seconds += 1 / 60;
  }
  expect(seconds).toBeLessThan(6);
});
