import { coastLines, pause, whenLoaded } from './country-shapes';
import { cutToPart, drawPath, drawRim, meridian, parallel } from './earth-marks';
import { fillMesh, flatness, MESH_COLUMNS, MESH_FLOATS, MESH_PLACES, MESH_ROWS, partShown } from './earth-shape';
import { groundPainter, groundPieces, litCountries, paintCountry, pieceAround, placeOnMap, themeColour, type Skin } from './earth-skin';
import type { EarthView, Ring } from './types';

/**
 * Draws the Earth, round or on its way to being flat. All visuals share one hidden WebGL canvas,
 * because browsers only allow a few. Without WebGL, the Earth is a see-through line drawing.
 */

const VERTEX = `
attribute vec4 spot;
attribute vec2 onMap;
varying vec2 where;
varying float light;
void main() {
  gl_Position = vec4(spot.xyz, 1.0);
  where = onMap;
  light = spot.w;
}`;

// Half precision is too coarse to find a pixel in a map this wide.
// A country is found from its middle, so that the jump where a turn is complete lies on the other side of the Earth.
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 where;
varying float light;
uniform sampler2D map;
uniform bool isCountry;
uniform vec4 place;
void main() {
  vec2 spot = where;
  if (isCountry) {
    vec2 away = where - place.xy;
    away.x -= floor(away.x + 0.5);
    spot = away * place.zw + 0.5;
  }
  vec4 paint = texture2D(map, spot);
  if (isCountry && (spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0)) discard;
  float side = gl_FrontFacing ? 1.0 : 0.45;
  gl_FragColor = vec4(paint.rgb * light * side, paint.a);
}`;

const FLOAT_BYTES = 4;
const MAP_WIDTH = 4096;
const SMALL_MAP_WIDTH = 2048;
const SHARPEST = 16;
/** Getting ready stops this often, so that scrolling stays smooth. */
const SLICE_MS = 8;
/** After this many short waits, the Earth is drawn whether the graphics card is done or not. */
const MOST_WAITS = 500;

type Gl = WebGLRenderingContext | WebGL2RenderingContext;

/** A country on its own small map, which is laid over the ground. */
interface Patch {
  readonly map: WebGLTexture;
  readonly place: readonly [number, number, number, number];
}

interface Sheet {
  readonly canvas: HTMLCanvasElement;
  readonly gl: Gl;
  readonly mesh: Float32Array;
  readonly mapWidth: number;
  readonly ground: WebGLTexture;
  readonly patches: Map<string, Patch>;
  readonly isCountry: WebGLUniformLocation | null;
  readonly place: WebGLUniformLocation | null;
}

/** Missing while it is being made, when this browser can't, and when the graphics card took it away. */
let sheet: Sheet | undefined;
let opening: Promise<void> | undefined;

/** Makes the sheet and paints the ground, in many small steps. Without WebGL it does nothing. */
function prepareSheet(): Promise<void> {
  opening ??= openSheet();
  return opening;
}

// Whoever waits for the outlines then finds the Earth ready as well.
whenLoaded(prepareSheet);

async function openSheet() {
  const canvas = document.createElement('canvas');
  const options: WebGLContextAttributes = { alpha: true, antialias: true, premultipliedAlpha: true };
  const gl = (canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options)) as Gl | null;
  if (!gl) return;
  const fill = async () => {
    try {
      sheet = await fillSheet(canvas, gl);
    } catch (error) {
      console.error('The Earth is drawn as lines:', error);
    }
  };
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    sheet = undefined;
  });
  canvas.addEventListener('webglcontextrestored', () => void fill());
  await fill();
}

async function fillSheet(canvas: HTMLCanvasElement, gl: Gl): Promise<Sheet | undefined> {
  await pause();
  const program = await buildProgram(gl);
  if (!program) return undefined;
  gl.useProgram(program);
  laySquares(gl, program);
  gl.enable(gl.DEPTH_TEST);
  // The same depth is allowed, because countries are laid exactly on the ground.
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.SCISSOR_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  await pause();

  const mapWidth = gl.getParameter(gl.MAX_TEXTURE_SIZE) >= MAP_WIDTH ? MAP_WIDTH : SMALL_MAP_WIDTH;
  const ground = await paintGround(gl, mapWidth);
  await pause();
  const ready: Sheet = {
    canvas,
    gl,
    mesh: new Float32Array(MESH_PLACES * MESH_FLOATS),
    mapWidth,
    ground,
    patches: new Map(),
    isCountry: gl.getUniformLocation(program, 'isCountry'),
    place: gl.getUniformLocation(program, 'place'),
  };
  // The first drawing is slow, so it happens here, where nobody sees it.
  const middle = { x: canvas.width / 2, y: canvas.height / 2 };
  const trial: EarthView = { flattening: { kind: 'round' }, middleLng: 0, tilt: 0, centre: middle, radius: middle.y };
  drawOnSheet(ready, trial, { lit: {} }, canvas, canvas);
  await untilDone(gl);
  return gl.isContextLost() ? undefined : ready;
}

async function buildProgram(gl: Gl): Promise<WebGLProgram | undefined> {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return undefined;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // Asking for the result makes the page wait for it. This only asks whether it is there yet.
  const progress = gl.getExtension('KHR_parallel_shader_compile');
  await pause();
  for (let i = 0; progress && i < MOST_WAITS; i++) {
    if (gl.isContextLost() || gl.getProgramParameter(program, progress.COMPLETION_STATUS_KHR)) break;
    await pause();
  }
  if (gl.isContextLost()) return undefined;
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'The shaders do not fit together');
  return program;
}

/** The corners of the mesh's squares, which never change. */
function laySquares(gl: Gl, program: WebGLProgram) {
  const corners = new Uint16Array(MESH_COLUMNS * MESH_ROWS * 6);
  let at = 0;
  for (let row = 0; row < MESH_ROWS; row++) {
    for (let column = 0; column < MESH_COLUMNS; column++) {
      const here = row * (MESH_COLUMNS + 1) + column;
      const above = here + MESH_COLUMNS + 1;
      for (const corner of [here, here + 1, above, here + 1, above + 1, above]) corners[at++] = corner;
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const stride = MESH_FLOATS * FLOAT_BYTES;
  for (const [name, size, offset] of [['spot', 4, 0], ['onMap', 2, 4 * FLOAT_BYTES]] as const) {
    const attribute = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, stride, offset);
  }
}

/** A small canvas that stays in normal memory, because its pixels are handed over straight away. */
function paper(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser gave no canvas to paint the Earth on');
  return ctx;
}

async function paintGround(gl: Gl, mapWidth: number): Promise<WebGLTexture> {
  const ground = gl.createTexture();
  const mapHeight = mapWidth / 2;
  gl.bindTexture(gl.TEXTURE_2D, ground);
  // Newer graphics set all the room aside first. Then every piece goes straight to its place.
  if ('texStorage2D' in gl) gl.texStorage2D(gl.TEXTURE_2D, Math.log2(mapWidth) + 1, gl.RGBA8, mapWidth, mapHeight);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mapWidth, mapHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  keepSharp(gl, gl.REPEAT);
  await pause();

  const paint = groundPainter(mapWidth);
  const pieces = groundPieces(mapWidth);
  const ctx = paper(pieces[0]!.width, pieces[0]!.height);
  await pause();
  let started = performance.now();
  for (const piece of pieces) {
    paint(ctx, piece);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, piece.left, piece.top, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    if (performance.now() - started < SLICE_MS) continue;
    await pause();
    started = performance.now();
  }
  await untilDone(gl);
  gl.generateMipmap(gl.TEXTURE_2D);
  await untilDone(gl);
  return ground;
}

/** For the map that is in use. Without the last part, coastlines near the poles blur, because the map is squeezed far more one way than the other. */
function keepSharp(gl: Gl, atSides: number) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, atSides);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sharpen = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!sharpen) return;
  const most = gl.getParameter(sharpen.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
  gl.texParameteri(gl.TEXTURE_2D, sharpen.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(SHARPEST, most));
}

/** Waits until the graphics card has done everything it was told, without holding up the page. */
async function untilDone(gl: Gl) {
  gl.flush();
  await pause();
  if (!('fenceSync' in gl)) return;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  for (let i = 0; i < MOST_WAITS; i++) {
    await pause();
    if (gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) break;
  }
  gl.deleteSync(fence);
}

/** The countries of a skin, each painted when it is first needed. */
function patchesOf({ gl, mapWidth, patches }: Sheet, skin: Skin): readonly Patch[] {
  return litCountries(skin).map(({ name, rings, colour }) => {
    const key = `${name} ${colour}`;
    const known = patches.get(key);
    if (known) return known;
    const piece = pieceAround(rings, mapWidth);
    const ctx = paper(piece.width, piece.height);
    paintCountry(ctx, rings, colour, piece, mapWidth);
    const map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    keepSharp(gl, gl.CLAMP_TO_EDGE);
    const patch = { map, place: placeOnMap(piece, mapWidth) };
    patches.set(key, patch);
    return patch;
  });
}

/** Paints a skin's countries before they are needed. The ground is ready once `loadShapes()` has finished. */
export function warmSkin(skin: Skin) {
  if (sheet) patchesOf(sheet, skin);
}

/**
 * Draws the Earth. `loadShapes()` must have finished.
 * Clipping and `globalAlpha` work as usual. Move the Earth with `view.centre`, not by moving the canvas.
 */
export function drawEarth(ctx: CanvasRenderingContext2D, view: EarthView, skin: Skin) {
  if (sheet) drawPainted(ctx, view, skin, sheet);
  else drawAsLines(ctx, view, skin);
  drawRim(ctx, view, themeColour('sea-deep'));
}

interface Size {
  readonly width: number;
  readonly height: number;
}

function drawPainted(ctx: CanvasRenderingContext2D, view: EarthView, skin: Skin, ready: Sheet) {
  const { canvas } = ready;
  const { width, height } = ctx.canvas;
  if (width === 0 || height === 0) return;
  // The hidden canvas only ever grows, because visuals of different sizes take turns.
  if (canvas.width < width) canvas.width = width;
  if (canvas.height < height) canvas.height = height;
  const sharpness = ctx.getTransform().a;
  const size = { width: width / sharpness, height: height / sharpness };
  drawOnSheet(ready, view, skin, { width, height }, size);
  ctx.drawImage(canvas, 0, 0, width, height, 0, 0, size.width, size.height);
}

/** Draws in the upper left corner of the hidden canvas. `pixels` is the room there, and `size` the same room in the units of the view. */
function drawOnSheet(ready: Sheet, view: EarthView, skin: Skin, pixels: Size, size: Size) {
  const { canvas, gl, mesh, ground, isCountry, place } = ready;
  // Before anything is bound, because painting a new country binds its own map.
  const patches = patchesOf(ready, skin);
  // A graphics card with little memory may give less than was asked for.
  const [shareX, shareY] = [gl.drawingBufferWidth / canvas.width, gl.drawingBufferHeight / canvas.height];
  const [across, down] = [Math.floor(pixels.width * shareX), Math.floor(pixels.height * shareY)];
  const bottom = gl.drawingBufferHeight - down;
  gl.viewport(0, bottom, across, down);
  gl.scissor(0, bottom, across, down);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.bufferData(gl.ARRAY_BUFFER, fillMesh(mesh, view, size.width, size.height), gl.DYNAMIC_DRAW);
  gl.uniform1i(isCountry, 0);
  gl.bindTexture(gl.TEXTURE_2D, ground);
  gl.drawElements(gl.TRIANGLES, MESH_COLUMNS * MESH_ROWS * 6, gl.UNSIGNED_SHORT, 0);
  for (const patch of patches) {
    gl.uniform1i(isCountry, 1);
    gl.uniform4f(place, ...patch.place);
    gl.bindTexture(gl.TEXTURE_2D, patch.map);
    gl.drawElements(gl.TRIANGLES, MESH_COLUMNS * MESH_ROWS * 6, gl.UNSIGNED_SHORT, 0);
  }
}

const GRID_DEGREES = 30;
const FAR_ALPHA = 0.25;

/** The same Earth without WebGL: see-through, and made of lines only. */
function drawAsLines(ctx: CanvasRenderingContext2D, view: EarthView, skin: Skin) {
  const { south, north, west, east } = partShown(view);
  const [grid, coast] = [themeColour('sea-deep'), themeColour('ink-soft')];
  const look = { colour: grid, width: 1, farAlpha: FAR_ALPHA };
  for (let lng = Math.ceil(west / GRID_DEGREES) * GRID_DEGREES; lng <= east; lng += GRID_DEGREES) drawPath(ctx, view, meridian(lng, south, north), look);
  for (let lat = Math.ceil(south / GRID_DEGREES) * GRID_DEGREES; lat <= north; lat += GRID_DEGREES) drawPath(ctx, view, parallel(lat, west, east), look);
  if (flatness(view.flattening) > 0) {
    for (const edge of [meridian(west, south, north), meridian(east, south, north), parallel(south, west, east), parallel(north, west, east)]) {
      drawPath(ctx, view, edge, { ...look, width: 2 });
    }
  }

  const outline = (ring: Ring, colour: string, width: number) => {
    for (const piece of cutToPart(ring, view)) drawPath(ctx, view, piece, { colour, width, farAlpha: FAR_ALPHA });
  };
  for (const piece of coastLines()) outline(piece, coast, 1.2);
  for (const { rings, colour } of litCountries(skin)) rings.forEach((ring) => outline(ring, colour, 2.5));
}
