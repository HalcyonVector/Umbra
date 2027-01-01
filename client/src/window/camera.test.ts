import { describe, expect, it } from 'vitest';
import { clampPitch, createCamera, hitsEarth, projectDirection, projectPlace } from './camera';
import { toVec } from './vectors';

const station = { lat: 10, lon: 20, altitudeKm: 420 };
const facing = (headingDeg: number) =>
  createCamera(station, { headingDeg, pitchDeg: 24 }, 1600, 700);

describe('window camera', () => {
  it('puts a place straight ahead on the centre line', () => {
    const point = projectPlace(facing(90), toVec(10, 30))!;
    expect(point.x).toBeGreaterThan(750);
    expect(point.x).toBeLessThan(850);
  });

  it('puts north on the left when facing east', () => {
    expect(projectPlace(facing(90), toVec(14, 30))!.x).toBeLessThan(800);
    expect(projectPlace(facing(90), toVec(6, 30))!.x).toBeGreaterThan(800);
  });

  it('hides places over the horizon and behind the window', () => {
    expect(projectPlace(facing(90), toVec(10, 45))).toBeNull();
    expect(projectPlace(facing(90), toVec(10, 10))).toBeNull();
  });

  it('keeps the horizon in the upper half with the sky above it', () => {
    const camera = facing(0);
    const edge = projectPlace(camera, toVec(29, 20))!;
    expect(edge.y).toBeGreaterThan(0);
    expect(edge.y).toBeLessThan(350);
    expect(hitsEarth(camera, camera.forward)).toBe(true);
    expect(hitsEarth(camera, camera.position)).toBe(false);
    expect(projectDirection(camera, camera.forward)!.y).toBeCloseTo(350);
  });

  it('limits how far the view tips', () => {
    expect(clampPitch(-20)).toBe(4);
    expect(clampPitch(120)).toBe(80);
  });
});
