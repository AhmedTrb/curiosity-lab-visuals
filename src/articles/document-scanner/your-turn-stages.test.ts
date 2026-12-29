import { describe, expect, it } from 'vitest';
import { rectangle } from './homography';
import { countDots, describeStage, fileName, STAGES, type Shown } from './your-turn-stages';
import type { Finding, Pixels } from './types';

const picture = (width: number, height: number): Pixels => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
const finding = (change: Partial<Finding> = {}): Finding => ({
  small: picture(4, 4),
  edges: { width: 4, height: 1, strength: Float32Array.of(50, 0, 0, 40), angle: new Float32Array(4) },
  cutoff: 25,
  board: { angles: 1, distances: 1, reach: 0, votes: new Float32Array(1) },
  lines: [{ angle: 0, distance: 0, votes: 9 }],
  candidates: [{ quad: rectangle(4, 4), score: 0.984, sides: [1, 1, 1, 0.94] }],
  isSure: true,
  ...change,
});
const shown = (change: Partial<Shown> = {}): Shown => ({
  source: 'yours', stage: 'ready', isMoved: false, photo: picture(1000, 750), finding: finding(), corners: rectangle(4, 4), ...change,
});

describe('describeStage', () => {
  it('says nothing about a stage that is not ready', () => {
    for (const { id } of STAGES) expect(describeStage(id, { source: 'yours', stage: 'opening', isMoved: false })).toBe('');
    expect(describeStage('clean', shown())).toBe('');
  });

  it('counts the dots and lines of this photo', () => {
    expect(countDots(finding())).toBe(2);
    expect(describeStage('edges', shown())).toContain('2 dots');
    expect(describeStage('lines', shown())).toContain('1 straight line.');
  });

  it('tells a sure page from a guess, a miss and a moved one', () => {
    expect(describeStage('page', shown())).toContain('98%');
    expect(describeStage('page', shown({ finding: finding({ isSure: false }) }))).toContain('guess');
    expect(describeStage('page', shown({ finding: finding({ isSure: false, candidates: [] }) }))).toContain('No four lines');
    expect(describeStage('page', shown({ isMoved: true }))).toContain('you put them');
  });

  it('gives the proportions the way people say them', () => {
    const flat = { page: picture(56, 100), ratio: 0.561, ratioFrom: 'tilt' } as const;
    expect(describeStage('flat', shown({ flat }))).toContain('1.78 times as tall as it is wide');
    expect(describeStage('flat', shown({ flat: { ...flat, ratio: 1.5 } }))).toContain('1.50 times as wide as it is tall');
  });
});

it('names the file after the local date and time', () => {
  expect(fileName(new Date(2026, 11, 8, 9, 5))).toBe('scan-2026-12-08-0905.pdf');
});
