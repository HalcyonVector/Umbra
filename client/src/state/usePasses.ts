import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { countryAt } from '../earth/placeNames';
import type { StoredObserver } from '../lib/localSettings';
import {
  findBestViewingSpotNow,
  findVisiblePasses,
  predictLocalTwilightTransition,
} from '../orbital/eventPrediction';
import type { Locate } from '../orbital/publishedOrbit';
import { slantRangeKm } from '../orbital/visibility';

const HOUR_MS = 60 * 60_000;
const SEARCH_WINDOW_MS = 10 * 24 * HOUR_MS;

/** Every visible pass in the next 10 days, plus the other facts a skywatcher needs. */
export function usePasses(
  locate: Locate | null,
  observer: StoredObserver | null,
  minElevationDeg: number,
  nowMs: number,
) {
  const lat = observer?.lat;
  const lon = observer?.lon;
  // The search walks 10 days of orbit, so it follows the slider a beat behind
  // and otherwise runs once an hour.
  const minElevation = useDeferredValue(minElevationDeg);
  const hourKey = Math.floor(nowMs / HOUR_MS);
  const minuteKey = Math.floor(nowMs / 60_000);

  const found = useMemo(
    () =>
      locate && lat !== undefined && lon !== undefined
        ? findVisiblePasses(locate, lat, lon, hourKey * HOUR_MS, SEARCH_WINDOW_MS, {
            minElevationDeg: minElevation,
          })
        : [],
    [locate, lat, lon, minElevation, hourKey],
  );
  const passes = useMemo(() => found.filter((pass) => pass.endMs > nowMs), [found, nowMs]);

  const twilight = useMemo(
    () =>
      lat !== undefined && lon !== undefined
        ? predictLocalTwilightTransition(lat, lon, minuteKey * 60_000)
        : null,
    [lat, lon, minuteKey],
  );

  const bestViewCountry = useMemo(() => {
    const atMs = minuteKey * 60_000;
    const point = locate?.(atMs);
    if (!point) return null;
    const spot = findBestViewingSpotNow(point.lat, point.lon, point.altitudeKm, new Date(atMs));
    return spot && countryAt(spot.lat, spot.lon);
  }, [locate, minuteKey]);

  // A new place to watch from starts a fresh record.
  const [closestKm, setClosestKm] = useState<number | null>(null);
  useEffect(() => setClosestKm(null), [lat, lon]);
  useEffect(() => {
    const point = locate?.(nowMs);
    if (!point || lat === undefined || lon === undefined) return;
    const range = slantRangeKm(lat, lon, point.lat, point.lon, point.altitudeKm);
    setClosestKm((best) => (best === null || range < best ? range : best));
  }, [locate, nowMs, lat, lon]);

  return { passes, twilight, bestViewCountry, closestKm };
}
