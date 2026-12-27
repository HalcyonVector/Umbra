import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
// eslint-disable-next-line @typescript-eslint/no-var-requires
import worldCountries from 'world-atlas/countries-110m.json';
import seed from './data/seed.json';
import { fetchTle } from './inputs/feeds';
import { useIssFeed } from './inputs/useIssFeed';
import { useCrewFeed } from './inputs/useCrewFeed';
import { useWakeLock } from './inputs/useWakeLock';
import { solarElevationDeg } from './orbital/solarTerminator';
import {
  ISS_MEAN_ALTITUDE_KM,
  orbitalPhase as fallbackOrbitalPhase,
  groundSpeedToOrbitalSpeedKmS,
  didOrbitWrap,
} from './orbital/orbitalMechanics';
import {
  computeGroundSpeedKmh,
  computeBearingDeg,
  pruneTrail,
  type TrackPoint,
} from './orbital/groundTrack';
import {
  findCountryAt,
  computeBBox,
  type CountryFeature,
  type CountryGeometry,
} from './orbital/countryLookup';
import {
  deriveOrbitalElements,
  propagateSubSatellitePoint,
  orbitalPhaseAt,
  type OrbitalElements,
} from './orbital/groundTrackPropagator';
import {
  predictVisiblePasses,
  predictLocalTwilightTransition,
  findBestViewingSpotNow,
} from './orbital/eventPrediction';
import { calculateFix, tleEpochMs, REFRESH_TLE_AGE_MS, type Tle } from './orbital/publishedOrbit';
import { slantRangeKm, shadowDepressionDeg } from './orbital/visibility';
import { haversineDistanceKm } from './orbital/greatCircle';
import { loadTrail, saveTrail } from './lib/trailStore';
import {
  crossedMilestones,
  DISTANCE_MILESTONES_KM,
  COUNTRY_MILESTONES,
  LAP_MILESTONES,
} from './lib/milestones';
import {
  hasSeenOnboarding,
  loadStoredMinElevation,
  loadStoredObserver,
  markOnboardingSeen,
  saveStoredMinElevation,
  saveStoredObserver,
} from './lib/localSettings';
import { MapScene } from './components/MapScene';
import { TopBar } from './components/TopBar';
import { IntroCard } from './components/IntroCard';
import { StatStrip } from './components/StatStrip';
import { MissionPanel } from './components/MissionPanel';
import { PassPanel, type GeolocationStatus } from './components/PassPanel';
import { ToastStack, type ToastItem } from './components/ToastStack';
import type { OrbitalTelemetry, SolarState } from './types';
import './App.css';

const TRAIL_RETENTION_MS = 24 * 60 * 60_000;
const PASS_WINDOW_MS = 24 * 60 * 60_000;
const FALLBACK_PASS_WINDOW_MS = 10 * 24 * 60 * 60_000;
const PREDICTED_TRAIL_HORIZON_MS = 3 * 60 * 60_000;
const PREDICTED_TRAIL_STEP_MS = 2 * 60_000;
// Within this many degrees of the station's own shadow line, it is
// crossing between orbital day and night.
const TWILIGHT_BAND_DEG = 2;

type MobileTab = 'map' | 'passes' | 'mission';

function resolveSolarState(
  isDaylight: boolean,
  elevationDeg: number,
  altitudeKm: number,
): SolarState {
  if (Math.abs(elevationDeg + shadowDepressionDeg(altitudeKm)) < TWILIGHT_BAND_DEG)
    return 'twilight';
  return isDaylight ? 'day' : 'night';
}

export default function App() {
  const prevPositionRef = useRef<TrackPoint | null>(null);
  const prevDaylightRef = useRef<boolean | null>(null);
  const prevOrbitalPhaseRef = useRef<number | null>(null);
  const prevDistanceMilestoneRef = useRef(0);
  const prevCountryMilestoneRef = useRef(0);
  const prevLapMilestoneRef = useRef(0);

  const [observer, setObserverState] = useState<{ lat: number; lon: number } | null>(() =>
    loadStoredObserver(),
  );
  const [minElevationDeg, setMinElevationDeg] = useState(() => loadStoredMinElevation(10));
  const [geolocationStatus, setGeolocationStatus] = useState<GeolocationStatus>('idle');
  const [showTour, setShowTour] = useState(() => !hasSeenOnboarding());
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
  const [sunriseCount, setSunriseCount] = useState(0);
  const [sunsetCount, setSunsetCount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [follow, setFollow] = useState(true);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('map');

  // Session-only "novel feature" stats, all derived from data the app
  // already computes, reset on page reload rather than persisted, since
  // they're framed as "this session," not a permanent record.
  const [countriesOverflown, setCountriesOverflown] = useState<string[]>([]);
  const [orbitLapCount, setOrbitLapCount] = useState(0);
  const [closestApproachKm, setClosestApproachKm] = useState<number | null>(null);
  const [totalDistanceKm, setTotalDistanceKm] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Stable identities: App re-renders on every telemetry tick, and Toast's
  // auto-dismiss timer effect depends on `onDismiss`, a fresh function
  // reference each render was resetting that timer before it ever reached
  // its 6s duration, so toasts never auto-dismissed.
  const addToast = useCallback((message: string) => {
    setToasts((t) => [
      ...t,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, message },
    ]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const finishTour = () => {
    setShowTour(false);
    markOnboardingSeen();
  };

  // Leave-it-open-and-watch is the whole point here, so the wake lock is unconditional.
  useWakeLock(true);

  // Ticks once a second so solar elevation, orbit progress, and countdowns
  // all keep advancing smoothly between the ~5s ISS position polls.
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { position: livePosition, consecutiveFailures, lastFixMs } = useIssFeed();
  const { count: crewFeedCount, people, expedition } = useCrewFeed();

  // Prefer the feed's measured altitude/velocity; fall back to the cited
  // mean altitude and a speed derived from consecutive fixes.
  const measuredAltitudeKm = livePosition?.altitudeKm ?? null;
  const measuredVelocityKmh = livePosition?.velocityKmh ?? null;
  const altitudeKm = measuredAltitudeKm ?? calculated?.altitudeKm ?? ISS_MEAN_ALTITUDE_KM;

  // world-atlas ships pre-built TopoJSON country polygons (ISC-licensed) -
  // loaded once and point-in-polygon tested on every position update,
  // entirely offline, no reverse-geocoding API or key.
  const countries = useMemo<CountryFeature[]>(() => {
    try {
      const topology = worldCountries as unknown as Parameters<typeof feature>[0];
      const objects = (topology as { objects: Record<string, unknown> }).objects;
      const countriesObject = objects.countries as Parameters<typeof feature>[1];
      const geo = feature(topology, countriesObject) as unknown as {
        type: string;
        features?: { properties?: { name?: string }; geometry: CountryGeometry }[];
      };
      if (geo.type !== 'FeatureCollection' || !geo.features) return [];
      return geo.features
        .filter(
          (f) =>
            f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
        )
        .map((f) => ({
          name: f.properties?.name ?? 'Unknown territory',
          geometry: f.geometry,
          bbox: computeBBox(f.geometry),
        }));
    } catch {
      return [];
    }
  }, []);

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
    const crewCount = crewFeedCount ?? 0;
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
      country: findCountryAt(displayPosition.lon, displayPosition.lat, countries),
      crewCount,
      orbitalPhase: phase,
    };
  }, [
    displayPosition,
    orbitalElements,
    nowMs,
    countries,
    groundSpeedKmh,
    bearingDeg,
    crewFeedCount,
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

  // Counts the instant the continuously-ticking solar computation says the
  // ISS actually crossed the terminator, a detected, not merely reported, event.
  useEffect(() => {
    // Before the first fix, isDaylight is a placeholder, not a reading, so
    // the first real value must not count as a sunrise or sunset.
    if (!telemetry.position) return;
    const prevDaylight = prevDaylightRef.current;
    prevDaylightRef.current = telemetry.isDaylight;
    if (prevDaylight === null || prevDaylight === telemetry.isDaylight) return;
    if (telemetry.isDaylight) setSunriseCount((n) => n + 1);
    else setSunsetCount((n) => n + 1);
  }, [telemetry.isDaylight, telemetry.position === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countries overflown this session, a running list, order of first sight.
  useEffect(() => {
    const country = telemetry.country;
    if (!country) return;
    setCountriesOverflown((prev) => (prev.includes(country) ? prev : [...prev, country]));
  }, [telemetry.country]);

  // Orbit lap counter: increments the instant the progress dial wraps back
  // to 0%, detected off the same continuously-ticking phase value the dial
  // itself renders (rather than a separate timer), so it's exact.
  useEffect(() => {
    const prevPhase = prevOrbitalPhaseRef.current;
    prevOrbitalPhaseRef.current = telemetry.orbitalPhase;
    if (prevPhase !== null && didOrbitWrap(prevPhase, telemetry.orbitalPhase)) {
      setOrbitLapCount((n) => n + 1);
    }
  }, [telemetry.orbitalPhase]);

  // Closest approach resets whenever the *observer location itself* changes
  // (a new place to watch from starts a fresh record), not on every
  // position tick.
  useEffect(() => {
    setClosestApproachKm(null);
  }, [observer?.lat, observer?.lon]);

  useEffect(() => {
    if (!observer || !displayPosition) return;
    const rangeKm = slantRangeKm(
      observer.lat,
      observer.lon,
      displayPosition.lat,
      displayPosition.lon,
      altitudeKm,
    );
    setClosestApproachKm((prev) => (prev === null || rangeKm < prev ? rangeKm : prev));
  }, [observer, displayPosition, altitudeKm]);

  // Session-milestone toasts: a moment of payoff for otherwise-passive
  // stats, firing exactly once per threshold as each running total actually
  // crosses it (see lib/milestones.ts), never re-firing on re-render.
  useEffect(() => {
    const crossed = crossedMilestones(
      prevDistanceMilestoneRef.current,
      totalDistanceKm,
      DISTANCE_MILESTONES_KM,
    );
    crossed.forEach((m) => addToast(`${m.toLocaleString()} km flown this session`));
    prevDistanceMilestoneRef.current = totalDistanceKm;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalDistanceKm]);

  useEffect(() => {
    const count = countriesOverflown.length;
    const crossed = crossedMilestones(prevCountryMilestoneRef.current, count, COUNTRY_MILESTONES);
    crossed.forEach((m) =>
      addToast(`${m} ${m === 1 ? 'country' : 'countries'} overflown this session`),
    );
    prevCountryMilestoneRef.current = count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countriesOverflown.length]);

  useEffect(() => {
    const crossed = crossedMilestones(prevLapMilestoneRef.current, orbitLapCount, LAP_MILESTONES);
    crossed.forEach((m) => addToast(`Orbit ${m} complete`));
    prevLapMilestoneRef.current = orbitLapCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbitLapCount]);

  // Expensive multi-hour walks only re-run when the orbital elements
  // themselves change (roughly once per ~5-8s poll); filtering the results
  // down to "still upcoming" against the ticking clock is cheap.
  const predictedPasses = useMemo(
    () =>
      orbitalElements && observer
        ? predictVisiblePasses(
            orbitalElements,
            observer.lat,
            observer.lon,
            ISS_MEAN_ALTITUDE_KM,
            orbitalElements.epochMs,
            PASS_WINDOW_MS,
            { minElevationDeg },
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the observer's position matters
    [orbitalElements, observer?.lat, observer?.lon, minElevationDeg],
  );
  const upcomingPasses = useMemo(
    () => predictedPasses.filter((p) => p.endMs > nowMs),
    [predictedPasses, nowMs],
  );

  // The map's night-mask and a couple of other multi-minute-horizon
  // predictions below don't need sub-minute precision, so they recompute on
  // this minute cadence rather than every tick or every live telemetry poll.
  const minuteKey = Math.floor(nowMs / 60_000);

  // Genuinely zero visible passes in the next 24h happens for real (the
  // observer's local darkness has to overlap the ISS being both overhead
  // and sunlit, which doesn't align every day), rather than dead-ending on
  // "nothing", search much further out for the actual next good pass. Only
  // runs the expensive extended walk when the 24h window is truly empty.
  // Keyed on minuteKey rather than `orbitalElements` itself: elements get a
  // fresh object identity on every live position poll (~every 5-8s), which
  // would otherwise re-run this 10-day/57k-step search that often forever
  // while stuck in the no-passes state, a real, measured multi-second
  // main-thread stall, not just a theoretical one. A minute of staleness on
  // a 10-day-horizon search is a non-issue.
  const extendedPasses = useMemo(() => {
    if (!orbitalElements || !observer || upcomingPasses.length > 0) return [];
    return predictVisiblePasses(
      orbitalElements,
      observer.lat,
      observer.lon,
      ISS_MEAN_ALTITUDE_KM,
      orbitalElements.epochMs,
      FALLBACK_PASS_WINDOW_MS,
      { minElevationDeg },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [observer?.lat, observer?.lon, minElevationDeg, upcomingPasses.length, minuteKey]);
  const fallbackNextPass = useMemo(
    () => extendedPasses.find((p) => p.endMs > nowMs) ?? null,
    [extendedPasses, nowMs],
  );

  const predictedTrail = useMemo(() => {
    if (!orbitalElements) return [];
    const points = [];
    for (let t = 0; t <= PREDICTED_TRAIL_HORIZON_MS; t += PREDICTED_TRAIL_STEP_MS) {
      points.push(propagateSubSatellitePoint(orbitalElements, orbitalElements.epochMs + t));
    }
    return points;
  }, [orbitalElements]);

  const localTwilightTransition = useMemo(
    () => (observer ? predictLocalTwilightTransition(observer.lat, observer.lon, nowMs) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [observer?.lat, observer?.lon, minuteKey],
  );

  const goldenWindowSpot = useMemo(() => {
    if (!orbitalElements) return null;
    const minuteMs = minuteKey * 60_000;
    const pos = propagateSubSatellitePoint(orbitalElements, minuteMs);
    return findBestViewingSpotNow(pos.lat, pos.lon, ISS_MEAN_ALTITUDE_KM, new Date(minuteMs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbitalElements, minuteKey]);

  const goldenWindowCountry = useMemo(
    () =>
      goldenWindowSpot
        ? findCountryAt(goldenWindowSpot.lon, goldenWindowSpot.lat, countries)
        : null,
    [goldenWindowSpot, countries],
  );

  const handleUseMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeolocationStatus('unsupported');
      return;
    }
    setGeolocationStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setObserverState(loc);
        saveStoredObserver(loc);
        setGeolocationStatus('idle');
      },
      (err) => {
        setGeolocationStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error');
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const handleSetObserver = (loc: { lat: number; lon: number }) => {
    setObserverState(loc);
    saveStoredObserver(loc);
  };

  const handlePickOnMap = (loc: { lat: number; lon: number }) => {
    handleSetObserver(loc);
    setPickingOnMap(false);
    addToast(`Watching from ${loc.lat.toFixed(2)}, ${loc.lon.toFixed(2)}`);
  };

  const handleTogglePickOnMap = () => {
    setPickingOnMap((v) => {
      const next = !v;
      if (next) {
        setFollow(false);
        setMobileTab('map');
      }
      return next;
    });
  };

  const handleMinElevationChange = (v: number) => {
    setMinElevationDeg(v);
    saveStoredMinElevation(v);
  };

  const passBadge = upcomingPasses.length > 0 ? upcomingPasses.length : null;

  return (
    <div className={`umbra-shell tab-${mobileTab}`}>
      <TopBar
        nowMs={nowMs}
        consecutiveFailures={consecutiveFailures}
        lastFixMs={lastFixMs}
        source={livePosition?.source ?? null}
        calculated={calculated !== null}
        onShowHelp={() => setShowTour(true)}
      />

      <main className="stage">
        <MapScene
          position={displayPosition}
          observedTrail={trail}
          predictedTrail={predictedTrail}
          observer={observer}
          nowMs={nowMs}
          follow={follow}
          onFollowChange={setFollow}
          pickMode={pickingOnMap}
          onPick={handlePickOnMap}
        />

        <StatStrip
          telemetry={telemetry}
          solarState={solarState}
          hasFix={displayPosition !== null}
        />

        <MissionPanel
          className="pane pane--mission"
          telemetry={telemetry}
          crew={people}
          crewCount={crewFeedCount}
          expedition={expedition}
          sunriseCount={sunriseCount}
          sunsetCount={sunsetCount}
          countriesOverflown={countriesOverflown}
          orbitLapCount={orbitLapCount}
          totalDistanceKm={totalDistanceKm}
        />

        <PassPanel
          className="pane pane--passes"
          observer={observer}
          onSetObserver={handleSetObserver}
          minElevationDeg={minElevationDeg}
          onMinElevationChange={handleMinElevationChange}
          passes={upcomingPasses}
          fallbackNextPass={fallbackNextPass}
          telemetryReady={orbitalElements !== null}
          nowMs={nowMs}
          geolocationStatus={geolocationStatus}
          onUseMyLocation={handleUseMyLocation}
          pickingOnMap={pickingOnMap}
          onTogglePickOnMap={handleTogglePickOnMap}
          closestApproachKm={closestApproachKm}
          localTwilightTransition={localTwilightTransition}
          goldenWindowCountry={goldenWindowCountry}
        />
      </main>

      <nav className="tabbar glass" aria-label="Sections">
        {(
          [
            ['map', 'Live map'],
            ['passes', 'Passes'],
            ['mission', 'Mission'],
          ] as [MobileTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`tab${mobileTab === id ? ' is-active' : ''}`}
            onClick={() => setMobileTab(id)}
            aria-current={mobileTab === id ? 'page' : undefined}
          >
            {label}
            {id === 'passes' && passBadge !== null && (
              <span className="tab-badge num">{passBadge}</span>
            )}
          </button>
        ))}
      </nav>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      {showTour && <IntroCard onFinish={finishTour} />}
    </div>
  );
}
