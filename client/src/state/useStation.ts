import { useEffect, useMemo, useRef, useState } from 'react';
import seed from '../data/seed.json';
import { countryAt } from '../earth/placeNames';
import { fetchTle } from '../inputs/feeds';
import { useIssFeed } from '../inputs/useIssFeed';
import { loadTrail, saveTrail } from '../lib/trailStore';
import { haversineDistanceKm } from '../orbital/greatCircle';
import {
  computeBearingDeg,
  computeGroundSpeedKmh,
  pruneTrail,
  type TrackPoint,
} from '../orbital/groundTrack';
import {
  deriveOrbitalElements,
  orbitalPhaseAt,
  propagateSubSatellitePoint,
  type OrbitalElements,
} from '../orbital/groundTrackPropagator';
import {
  groundSpeedToOrbitalSpeedKmS,
  ISS_MEAN_ALTITUDE_KM,
  orbitalPhase as fallbackOrbitalPhase,
} from '../orbital/orbitalMechanics';
import {
  calculateFix,
  locateFromElements,
  locateFromTle,
  REFRESH_TLE_AGE_MS,
  tleEpochMs,
  type Locate,
  type StationPoint,
  type Tle,
} from '../orbital/publishedOrbit';
import { solarElevationDeg } from '../orbital/solarTerminator';
import { shadowDepressionDeg } from '../orbital/visibility';
import type { OrbitalTelemetry, SolarState } from '../types';

const TRAIL_RETENTION_MS = 24 * 60 * 60_000;
const PREDICTED_TRAIL_HORIZON_MS = 3 * 60 * 60_000;
const PREDICTED_TRAIL_STEP_MS = 2 * 60_000;
const TWILIGHT_BAND_DEG = 2;

function resolveSolarState(
  isDaylight: boolean,
  elevationDeg: number,
  altitudeKm: number,
): SolarState {
  if (Math.abs(elevationDeg + shadowDepressionDeg(altitudeKm)) < TWILIGHT_BAND_DEG)
    return 'twilight';
  return isDaylight ? 'day' : 'night';
}

/** Where the station is, where it has been and where it goes next, from the live feed and the published orbit. */
export function useStation(crewCount: number) {
  const prevPositionRef = useRef<TrackPoint | null>(null);
  const [trail, setTrail] = useState<TrackPoint[]>(() => loadTrail());
  const [groundSpeedKmh, setGroundSpeedKmh] = useState<number | null>(null);
  const [bearingDeg, setBearingDeg] = useState<number | null>(null);
  // The published orbit gives a calculated position from the first frame;
  // live fixes replace it as soon as two have arrived.
  const [tle, setTle] = useState<Tle | null>(seed.tle);
  const [calculated, setCalculated] = useState(() => calculateFix(seed.tle, Date.now()));
  const [orbitalElements, setOrbitalElements] = useState<OrbitalElements | null>(
    calculated?.elements ?? null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [totalDistanceKm, setTotalDistanceKm] = useState(0);

  // Ticks once a second so solar elevation, orbit progress, and countdowns
  // all keep advancing smoothly between the ~5s ISS position polls.
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { position: livePosition, consecutiveFailures, lastFixMs } = useIssFeed();

  // Prefer the feed's measured altitude/velocity; fall back to the cited
  // mean altitude and a speed derived from consecutive fixes.
  const measuredAltitudeKm = livePosition?.altitudeKm ?? null;
  const measuredVelocityKmh = livePosition?.velocityKmh ?? null;
  const altitudeKm = measuredAltitudeKm ?? calculated?.altitudeKm ?? ISS_MEAN_ALTITUDE_KM;

  // Ground-track bookkeeping: derives speed/bearing/orbital elements from
  // consecutive real fixes, and grows the persisted "living cartography"
  // trail, but only from genuinely new samples (not a cached poll repeat).
  useEffect(() => {
    if (!livePosition) return;
    const curr: TrackPoint = {
      lat: livePosition.lat,
      lon: livePosition.lon,
      timeMs: livePosition.timestampMs,
    };
    const prev = prevPositionRef.current;
    if (prev && prev.timeMs === curr.timeMs) return;

    if (prev) {
      const speed = computeGroundSpeedKmh(prev, curr);
      const bearing = computeBearingDeg(prev, curr);
      setGroundSpeedKmh(speed);
      setBearingDeg(bearing);
      if (bearing !== null) {
        setOrbitalElements(deriveOrbitalElements(curr.lat, curr.lon, bearing, curr.timeMs));
      }
      // Session odometer: real ground-track distance between consecutive
      // fixes, not a scaled/derived speed, an honest, directly-measured
      // running total for the whole time this tab's been open.
      setTotalDistanceKm((d) => d + haversineDistanceKm(prev.lat, prev.lon, curr.lat, curr.lon));
    }
    prevPositionRef.current = curr;
    setTrail((t) => {
      const next = pruneTrail([...t, curr], curr.timeMs, TRAIL_RETENTION_MS);
      saveTrail(next);
      return next;
    });
  }, [livePosition]);

  // The page is rebuilt daily with a fresh orbit. If that has lapsed, ask for
  // a newer one rather than calculating from an old orbit.
  useEffect(() => {
    if (tle && Date.now() - tleEpochMs(tle) < REFRESH_TLE_AGE_MS) return;
    let cancelled = false;
    fetchTle()
      .then((next) => {
        if (cancelled) return;
        const fix = calculateFix(next, Date.now());
        setTle(next);
        if (!fix) return;
        setCalculated(fix);
        setOrbitalElements((current) => (prevPositionRef.current ? current : fix.elements));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While the live feed is down, keep recalculating from the published orbit,
  // which stays accurate far longer than the simplified model running on alone.
  useEffect(() => {
    if (consecutiveFailures < 2) return;
    const fix = calculateFix(tle, Date.now());
    if (!fix) return;
    setCalculated(fix);
    setOrbitalElements(fix.elements);
  }, [consecutiveFailures, tle]);

  // With no live feed and no usable published orbit, don't leave the map and
  // telemetry blank forever, seed a one-time
  // estimate from the last two points of the persisted ground track (see
  // lib/trailStore.ts), so there's something to look at instead of an
  // indefinite "waiting for telemetry" state. The moment a real fix arrives,
  // the effect above overwrites this with live-derived orbital elements.
  useEffect(() => {
    if (orbitalElements || trail.length < 2) return;
    const [a, b] = trail.slice(-2);
    if (a.timeMs === b.timeMs) return;
    const bearing = computeBearingDeg(a, b);
    if (bearing === null) return;
    setOrbitalElements(deriveOrbitalElements(b.lat, b.lon, bearing, b.timeMs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The smoothly-propagated "where is it right now" position, used for
  // display (map marker, dashboard readouts), falls back to the last raw
  // fix until enough samples exist to derive real orbital elements.
  const displayPosition = useMemo(() => {
    if (orbitalElements) return propagateSubSatellitePoint(orbitalElements, nowMs);
    if (livePosition) return { lat: livePosition.lat, lon: livePosition.lon };
    return null;
  }, [orbitalElements, nowMs, livePosition]);

  const telemetry: OrbitalTelemetry = useMemo(() => {
    const phase = orbitalElements
      ? orbitalPhaseAt(orbitalElements, nowMs)
      : fallbackOrbitalPhase(nowMs);

    if (!displayPosition) {
      return {
        altitudeKm,
        measured: false,
        position: null,
        groundSpeedKmh: null,
        orbitalSpeedKmS: null,
        bearingDeg: null,
        elevationDeg: 0,
        isDaylight: true,
        country: null,
        crewCount,
        orbitalPhase: phase,
      };
    }

    const date = new Date(nowMs);
    const elevationDeg = solarElevationDeg(displayPosition.lat, displayPosition.lon, date);
    const orbitalSpeedKmS =
      measuredVelocityKmh != null
        ? measuredVelocityKmh / 3600
        : groundSpeedKmh != null
          ? groundSpeedToOrbitalSpeedKmS(groundSpeedKmh, altitudeKm)
          : calculated
            ? calculated.velocityKmh / 3600
            : null;

    return {
      altitudeKm,
      measured: measuredAltitudeKm != null,
      position: displayPosition,
      groundSpeedKmh,
      orbitalSpeedKmS,
      bearingDeg,
      elevationDeg,
      // The station's own sunrise/sunset, not the ground's: it stays lit
      // until the sun is ~20deg below the horizon beneath it.
      isDaylight: elevationDeg > -shadowDepressionDeg(altitudeKm),
      country: countryAt(displayPosition.lat, displayPosition.lon),
      crewCount,
      orbitalPhase: phase,
    };
  }, [
    displayPosition,
    orbitalElements,
    nowMs,
    groundSpeedKmh,
    bearingDeg,
    crewCount,
    altitudeKm,
    measuredAltitudeKm,
    measuredVelocityKmh,
    calculated,
  ]);

  const solarState = resolveSolarState(
    telemetry.isDaylight,
    telemetry.elevationDeg,
    telemetry.altitudeKm,
  );

  // The published orbit is the better guide; live fixes alone stand in for it.
  // That stand-in is refreshed hourly: a new one with every fix would restart
  // the 10-day pass search every few seconds.
  const hourKey = Math.floor(nowMs / 3_600_000);
  const hasElements = orbitalElements !== null;
  const fromTle = useMemo(() => locateFromTle(tle, Date.now()), [tle]);
  const locate = useMemo<Locate | null>(
    () => fromTle ?? (orbitalElements && locateFromElements(orbitalElements, altitudeKm)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fromTle, hasElements, hourKey],
  );

  const minuteKey = Math.floor(nowMs / 60_000);
  const predictedTrail = useMemo(() => {
    if (!locate) return [];
    const points: StationPoint[] = [];
    for (let t = 0; t <= PREDICTED_TRAIL_HORIZON_MS; t += PREDICTED_TRAIL_STEP_MS) {
      const point = locate(minuteKey * 60_000 + t);
      if (point) points.push(point);
    }
    return points;
  }, [locate, minuteKey]);

  return {
    nowMs,
    telemetry,
    solarState,
    trail,
    predictedTrail,
    totalDistanceKm,
    locate,
    usesPublishedOrbit: fromTle !== null,
    feed: {
      consecutiveFailures,
      lastFixMs,
      source: livePosition?.source ?? null,
      calculated: calculated !== null,
    },
  };
}
