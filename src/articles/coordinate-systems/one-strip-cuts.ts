import type { Spot } from './earth-marks';
import { RADIANS } from './flat-maps';
import type { EarthView } from './types';

export const STRIPS = 60;
/** The strips stop here, and polar maps take over. */
export const STRIP_LATS = [-80, 84] as const;

const PARTS = 41;
const LATITUDES = Array.from({ length: PARTS + 1 }, (_, i) => {
  const latitude = (STRIP_LATS[0] + ((STRIP_LATS[1] - STRIP_LATS[0]) * i) / PARTS) * RADIANS;
  return { out: Math.cos(latitude), height: Math.sin(latitude) };
});

/**
 * The first `count` cuts between the strips, from 180° west on: the parts that face the viewer, on a round Earth.
 * The same as `placeOnCanvas`, but sines are shared, because this is thousands of places in every frame.
 */
export function cutLines({ middleLng, tilt, centre, radius }: EarthView, count: number): readonly (readonly Spot[])[] {
  const [cosTilt, sinTilt] = [Math.cos(tilt * RADIANS), Math.sin(tilt * RADIANS)];
  return Array.from({ length: count }, (_, i) => {
    const turned = (i * 6 - 180 - middleLng) * RADIANS;
    const [sin, cos] = [Math.sin(turned), Math.cos(turned)];
    const spots: Spot[] = [];
    // A cut dips behind the globe only once, near its lower end, or shows only near its upper end. So one line is enough.
    for (const { out, height } of LATITUDES) {
      const towards = out * cos;
      if (height * sinTilt + towards * cosTilt < 0) continue;
      spots.push({ x: centre.x + out * sin * radius, y: centre.y - (height * cosTilt - towards * sinTilt) * radius });
    }
    return spots;
  });
}
