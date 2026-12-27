import type { CrewMember, CrewRoster, IssPosition } from '../types';
import type { Tle } from '../orbital/publishedOrbit';

// Every source here answers cross-origin requests over HTTPS, so the page
// reads them itself and needs no server in between.
const ISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544';
const TLE_URL = `${ISS_URL}/tles`;
const CREW_URL =
  'https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json';

async function getJson(url: string, timeoutMs: number): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export async function fetchIssPosition(): Promise<IssPosition> {
  const data = await getJson(ISS_URL, 8000);
  const lat = finite(data?.latitude);
  const lon = finite(data?.longitude);
  if (lat === null || lon === null) throw new Error('wheretheiss.at returned a malformed position');
  const ts = finite(data.timestamp);
  return {
    lat,
    lon,
    timestampMs: ts !== null ? ts * 1000 : Date.now(),
    altitudeKm: finite(data.altitude),
    velocityKmh: finite(data.velocity),
    source: 'wheretheiss.at',
  };
}

export async function fetchTle(): Promise<Tle> {
  const data = await getJson(TLE_URL, 8000);
  const line1 = text(data?.line1);
  const line2 = text(data?.line2);
  if (!line1 || !line2) throw new Error('wheretheiss.at returned a malformed orbit');
  return { line1, line2 };
}

/** Reads the people-in-space format, from the live feed or the copy bundled with the page. */
export function parseCrew(data: any): CrewRoster | null {
  if (!Array.isArray(data?.people)) return null;
  const people: CrewMember[] = data.people.map((p: any) => ({
    name: text(p?.name) ?? 'Unknown',
    craft: text(p?.spacecraft) ?? text(p?.craft) ?? (p?.iss ? 'ISS' : 'Unknown'),
    agency: text(p?.agency),
    role: text(p?.position),
    country: text(p?.country),
  }));
  return {
    count: finite(data.number) ?? people.length,
    expedition: finite(data.iss_expedition),
    people,
  };
}

export async function fetchCrew(): Promise<CrewRoster> {
  const roster = parseCrew(await getJson(CREW_URL, 8000));
  if (!roster) throw new Error('people-in-space returned no roster');
  return roster;
}
