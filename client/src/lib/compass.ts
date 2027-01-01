const COMPASS_POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

/** A 16-point compass label (e.g. "NNW") for an azimuth in degrees, any range. */
export function compassLabel(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(normalized / 22.5) % 16];
}

const DIRECTION_NAMES = [
  'north',
  'north east',
  'east',
  'south east',
  'south',
  'south west',
  'west',
  'north west',
];

/** A direction in words (e.g. "south west") for use in a sentence. */
export function directionName(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  return DIRECTION_NAMES[Math.round(normalized / 45) % 8];
}
