import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';
import type { SideKind } from './types';

type Kinds = readonly SideKind[];
/** What the sentences say about a piece. */
export interface PieceWords { readonly bends: number; readonly kinds: Kinds }

/** The piece to follow, for the page before the scans have arrived. */
export const HERO: PieceWords = { bends: FACTS.bends, kinds: ['tab', 'blank', 'blank', 'flat'] };

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const inWords = (count: number) => WORDS[count] ?? String(count);
const capital = (words: string) => words[0]!.toUpperCase() + words.slice(1);
const countOf = (kinds: Kinds, kind: SideKind) => kinds.filter((other) => other === kind).length;

function bendWords({ bends, kinds }: PieceWords): string {
  const [tabs, blanks] = [countOf(kinds, 'tab'), countOf(kinds, 'blank')];
  const places = [tabs > 0 && `on the tab${tabs > 1 ? 's' : ''}`, blanks > 0 && `around the hole${blanks > 1 ? 's' : ''}`].filter(Boolean);
  return `Where are the corners? The outline bends sharply in ${inWords(bends)} places, also ${places.join(' and ')}.`;
}

function sideWords({ kinds }: PieceWords): string {
  const [tabs, blanks, flats] = [countOf(kinds, 'tab'), countOf(kinds, 'blank'), countOf(kinds, 'flat')];
  const parts = ['Cut there.'];
  if (tabs > 0) parts.push(`${capital(inWords(tabs))} ${tabs > 1 ? 'sides stick out: tabs' : 'side sticks out: a tab'}.`);
  if (blanks > 0) parts.push(`${capital(inWords(blanks))}${tabs > 0 ? '' : blanks > 1 ? ' sides' : ' side'} ${blanks > 1 ? 'go in: blanks' : 'goes in: a blank'}.`);
  if (flats === 0) parts.push('None is flat, so this piece comes from the middle of the puzzle.');
  else if (flats === 1) parts.push('And the flat one is the edge of the puzzle.');
  else parts.push(`And ${inWords(flats)} are flat, so this is a corner of the whole puzzle.`);
  return parts.join(' ');
}

export function stepsFor(piece: PieceWords): readonly Step[] {
  return [
    { sentence: 'Take one piece. This is what the scanner saw: the cardboard back, on black. Ignore the pen mark for now.', seconds: 3 },
    { sentence: 'The scan is a grid of tiny squares, called pixels. Every pixel that is bright enough is piece. The rest is background.', seconds: 3.5 },
    { sentence: 'Walk once around the edge, and you have its outline.', seconds: 4.5 },
    { sentence: bendWords(piece), seconds: 4 },
    { sentence: 'Only these four make a shape close to a rectangle that the outline follows. Those are the corners.', seconds: 4 },
    { sentence: sideWords(piece), seconds: 3.5 },
  ];
}

/** The longest that the two sentences about the piece can get, so that the page can keep room for them. */
export const LONGEST_SENTENCES = [
  bendWords({ bends: 13, kinds: ['tab', 'tab', 'blank', 'blank'] }),
  sideWords({ bends: 13, kinds: ['tab', 'blank', 'blank', 'blank'] }),
];

/** What a piece is called on its button. */
export function aboutPiece(kinds: Kinds): string {
  const parts = [
    ['tab', 'tab', 'tabs'],
    ['blank', 'blank', 'blanks'],
    ['flat', 'flat side', 'flat sides'],
  ].flatMap(([kind, one, many]) => {
    const count = countOf(kinds, kind as SideKind);
    return count > 0 ? [`${count} ${count > 1 ? many : one}`] : [];
  });
  return [parts.slice(0, -1).join(', '), parts.at(-1)].filter(Boolean).join(' and ');
}

/** A few sets of four bends that aren't the corners, to show before the right one. `count` bends, in the order of the outline. */
export function setsToTry(count: number, corners: readonly number[]): readonly (readonly number[])[] {
  const isRight = (set: readonly number[]) => set.every((bend, i) => bend === corners[i]);
  return [
    [0, 1, 2, 3],
    [1, 3, 5, 7],
    [count - 5, count - 4, count - 2, count - 1],
    [0, 2, count - 4, count - 2],
  ].filter((set) => !isRight(set));
}
