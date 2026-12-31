import { getScan, moveCorners, subscribe } from './scan-store';
import type { Finding, Quad, Scan } from './types';
import type { Comparison, Cover, Reply, Request } from './methods.worker';

export type Method = 'lines' | 'corners';

export interface Methods {
  readonly scan: Scan;
  /** Both methods on the photo as it is. */
  readonly plain?: Comparison;
  /** Both methods with a thumb over one corner. */
  readonly covered?: Comparison;
  readonly isCovered: boolean;
  readonly hasFailed: boolean;
}

type Listener = (methods: Methods) => void;

/** The thumb's size, compared with the photo's width. */
const THUMB_SIZE = 0.06;
/** The visuals start working this far before the reader gets to them. */
const EARLY = '800px';
const SAME_PLACE = 0.5;

let current: Methods = { scan: getScan(), isCovered: false, hasFailed: false };
const listeners = new Set<Listener>();
let worker: Worker | undefined;
let stopScan: (() => void) | undefined;
let count = 0;
/** The question each kind of answer is waiting for. An answer with another number is out of date. */
let waiting: { readonly plain?: number; readonly covered?: number } = {};

function publish(change: Partial<Methods>): void {
  current = { ...current, ...change };
  listeners.forEach((listener) => listener(current));
}

function giveUp(): void {
  worker?.terminate();
  worker = undefined;
  waiting = {};
  publish({ hasFailed: true });
}

function receive({ data: { id, comparison } }: MessageEvent<Reply>): void {
  if (id !== waiting.plain && id !== waiting.covered) return;
  if (!comparison) return publish({ hasFailed: true });
  publish(id === waiting.plain ? { plain: comparison } : { covered: comparison });
}

function ask(finding: Finding, cover?: Cover): number {
  if (!worker) {
    worker = new Worker(new URL('./methods.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', receive);
    worker.addEventListener('error', giveUp);
  }
  const request: Request = { id: ++count, small: finding.small, cover };
  worker.postMessage(request);
  return request.id;
}

function follow(scan: Scan): void {
  if (scan.finding !== current.scan.finding) {
    waiting = {};
    publish({ scan, plain: undefined, covered: undefined, isCovered: false, hasFailed: false });
  } else publish({ scan });
  // The scanner is done with this photo, so the two methods have the device to themselves.
  if (scan.finding && scan.stage === 'ready' && waiting.plain === undefined) waiting = { plain: ask(scan.finding) };
}

/** Calls the listener now and after every change, from when the reader is near `element` until `signal` ends. */
export function subscribeNear(element: Element, signal: AbortSignal, listener: Listener): void {
  const views = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      views.disconnect();
      listeners.add(listener);
      stopScan ??= subscribe(follow);
      listener(current);
    },
    { rootMargin: EARLY },
  );
  views.observe(element);
  signal.addEventListener('abort', () => {
    views.disconnect();
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stopScan?.();
    stopScan = undefined;
  });
}

/** Puts a thumb over the page's top right corner, or takes it away. */
export function toggleCover(): void {
  const { scan, plain, covered, isCovered } = current;
  const corner = (plain?.byLines.quad ?? plain?.byCorners.quad)?.[1];
  if (!scan.finding || !corner) return;
  if (!covered && waiting.covered === undefined) {
    const cover = { x: corner.x, y: corner.y, radius: scan.finding.small.width * THUMB_SIZE };
    waiting = { ...waiting, covered: ask(scan.finding, cover) };
  }
  publish({ isCovered: !isCovered });
}

const quadOf = ({ plain }: Methods, method: Method): Quad | undefined =>
  method === 'lines' ? plain?.byLines.quad : plain?.byCorners.quad;

const isSame = (a: Quad, b: Quad): boolean => a.every(({ x, y }, i) => Math.hypot(x - b[i]!.x, y - b[i]!.y) < SAME_PLACE);

/** Hands one method's corners to the rest of the article. */
export function useMethod(method: Method): void {
  const quad = quadOf(current, method);
  if (quad) {
    chosen = method;
    moveCorners(quad);
  }
}
let chosen: Method = 'lines';

/** Whose corners the rest of the article is using, or undefined when the reader moved them. */
export function methodInUse(methods: Methods): Method | undefined {
  const { corners } = methods.scan;
  const others: readonly Method[] = chosen === 'lines' ? ['lines', 'corners'] : ['corners', 'lines'];
  return others.find((method) => {
    const quad = quadOf(methods, method);
    return corners && quad && isSame(corners, quad);
  });
}
