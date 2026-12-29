import { ADVANCE, GLYPH_HEIGHT, GLYPH_WIDTH, isInked, textWidth } from './pixel-font';
import type { Pixels } from './types';

/** The made-up receipt, as it would look straight from the printer. */
export const RECEIPT_WIDTH = 760;
export const RECEIPT_HEIGHT = 1360;

export const ITEMS = [
  { name: 'Left sock', pence: 250 },
  { name: 'Bottled daylight', pence: 420 },
  { name: 'Half a ladder', pence: 1100 },
  { name: 'Quiet biscuits', pence: 185 },
  { name: 'Spare Tuesday', pence: 745 },
  { name: 'String, too short', pence: 40 },
] as const;
export const TOTAL = 2740;
export const CASH = 3000;
export const CHANGE = 260;

type Colour = readonly [number, number, number];
const PAPER: Colour = [250, 248, 241];
const INK: Colour = [38, 38, 46];
/** The print head is tired, so some lines come out grey. */
const PALE_INK: Colour = [138, 138, 146];
const STAMP_INK: Colour = [214, 62, 50];

const DOT = 4;
const MARGIN = 46;
const DASHES = ' -'.repeat(14).slice(1);
const BARS = [3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 4, 1, 1, 2, 3, 1, 1, 1, 2, 3, 1, 2, 1, 4, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 2, 1, 1, 3, 2, 1, 1, 2, 1, 3];

const money = (pence: number): string => (pence / 100).toFixed(2);

/** Repeatable noise from 0 to 1. */
function speckle(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

/** Puts ink on one pixel. Where two dots touch, the darker one wins. */
function ink(page: Pixels, x: number, y: number, colour: Colour, amount: number): void {
  if (amount <= 0 || x < 0 || y < 0 || x >= page.width || y >= page.height) return;
  const to = (y * page.width + x) * 4;
  for (let i = 0; i < 3; i++) {
    page.data[to + i] = Math.min(page.data[to + i]!, PAPER[i]! + (colour[i]! - PAPER[i]!) * amount);
  }
}

function print(page: Pixels, text: string, left: number, top: number, dot = DOT, colour = INK): void {
  const reach = dot * 0.68;
  for (let i = 0; i < text.length; i++) {
    for (let cell = 0; cell < GLYPH_WIDTH * GLYPH_HEIGHT; cell++) {
      const column = cell % GLYPH_WIDTH;
      const row = Math.floor(cell / GLYPH_WIDTH);
      if (!isInked(text[i]!, column, row)) continue;
      const x = left + (i * ADVANCE + column + 0.5) * dot;
      const y = top + (row + 0.5) * dot;
      const press = 0.88 + 0.12 * speckle(Math.round(x), Math.round(y));
      for (let py = Math.floor(y - reach); py <= y + reach; py++) {
        for (let px = Math.floor(x - reach); px <= x + reach; px++) {
          const away = Math.hypot(px + 0.5 - x, py + 0.5 - y);
          ink(page, px, py, colour, Math.min(1, reach + 0.5 - away) * press);
        }
      }
    }
  }
}

function printMiddle(page: Pixels, text: string, top: number, dot = DOT, colour = INK): void {
  print(page, text, Math.round((page.width - textWidth(text, dot)) / 2), top, dot, colour);
}

function printEnds(page: Pixels, left: string, right: string, top: number, dot = DOT): void {
  print(page, left, MARGIN, top, dot);
  print(page, right, page.width - MARGIN - textWidth(right, dot), top, dot);
}

/** A rubber stamp, turned a little and pressed unevenly. */
function stamp(page: Pixels, text: string, middleX: number, middleY: number, dot: number, turn: number): void {
  const halfWide = textWidth(text, dot) / 2 + dot * 2.4;
  const halfTall = (7 * dot) / 2 + dot * 2;
  const reach = Math.ceil(Math.hypot(halfWide, halfTall));
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const u = x * Math.cos(turn) + y * Math.sin(turn);
      const v = y * Math.cos(turn) - x * Math.sin(turn);
      const fromFrame = Math.max(Math.abs(u) - halfWide, Math.abs(v) - halfTall);
      const across = u + textWidth(text, dot) / 2;
      const letter = text[Math.floor(across / (ADVANCE * dot))] ?? ' ';
      const column = Math.floor(across / dot) % ADVANCE;
      const isInk = (fromFrame <= 0 && fromFrame > -dot * 0.8) || (across >= 0 && isInked(letter, column, Math.floor(v / dot + 3.5)));
      if (!isInk) continue;
      const patchy = speckle(Math.floor((middleX + x) / 3), Math.floor((middleY + y) / 3));
      ink(page, middleX + x, middleY + y, STAMP_INK, patchy > 0.93 ? 0.45 : 0.82 + 0.12 * patchy);
    }
  }
}

function printBarcode(page: Pixels, top: number, height: number): void {
  const bar = 6;
  let x = Math.round((page.width - BARS.reduce((sum, wide) => sum + wide, 0) * bar) / 2);
  BARS.forEach((wide, i) => {
    if (i % 2 === 0) {
      for (let y = top; y < top + height; y++) {
        for (let px = x; px < x + wide * bar; px++) ink(page, px, y, INK, 0.96);
      }
    }
    x += wide * bar;
  });
}

export function printReceipt(): Pixels {
  const data = new Uint8ClampedArray(RECEIPT_WIDTH * RECEIPT_HEIGHT * 4);
  new Uint32Array(data.buffer).fill(new Uint32Array(Uint8Array.of(...PAPER, 255).buffer)[0]!);
  const page: Pixels = { width: RECEIPT_WIDTH, height: RECEIPT_HEIGHT, data };

  printMiddle(page, 'THE ODD SHOP', 64, 9);
  printMiddle(page, 'Open whenever the door is', 156, DOT, PALE_INK);
  printMiddle(page, '3 Nearly Street', 198, DOT, PALE_INK);
  printEnds(page, 'Till 2', 'Thu 14:07', 268);
  print(page, DASHES, MARGIN, 312);
  ITEMS.forEach(({ name, pence }, i) => printEnds(page, name, money(pence), 362 + i * 52));
  print(page, DASHES, MARGIN, 674);
  printEnds(page, 'TOTAL', money(TOTAL), 726, 8);
  printEnds(page, 'Cash', money(CASH), 816);
  printEnds(page, 'Change', money(CHANGE), 864);
  print(page, DASHES, MARGIN, 912);
  print(page, '6 items,', MARGIN, 972);
  print(page, 'at least 2 useful', MARGIN, 1016);
  stamp(page, 'PAID', 578, 1010, 9, -0.2);
  printBarcode(page, 1120, 104);
  printMiddle(page, "Keep this. Or don't.", 1262);
  return page;
}
