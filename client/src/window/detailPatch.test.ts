import { describe, expect, it } from 'vitest';
import { detailBox, lightInBox, needsNewPatch } from './detailPatch';

describe('detail patch', () => {
  it('covers the station and the ground ahead of it', () => {
    const [west, south, east, north] = detailBox({ lat: 20, lon: 70, altitudeKm: 420 }, 90);
    expect(west).toBeLessThan(70);
    expect(east).toBeGreaterThan(90);
    expect(south).toBeLessThan(20);
    expect(north).toBeGreaterThan(20);
  });

  it('stops at the date line', () => {
    const [west, , east] = detailBox({ lat: 0, lon: 175, altitudeKm: 420 }, 90);
    expect(west).toBeGreaterThanOrEqual(-180);
    expect(east).toBeLessThanOrEqual(180);
  });

  it('is only replaced after the station has moved on', () => {
    const box = detailBox({ lat: 0, lon: 0, altitudeKm: 420 }, 50);
    expect(needsNewPatch(null, box)).toBe(true);
    expect(needsNewPatch(box, detailBox({ lat: 2, lon: 3, altitudeKm: 420 }, 50))).toBe(false);
    expect(needsNewPatch(box, detailBox({ lat: 12, lon: 12, altitudeKm: 420 }, 50))).toBe(true);
  });

  it('asks only for the picture the light calls for', () => {
    const noonUtc = new Date('2027-03-20T12:00:00Z');
    expect(lightInBox([-32, -24, 32, 24], noonUtc)).toEqual({ day: true, night: false });
    expect(lightInBox([116, -24, 180, 24], noonUtc).night).toBe(true);
  });
});
