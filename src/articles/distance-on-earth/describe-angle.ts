import { centralAngleRad, EARTH_RADIUS_KM } from './distance';
import { formatKm } from './format';
import type { Pair } from './points-store';

const DEG_PER_RAD = 180 / Math.PI;

/** The central angle of a pair, with the text the diagram shows. */
export function describeAngle({ a, b }: Pair) {
  const thetaRad = centralAngleRad(a, b);
  const degrees = (thetaRad * DEG_PER_RAD).toFixed(1);
  const km = formatKm(EARTH_RADIUS_KM * thetaRad);
  return {
    thetaRad,
    angle: `θ = ${degrees}°`,
    distance: `d = Rθ = ${km}`,
    summary: `A circle cut through the Earth's centre. Lines from the centre to points A and B meet at ${degrees} degrees, and the arc between A and B is ${km} long.`,
  };
}
