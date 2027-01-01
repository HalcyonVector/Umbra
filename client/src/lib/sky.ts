import { gstime } from 'satellite.js';
import sky from '../data/sky.json';
import { add, cross, dot, scale, toVec, type Vec } from '../window/vectors';

const DEG = 180 / Math.PI;

/** Right ascension, declination, magnitude, colour index, name. */
type StarRow = [number, number, number, number, string];

const STARS = sky.stars as StarRow[];
const CONSTELLATIONS = sky.constellations as [number, number][][];

/** How far Earth has turned under the stars, in degrees. */
export const siderealDeg = (atMs: number) => gstime(new Date(atMs)) * DEG;

export const STAR_DIRECTIONS = STARS.map(([ra, dec, magnitude]) => ({
  direction: toVec(dec, ra),
  magnitude,
}));

/** Turns a direction fixed among the stars into one fixed to the ground. */
export function toGround([x, y, z]: Vec, sidereal: number): Vec {
  const cos = Math.cos(sidereal / DEG);
  const sin = Math.sin(sidereal / DEG);
  return [x * cos + y * sin, y * cos - x * sin, z];
}

export interface SkyPoint {
  azimuthDeg: number;
  elevationDeg: number;
}

/** Makes a function that turns star coordinates into where to look from a place at a moment. */
export function skyAbove(lat: number, lon: number, atMs: number) {
  const zenith = toVec(lat, lon);
  const east: Vec = [-Math.sin(lon / DEG), Math.cos(lon / DEG), 0];
  const north = cross(zenith, east);
  const sidereal = siderealDeg(atMs);
  const look = (ra: number, dec: number): SkyPoint => {
    const direction = toGround(toVec(dec, ra), sidereal);
    const elevationDeg = Math.asin(Math.max(-1, Math.min(1, dot(direction, zenith)))) * DEG;
    const level = add(direction, scale(zenith, dot(direction, zenith)), -1);
    const azimuthDeg = (Math.atan2(dot(level, east), dot(level, north)) * DEG + 360) % 360;
    return { azimuthDeg, elevationDeg };
  };
  return {
    stars: STARS.map(([ra, dec, magnitude, , name]) => ({
      ...look(ra, dec),
      magnitude,
      name,
    })).filter((star) => star.elevationDeg > 0),
    constellations: CONSTELLATIONS.map((line) => line.map(([ra, dec]) => look(ra, dec))).filter(
      (line) => line.every((point) => point.elevationDeg > 0),
    ),
  };
}
