import { describe, expect, it } from 'vitest';
import { skyAbove } from './sky';

describe('skyAbove', () => {
  const { stars, constellations } = skyAbove(51.48, 0, Date.parse('2027-01-02T22:00:00Z'));
  const find = (name: string) => stars.find((star) => star.name === name);

  it('puts Polaris due north at the height of the latitude', () => {
    const polaris = find('Polaris')!;
    expect(Math.abs(polaris.elevationDeg - 51.5)).toBeLessThan(1.2);
    expect(Math.min(polaris.azimuthDeg, 360 - polaris.azimuthDeg)).toBeLessThan(2);
  });

  it('has Sirius in the south east on a January evening in London', () => {
    const sirius = find('Sirius')!;
    expect(sirius.azimuthDeg).toBeGreaterThan(130);
    expect(sirius.azimuthDeg).toBeLessThan(180);
    expect(sirius.elevationDeg).toBeGreaterThan(10);
  });

  it('leaves out everything below the horizon', () => {
    expect(find('Canopus')).toBeUndefined();
    expect(constellations.flat().every((point) => point.elevationDeg > 0)).toBe(true);
  });
});
