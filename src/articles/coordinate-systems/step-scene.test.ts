import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Frame } from '../../lib/canvas-figure';
import type { Step } from './types';

/** A canvas without WebGL. */
const createElement = () => ({ getContext: () => null });

/** Just enough of an element for the scene. There are none outside a browser. */
class FakeElement extends EventTarget {
  textContent = '';
  disabled = false;
  clientWidth = 0;
  readonly classes = new Set(['invisible']);
  readonly attributes = new Set(['inert', 'hidden']);
  readonly parts = new Map<string, FakeElement>();
  readonly classList = { remove: (name: string) => this.classes.delete(name) };
  removeAttribute = (name: string) => this.attributes.delete(name);
  getContext = () => ({ setTransform() {}, clearRect() {} });
  focus = () => vi.stubGlobal('document', { activeElement: this, createElement });
  querySelector = (selector: string): FakeElement => {
    // The words of the middle button are the button itself.
    const key = selector.replace('data-text="play"', 'data-part="play"');
    if (!this.parts.has(key)) this.parts.set(key, new FakeElement());
    return this.parts.get(key)!;
  };
}

type Notice = (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void;
const views: Notice[] = [];
let isStill = false;
let frame: ((time: number) => void) | undefined;
let clock = 0;

vi.stubGlobal('HTMLElement', FakeElement);
vi.stubGlobal('document', { activeElement: undefined, createElement });
vi.stubGlobal('devicePixelRatio', 1);
vi.stubGlobal('matchMedia', () => ({
  get matches() {
    return isStill;
  },
}));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('IntersectionObserver', class {
  constructor(notice: Notice) {
    views.push(notice);
  }
  observe() {}
  disconnect() {}
});
vi.stubGlobal('requestAnimationFrame', (next: (time: number) => void) => ((frame = next), 1));
vi.stubGlobal('cancelAnimationFrame', () => (frame = undefined));
vi.spyOn(performance, 'now').mockImplementation(() => clock);

const { advance, go, holdOf, isAtEnd, progressOf, START, StepScene, togglePlay } = await import('./step-scene');

const STEPS: readonly Step[] = [
  { sentence: 'Short.', seconds: 1 },
  { sentence: 'Also short.', seconds: 2 },
  { sentence: 'The end.', seconds: 1 },
];
const playing = { ...START, mode: 'playing' } as const;

test('waits until the reader arrives', () => {
  expect(advance(STEPS, START, 5)).toEqual(START);
});

test('plays a movement, holds the picture, then moves on', () => {
  const halfway = advance(STEPS, playing, 0.5);
  expect(progressOf(STEPS, halfway)).toBe(0.5);
  const holding = advance(STEPS, playing, 2.9);
  expect(holding.step).toBe(0);
  expect(progressOf(STEPS, holding)).toBe(1);
  expect(advance(STEPS, holding, 0.2)).toEqual({ step: 1, seconds: 0, mode: 'playing' });
});

test('a long sentence stays long enough to read', () => {
  const words = Array.from({ length: 30 }, () => 'word').join(' ');
  expect(holdOf({ sentence: words, seconds: 2 }) + 2).toBeGreaterThan(8);
  expect(holdOf({ sentence: 'Two words.', seconds: 4 })).toBe(2);
});

test('stops after the last step', () => {
  const end = advance(STEPS, { step: 2, seconds: 0.9, mode: 'playing' }, 0.5);
  expect(end).toEqual({ step: 2, seconds: 1, mode: 'paused' });
  expect(isAtEnd(STEPS, end)).toBe(true);
  expect(advance(STEPS, end, 60)).toEqual(end);
});

test('Next goes on playing, or plays one step when paused', () => {
  expect(go(STEPS, playing, 1)).toEqual({ step: 1, seconds: 0, mode: 'playing' });
  const one = go(STEPS, { step: 0, seconds: 0.3, mode: 'paused' }, 1);
  expect(one).toEqual({ step: 1, seconds: 0, mode: 'stepping' });
  expect(advance(STEPS, one, 60)).toEqual({ step: 1, seconds: 2, mode: 'paused' });
});

test('cannot go past either end', () => {
  expect(go(STEPS, playing, -1).step).toBe(0);
  expect(go(STEPS, { ...playing, step: 2 }, 1).step).toBe(2);
});

test('the middle button pauses, goes on, and starts again', () => {
  const paused = togglePlay(STEPS, { step: 1, seconds: 0.5, mode: 'playing' });
  expect(paused).toEqual({ step: 1, seconds: 0.5, mode: 'paused' });
  expect(togglePlay(STEPS, paused).mode).toBe('playing');
  expect(togglePlay(STEPS, { step: 1, seconds: 2, mode: 'paused' })).toEqual({ step: 2, seconds: 0, mode: 'playing' });
  expect(togglePlay(STEPS, { step: 2, seconds: 1, mode: 'paused' })).toEqual({ step: 0, seconds: 0, mode: 'playing' });
});

class Scene extends StepScene {
  protected readonly steps = STEPS;
  readonly drawn: [number, number][] = [];
  readonly begun: number[] = [];
  finishes = 0;
  protected drawStep(_: Frame, step: number, progress: number) {
    this.drawn.push([step, progress]);
  }
  protected override onStep(step: number) {
    this.begun.push(step);
  }
  protected override onFinished() {
    this.finishes += 1;
  }
  jump = () => this.showEnd();
  tell = (words: string) => this.say(words);
}

/** Lets the frames run for some seconds, or until the scene rests. */
function run(seconds: number) {
  for (let i = 0; i < seconds * 50 && frame; i++) {
    clock += 20;
    const now = frame;
    frame = undefined;
    now(clock);
  }
}

async function arrive() {
  const scene = new Scene();
  (scene.querySelector('canvas') as unknown as HTMLCanvasElement).width = 300;
  scene.connectedCallback();
  views.forEach((notice) => notice([{ isIntersecting: true, intersectionRatio: 1 }]));
  // The scene waits for the same two things, and asked for them first.
  const { loadShapes, pause } = await import('./country-shapes');
  await loadShapes();
  await pause();
  const part = (name: string) => scene.querySelector(`[data-part="${name}"]`) as unknown as FakeElement;
  const words = (name: string) => scene.querySelector(`[data-text="${name}"]`)?.textContent;
  return { scene, part, words, press: (name: string) => part(name).dispatchEvent(new Event('click')) };
}

beforeEach(() => {
  isStill = false;
  frame = undefined;
  views.length = 0;
});
afterEach(() => vi.stubGlobal('document', { activeElement: undefined, createElement }));

test('a scene plays to the end by itself, shows the extra control once, and rests', async () => {
  const { scene, part, words } = await arrive();
  expect(words('sentence')).toBe('Short.');
  expect(part('extra').classes.has('invisible')).toBe(true);
  run(60);
  expect(frame).toBeUndefined();
  expect(scene.drawn.at(-1)).toEqual([2, 1]);
  expect(scene.begun).toEqual([1, 2]);
  expect(scene.finishes).toBe(1);
  expect(words('play')).toBe('Play again');
  expect(part('extra').classes.has('invisible')).toBe(false);
  expect(part('extra').attributes.has('inert')).toBe(false);
});

test('going back and playing again does not finish a second time', async () => {
  const { scene, press, words } = await arrive();
  run(60);
  press('back');
  expect(words('sentence')).toBe('Also short.');
  press('play');
  run(60);
  press('play');
  run(60);
  expect(scene.finishes).toBe(1);
  press('back');
  scene.jump();
  run(1);
  expect(scene.drawn.at(-1)).toEqual([2, 1]);
});

test('the reader can change the sentence of a step, but not of the next one', async () => {
  const { scene, press, words } = await arrive();
  scene.tell('Something else.');
  expect(words('sentence')).toBe('Something else.');
  press('next');
  expect(words('sentence')).toBe('Also short.');
});

test('with less motion, nothing plays and every step shows its last picture', async () => {
  isStill = true;
  const { scene, press, part, words } = await arrive();
  run(60);
  expect(scene.drawn.every(([step, progress]) => step === 0 && progress === 1)).toBe(true);
  expect(words('play')).toBe('Start again');
  expect(part('play').disabled).toBe(true);
  press('next');
  run(1);
  expect(scene.drawn.at(-1)).toEqual([1, 1]);
  part('next').focus();
  press('next');
  run(1);
  expect(scene.finishes).toBe(1);
  expect(document.activeElement).toBe(part('back'));
  press('play');
  expect(words('sentence')).toBe('Short.');
});
