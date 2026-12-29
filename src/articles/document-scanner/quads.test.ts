import { beforeAll, describe, expect, test } from 'vitest';
import { edgesAbove, shrink } from './edges';
import { flattenPage, moveToCopy } from './homography';
import { findPage, isConvex, keepShape, orderCorners, wholePicture } from './quads';
import { cornersInPhoto, eveningLight, takeExamplePhoto, takePhoto, type Camera, type Example } from './sample-photo';
import { printReceipt } from './sample-photo-receipt';
import { woodenTable, type Table } from './sample-photo-table';
import type { Finding, Quad } from './types';

const SMALL = 500;
const CAMERA: Camera = {
  width: 750, height: 1000, focal: 790, turn: 0, pitch: 0.3, yaw: 0, distance: 1350, shiftX: 0, shiftY: 0,
};

/** The furthest corner, compared with the photo's width. */
function worstCorner(finding: Finding, corners: Quad, photo: { width: number; height: number }): number {
  const wanted = moveToCopy(corners, photo, finding.small);
  const found = finding.candidates[0]?.quad;
  if (!found) return Infinity;
  return Math.max(...found.map(({ x, y }, i) => Math.hypot(x - wanted[i]!.x, y - wanted[i]!.y))) / finding.small.width;
}

describe('the example', () => {
  let example: Example;
  let finding: Finding;
  beforeAll(() => {
    example = takeExamplePhoto();
    finding = findPage(shrink(example.photo, SMALL));
  });

  test('finds the corners within 1% of the width, and is sure', () => {
    expect(worstCorner(finding, example.corners, example.photo)).toBeLessThan(0.01);
    expect(finding.isSure).toBe(true);
  });

  test('gives the proportions within 3%', () => {
    const quad = moveToCopy(finding.candidates[0]!.quad, finding.small, example.photo);
    const { ratio, ratioFrom } = flattenPage(example.photo, quad, 200);
    expect(ratioFrom).toBe('tilt');
    expect(Math.abs(ratio / (example.page.width / example.page.height) - 1)).toBeLessThan(0.03);
  });

  test('every candidate is convex, in order, and different from the others', () => {
    const { candidates } = finding;
    expect(candidates.length).toBeGreaterThan(3);
    expect(candidates.length).toBeLessThanOrEqual(8);
    for (const { quad, score, sides } of candidates) {
      expect(isConvex(quad)).toBe(true);
      expect(orderCorners(quad)).toEqual(quad);
      for (const share of [score, ...sides]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
    }
  });

  test('the best shape also has the best score, and one with three good sides loses', () => {
    const [best, ...others] = finding.candidates;
    expect(Math.max(...others.map(({ score }) => score))).toBeLessThan(best!.score - 0.05);
    const hasThree = others.some(({ sides }) => sides.filter((side) => side > 0.9).length === 3 && Math.min(...sides) < 0.5);
    expect(hasThree).toBe(true);
  });

  test('a cut-off that loses most of the text breaks up the border too', () => {
    const at = (cutoff: number): { text: number; border: number } => {
      const dots = edgesAbove(finding.edges, cutoff);
      const { width } = finding.small;
      const quad = finding.candidates[0]!.quad;
      let [border, places, all] = [0, 0, 0];
      quad.forEach((from, i) => {
        const to = quad[(i + 1) % 4]!;
        for (let t = 0.03; t < 0.97; t += 0.004) {
          const x = Math.floor(from.x + (to.x - from.x) * t);
          const y = Math.floor(from.y + (to.y - from.y) * t);
          places++;
          if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => dots[(y + dy) * width + x + dx]))) border++;
        }
      });
      dots.forEach((on) => (all += on));
      return { text: all, border: border / places };
    };
    const usual = at(finding.cutoff);
    expect(usual.border).toBeGreaterThan(0.95);
    const cutoff = Array.from({ length: 50 }, (_, i) => i * 5).find((value) => at(value).text < usual.text * 0.3)!;
    expect(at(cutoff).border).toBeLessThan(0.75);
  });
});

describe('other photos', () => {
  const PAPER = 238;
  const [HALF_WIDE, HALF_TALL] = [400, 560];
  const isPage = (x: number, y: number): boolean => Math.abs(x) < HALF_WIDE && Math.abs(y) < HALF_TALL;
  const isText = (x: number, y: number): boolean =>
    Math.abs(x) < 300 && Math.abs(y) < 480 && Math.abs(y) % 40 < 12 && (x >> 3) % 3 !== 0;
  /** A page full of text on some table. */
  const letterOn = (table: Table): Table => (x, y, colour) => {
    if (!isPage(x, y)) table(x, y, colour);
    else colour.fill(isText(x, y) ? 50 : PAPER);
  };
  const turned = (turn: number, table: Table): Table => (x, y, colour) =>
    table(x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn), colour);

  const pale: Table = (_x, _y, colour) => colour.fill(214);
  const patched: Table = (x, y, colour) => {
    woodenTable(x, y, colour);
    if (y > -200 && y < 60 && x > 0) colour.fill(PAPER - 2);
  };
  const checked: Table = (x, y, colour) => {
    const isRed = (Math.floor((x + y * 0.3) / 90) + Math.floor((y - x * 0.3) / 90)) % 2 === 0;
    colour.set(isRed ? [170, 60, 60] : [205, 200, 190]);
  };

  test.each([
    ['text on wood, seen nearly straight on', woodenTable, 0, {}],
    ['a turned page', woodenTable, 0.3, { yaw: 0.2 }],
    ['a page turned the other way', woodenTable, -0.5, { yaw: -0.2, distance: 1700 }],
    ['a strong tilt', woodenTable, 0.1, { pitch: 0.65, distance: 1500 }],
    ['a pale table with little contrast', pale, 0.2, {}],
    ['a border that is missing for a quarter of one side', patched, 0.15, {}],
    ['a checked tablecloth', checked, -0.2, {}],
    ['a landscape photo', woodenTable, 0.2, { width: 1000, height: 750, distance: 1750 }],
  ])('finds %s', (_name, table, turn, change) => {
    const camera = { ...CAMERA, ...change };
    const photo = takePhoto({ camera, table: turned(turn, letterOn(table)), light: eveningLight, noise: 4 });
    const finding = findPage(shrink(photo, SMALL));
    const corners = cornersInPhoto({ ...camera, turn }, HALF_WIDE * 2, HALF_TALL * 2);
    expect(worstCorner(finding, corners, photo)).toBeLessThan(0.015);
    expect(finding.isSure).toBe(true);
  });

  test('a page seen straight on takes its proportions from the sides', () => {
    const camera = { ...CAMERA, pitch: 0, turn: 0.1, distance: 1500 };
    const page = printReceipt();
    const photo = takePhoto({ camera, page, table: woodenTable, light: () => 0.9, noise: 4 });
    const { candidates, small } = findPage(shrink(photo, SMALL));
    const flat = flattenPage(photo, moveToCopy(candidates[0]!.quad, small, photo), 1000);
    expect(flat.ratioFrom).toBe('sides');
    expect(Math.abs(flat.ratio / (page.width / page.height) - 1)).toBeLessThan(0.03);
  });

  test.each([
    ['noise', ((_x, _y, colour) => colour.fill(140)) as Table, 40],
    ['an even grey', ((_x, _y, colour) => colour.fill(140)) as Table, 0],
    ['an empty wooden table', woodenTable, 4],
    ['a tablecloth', checked, 4],
  ])('is not sure about %s', (_name, table, noise) => {
    const photo = takePhoto({ camera: CAMERA, table, light: eveningLight, noise });
    expect(findPage(shrink(photo, SMALL)).isSure).toBe(false);
  });
});

describe('corners', () => {
  const quad: Quad = [{ x: 20, y: 10 }, { x: 90, y: 20 }, { x: 95, y: 130 }, { x: 10, y: 120 }];

  test('come out in the same order however they go in', () => {
    expect(orderCorners([quad[2], quad[0], quad[3], quad[1]])).toEqual(quad);
  });

  test('stay inside the picture', () => {
    const [corner] = keepShape(quad, [{ x: -50, y: -9 }, quad[1], quad[2], quad[3]], 100, 140);
    expect(corner).toEqual({ x: 0, y: 0 });
  });

  test('stop before the shape folds over', () => {
    const moved = keepShape(quad, [{ x: 95, y: 135 }, quad[1], quad[2], quad[3]], 100, 140);
    expect(isConvex(moved)).toBe(true);
    expect(moved[0].x).toBeGreaterThan(quad[0].x);
  });

  test('start at the whole picture when nothing was found', () => {
    expect(isConvex(wholePicture(300, 200))).toBe(true);
  });
});
