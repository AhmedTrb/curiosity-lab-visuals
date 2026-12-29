import { centralAngleRad, EARTH_RADIUS_KM } from './distance';
import { formatWholeKm } from './format';
import type { Pair } from './points-store';
import { add, length, scale, toVector, type Vector } from './vectors';

/**
 * The haversine formula as four corners of a flat shape inside the ball. The two corners that are
 * not A or B sit at one point's latitude and the other's longitude. Ptolemy's theorem for this
 * shape, diagonal² = side² + top × bottom, is the haversine formula times 4.
 */
export interface Parts {
  readonly a: Vector;
  readonly b: Vector;
  /** B's latitude on A's longitude. */
  readonly aboveA: Vector;
  /** A's latitude on B's longitude. */
  readonly belowB: Vector;
  readonly northSouth: number;
  readonly eastWestAtA: number;
  readonly eastWestAtB: number;
  readonly tunnel: number;
  readonly thetaRad: number;
}

const between = (a: Vector, b: Vector) => length(add(b, scale(a, -1)));

export function haversineParts({ a, b }: Pair): Parts {
  const corners = {
    a: toVector(a),
    b: toVector(b),
    aboveA: toVector({ lat: b.lat, lng: a.lng }),
    belowB: toVector({ lat: a.lat, lng: b.lng }),
  };
  return {
    ...corners,
    northSouth: between(corners.a, corners.aboveA),
    eastWestAtA: between(corners.a, corners.belowB),
    eastWestAtB: between(corners.aboveA, corners.b),
    tunnel: between(corners.a, corners.b),
    thetaRad: centralAngleRad(a, b),
  };
}

const DEG = 180 / Math.PI;
const show = (value: number) => value.toFixed(3);

export interface StepText {
  readonly title: string;
  readonly body: string;
}

export function stepTexts(parts: Parts): readonly StepText[] {
  const { northSouth, eastWestAtA, eastWestAtB, tunnel, thetaRad } = parts;
  return [
    {
      title: 'Start with two points on a ball',
      body: 'Make the ball see-through and say its radius is 1. Straight lines through the inside are easier to measure than curves on the outside. Drag to turn the ball.',
    },
    {
      title: 'Go north–south',
      body: `Keep the longitude and change only the latitude. The straight line through the ball is 2 sin(Δφ/2), here ${show(northSouth)} long.`,
    },
    {
      title: 'Go east–west, at both latitudes',
      body: `Now change only the longitude. The same turn gives ${show(eastWestAtA)} at A's latitude and ${show(eastWestAtB)} at B's. Closer to a pole, the line is shorter. That is what cos φ does.`,
    },
    {
      title: 'Dig a tunnel from A to B',
      body: `The four lines are the sides of a flat shape, and the tunnel is its diagonal. Tunnel² = north–south² + the two east–west lines multiplied together. The tunnel is ${show(tunnel)} long.`,
    },
    {
      title: 'Turn the tunnel into an angle',
      body: `Half the tunnel is the sine of half the angle at the centre. So θ = 2 arcsin(${show(tunnel / 2)}) = ${(thetaRad * DEG).toFixed(1)}°.`,
    },
    {
      title: 'Walk along the surface',
      body: `The angle is ${show(thetaRad)} radians. Multiply by the Earth's radius to get ${formatWholeKm(thetaRad * EARTH_RADIUS_KM)}. The tunnel itself would be ${formatWholeKm(tunnel * EARTH_RADIUS_KM)}.`,
    },
  ];
}

/** The two parts that add up to h. */
export function haversineSum({ northSouth, eastWestAtA, eastWestAtB }: Parts) {
  return { northSouth: northSouth ** 2 / 4, eastWest: (eastWestAtA * eastWestAtB) / 4 };
}
