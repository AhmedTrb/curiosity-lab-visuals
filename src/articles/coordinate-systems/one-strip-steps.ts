import { epsgOfStrip, middleOfStrip } from './flat-maps';
import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'Stretching comes from flattening too much at once. So cut the Earth into 60 thin strips.', seconds: 4.5 },
  { sentence: 'Lay just one of them flat. It is so narrow that lengths are at most about 1 in 1,000 wrong.', seconds: 5 },
  { sentence: 'Now a place can be given in metres. The middle line is called 500,000 m, so no number goes below zero.', seconds: 5.5 },
  { sentence: 'Good for: satellite photos. The raw photo is slanted, so a computer refills its pixels on the strip’s 10 m grid.', seconds: 8 },
  {
    sentence: 'The problem: the next strip has its own tilted grid, and the same numbers come back. Read them in the wrong strip and you are 238 km away.',
    seconds: 7,
  },
];

const spoken = (lng: number) => (lng === 0 ? '0°' : `${Math.abs(lng)}° ${lng < 0 ? 'west' : 'east'}`);

/** What the reader learns about a strip that they chose. */
export function aboutStrip(strip: number): string {
  const [west, east] = [middleOfStrip(strip) - 3, middleOfStrip(strip) + 3];
  return `Strip ${strip} goes from ${spoken(west)} to ${spoken(east)}. Its code is ${epsgOfStrip(strip, 1)} in the north, and ${epsgOfStrip(strip, -1)} in the south.`;
}
