import type { StationPoint } from '../orbital/publishedOrbit';
import { destinationPoint } from '../orbital/greatCircle';
import { solarElevationDeg } from '../orbital/solarTerminator';

const GIBS_WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';
const DAY_LAYER = 'BlueMarble_ShadedRelief_Bathymetry';
const NIGHT_LAYER = 'VIIRS_Black_Marble';

const LON_SPAN = 64;
const LAT_SPAN = 48;
/** The patch sits this far ahead, so a new one is needed less often. */
const LEAD_KM = 1300;
/** A new patch is fetched once the best centre has moved this far from the old one. */
const REFRESH_LAT_DEG = 9;
const REFRESH_LON_DEG = 15;

/** West, south, east, north, in degrees. */
export type Box = [number, number, number, number];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The area worth seeing sharply: under the station and out to the horizon ahead of it. */
export function detailBox(station: StationPoint, headingDeg: number): Box {
  const centre = destinationPoint(station.lat, station.lon, headingDeg, LEAD_KM);
  // The picture service does not cross the date line, so the box stops at it.
  const west = clamp(centre.lon - LON_SPAN / 2, -180, 180 - LON_SPAN);
  const south = clamp(centre.lat - LAT_SPAN / 2, -90, 90 - LAT_SPAN);
  return [west, south, west + LON_SPAN, south + LAT_SPAN];
}

export function needsNewPatch(current: Box | null, wanted: Box): boolean {
  if (!current) return true;
  return (
    Math.abs(current[0] - wanted[0]) > REFRESH_LON_DEG ||
    Math.abs(current[1] - wanted[1]) > REFRESH_LAT_DEG
  );
}

/** Which of the two pictures the area needs, so that only those are downloaded. */
export function lightInBox([west, south, east, north]: Box, date: Date) {
  let day = false;
  let night = false;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const lat = south + ((north - south) * i) / 4;
      const lon = west + ((east - west) * j) / 4;
      const sun = solarElevationDeg(lat, lon, date);
      if (sun > -6) day = true;
      if (sun < 8) night = true;
    }
  }
  return { day, night };
}

function pictureUrl(layer: string, box: Box, width: number): string {
  const query = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.1.1',
    LAYERS: layer,
    STYLES: '',
    SRS: 'EPSG:4326',
    BBOX: box.map((edge) => edge.toFixed(2)).join(','),
    WIDTH: String(width),
    HEIGHT: String((width * LAT_SPAN) / LON_SPAN),
    FORMAT: 'image/jpeg',
  });
  return `${GIBS_WMS}?${query}`;
}

export async function loadPicture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
}

export interface Patch {
  box: Box;
  day: HTMLImageElement | null;
  night: HTMLImageElement | null;
}

export async function loadPatch(box: Box, date: Date, width: number): Promise<Patch> {
  const needs = lightInBox(box, date);
  const [day, night] = await Promise.all([
    needs.day ? loadPicture(pictureUrl(DAY_LAYER, box, width)) : null,
    needs.night ? loadPicture(pictureUrl(NIGHT_LAYER, box, width)) : null,
  ]);
  return { box, day, night };
}
