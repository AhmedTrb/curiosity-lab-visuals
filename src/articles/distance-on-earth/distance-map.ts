import L from 'leaflet';
import { clampPoint, parseCoordinate, type Axis, type Point } from './coordinates';
import { compareDistances, type Method } from './distance';
import { formatDifference, formatKm } from './format';
import { flatPath, greatCirclePath } from './paths';
import { getPair, setPair, subscribe, type Pair } from './points-store';

type PointName = keyof Pair;

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** Web map tiles stop here. Pins beyond it are drawn at the edge, but keep their real latitude. */
const MAP_MAX_LATITUDE = 85;
/** Lets pins near ±180° be reached without sitting on the map's edge. */
const MAP_MAX_LONGITUDE = 220;
const MAX_TILE_ZOOM = 19;
const MAX_AUTO_ZOOM = 10;
const FIT_PADDING_PX = 48;
const PIN_SIZE_PX = 40;
/** Distance from the pin's centre to its tip: a square's half-diagonal. */
const PIN_TIP_OFFSET_PX = PIN_SIZE_PX * Math.SQRT1_2;
/**
 * A square with one sharp corner, turned so that the corner points down. These classes go on an
 * inner element: Leaflet positions the outer one, and rotating that would rotate its position too.
 */
const PIN_CLASSES =
  'grid size-full place-items-center rounded-full rounded-bl-none border-3 border-paper bg-touch font-ui text-lg font-semibold text-paper ring ring-touch -rotate-45';
/** About 10 m, and what the input boxes show. */
const COORDINATE_DECIMALS = 4;

function roundPoint({ lat, lng }: Point): Point {
  return {
    lat: Number(lat.toFixed(COORDINATE_DECIMALS)),
    lng: Number(lng.toFixed(COORDINATE_DECIMALS)),
  };
}

function createPin(name: PointName, point: Point): L.Marker {
  const letter = name.toUpperCase();
  const icon = L.divIcon({
    className: '',
    html: `<div class="${PIN_CLASSES}"><span class="rotate-45">${letter}</span></div>`,
    iconSize: [PIN_SIZE_PX, PIN_SIZE_PX],
    iconAnchor: [PIN_SIZE_PX / 2, PIN_SIZE_PX / 2 + PIN_TIP_OFFSET_PX],
  });
  // Pins leave the tab order because the input boxes are the keyboard route.
  return L.marker(point, { icon, draggable: true, autoPan: true, keyboard: false, title: `Drag pin ${letter}` });
}

/** The map, its input boxes and its results table. The markup is in DistanceMap.astro. */
export class DistanceMap extends HTMLElement {
  #map?: L.Map;
  #pins?: Readonly<Record<PointName, L.Marker>>;
  #lines?: Readonly<Record<'flat' | 'sphere', L.Polyline>>;
  #unsubscribe?: () => void;

  connectedCallback() {
    this.#createMap();
    this.#inputs().forEach((input) => {
      input.addEventListener('input', this.#onInput);
      input.addEventListener('change', this.#onInputDone);
    });
    this.#unsubscribe = subscribe((pair) => this.#showResults(pair));
    // Browsers can restore old text after a reload, so start from the store.
    this.#fillInputs();
  }

  disconnectedCallback() {
    this.#unsubscribe?.();
    this.#inputs().forEach((input) => {
      input.removeEventListener('input', this.#onInput);
      input.removeEventListener('change', this.#onInputDone);
    });
    this.#map?.remove();
  }

  #find<T extends HTMLElement>(selector: string): T {
    const element = this.querySelector<T>(selector);
    if (!element) throw new Error(`distance-map: missing element "${selector}"`);
    return element;
  }

  #inputs(): HTMLInputElement[] {
    return [...this.querySelectorAll<HTMLInputElement>('input[data-axis]')];
  }

  #createMap() {
    const { a, b } = getPair();
    const map = L.map(this.#find('[data-map]'), {
      // The wheel should scroll the article, not zoom the map.
      scrollWheelZoom: false,
      minZoom: 1,
      maxBounds: [
        [-MAP_MAX_LATITUDE, -MAP_MAX_LONGITUDE],
        [MAP_MAX_LATITUDE, MAP_MAX_LONGITUDE],
      ],
    });
    this.#map = map;
    this.#pins = { a: createPin('a', a), b: createPin('b', b) };
    this.#showBothPins();
    // The orange line is wider, so it still shows when the two lie on top of each other.
    this.#lines = {
      flat: L.polyline([], { className: 'stroke-flat', weight: 9, interactive: false }).addTo(map),
      sphere: L.polyline([], { className: 'stroke-sphere', weight: 4, interactive: false }).addTo(map),
    };
    this.#addTiles(map);

    (['a', 'b'] as const).forEach((name) => {
      this.#pins?.[name].addTo(map);
      this.#pins?.[name].on('drag', () => this.#onDrag(name));
      // While dragging, a pin may stray past the edge of the world. Put it back on release.
      this.#pins?.[name].on('dragend', () => this.#movePins());
    });
  }

  #addTiles(map: L.Map) {
    const note = this.#find('[data-map-note]');
    let hasLoadedTile = false;
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: MAX_TILE_ZOOM })
      .on('tileload', () => {
        hasLoadedTile = true;
        note.hidden = true;
      })
      .on('tileerror', () => {
        note.hidden = hasLoadedTile;
      })
      .addTo(map);
  }

  #onDrag(name: PointName) {
    const position = this.#pins?.[name].getLatLng();
    if (!position) return;
    setPair({ ...getPair(), [name]: roundPoint(clampPoint(position)) });
    this.#fillInputs();
  }

  #onInput = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const name = input.dataset.point as PointName;
    const axis = input.dataset.axis as Axis;
    const parsed = parseCoordinate(axis, input.value);

    this.#setError(input, parsed.ok ? '' : parsed.error);
    if (!parsed.ok) return;

    const pair = getPair();
    setPair({ ...pair, [name]: { ...pair[name], [axis]: parsed.value } });
    this.#movePins();
  };

  /** Waits until the reader leaves a box, so that nothing jumps or speaks while they type. */
  #onInputDone = (event: Event) => {
    this.#showBothPins();
    const input = event.currentTarget as HTMLInputElement;
    if (input.getAttribute('aria-invalid') !== 'true') this.#announceResults();
  };

  /** Tells screen readers the new distances, which sighted readers see in the table. */
  #announceResults() {
    const { a, b } = getPair();
    const { flat, haversine, wgs84 } = compareDistances(a, b);
    this.#find('[data-announcement]').textContent =
      `Flat ${formatKm(flat.km)}, haversine ${formatKm(haversine.km)}, WGS84 ${formatKm(wgs84.km)}.`;
  }

  #setError(input: HTMLInputElement, message: string) {
    input.setAttribute('aria-invalid', String(message !== ''));
    this.#find(`#${input.id}-error`).textContent = message;
    const hasError = this.#inputs().some((each) => each.getAttribute('aria-invalid') === 'true');
    this.#find('[data-stale-note]').hidden = !hasError;
  }

  #fillInputs() {
    const pair = getPair();
    this.#inputs().forEach((input) => {
      input.value = String(pair[input.dataset.point as PointName][input.dataset.axis as Axis]);
      this.#setError(input, '');
    });
  }

  #movePins() {
    const { a, b } = getPair();
    this.#pins?.a.setLatLng(a);
    this.#pins?.b.setLatLng(b);
  }

  #showBothPins() {
    const { a, b } = getPair();
    this.#map?.fitBounds(L.latLngBounds([a, b]), {
      padding: [FIT_PADDING_PX, FIT_PADDING_PX],
      maxZoom: MAX_AUTO_ZOOM,
      // Leaflet drops a new view while it is still animating to the last one.
      animate: false,
    });
  }

  #showLines({ a, b }: Pair) {
    this.#lines?.flat.setLatLngs(flatPath(a, b));
    const path = greatCirclePath(a, b);
    // Across 180° the line leaves one edge of the map, so a second copy arrives at the other.
    const shift = b.lng - path[path.length - 1].lng;
    const arriving = path.map(({ lat, lng }) => ({ lat, lng: lng + shift }));
    this.#lines?.sphere.setLatLngs(shift === 0 ? [path] : [path, arriving]);
  }

  #showResults({ a, b }: Pair) {
    this.#showLines({ a, b });
    const comparison = compareDistances(a, b);
    const longest = Math.max(...Object.values(comparison).map(({ km }) => km));
    (Object.keys(comparison) as Method[]).forEach((method) => {
      this.#find(`[data-km="${method}"]`).textContent = formatKm(comparison[method].km);
      const share = longest === 0 ? 0 : comparison[method].km / longest;
      this.#find(`[data-bar="${method}"]`).style.width = `${share * 100}%`;
      if (method === 'wgs84') return;
      this.#find(`[data-difference="${method}"]`).textContent = formatDifference(comparison[method]);
    });
  }
}
