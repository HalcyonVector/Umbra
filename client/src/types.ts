/** A single live ISS position fix. */
export interface IssPosition {
  lat: number;
  lon: number;
  timestampMs: number;
  /** Measured altitude in km, when the feed reports it. */
  altitudeKm?: number | null;
  /** Measured orbital velocity in km/h, when reported. */
  velocityKmh?: number | null;
  source?: string;
}

export interface CrewMember {
  name: string;
  craft: string;
  agency?: string | null;
  role?: string | null;
  country?: string | null;
}

/** Everyone currently in space, not just aboard the ISS; see the README's Honest Limitations section. */
export interface CrewRoster {
  count: number;
  expedition?: number | null;
  people: CrewMember[];
}

export type SolarState = 'day' | 'night' | 'twilight';

/** Resolved live orbital telemetry for the current instant, what the Mission Dashboard reads. */
export interface OrbitalTelemetry {
  altitudeKm: number;
  /** True when altitude/velocity came from the live feed rather than being derived or cited. */
  measured: boolean;
  /** Smoothly-propagated sub-satellite point for this instant, or null before the first fix. */
  position: { lat: number; lon: number } | null;
  groundSpeedKmh: number | null;
  orbitalSpeedKmS: number | null;
  bearingDeg: number | null;
  elevationDeg: number; // solar elevation at the ISS's sub-satellite point
  isDaylight: boolean;
  country: string | null;
  crewCount: number;
  orbitalPhase: number; // 0..1, progress through the current ~92.68-minute orbit
}

