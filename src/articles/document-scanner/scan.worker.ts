import { cleanUp } from './clean';
import { shrink } from './edges';
import { flattenPage, moveToCopy } from './homography';
import { applyLook, type Look } from './page-styles';
import { findPage, wholePicture } from './quads';
import { takeExamplePhoto } from './sample-photo';
import type { CleanPage, Finding, FlatPage, Pixels, Quad } from './types';

/** `id` counts photos and `turn` counts changes of the corners, so late answers can be told from new ones. */
export type Request =
  | { readonly kind: 'example'; readonly id: number; readonly turn: number }
  | { readonly kind: 'photo'; readonly id: number; readonly turn: number; readonly photo: Pixels }
  | { readonly kind: 'corners'; readonly id: number; readonly turn: number; readonly corners: Quad }
  | { readonly kind: 'full page'; readonly ticket: number; readonly corners: Quad; readonly look: Look };

export type Reply =
  | { readonly kind: 'opened'; readonly id: number }
  | { readonly kind: 'found'; readonly id: number; readonly photo: Pixels; readonly finding: Finding; readonly corners: Quad }
  | { readonly kind: 'flat'; readonly turn: number; readonly flat: FlatPage }
  | { readonly kind: 'clean'; readonly turn: number; readonly clean: CleanPage }
  | { readonly kind: 'full page'; readonly ticket: number; readonly page: Pixels }
  | { readonly kind: 'failed'; readonly request: Request['kind']; readonly number: number };

const SMALL = 500;
const PREVIEW = 1000;
const FULL = 3000;

let current: { readonly id: number; readonly photo: Pixels; readonly small: Pixels } | undefined;
let example: Pixels | undefined;

const reply = (message: Reply, transfer: Transferable[] = []): void => self.postMessage(message, { transfer });

function scan(id: number, turn: number, photo: Pixels): void {
  reply({ kind: 'opened', id });
  const small = shrink(photo, SMALL);
  const finding = findPage(small);
  const corners = finding.candidates[0]?.quad ?? wholePicture(small.width, small.height);
  current = { id, photo, small };
  reply({ kind: 'found', id, photo: shrink(photo, PREVIEW), finding, corners });
  flattenAndClean(turn, corners);
}

function flattenAndClean(turn: number, corners: Quad): void {
  if (!current) return;
  const { photo, small } = current;
  const flat = flattenPage(photo, moveToCopy(corners, small, photo), PREVIEW);
  reply({ kind: 'flat', turn, flat });
  reply({ kind: 'clean', turn, clean: cleanUp(flat.page) });
}

function answer(request: Request): void {
  switch (request.kind) {
    case 'example':
      example ??= takeExamplePhoto().photo;
      return scan(request.id, request.turn, example);
    case 'photo':
      return scan(request.id, request.turn, request.photo);
    case 'corners':
      if (current?.id === request.id) flattenAndClean(request.turn, request.corners);
      return;
    case 'full page': {
      if (!current) throw new Error('There is no photo yet.');
      const { photo, small } = current;
      const flat = flattenPage(photo, moveToCopy(request.corners, small, photo), FULL).page;
      const page = applyLook(flat, request.look.style === 'original' ? flat : cleanUp(flat).page, request.look);
      return reply({ kind: 'full page', ticket: request.ticket, page }, [page.data.buffer]);
    }
  }
}

self.addEventListener('message', ({ data }: MessageEvent<Request>) => {
  try {
    answer(data);
  } catch (error) {
    console.error('The scan failed.', error);
    const number = data.kind === 'full page' ? data.ticket : data.kind === 'corners' ? data.turn : data.id;
    reply({ kind: 'failed', request: data.kind, number });
  }
});
