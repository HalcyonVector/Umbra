import { afterEach, describe, it, expect, vi } from 'vitest';
import { fetchIssPosition, parseCrew } from './feeds';

const reply = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
afterEach(() => vi.unstubAllGlobals());

describe('fetchIssPosition', () => {
  it('normalises a live fix', async () => {
    reply({ latitude: 1.5, longitude: -2.5, altitude: 420, velocity: 27600, timestamp: 1000 });
    expect(await fetchIssPosition()).toMatchObject({
      lat: 1.5,
      lon: -2.5,
      altitudeKm: 420,
      velocityKmh: 27600,
      timestampMs: 1_000_000,
    });
  });
  it('rejects malformed coordinates and error replies', async () => {
    reply({ latitude: null, longitude: 3 });
    await expect(fetchIssPosition()).rejects.toThrow(/malformed/);
    reply({}, 429);
    await expect(fetchIssPosition()).rejects.toThrow(/429/);
  });
});

describe('parseCrew', () => {
  it('maps the roster and fills gaps', () => {
    const r = parseCrew({
      number: 2,
      iss_expedition: 74,
      people: [{ name: ' A ', iss: true, position: 'Commander' }, {}],
    })!;
    expect(r).toMatchObject({ count: 2, expedition: 74 });
    expect(r.people[0]).toMatchObject({ name: 'A', craft: 'ISS', role: 'Commander', agency: null });
    expect(r.people[1]).toMatchObject({ name: 'Unknown', craft: 'Unknown' });
  });
  it('returns null without a roster', () => expect(parseCrew({})).toBeNull());
});
