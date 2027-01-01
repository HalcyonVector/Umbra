import L from 'leaflet';
import { subsolarPoint } from '../orbital/solarTerminator';
import { dot, toVec, type Vec } from '../window/vectors';

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const DAY_URL = `${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg`;
const NIGHT_URL = `${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`;
const MAX_NATIVE_ZOOM = 8;
const TILE_SIZE = 256;
/** The sun's direction is worked out once for each block of this many pixels. */
const BLOCK = 8;

const fill = (template: string, { x, y, z }: L.Coords) =>
  template.replace('{z}', String(z)).replace('{y}', String(y)).replace('{x}', String(x));

async function readPixels(url: string): Promise<Uint8ClampedArray> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, TILE_SIZE, TILE_SIZE);
  return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
}

/** Latitude and longitude of a point inside a Web Mercator tile. */
function tilePoint({ x, y, z }: L.Coords, px: number, py: number) {
  const tiles = 2 ** z;
  const lon = ((x + px / TILE_SIZE) / tiles) * 360 - 180;
  const mercator = Math.PI * (1 - (2 * (y + py / TILE_SIZE)) / tiles);
  return { lat: (Math.atan(Math.sinh(mercator)) * 180) / Math.PI, lon };
}

const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/** Blends the day and night pictures by how high the sun stands over each part of the tile. */
function paint(
  canvas: HTMLCanvasElement,
  coords: L.Coords,
  day: Uint8ClampedArray,
  night: Uint8ClampedArray,
  sun: Vec,
) {
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(TILE_SIZE, TILE_SIZE);
  const steps = TILE_SIZE / BLOCK;
  const corners = Array.from({ length: (steps + 1) ** 2 }, (_, i) => {
    const point = tilePoint(coords, (i % (steps + 1)) * BLOCK, Math.floor(i / (steps + 1)) * BLOCK);
    return dot(toVec(point.lat, point.lon), sun);
  });
  for (let y = 0; y < TILE_SIZE; y++) {
    const row = Math.floor(y / BLOCK);
    const fy = (y % BLOCK) / BLOCK;
    for (let x = 0; x < TILE_SIZE; x++) {
      const at = row * (steps + 1) + Math.floor(x / BLOCK);
      const fx = (x % BLOCK) / BLOCK;
      const top = corners[at] * (1 - fx) + corners[at + 1] * fx;
      const bottom = corners[at + steps + 1] * (1 - fx) + corners[at + steps + 2] * fx;
      const height = top * (1 - fy) + bottom * fy;
      const daylight = smoothstep(-0.06, 0.2, height);
      const strength = daylight * (0.6 + 0.7 * Math.max(0, height)) + 0.13 * (1 - daylight);
      const i = (y * TILE_SIZE + x) * 4;
      const glow = Math.max(0, (night[i] + night[i + 1] + night[i + 2]) / 3 - 34) * 2.3;
      const lights = (1 - daylight) * glow;
      out.data[i] = day[i] * strength + lights * 1.25;
      out.data[i + 1] = day[i + 1] * strength + lights;
      out.data[i + 2] = day[i + 2] * strength + lights * 0.62;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

interface LoadedTile {
  canvas: HTMLCanvasElement;
  coords: L.Coords;
  day: Uint8ClampedArray;
  night: Uint8ClampedArray;
}

export interface EarthLayer extends L.GridLayer {
  /** Repaints the tiles on screen for where the sun is at this moment. */
  setTime: (atMs: number) => void;
}

const sunAt = (atMs: number): Vec => {
  const { lat, lon } = subsolarPoint(new Date(atMs));
  return toVec(lat, lon);
};

/** The map's ground: NASA's pictures of Earth by day and by night, joined along the real edge of night. */
export function createEarthLayer(atMs: number): EarthLayer {
  const loaded = new Map<HTMLElement, LoadedTile>();
  let sun = sunAt(atMs);

  const layer = new L.GridLayer({
    tileSize: TILE_SIZE,
    maxNativeZoom: MAX_NATIVE_ZOOM,
    attribution:
      'Earth: <a href="https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api" target="_blank" rel="noreferrer">NASA GIBS</a>',
  }) as EarthLayer;

  // Leaflet hands over the tile to draw through this method.
  (layer as unknown as { createTile: unknown }).createTile = (
    coords: L.Coords,
    done: L.DoneCallback,
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE;
    canvas.height = TILE_SIZE;
    const wrapped = { ...coords, x: ((coords.x % 2 ** coords.z) + 2 ** coords.z) % 2 ** coords.z };
    Promise.all([
      readPixels(fill(DAY_URL, wrapped as L.Coords)),
      readPixels(fill(NIGHT_URL, wrapped as L.Coords)),
    ])
      .then(([day, night]) => {
        loaded.set(canvas, { canvas, coords: wrapped as L.Coords, day, night });
        paint(canvas, wrapped as L.Coords, day, night, sun);
        done(undefined, canvas);
      })
      .catch((error: Error) => done(error, canvas));
    return canvas;
  };
  layer.on('tileunload', (event) => loaded.delete((event as L.TileEvent).tile));
  layer.setTime = (nextMs) => {
    sun = sunAt(nextMs);
    loaded.forEach(({ canvas, coords, day, night }) => paint(canvas, coords, day, night, sun));
  };
  return layer;
}
