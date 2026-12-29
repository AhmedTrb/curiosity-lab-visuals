/** Positions for the central-angle diagram, in SVG units. A and B sit either side of the top. */
export const VIEW = { width: 360, height: 310 } as const;
export const CENTRE = { x: 180, y: 175 } as const;
export const RADIUS = 110;

const ANGLE_MARK_RADIUS = 30;
const LABEL_RADIUS = RADIUS + 18;
/** Keeps the letters A and B apart when the points almost touch. */
const MIN_LABEL_HALF_ANGLE = Math.PI / 18;

interface Position {
  readonly x: number;
  readonly y: number;
}

export interface Geometry {
  readonly a: Position;
  readonly b: Position;
  readonly labelA: Position;
  readonly labelB: Position;
  readonly radiusLabel: Position;
  readonly surfaceArc: string;
  readonly angleMark: string;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** A position `angle` radians clockwise from the top. */
function polar(radius: number, angle: number): Position {
  return {
    x: round(CENTRE.x + radius * Math.sin(angle)),
    y: round(CENTRE.y - radius * Math.cos(angle)),
  };
}

function arc(radius: number, half: number): string {
  const from = polar(radius, -half);
  const to = polar(radius, half);
  return `M${from.x} ${from.y}A${radius} ${radius} 0 0 1 ${to.x} ${to.y}`;
}

export function centralAngleGeometry(thetaRad: number): Geometry {
  const half = thetaRad / 2;
  const labelHalf = Math.max(half, MIN_LABEL_HALF_ANGLE);
  const middle = polar(RADIUS / 2, -half);
  return {
    a: polar(RADIUS, -half),
    b: polar(RADIUS, half),
    labelA: polar(LABEL_RADIUS, -labelHalf),
    labelB: polar(LABEL_RADIUS, labelHalf),
    // Beside the middle of the line to A, on the side away from B.
    radiusLabel: {
      x: round(middle.x - 14 * Math.cos(half)),
      y: round(middle.y + 14 * Math.sin(half)),
    },
    surfaceArc: arc(RADIUS, half),
    angleMark: `${arc(ANGLE_MARK_RADIUS, half)}L${CENTRE.x} ${CENTRE.y}Z`,
  };
}
