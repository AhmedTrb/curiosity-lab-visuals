import type { Pixels } from './types';

/** The same bytes whichever way round a device stores its numbers. */
const [WHITE, BLACK] = new Uint32Array(Uint8Array.of(255, 255, 255, 255, 0, 0, 0, 255).buffer) as unknown as [number, number];

/**
 * `blackOrWhite` for trying many cut-offs on one picture, quickly enough for every frame.
 * The brightness is worked out once, and every call returns the same picture with new pixels in it.
 */
export function cutter({ width, height, data }: Pixels): (cutoff: number) => Pixels {
  const brightness = Float64Array.from(
    { length: width * height },
    (_, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!,
  );
  const out: Pixels = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const pixels = new Uint32Array(out.data.buffer);
  return (cutoff) => {
    for (let i = 0; i < pixels.length; i++) pixels[i] = brightness[i]! < cutoff ? BLACK : WHITE;
    return out;
  };
}
