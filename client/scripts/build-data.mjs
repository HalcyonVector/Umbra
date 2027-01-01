/**
 * Builds the files that never change from day to day: places, seas, stars and
 * the two base pictures of Earth. Run once by hand: node client/scripts/build-data.mjs
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';
const CELESTIAL = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data';
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';

const MIN_CITY_POPULATION = 100_000;
const FAINTEST_STAR = 4.6;

const getJson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
};
const round = (value, digits) => Number(value.toFixed(digits));
const save = async (path, data) => {
  const text = JSON.stringify(data);
  await writeFile(ROOT + path, text);
  console.log(path, `${Math.round(text.length / 1024)} KB`);
};

/** [name, country, latitude, longitude], largest city first. */
async function buildPlaces() {
  const { features } = await getJson(`${NATURAL_EARTH}/ne_10m_populated_places_simple.geojson`);
  const isCapital = (p) => p.adm0cap === 1;
  const places = features
    .map((f) => f.properties)
    .filter((p) => p.pop_max >= MIN_CITY_POPULATION || isCapital(p))
    .sort((a, b) => b.pop_max - a.pop_max)
    .map((p) => [p.name, p.adm0name, round(p.latitude, 2), round(p.longitude, 2)]);
  console.log(`${places.length} places kept of ${features.length}`);
  await save('src/data/places.json', places);
}

/** Named seas as outlines, rounded to a tenth of a degree. */
async function buildSeas() {
  const { features } = await getJson(`${NATURAL_EARTH}/ne_110m_geography_marine_polys.geojson`);
  const thin = (ring) =>
    ring
      .map(([lon, lat]) => [round(lon, 1), round(lat, 1)])
      .filter((point, i, all) => i === 0 || String(point) !== String(all[i - 1]));
  const titleCase = (name) =>
    name.toLowerCase().replace(/(^|[\s(.-])(\p{L})/gu, (_, gap, c) => gap + c.toUpperCase());
  const seas = features
    .filter((f) => f.properties.name)
    .map(({ properties, geometry }) => ({
      name: titleCase(properties.name).replace(/\bOf\b/g, 'of'),
      geometry: {
        type: geometry.type,
        coordinates:
          geometry.type === 'Polygon'
            ? geometry.coordinates.map(thin)
            : geometry.coordinates.map((polygon) => polygon.map(thin)),
      },
    }));
  await save('src/data/seas.json', seas);
}

/** Stars as [right ascension, declination, magnitude, colour index, name], and constellation lines. */
async function buildSky() {
  const [stars, names, lines] = await Promise.all([
    getJson(`${CELESTIAL}/stars.6.json`),
    getJson(`${CELESTIAL}/starnames.json`),
    getJson(`${CELESTIAL}/constellations.lines.json`),
  ]);
  const kept = stars.features
    .filter((s) => s.properties.mag <= FAINTEST_STAR)
    .map((s) => {
      const [ra, dec] = s.geometry.coordinates;
      const { mag, bv } = s.properties;
      const name = mag < 2.1 ? (names[s.id]?.name ?? '') : '';
      return [round(ra, 2), round(dec, 2), round(mag, 1), round(Number(bv) || 0, 1), name];
    });
  const constellations = lines.features.flatMap((f) =>
    f.geometry.coordinates.map((line) => line.map(([ra, dec]) => [round(ra, 1), round(dec, 1)])),
  );
  console.log(`${kept.length} stars, ${constellations.length} constellation lines`);
  await save('src/data/sky.json', { stars: kept, constellations });
}

async function buildPicture(layer, file, time = '') {
  const url =
    `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg` +
    `&LAYERS=${layer}${time && `&TIME=${time}`}&BBOX=-180,-90,180,90&WIDTH=4096&HEIGHT=2048`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${layer} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(`${ROOT}public/earth/${file}`, bytes);
  console.log(file, `${Math.round(bytes.length / 1024)} KB`);
}

await Promise.all([
  buildPlaces(),
  buildSeas(),
  buildSky(),
  buildPicture('BlueMarble_NextGeneration', 'day.jpg'),
  buildPicture('VIIRS_Black_Marble', 'night.jpg', '2016-01-01'),
]);
