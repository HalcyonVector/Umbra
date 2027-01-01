/** Small vector helpers. Earth is a unit sphere with z through the north pole and x through 0, 0. */
export type Vec = [number, number, number];

const RAD = Math.PI / 180;

export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];

export const add = (a: Vec, b: Vec, k = 1): Vec => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];

export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const normalize = (a: Vec): Vec => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));

/** The direction from Earth's centre to a place. */
export function toVec(lat: number, lon: number): Vec {
  const ring = Math.cos(lat * RAD);
  return [ring * Math.cos(lon * RAD), ring * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}
