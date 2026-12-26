import { describe, it, expect } from 'vitest';
import { calculateFix, tleEpochMs, MAX_TLE_AGE_MS, type Tle } from './publishedOrbit';
import { propagateSubSatellitePoint } from './groundTrackPropagator';
import { haversineDistanceKm } from './greatCircle';

const TLE: Tle = {
  line1: '1 25544U 98067A   26359.70258256  .00006352  00000+0  11918-3 0  9998',
  line2: '2 25544  51.6324  72.1812 0006646 167.1757 192.9402 15.49996160601442',
};

describe('calculateFix', () => {
  it('reads the epoch', () => {
    expect(new Date(tleEpochMs(TLE)).toISOString()).toMatch(/^2026-12-25T16:51:43/);
  });

  it('agrees with a position the live feed reported 17 hours later', () => {
    // wheretheiss.at, 2026-12-26T10:17:57Z. One second of flight is about 7.7 km.
    const at = 1798280277000;
    const fix = calculateFix(TLE, at)!;
    const p = propagateSubSatellitePoint(fix.elements, at);
    expect(haversineDistanceKm(p.lat, p.lon, 51.270329836526, -79.837003887347)).toBeLessThan(25);
    expect(Math.abs(fix.altitudeKm - 421.32)).toBeLessThan(5);
    expect(Math.abs(fix.velocityKmh - 27596)).toBeLessThan(50);
  });

  it('refuses an orbit that is too old, missing or unreadable', () => {
    expect(calculateFix(TLE, tleEpochMs(TLE) + MAX_TLE_AGE_MS + 1000)).toBeNull();
    expect(calculateFix(null, Date.now())).toBeNull();
    expect(calculateFix({ line1: 'x', line2: 'y' }, Date.now())).toBeNull();
  });
});
