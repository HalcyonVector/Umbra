import { describe, expect, it } from 'vitest';
import { findVisiblePasses } from './eventPrediction';
import { calculateFix, locateFromElements, locateFromTle, tleEpochMs } from './publishedOrbit';
import { haversineDistanceKm } from './greatCircle';

const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
// One fixed orbit, so the distances quoted in the README can be checked. The
// orbit the site ships with changes every day.
const TLE = {
  line1: '1 25544U 98067A   27001.40763817  .00006481  00000+0  12103-3 0  9994',
  line2: '2 25544  51.6329  38.9552 0006358 190.6818 169.4037 15.50093012602481',
};
const epochMs = tleEpochMs(TLE);

describe('passes from the published orbit', () => {
  it('refuses an orbit that is too old or missing', () => {
    expect(locateFromTle(TLE, epochMs + 15 * DAY_MS)).toBeNull();
    expect(locateFromTle(null, epochMs)).toBeNull();
  });

  it('agrees with the simplified orbit now and parts from it after a day', () => {
    const published = locateFromTle(TLE, epochMs)!;
    const fix = calculateFix(TLE, epochMs)!;
    const simplified = locateFromElements(fix.elements, fix.altitudeKm);
    const gapKm = (atMs: number) => {
      const a = published(atMs)!;
      const b = simplified(atMs)!;
      return haversineDistanceKm(a.lat, a.lon, b.lat, b.lon);
    };
    expect(gapKm(epochMs)).toBeLessThan(5);
    const gaps = [0.5, 6, 24, 72].map((hours) => Math.round(gapKm(epochMs + hours * HOUR_MS)));
    expect(gaps).toEqual([32, 266, 1021, 3085]);
  });

  it('finds ordered passes that stay above the chosen height', () => {
    const locate = locateFromTle(TLE, epochMs)!;
    const passes = [0, 20, 40].flatMap((lat) =>
      findVisiblePasses(locate, lat, 88, epochMs, 10 * DAY_MS, { minElevationDeg: 20 }),
    );
    expect(passes.length).toBeGreaterThan(0);
    for (const pass of passes) {
      expect(pass.endMs).toBeGreaterThan(pass.startMs);
      expect(pass.track.every((point) => point.elevationDeg >= 20)).toBe(true);
    }
  });
});
