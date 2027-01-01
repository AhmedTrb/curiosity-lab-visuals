import { beforeAll, expect, test, vi } from 'vitest';
import { NO_MOVE } from './moves';
import { boundsOf, drawPiece, faded, inSpace, middleOf, PIECE_STYLES, ringOf, type Sides } from './piece-drawing';
import type { Look, Piece, Puzzle } from './types';

const SQUARE: Sides = [[[0, 0], [5, 0], [10, 0]], [[10, 0], [10, 10]], [[10, 10], [0, 10]], [[0, 10], [0, 0]]];
const LOOK: Look = { colour: (name) => `<${name}>`, font: 'sans-serif' };

/** Notes what is drawn, with the settings it is drawn with. */
function recorder() {
  const log: string[] = [];
  const saved: number[] = [];
  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    fillStyle: '',
    strokeStyle: '',
    save: () => saved.push(ctx.globalAlpha),
    restore: () => (ctx.globalAlpha = saved.pop()!),
    transform: (...values: number[]) => log.push(`transform ${values.join(' ')}`),
    translate: (x: number, y: number) => log.push(`translate ${x} ${y}`),
    scale: (x: number) => log.push(`scale ${x}`),
    fill: () => log.push(`fill ${ctx.fillStyle} ${ctx.globalAlpha}`),
    stroke: () => log.push(`stroke ${ctx.strokeStyle} ${ctx.lineWidth}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

beforeAll(() => {
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
});

test('the outline of a piece has each corner once', () => {
  expect(ringOf(SQUARE)).toEqual([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]);
  expect(ringOf(SQUARE)).toBe(ringOf(SQUARE));
  expect(middleOf([[0, 0], [10, 20]])).toEqual([5, 10]);
});

test('the box goes around every piece in its place', () => {
  const piece: Piece = { sides: SQUARE, kinds: ['flat', 'flat', 'flat', 'flat'], place: NO_MOVE };
  const puzzle = { pieces: [piece, { ...piece, place: { ...NO_MOVE, x: 30 } }] } as unknown as Puzzle;
  expect(boundsOf(puzzle, { a: 2, b: 0, x: 1, y: 0 })).toEqual({ left: 1, top: 0, right: 81, bottom: 20 });
});

test('a small piece keeps the width of its edge', () => {
  const { ctx, log } = recorder();
  drawPiece(ctx, SQUARE, { a: 0, b: 0.5, x: 7, y: 8 }, LOOK, PIECE_STYLES.followed);
  expect(log).toEqual(['transform 0 0.5 -0.5 0 7 8', 'fill <paper> 1', 'fill <touch> 0.7', 'stroke <touch> 4']);
});

test('faint drawings inside faint drawings get fainter, and nothing stays faint', () => {
  const { ctx, log } = recorder();
  faded(ctx, 0.5, () => faded(ctx, 0.5, () => ctx.fill()));
  faded(ctx, 0, () => ctx.fill());
  expect(log).toEqual(['fill  0.25']);
  expect(ctx.globalAlpha).toBe(1);
});

test('the drawing space sits in the middle of a wide canvas', () => {
  const { ctx, log } = recorder();
  inSpace(ctx, 1160, 720, () => {});
  expect(log).toEqual(['translate 100 0', 'scale 2']);
});
