import { describe, expect, test } from 'vitest';
import { describeShape, percent, pickStory } from './page-picker-story';
import type { Candidate } from './types';

const shape = (score: number, ...sides: [number, number, number, number]): Candidate => ({
  quad: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }, { x: 0, y: 9 }],
  score,
  sides,
});
const WINNER = shape(0.98, 0.95, 0.98, 1, 0.99);
const NEAR_MISS = shape(0.82, 1, 0.96, 0.35, 0.98);
const LOSER = shape(0.45, 0.3, 0.9, 0.2, 0.4);
const MIDDLE = shape(0.6, 0.7, 0.7, 0.5, 0.5);

describe('pickStory', () => {
  test('goes from a clear loser to the near miss to the winner', () => {
    const story = pickStory([WINNER, MIDDLE, NEAR_MISS, LOSER]);
    expect(story.map(({ role }) => role)).toEqual(['loser', 'near miss', 'winner']);
    expect(story.map(({ candidate }) => candidate)).toEqual([LOSER, NEAR_MISS, WINNER]);
  });

  test('works with fewer shapes, or none', () => {
    expect(pickStory([])).toEqual([]);
    expect(pickStory([WINNER]).map(({ role }) => role)).toEqual(['winner']);
    expect(pickStory([WINNER, LOSER]).map(({ role }) => role)).toEqual(['near miss', 'winner']);
  });
});

test('a winner with less edge than another shape says so', () => {
  const story = pickStory([MIDDLE, NEAR_MISS]);
  expect(describeShape(story.at(-1)!).body).toContain('Another shape has more edge');
});

describe('describeShape', () => {
  test('names the one bad side of a near miss', () => {
    const { title, body } = describeShape({ role: 'near miss', candidate: NEAR_MISS, hasMostEdge: false });
    expect(title).toBe('Three good sides');
    expect(body).toContain('bottom');
    expect(body).toContain('35%');
  });

  test("doesn't call a winner complete when a side is weak", () => {
    expect(describeShape({ role: 'winner', candidate: MIDDLE, hasMostEdge: true }).title).toBe('The best of them');
    expect(describeShape({ role: 'winner', candidate: WINNER, hasMostEdge: true }).title).toBe('Edge all the way round');
  });
});

test("a shape on its own isn't compared with others", () => {
  const [only] = pickStory([MIDDLE]);
  expect(describeShape(only!, true).title).toBe('The only shape found');
});

test('percent only says 100% when it is', () => {
  expect(percent(0.999)).toBe('99%');
  expect(percent(1)).toBe('100%');
  expect(percent(0.976)).toBe('98%');
});
