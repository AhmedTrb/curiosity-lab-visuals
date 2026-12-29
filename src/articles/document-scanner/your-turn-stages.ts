import { edgesAbove } from './edges';
import type { Finding, Scan } from './types';

export type StageId = 'photo' | 'edges' | 'lines' | 'page' | 'flat' | 'clean';
/** The scan, with the last flat and clean page kept in place while new ones are made. */
export type Shown = Scan;

export const STAGES: readonly { readonly id: StageId; readonly name: string }[] = [
  { id: 'photo', name: 'Photo' },
  { id: 'edges', name: 'Edges' },
  { id: 'lines', name: 'Votes' },
  { id: 'page', name: 'Page' },
  { id: 'flat', name: 'Flat' },
  { id: 'clean', name: 'Clean' },
];

const dots = new WeakMap<Finding, Uint8Array>();

/** The dots the scanner itself used. Worked out once per photo. */
export function dotsOf(finding: Finding): Uint8Array {
  const found = dots.get(finding) ?? edgesAbove(finding.edges, finding.cutoff);
  dots.set(finding, found);
  return found;
}

export const countDots = (finding: Finding): number => dotsOf(finding).reduce((sum, dot) => sum + dot, 0);

export function isReady(id: StageId, { photo, finding, corners, flat, clean }: Shown): boolean {
  if (id === 'photo') return photo !== undefined;
  if (id === 'edges' || id === 'lines') return finding !== undefined;
  if (id === 'page') return corners !== undefined;
  return (id === 'flat' ? flat : clean) !== undefined;
}

function describePage({ finding, isMoved }: Shown): string {
  if (isMoved) return 'The corners are where you put them.';
  const best = finding?.candidates[0];
  if (!best) return 'No four lines made a page, so I kept nearly the whole photo.';
  if (!finding.isSure) return 'My best guess at the page. The border is too unclear to be sure.';
  return `Four lines close into a shape with edge along ${Math.round(best.score * 100)}% of its border.`;
}

function describeShape(ratio: number): string {
  if (Math.abs(ratio - 1) < 0.01) return 'It is as wide as it is tall.';
  return ratio < 1
    ? `It is ${(1 / ratio).toFixed(2)} times as tall as it is wide.`
    : `It is ${ratio.toFixed(2)} times as wide as it is tall.`;
}

/** What the stage changed, in one or two sentences. Empty until the stage is ready. */
export function describeStage(id: StageId, scan: Shown): string {
  if (!isReady(id, scan)) return '';
  const { finding, flat } = scan;
  switch (id) {
    case 'photo':
      return scan.source === 'yours' ? 'Your photo, before anything happens to it.' : 'The photo, before anything happens to it.';
    case 'edges':
      return finding ? `${countDots(finding).toLocaleString('en')} dots where the brightness jumps.` : '';
    case 'lines': {
      const count = finding?.lines.length ?? 0;
      return `The dots voted for ${count} straight ${count === 1 ? 'line' : 'lines'}. Brighter means more votes.`;
    }
    case 'page':
      return describePage(scan);
    case 'flat':
      return `The tilt is undone. ${flat ? describeShape(flat.ratio) : ''}`;
    case 'clean':
      return 'The light is divided out. Paper is white again, and the ink stands out.';
  }
}

export function fileName(now: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `scan-${day}-${two(now.getHours())}${two(now.getMinutes())}.pdf`;
}
