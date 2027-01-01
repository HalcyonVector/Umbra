import { describe, expect, it } from 'vitest';
import { countryAt, loadSeas, placeUnder } from './placeNames';

describe('place names', () => {
  it('names the country under the station', () => {
    expect(countryAt(24.8, 70.6)).toBe('Pakistan');
    expect(placeUnder('United States of America', 40, -100)).toBe('the United States');
  });

  it('names the sea once the outlines have loaded', async () => {
    expect(placeUnder(null, 15, 65)).toBe('open ocean');
    await loadSeas();
    expect(placeUnder(null, 15, 65)).toBe('the Arabian Sea');
    expect(placeUnder(null, 60, -85)).toBe('Hudson Bay');
  });
});
