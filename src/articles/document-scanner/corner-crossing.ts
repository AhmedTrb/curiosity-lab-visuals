import { MathsFigure, written } from './maths-figure';
import { crossing } from './maths-corners';
import { lineThrough } from './maths-runs';
import type { Finding, Line, Quad } from './types';

const SIDES = ['Top side', 'Right side', 'Bottom side', 'Left side'] as const;

function asEquation({ angle, distance }: Line): string {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return `${written(cos, 3)}x ${sin < 0 ? '−' : '+'} ${Math.abs(sin).toFixed(3)}y = ${written(distance, 1)}`;
}

export class CornerCrossingFigure extends MathsFigure {
  protected show({ small }: Finding, corners: Quad) {
    const corner = Number(this.choice);
    const before = (corner + 3) % 4;
    const side = (i: number): Line => lineThrough(corners[i]!, corners[(i + 1) % 4]!, small.width, small.height);
    const [one, two] = [side(before), side(corner)];
    const met = crossing(one, two);
    this.setText('one-name', SIDES[before]!);
    this.setText('one', asEquation(one));
    this.setText('two-name', SIDES[corner]!);
    this.setText('two', asEquation(two));
    this.setText('met', met ? `x = ${written(met.x, 1)}, y = ${written(met.y, 1)}` : 'nowhere');
    this.setText('pixel', met ? `(${written(met.x + small.width / 2)}, ${written(met.y + small.height / 2)})` : 'nowhere');
  }
}
