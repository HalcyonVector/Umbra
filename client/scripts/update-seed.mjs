// Writes src/data/seed.json: the station's latest published orbit (a TLE) and
// the crew list. It is bundled with the page so the first frame has a real
// position and roster before any live request answers. Run before each build.
import { writeFile, readFile } from 'node:fs/promises';

const OUT = new URL('../src/data/seed.json', import.meta.url);
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${url} responded ${res.status}`);
  return res;
};

async function fetchTle() {
  try {
    const t = await (await get('https://api.wheretheiss.at/v1/satellites/25544/tles')).json();
    return { line1: t.line1, line2: t.line2 };
  } catch (err) {
    console.warn(`${err.message}, trying CelesTrak`);
    const text = await (
      await get('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE')
    ).text();
    const [, line1, line2] = text.split(/\r?\n/).map((l) => l.trim());
    return { line1, line2 };
  }
}

async function fetchCrew() {
  const c = await (
    await get(
      'https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json',
    )
  ).json();
  if (!Array.isArray(c.people)) throw new Error('crew feed returned no roster');
  return {
    fetchedAt: new Date().toISOString(),
    number: c.number,
    iss_expedition: c.iss_expedition,
    people: c.people.map(({ name, spacecraft, craft, iss, agency, position, country }) => ({
      name,
      spacecraft,
      craft,
      iss,
      agency,
      position,
      country,
    })),
  };
}

// A source being down must not block a deploy: keep the previous values. The
// app checks their age itself and ignores them once they are too old.
const seed = JSON.parse(await readFile(OUT, 'utf8').catch(() => '{"tle":null,"crew":null}'));
const [tle, crew] = await Promise.allSettled([fetchTle(), fetchCrew()]);
if (
  tle.status === 'fulfilled' &&
  /^1 25544/.test(tle.value.line1) &&
  /^2 25544/.test(tle.value.line2)
)
  seed.tle = tle.value;
else console.warn('Keeping the previous orbit:', tle.reason?.message ?? 'malformed TLE');
if (crew.status === 'fulfilled') seed.crew = crew.value;
else console.warn('Keeping the previous crew list:', crew.reason.message);
await writeFile(OUT, `${JSON.stringify(seed, null, 2)}\n`);
