import { PhotoProblem, readPhoto } from './open-photo';
import type { Look } from './page-styles';
import { buildPdf } from './pdf';
import { keepShape } from './quads';
import type { Reply, Request } from './scan.worker';
import type { Pixels, Quad, Scan } from './types';

type Listener = (scan: Scan) => void;

/** How long the corners must rest before the page is flattened again. */
const REST_MS = 120;
const JPEG_QUALITY = 0.9;
const SCAN_FAILED = "Something went wrong with that photo. Try another one.";

let current: Scan = { source: 'example', stage: 'opening', isMoved: false };
const listeners = new Set<Listener>();

let worker: Worker | undefined;
/** Photos are numbered. `asked` is the last one sent to the worker and `shown` the last one that came back. */
let asked = 0;
let shown = 0;
/** Counts changes of the corners, so that only the last one's page is shown. */
let turn = 0;
/** Counts choices of a photo. A file that takes long to open must not replace a later choice. */
let choice = 0;
let isOpeningFile = false;
/** Where the scanner itself put the corners of the shown photo. */
let found: Quad | undefined;
/** Closer than this, in pixels, the corners count as back where the scanner put them. */
const SAME_PLACE = 0.01;
let sources: ReadonlyMap<number, Scan['source']> = new Map();
let rest: ReturnType<typeof setTimeout> | undefined;
let tickets = 0;
const waiting = new Map<number, { resolve: (page: Pixels) => void; reject: (reason: Error) => void }>();

function publish(change: Partial<Scan>): void {
  current = { ...current, ...change };
  listeners.forEach((listener) => listener(current));
}

const isWaitingForPhoto = (): boolean => isOpeningFile || asked !== shown;

/** Where the work on the shown page stands, for when a newer photo fails. */
function stageOfShown(): Scan['stage'] {
  if (current.finding === undefined || current.clean !== undefined) return 'ready';
  return current.flat === undefined ? 'flattening' : 'cleaning';
}

function receive({ data: reply }: MessageEvent<Reply>): void {
  switch (reply.kind) {
    case 'opened':
      if (reply.id === asked && !isOpeningFile) publish({ stage: 'finding' });
      return;
    case 'found':
      shown = reply.id;
      found = reply.corners;
      publish({
        source: sources.get(reply.id) ?? 'yours',
        stage: isWaitingForPhoto() ? current.stage : 'flattening',
        photo: reply.photo,
        finding: reply.finding,
        corners: reply.corners,
        isMoved: false,
        flat: undefined,
        clean: undefined,
      });
      return;
    case 'flat':
      if (reply.turn === turn) publish({ flat: reply.flat, clean: undefined, stage: isWaitingForPhoto() ? current.stage : 'cleaning' });
      return;
    case 'clean':
      if (reply.turn === turn) publish({ clean: reply.clean, stage: isWaitingForPhoto() ? current.stage : 'ready' });
      return;
    case 'full page':
      waiting.get(reply.ticket)?.resolve(reply.page);
      waiting.delete(reply.ticket);
      return;
    case 'failed':
      return fail(reply);
  }
}

function fail({ request, number }: Extract<Reply, { kind: 'failed' }>): void {
  if (request === 'full page') {
    waiting.get(number)?.reject(new Error("The PDF couldn't be made. Try again."));
    waiting.delete(number);
    return;
  }
  if (request === 'corners' ? number !== turn : number !== asked) return;
  // The photo before it is still in place, in the worker too.
  if (request !== 'corners') asked = shown;
  publish({ stage: 'ready', problem: SCAN_FAILED });
}

/** The worker itself broke, for example because it couldn't be loaded. */
function giveUp(): void {
  worker?.terminate();
  worker = undefined;
  asked = shown;
  waiting.forEach(({ reject }) => reject(new Error(SCAN_FAILED)));
  waiting.clear();
  publish({ stage: 'ready', problem: "The scanner couldn't start. Reload the page to try again." });
}

function send(request: Request, transfer: Transferable[] = []): void {
  if (!worker) {
    worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', receive);
    worker.addEventListener('error', giveUp);
  }
  worker.postMessage(request, transfer);
}

/** A new photo gets a new number, and any page still being flattened no longer counts. */
function nextPhoto(source: Scan['source']): { id: number; turn: number } {
  clearTimeout(rest);
  asked++;
  turn++;
  sources = new Map([...sources, [asked, source]]);
  return { id: asked, turn };
}

/** True when the scanner found no page and the reader hasn't placed the corners either. */
export const hasNoPage = ({ finding, isMoved }: Pick<Scan, 'finding' | 'isMoved'>): boolean =>
  finding !== undefined && finding.candidates.length === 0 && !isMoved;
export const NO_PAGE_WORDS = 'No page was found, so this is nearly the whole photo. Place the corners in the step above to see this work.';

export function getScan(): Scan {
  return current;
}

/** Calls the listener now and after every change. The first call starts the example. Returns a function that stops it. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (asked === 0 && !isOpeningFile) openExample();
  else listener(current);
  return () => listeners.delete(listener);
}

/** Scans a photo from the reader's device. Never throws: what went wrong is in `problem`. */
export async function openPhoto(file: File): Promise<void> {
  const mine = ++choice;
  isOpeningFile = true;
  publish({ stage: 'opening', problem: undefined });
  try {
    const photo = await readPhoto(file);
    if (mine !== choice) return;
    isOpeningFile = false;
    send({ kind: 'photo', ...nextPhoto('yours'), photo }, [photo.data.buffer]);
    publish({ stage: 'finding' });
  } catch (error) {
    if (mine !== choice) return;
    isOpeningFile = false;
    if (!(error instanceof PhotoProblem)) console.error('The photo could not be opened.', error);
    publish({
      stage: asked === shown ? stageOfShown() : 'finding',
      problem: error instanceof PhotoProblem ? error.message : SCAN_FAILED,
    });
  }
}

export function openExample(): void {
  choice++;
  isOpeningFile = false;
  send({ kind: 'example', ...nextPhoto('example') });
  publish({ stage: 'opening', problem: undefined });
}

/** Moves the corners as far as the shape stays a page, and flattens it again once they rest. */
export function moveCorners(corners: Quad): void {
  const { finding, corners: before } = current;
  if (!finding || !before || !found) return;
  const { width, height } = finding.small;
  const moved = keepShape(before, corners, width, height);
  const from = found;
  const isMoved = moved.some(({ x, y }, i) => Math.hypot(x - from[i]!.x, y - from[i]!.y) > SAME_PLACE);
  turn++;
  publish({ corners: moved, isMoved, stage: isWaitingForPhoto() ? current.stage : 'flattening' });
  clearTimeout(rest);
  const request: Request = { kind: 'corners', id: shown, turn, corners: moved };
  rest = setTimeout(() => send(request), REST_MS);
}

async function toJpeg({ width, height, data }: Pixels): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.putImageData(new ImageData(data, width, height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error("The PDF couldn't be made. Try again.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** The page in the chosen style as a PDF, from the full photo. Rejects with a message for the reader. */
export async function makePdf(look: Look): Promise<Blob> {
  const { corners } = current;
  if (!corners) throw new Error("The scan isn't ready yet. Try again in a moment.");
  const ticket = ++tickets;
  const page = await new Promise<Pixels>((resolve, reject) => {
    waiting.set(ticket, { resolve, reject });
    send({ kind: 'full page', ticket, corners, look });
  });
  return new Blob([buildPdf(await toJpeg(page), page.width, page.height)], { type: 'application/pdf' });
}
