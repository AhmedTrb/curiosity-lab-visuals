import { lineEnds } from './hough';
import { asCanvas, fitInside, type Box } from './pictures';
import type { Finding, Pixels, Quad, Spot } from './types';
import { dotsOf, type Shown, type StageId } from './your-turn-stages';

export type Colours = Readonly<Record<'paper' | 'edge' | 'line' | 'page', string>>;

const DIMMED = 0.72;
const FAINTEST = 0.12;
const layers = new WeakMap<Finding, HTMLCanvasElement>();

/** The edge dots as a see-through picture. */
function edgeLayer(finding: Finding, colour: string): HTMLCanvasElement {
  const known = layers.get(finding);
  if (known) return known;
  const { width, height } = finding.edges;
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const pen = layer.getContext('2d');
  if (pen) {
    pen.fillStyle = colour;
    dotsOf(finding).forEach((dot, i) => dot && pen.fillRect(i % width, Math.floor(i / width), 1, 1));
  }
  layers.set(finding, layer);
  return layer;
}

function dim(pen: CanvasRenderingContext2D, { x, y, width, height }: Box, colour: string, hole?: readonly Spot[]) {
  pen.save();
  pen.globalAlpha *= DIMMED;
  pen.fillStyle = colour;
  pen.beginPath();
  pen.rect(x, y, width, height);
  if (hole) trace(pen, hole);
  pen.fill('evenodd');
  pen.restore();
}

function trace(pen: CanvasRenderingContext2D, spots: readonly Spot[]) {
  spots.forEach(({ x, y }, i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  pen.closePath();
}

function drawLines(pen: CanvasRenderingContext2D, finding: Finding, box: Box, colour: string) {
  const { width, height } = finding.small;
  const scale = box.width / width;
  const most = Math.max(...finding.lines.map(({ votes }) => votes));
  pen.save();
  pen.strokeStyle = colour;
  pen.lineWidth = Math.max(1, box.width / 220);
  const opacity = pen.globalAlpha;
  for (const line of finding.lines) {
    const ends = lineEnds(line, width, height);
    if (!ends) continue;
    // The more votes, the brighter. Squared, so that the leaders stand out.
    pen.globalAlpha = opacity * Math.max(FAINTEST, (line.votes / most) ** 2);
    pen.beginPath();
    pen.moveTo(box.x + ends[0].x * scale, box.y + ends[0].y * scale);
    pen.lineTo(box.x + ends[1].x * scale, box.y + ends[1].y * scale);
    pen.stroke();
  }
  pen.restore();
}

function drawPage(pen: CanvasRenderingContext2D, finding: Finding, corners: Quad, box: Box, colours: Colours) {
  const scale = box.width / finding.small.width;
  const quad = corners.map(({ x, y }) => ({ x: box.x + x * scale, y: box.y + y * scale }));
  dim(pen, box, colours.paper, quad);
  pen.strokeStyle = colours.page;
  pen.lineWidth = Math.max(2, box.width / 120);
  pen.beginPath();
  trace(pen, quad);
  pen.stroke();
}

function drawPicture(pen: CanvasRenderingContext2D, picture: Pixels, room: Box): Box {
  const box = fitInside(picture, room);
  pen.drawImage(asCanvas(picture), box.x, box.y, box.width, box.height);
  return box;
}

/** Each step is drawn over the one before it, so that the reader sees what it added. */
export function drawStage(pen: CanvasRenderingContext2D, id: StageId, scan: Shown, room: Box, colours: Colours) {
  const { photo, finding, corners, flat, clean } = scan;
  pen.imageSmoothingQuality = 'high';
  if (id === 'flat' || id === 'clean') {
    const page = id === 'flat' ? flat?.page : clean?.page;
    if (page) drawPicture(pen, page, room);
    return;
  }
  if (!photo) return;
  const box = drawPicture(pen, photo, room);
  if (id === 'photo' || !finding) return;
  if (id === 'page') {
    if (corners) drawPage(pen, finding, corners, box, colours);
    return;
  }
  dim(pen, box, colours.paper);
  // Dots fade when the picture shrinks, so a small copy gets them twice.
  const coats = box.width < finding.small.width / 2 ? 2 : 1;
  for (let coat = 0; coat < coats; coat++) {
    pen.drawImage(edgeLayer(finding, colours.edge), box.x, box.y, box.width, box.height);
  }
  if (id === 'lines') {
    dim(pen, box, colours.paper);
    drawLines(pen, finding, box, colours.line);
  }
}
