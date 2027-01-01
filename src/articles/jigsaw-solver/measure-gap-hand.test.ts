import { expect, test } from 'vitest';
import { handleAt, handleUnder } from './gap-drawing';
import { dragged, easedTo, isHome, MOST, slidTo, START, toMove, turnedTo } from './measure-gap-hand';
import { angleOf, apply, placed } from './moves';

const FIT = placed([10, 20], [0, 0], 1.2, 1);

test('no slide and no turn is the best fit itself', () => {
  expect(toMove({ x: 0, y: 0, turn: 0 }, FIT)).toEqual(FIT);
});

test('the blank turns around the middle of the side, and slides in pixels', () => {
  const move = toMove({ x: 30, y: -5, turn: 90 }, FIT);
  const [x, y] = apply(move, [10, 20]);
  expect([x, y]).toEqual([expect.closeTo(30), expect.closeTo(-5)]);
  expect(angleOf(move)).toBeCloseTo(1.2 + Math.PI / 2);
});

test('the blank can not be dragged or turned out of the picture', () => {
  expect(dragged(START, 1000, -1000)).toMatchObject({ x: MOST.x, y: -MOST.y });
  expect(turnedTo(START, -400).turn).toBe(-MOST.turn);
});

test('the slide slider alone brings the blank to the right place, whatever was dragged before', () => {
  const { x, y } = slidTo(dragged(START, 12, 40), 0);
  expect([x, y].map(Math.abs)).toEqual([0, 0]);
});

test('both handles stay in the picture and apart, wherever the blank is', () => {
  for (const x of [-MOST.x, 0, MOST.x]) for (const y of [-MOST.y, 0, MOST.y]) for (const turn of [-MOST.turn, 0, MOST.turn]) {
    const hand = { x, y, turn };
    const [slide, turning] = [handleAt('slide', hand), handleAt('turn', hand)];
    for (const [atX, atY] of [slide, turning]) {
      expect(Math.min(atX - 18, atY - 18, 480 - 18 - atX, 360 - 18 - atY)).toBeGreaterThan(0);
    }
    expect(Math.hypot(slide[0] - turning[0], slide[1] - turning[1])).toBeGreaterThan(40);
    expect([handleUnder(slide, hand), handleUnder(turning, hand)]).toEqual(['slide', 'turn']);
  }
});

test('easing arrives', () => {
  let hand = START;
  for (let i = 0; i < 200; i++) hand = easedTo(hand, { x: 0, y: 0, turn: 0 }, 1 / 60);
  expect(isHome(hand, { x: 0, y: 0, turn: 0 })).toBe(true);
});
