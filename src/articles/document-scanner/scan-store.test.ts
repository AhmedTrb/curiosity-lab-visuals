import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Reply, Request } from './scan.worker';
import type { Finding, Pixels, Quad, Scan } from './types';

const readPhoto = vi.fn<(file: File) => Promise<Pixels>>();
vi.mock('./open-photo', async (original) => ({ ...(await original<typeof import('./open-photo')>()), readPhoto }));

const picture = (): Pixels => ({ width: 100, height: 140, data: new Uint8ClampedArray(100 * 140 * 4) });
const CORNERS: Quad = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 130 }, { x: 10, y: 130 }];
const LOOK = { style: 'bw', amount: 180 } as const;
const FILE = { name: 'a.jpg', type: 'image/jpeg', size: 10 } as File;
const finding = { small: picture() } as Finding;

let sent: Request[] = [];
let answer: (reply: Reply) => void;

class FakeWorker {
  addEventListener(type: string, listener: (event: { data: Reply }) => void): void {
    if (type === 'message') answer = (data) => listener({ data });
  }
  postMessage(request: Request): void {
    sent.push(request);
  }
  terminate(): void {}
}

async function freshStore(): Promise<typeof import('./scan-store')> {
  vi.resetModules();
  return import('./scan-store');
}

const last = (): Request => sent.at(-1)!;
function finish(request: Request): void {
  if (request.kind === 'full page') return;
  if (request.kind !== 'corners') answer({ kind: 'found', id: request.id, photo: finding.small, finding, corners: CORNERS });
  answer({ kind: 'flat', turn: request.turn, flat: { page: picture(), ratio: 0.7, ratioFrom: 'tilt' } });
  answer({ kind: 'clean', turn: request.turn, clean: { light: picture(), page: picture() } });
}

beforeEach(() => {
  sent = [];
  readPhoto.mockReset();
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
});

describe('the scan', () => {
  test('the first listener starts the example once, and hears about each stage', async () => {
    const store = await freshStore();
    const stages: Scan['stage'][] = [];
    store.subscribe(({ stage }) => stages.push(stage));
    const second = vi.fn();
    store.subscribe(second);
    expect(second).toHaveBeenCalledTimes(1);
    expect(sent.map(({ kind }) => kind)).toEqual(['example']);
    answer({ kind: 'opened', id: 1 });
    finish(sent[0]!);
    expect(stages).toEqual(['opening', 'finding', 'flattening', 'cleaning', 'ready']);
    expect(store.getScan()).toMatchObject({ source: 'example', corners: CORNERS, isMoved: false });
  });

  test('a photo replaces the example', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    finish(last());
    readPhoto.mockResolvedValue(picture());
    await store.openPhoto(FILE);
    expect(store.getScan()).toMatchObject({ source: 'example', stage: 'finding' });
    finish(last());
    expect(store.getScan()).toMatchObject({ source: 'yours', stage: 'ready' });
  });

  test('pages of an older photo are ignored', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    const example = last();
    readPhoto.mockResolvedValue(picture());
    await store.openPhoto(FILE);
    const photo = last();
    finish(example);
    expect(store.getScan()).toMatchObject({ stage: 'finding' });
    expect(store.getScan().flat).toBeUndefined();
    finish(photo);
    expect(store.getScan()).toMatchObject({ source: 'yours', stage: 'ready' });
  });

  test('a file that opens too late does not replace a later choice', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    let open: (photo: Pixels) => void = () => {};
    readPhoto.mockReturnValue(new Promise((resolve) => (open = resolve)));
    const opening = store.openPhoto(FILE);
    store.openExample();
    open(picture());
    await opening;
    expect(sent.every(({ kind }) => kind === 'example')).toBe(true);
  });

  test('a bad file says why and leaves the last photo in place', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    finish(last());
    const { PhotoProblem } = await import('./open-photo');
    readPhoto.mockRejectedValue(new PhotoProblem('Not a photo.'));
    await store.openPhoto(FILE);
    expect(store.getScan()).toMatchObject({ source: 'example', stage: 'ready', problem: 'Not a photo.', corners: CORNERS });
    store.openExample();
    expect(store.getScan().problem).toBeUndefined();
  });

  test('a photo the scanner fails on leaves the last one in place and usable', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    finish(last());
    readPhoto.mockResolvedValue(picture());
    await store.openPhoto(FILE);
    answer({ kind: 'failed', request: 'photo', number: 2 });
    expect(store.getScan()).toMatchObject({ source: 'example', stage: 'ready' });
    expect(store.getScan().problem).toBeTruthy();
    store.moveCorners(CORNERS);
    vi.runAllTimers();
    expect(last()).toMatchObject({ kind: 'corners', id: 1 });
  });

  test('moving a corner flattens once, after it rests, and only the last move counts', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    finish(last());
    const moved = (x: number): Quad => [{ x, y: 12 }, CORNERS[1], CORNERS[2], CORNERS[3]];
    store.moveCorners(moved(20));
    store.moveCorners(moved(30));
    expect(store.getScan()).toMatchObject({ isMoved: true, stage: 'flattening', corners: moved(30) });
    expect(store.getScan().flat).toBeDefined();
    vi.runAllTimers();
    const asked = sent.filter(({ kind }) => kind === 'corners');
    expect(asked).toHaveLength(1);
    store.moveCorners(moved(25));
    finish(asked[0]!);
    expect(store.getScan().stage).toBe('flattening');
    vi.runAllTimers();
    finish(last());
    expect(store.getScan().stage).toBe('ready');
  });

  test('corners put back where the scanner had them no longer count as moved', async () => {
    const store = await freshStore();
    store.subscribe(() => {});
    finish(last());
    store.moveCorners([{ x: 20, y: 12 }, CORNERS[1], CORNERS[2], CORNERS[3]]);
    expect(store.getScan().isMoved).toBe(true);
    store.moveCorners(CORNERS);
    expect(store.getScan().isMoved).toBe(false);
  });

  test('a PDF needs a scan, and a failure is passed on', async () => {
    const store = await freshStore();
    await expect(store.makePdf(LOOK)).rejects.toThrow(/ready/);
    store.subscribe(() => {});
    finish(last());
    const pdf = store.makePdf(LOOK);
    expect(last()).toMatchObject({ kind: 'full page', corners: CORNERS, look: LOOK });
    answer({ kind: 'failed', request: 'full page', number: 1 });
    await expect(pdf).rejects.toThrow(/PDF/);
  });
});
