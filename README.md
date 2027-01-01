# Curiosity Lab visuals

Interactive explanations of how ordinary things work, with the code behind them. Drag, slide and break things until they make sense.

![A crooked photo of a receipt is outlined, lifted off the table, flattened and cleaned](docs/document-scanner.gif)

*The receipt is generated, but the scan is real. It runs in your browser.*

## Run it

You need [Node.js](https://nodejs.org/) 22.12 or newer.

```bash
git clone https://github.com/AhmedTrb/curiosity-lab-visuals.git
cd curiosity-lab-visuals
npm install
npm run dev
```

Open the address it prints, usually <http://localhost:4321>. The page updates when you save a file.

## What you can play with

### How does your phone find a page in a photo?

`/articles/document-scanner/`

Follow one photo through a whole document scanner: find the edges, let them vote for lines, pick the page, undo the tilt, remove the shadows and save a PDF. You can use your own photo, and it never leaves your device.

| To see how this works | Read |
|---|---|
| Finding edges (Canny) | [`edges.ts`](src/articles/document-scanner/edges.ts) |
| Voting for lines (Hough transform) | [`hough.ts`](src/articles/document-scanner/hough.ts) |
| Choosing which four lines are the page | [`quads.ts`](src/articles/document-scanner/quads.ts) |
| Flattening a tilted page (homography) | [`homography.ts`](src/articles/document-scanner/homography.ts) |
| Removing shadows | [`clean.ts`](src/articles/document-scanner/clean.ts) |
| Writing a PDF | [`pdf.ts`](src/articles/document-scanner/pdf.ts) |

### How far apart are two points on Earth?

`/articles/distance-on-earth/`

![A straight orange line and a curved blue line between London and Vancouver on a world map](docs/distance-on-earth.png)

Measure the same trip on a flat grid, a sphere and a slightly squashed sphere, and see when the simple answers go wrong.

| To see how this works | Read |
|---|---|
| All three distances side by side | [`distance.ts`](src/articles/distance-on-earth/distance.ts) |
| Homing in on the exact answer (Vincenty) | [`vincenty.ts`](src/articles/distance-on-earth/vincenty.ts) |
| Drawing a globe without a 3D library | [`camera.ts`](src/articles/distance-on-earth/camera.ts) |

`flatKm` ignores the 180° meridian on purpose, because the article shows that mistake.

### Why can't satellites use one map of the Earth?

`/articles/coordinate-systems/`

What latitude and longitude, WGS 84, UTM, Web Mercator and those EPSG numbers mean, and which one to use.

The code is in [`src/articles/coordinate-systems/`](src/articles/coordinate-systems/).

### How does a computer solve a jigsaw puzzle from the shape of its pieces?

`/articles/jigsaw-solver/`

Follow one real piece from scan to finished puzzle, without ever looking at the picture.

The code is in [`src/articles/jigsaw-solver/`](src/articles/jigsaw-solver/).

### HOW?

`/`

Open each letter on the home page to find a machine inside, then fall through the dot of the question mark. The machines are in [`machines.ts`](src/heroes/how/machines.ts), and the levels below the dot are in [`scenes.ts`](src/heroes/how/scenes.ts).

## Try changing something

Keep `npm run dev` running, make one change, and watch the page.

1. **Spin the Earth faster.** In [`squashed-earth.ts`](src/articles/distance-on-earth/squashed-earth.ts), change `SPIN_RAD_PER_SECOND` from `0.35` to `3`.
2. **Measure your own trip.** In [`examples.ts`](src/articles/distance-on-earth/examples.ts), change the label and coordinates of `london-vancouver`.
3. **Blur the photo more before looking for edges.** In [`edges.ts`](src/articles/document-scanner/edges.ts), change `SMOOTHING` from `1.2` to `4`. Which edges survive?

Then run `npm test`. The tests check the calculations, so a change like the third one can make some fail. That tells you what depended on it.

## How a visual is built

Most visuals have up to three parts, kept together in the article's folder:

| Part | Example | Job |
|---|---|---|
| Markup | `SquashedEarth.astro` | The canvas, sliders and buttons |
| Drawing | `squashed-earth.ts` | Reacts to the reader and draws |
| Calculation | `vincenty.ts` | Plain functions that know nothing about the page |

The calculations are the easiest part to reuse in your own project.

Animated drawings extend [`CanvasFigure`](src/lib/canvas-figure.ts), a small custom element. It keeps the canvas sharp, draws only while it is on screen, and tells the drawing when a reader prefers less motion.

### Make your own

1. Save this as `src/articles/distance-on-earth/BouncingDot.astro`:

   ```astro
   <bouncing-dot class="block">
     <canvas class="block h-64 w-full" role="img" aria-label="A bouncing dot"></canvas>
   </bouncing-dot>

   <script>
     import { CanvasFigure, type Frame } from '../../lib/canvas-figure';

     class BouncingDot extends CanvasFigure {
       #time = 0;

       protected setup() {}

       protected draw({ ctx, width, height, dt }: Frame) {
         if (!this.prefersStill) this.#time += dt;
         const y = height - 20 - Math.abs(Math.sin(this.#time * 3)) * (height - 40);
         ctx.fillStyle = 'orange';
         ctx.beginPath();
         ctx.arc(width / 2, y, 20, 0, Math.PI * 2);
         ctx.fill();
       }
     }

     customElements.define('bouncing-dot', BouncingDot);
   </script>
   ```

2. In `index.mdx` in the same folder, add `import BouncingDot from './BouncingDot.astro';` next to the other imports.
3. Put `<BouncingDot />` on a line of its own where you want it.

## Where things are

```
src/
├── articles/<name>/   text, visuals, calculations and tests of one article
├── components/        pieces shared by the articles
├── heroes/how/        the HOW? animation on the home page
├── lib/               CanvasFigure and other shared code
└── pages/, layouts/   the pages around them
```

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site while you change it |
| `npm test` | Checks the calculations |
| `npm run build` | Checks types and writes the site to `dist/` |
| `npm run preview` | Shows the built site |

Built with [Astro](https://astro.build/), TypeScript, Canvas and Tailwind CSS.

## Reuse and credits

- **Code:** [MIT](LICENSE). Use it in your own projects and keep the copyright notice.
- **Article text:** the writing in the `index.mdx` files is © 2026 Ahmed Trabelsi, all rights reserved, and is not covered by the MIT licence. Please link to it instead of republishing it.
- **Map tiles:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. If you publish your own copy, read their [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) first.
- **Coastlines:** [Natural Earth](https://www.naturalearthdata.com/), through [world-atlas](https://github.com/topojson/world-atlas).

Found a mistake, or something confusing? Please open an issue.
