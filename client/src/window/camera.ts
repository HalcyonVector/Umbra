import { EARTH_RADIUS_KM, initialBearingDeg } from '../orbital/greatCircle';
import type { StationPoint } from '../orbital/publishedOrbit';
import { add, cross, dot, normalize, scale, toVec, type Vec } from './vectors';

const RAD = Math.PI / 180;
const FIELD_OF_VIEW_DEG = 42;
/** Looking down by this much puts the horizon in the upper third of the window. */
export const REST_PITCH_DEG = 24;
const MIN_PITCH_DEG = 4;
const MAX_PITCH_DEG = 80;

export interface Look {
  /** Compass direction the window faces. */
  headingDeg: number;
  /** How far below level the view tips. */
  pitchDeg: number;
}

export interface Camera {
  position: Vec;
  forward: Vec;
  right: Vec;
  up: Vec;
  /** Tangent of the view angle per pixel. */
  perPixel: number;
  width: number;
  height: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export const clampPitch = (deg: number) => Math.min(MAX_PITCH_DEG, Math.max(MIN_PITCH_DEG, deg));

export function createCamera(
  station: StationPoint,
  look: Look,
  width: number,
  height: number,
): Camera {
  const zenith = toVec(station.lat, station.lon);
  const east: Vec = [-Math.sin(station.lon * RAD), Math.cos(station.lon * RAD), 0];
  const north = cross(zenith, east);
  const level = add(
    scale(north, Math.cos(look.headingDeg * RAD)),
    east,
    Math.sin(look.headingDeg * RAD),
  );
  const pitch = look.pitchDeg * RAD;
  const forward = normalize(add(scale(level, Math.cos(pitch)), zenith, -Math.sin(pitch)));
  const right = normalize(cross(forward, zenith));
  return {
    position: scale(zenith, 1 + station.altitudeKm / EARTH_RADIUS_KM),
    forward,
    right,
    up: cross(right, forward),
    perPixel: Math.tan((FIELD_OF_VIEW_DEG * RAD) / 2) / (height / 2),
    width,
    height,
  };
}

/** Where a direction lands on the window, or null when it is behind the camera. */
export function projectDirection(camera: Camera, direction: Vec): ScreenPoint | null {
  const depth = dot(direction, camera.forward);
  if (depth <= 0) return null;
  return {
    x: camera.width / 2 + dot(direction, camera.right) / depth / camera.perPixel,
    y: camera.height / 2 - dot(direction, camera.up) / depth / camera.perPixel,
  };
}

/** Whether looking along a direction meets the ground instead of the sky. */
export function hitsEarth(camera: Camera, direction: Vec): boolean {
  const unit = normalize(direction);
  const along = dot(camera.position, unit);
  const gap = along * along - dot(camera.position, camera.position) + 1;
  return along < 0 && gap > 0;
}

/** Where a place on the ground lands on the window, or null when it is over the horizon. */
export function projectPlace(camera: Camera, place: Vec): ScreenPoint | null {
  // Past the horizon, the camera sits below the ground plane at that place.
  if (dot(camera.position, place) <= 1) return null;
  return projectDirection(camera, add(place, camera.position, -1));
}

/** The way the station is travelling, from where it will be in a few seconds. */
export function travelHeadingDeg(now: StationPoint, soon: StationPoint): number {
  return initialBearingDeg(now.lat, now.lon, soon.lat, soon.lon);
}
