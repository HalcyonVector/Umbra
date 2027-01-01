import {
  twoline2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  degreesLat,
  degreesLong,
} from 'satellite.js';
import { computeBearingDeg } from './groundTrack';
import {
  deriveOrbitalElements,
  propagateSubSatellitePoint,
  type OrbitalElements,
} from './groundTrackPropagator';

/** The station's published orbit, as the two lines of a TLE. */
export interface Tle {
  line1: string;
  line2: string;
}

export interface CalculatedFix {
  elements: OrbitalElements;
  altitudeKm: number;
  velocityKmh: number;
}

const DAY_MS = 24 * 60 * 60_000;
/** Past this age, drag and reboosts make a published orbit too far off to show. */
export const MAX_TLE_AGE_MS = 14 * DAY_MS;
/** Past this age, it is worth asking for a newer one. */
export const REFRESH_TLE_AGE_MS = 3 * DAY_MS;

/** When the TLE was measured, from its epoch field (two-digit year, then day of year with a fraction). */
export function tleEpochMs(tle: Tle): number {
  const year = 2000 + Number(tle.line1.slice(18, 20));
  return Date.UTC(year, 0, 1) + (Number(tle.line1.slice(20, 32)) - 1) * DAY_MS;
}

function positionAt(satrec: ReturnType<typeof twoline2satrec>, atMs: number) {
  const date = new Date(atMs);
  const { position, velocity } = propagate(satrec, date);
  if (typeof position !== 'object' || typeof velocity !== 'object') return null;
  const geo = eciToGeodetic(position, gstime(date));
  return {
    lat: degreesLat(geo.latitude),
    lon: degreesLong(geo.longitude),
    altitudeKm: geo.height,
    velocityKmh: Math.hypot(velocity.x, velocity.y, velocity.z) * 3600,
  };
}

/**
 * Where the station is at `atMs`, calculated from its published orbit with the
 * standard SGP4 model. It fills the seconds before the live feed answers and
 * stands in when the feed is down. Returned as the same orbital elements the
 * live fixes produce, so the map and pass predictor need no special case.
 */
export function calculateFix(tle: Tle | null, atMs: number): CalculatedFix | null {
  if (!tle) return null;
  // Negated so an unreadable epoch (NaN) is rejected too.
  if (!(Math.abs(atMs - tleEpochMs(tle)) <= MAX_TLE_AGE_MS)) return null;
  const satrec = twoline2satrec(tle.line1, tle.line2);
  const a = positionAt(satrec, atMs);
  const b = positionAt(satrec, atMs + 5000);
  if (!a || !b) return null;
  const bearing = computeBearingDeg({ ...a, timeMs: atMs }, { ...b, timeMs: atMs + 5000 });
  if (bearing === null) return null;
  const elements = deriveOrbitalElements(a.lat, a.lon, bearing, atMs);
  return elements && { elements, altitudeKm: a.altitudeKm, velocityKmh: a.velocityKmh };
}

export interface StationPoint {
  lat: number;
  lon: number;
  altitudeKm: number;
}

/** Answers "where is the station at this moment?", whichever model stands behind it. */
export type Locate = (atMs: number) => StationPoint | null;

/**
 * The published orbit run through SGP4. This is what passes are predicted
 * from: the simplified model below drifts about 1,000 km in a day, which is
 * enough to move a pass by minutes or to a different part of the sky.
 */
export function locateFromTle(tle: Tle | null, nowMs: number): Locate | null {
  if (!tle || !(Math.abs(nowMs - tleEpochMs(tle)) <= MAX_TLE_AGE_MS)) return null;
  const satrec = twoline2satrec(tle.line1, tle.line2);
  if (!positionAt(satrec, nowMs)) return null;
  return (atMs) => positionAt(satrec, atMs);
}

/** The circular orbit derived from live fixes, for when there is no usable published one. */
export function locateFromElements(elements: OrbitalElements, altitudeKm: number): Locate {
  return (atMs) => ({ ...propagateSubSatellitePoint(elements, atMs), altitudeKm });
}
