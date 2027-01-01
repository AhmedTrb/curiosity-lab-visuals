import { describe, expect, test } from 'vitest';
import { bends, rankSets } from './corners';
import { apply } from './moves';
import { hasPuzzle, loadPuzzle, MissingPuzzle, puzzleProblem } from './puzzle-data';
import { planGrowth, viewOf } from './growth-plan';
import type { Puzzle } from './types';

test('a missing file gives a clear error', async () => {
  const load = loadPuzzle as (name: string) => Promise<Puzzle>;
  expect(hasPuzzle('huge' as never)).toBe(false);
  await expect(load('huge')).rejects.toThrow(MissingPuzzle);
  await expect(load('huge')).rejects.toThrow('puzzles/huge.json');
});

test('the reader is told what went wrong', () => {
  expect(puzzleProblem(new MissingPuzzle('small'))).toMatch(/scans/);
  expect(puzzleProblem(new TypeError('Failed to fetch'))).toMatch(/connection/);
});

describe.each(['small', 'large'] as const)('%s.json', (name) => {
  const load = () => (name === 'small' ? loadPuzzle('small') : loadPuzzle('large')) as Promise<Puzzle>;

  test.skipIf(!hasPuzzle(name))('has closed pieces with the right number of points', async () => {
    const puzzle = await load();
    expect(puzzle.name).toBe(name);
    for (const { sides, kinds } of puzzle.pieces) {
      expect(kinds).toHaveLength(4);
      sides.forEach((side, k) => {
        expect(side).toHaveLength(name === 'small' ? 65 : 33);
        expect(side.at(-1)).toEqual(sides[(k + 1) % 4]![0]);
      });
    }
  });

  test.skipIf(!hasPuzzle(name))('has a fit for everything that the scenes show, with the same gap as in the list of partners', async () => {
    const { fits, partners } = await load();
    for (const { tab, blank, gap } of fits) {
      const listed = partners[tab]?.find(({ side }) => side === blank) ?? partners[blank]?.find(({ side }) => side === tab);
      if (listed) expect(listed.gap).toBe(gap);
    }
    expect(fits.length).toBeGreaterThan(0);
  });
});

test.skipIf(!hasPuzzle('small'))('the scanned pieces show what the calculations find', async () => {
  const { scanned, story, theory } = await loadPuzzle('small');
  expect(scanned).toHaveLength(4);
  const amber = scanned.find(({ piece }) => piece === story.tab >> 2)!;
  expect(amber.bends).toHaveLength(bends(theory.outline, theory.arm).length);
  const [best] = rankSets(theory.outline, theory.arm);
  const right = (points: readonly (readonly number[])[]) => Math.max(...points.map(([x]) => x!));
  const scale = right(amber.outline) / right(theory.outline);
  const places = best!.set.map((index) => theory.outline[index]!.map((value) => value * scale));
  for (const corner of amber.corners) {
    expect(Math.min(...places.map(([x, y]) => Math.hypot(x! - corner[0], y! - corner[1])))).toBeLessThan(0.2);
  }
});

test.skipIf(!hasPuzzle('large'))('every round has four candidates with a fit', async () => {
  const { fits, partners, rounds } = await loadPuzzle('large');
  expect(rounds.length).toBeGreaterThanOrEqual(8);
  for (const side of rounds) {
    expect(partners[side]).toHaveLength(4);
    for (const partner of partners[side]!) {
      expect(fits.some(({ tab, blank }) => (tab === side && blank === partner.side) || (blank === side && tab === partner.side))).toBe(true);
    }
  }
});

describe.skipIf(!hasPuzzle('small') || !hasPuzzle('preview'))('preview.json', () => {
  test('is the small puzzle with fewer points', async () => {
    const [small, preview] = [await loadPuzzle('small'), await loadPuzzle('preview')];
    expect(preview.merges).toEqual(small.merges);
    expect(preview.upright).toBe(small.upright);
    expect(preview.pieces.map(({ place, kinds }) => ({ place, kinds }))).toEqual(small.pieces.map(({ place, kinds }) => ({ place, kinds })));
    preview.pieces.forEach(({ sides }, piece) =>
      sides.forEach((side, k) => expect(side).toEqual(small.pieces[piece]!.sides[k]!.filter((_, i) => i % 2 === 0))),
    );
  });

  test('has the same picture in the same place', async () => {
    const [{ picture: small }, { picture: preview }] = [await loadPuzzle('small'), await loadPuzzle('preview')];
    const corner = ({ width, height, place }: Puzzle['picture']) => apply(place, [width, height]);
    corner(preview).forEach((value, axis) => expect(Math.abs(value - corner(small)[axis]!)).toBeLessThan(2));
  });

  test('has everything that the scene needs, and is light enough for the home page', async () => {
    const preview = await loadPuzzle('preview');
    const plan = planGrowth(preview, viewOf(preview, { width: 300, height: 200 }), 38);
    expect(plan.middles).toHaveLength(preview.merges.length + 1);
    const packed = new Blob([JSON.stringify(preview)]).stream().pipeThrough(new CompressionStream('gzip'));
    expect((await new Response(packed).arrayBuffer()).byteLength).toBeLessThan(60_000);
  });
});
