import { feature } from 'topojson-client';
import worldCountries from 'world-atlas/countries-110m.json';
import {
  computeBBox,
  findCountryAt,
  type CountryFeature,
  type CountryGeometry,
} from '../orbital/countryLookup';

/** [name, country, latitude, longitude], largest first. */
export type Place = [string, string, number, number];

/**
 * world-atlas ships pre-built country outlines, so naming the country under
 * the station needs no geocoding service and works offline.
 */
function readCountries(): CountryFeature[] {
  try {
    const topology = worldCountries as unknown as Parameters<typeof feature>[0];
    const objects = (topology as { objects: Record<string, unknown> }).objects;
    const countriesObject = objects.countries as Parameters<typeof feature>[1];
    const geo = feature(topology, countriesObject) as unknown as {
      type: string;
      features?: { properties?: { name?: string }; geometry: CountryGeometry }[];
    };
    if (geo.type !== 'FeatureCollection' || !geo.features) return [];
    return geo.features
      .filter(
        (f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
      )
      .map((f) => ({
        name: f.properties?.name ?? 'Unknown territory',
        geometry: f.geometry,
        bbox: computeBBox(f.geometry),
      }));
  } catch {
    return [];
  }
}

export const COUNTRIES = readCountries();

interface Sea {
  name: string;
  geometry: CountryGeometry;
}

let seas: CountryFeature[] = [];
/** The outlines are large, so they load after the first screen has drawn. */
export async function loadSeas(): Promise<void> {
  if (seas.length > 0) return;
  const file = (await import('../data/seas.json')).default as unknown as Sea[];
  seas = file.map((sea) => ({ ...sea, bbox: computeBBox(sea.geometry) }));
}

export async function loadPlaces(): Promise<Place[]> {
  return (await import('../data/places.json')).default as unknown as Place[];
}

export function countryAt(lat: number, lon: number): string | null {
  return findCountryAt(lon, lat, COUNTRIES);
}

/** The sea under a point, or "Open ocean" until the outlines have loaded. */
export function seaAt(lat: number, lon: number): string {
  return findCountryAt(lon, lat, seas) ?? 'Open ocean';
}

// The outlines use a few shortened names that read badly in a headline.
const FULL_NAMES: Record<string, string> = {
  'United States of America': 'the United States',
  'United Kingdom': 'the United Kingdom',
  'Dem. Rep. Congo': 'DR Congo',
  'Central African Rep.': 'the Central African Republic',
  'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Dominican Rep.': 'the Dominican Republic',
  'Eq. Guinea': 'Equatorial Guinea',
  'S. Sudan': 'South Sudan',
  'W. Sahara': 'Western Sahara',
  'Solomon Is.': 'the Solomon Islands',
  'Falkland Is.': 'the Falkland Islands',
  Philippines: 'the Philippines',
  Netherlands: 'the Netherlands',
};
const SEAS_WITHOUT_ARTICLE = new Set(['Open ocean', 'Hudson Bay', 'Baffin Bay']);

/** What the station is over, worded to follow "Over". */
export function placeUnder(country: string | null, lat: number, lon: number): string {
  if (country) return FULL_NAMES[country] ?? country;
  const sea = seaAt(lat, lon);
  if (sea === 'Open ocean') return 'open ocean';
  return SEAS_WITHOUT_ARTICLE.has(sea) ? sea : `the ${sea}`;
}
