import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastItem } from '../components/ToastStack';
import {
  COUNTRY_MILESTONES,
  crossedMilestones,
  DISTANCE_MILESTONES_KM,
  LAP_MILESTONES,
} from '../lib/milestones';
import { didOrbitWrap } from '../orbital/orbitalMechanics';
import type { OrbitalTelemetry } from '../types';

export interface SessionTotals {
  distanceKm: number;
  laps: number;
  sunrises: number;
  sunsets: number;
  countries: string[];
}

/** What has happened since the tab was opened. Nothing here is kept after a reload. */
export function useSession(telemetry: OrbitalTelemetry, totalDistanceKm: number) {
  const prevDaylightRef = useRef<boolean | null>(null);
  const prevOrbitalPhaseRef = useRef<number | null>(null);
  const prevDistanceMilestoneRef = useRef(0);
  const prevCountryMilestoneRef = useRef(0);
  const prevLapMilestoneRef = useRef(0);
  const [sunriseCount, setSunriseCount] = useState(0);
  const [sunsetCount, setSunsetCount] = useState(0);
  const [countriesOverflown, setCountriesOverflown] = useState<string[]>([]);
  const [orbitLapCount, setOrbitLapCount] = useState(0);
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

  const totals: SessionTotals = {
    distanceKm: totalDistanceKm,
    laps: orbitLapCount,
    sunrises: sunriseCount,
    sunsets: sunsetCount,
    countries: countriesOverflown,
  };
  return { totals, toasts, addToast, dismissToast };
}
