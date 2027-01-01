import { altitudeAsEverestMultiple, speedAsJetMultiple } from '../lib/scaleComparisons';
import { ISS_MEAN_PERIOD_MIN } from '../orbital/orbitalMechanics';
import type { OrbitalTelemetry, SolarState } from '../types';

const SUNLIGHT: Record<SolarState, string> = {
  day: 'In sunlight',
  night: "In Earth's shadow",
  twilight: 'Crossing between day and night',
};

export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lon).toFixed(1)}° ${ew}`;
}

interface StationFactsProps {
  telemetry: OrbitalTelemetry;
  solarState: SolarState;
}

/** The live numbers: position, height, speed, light and progress round this orbit. */
export function StationFacts({ telemetry, solarState }: StationFactsProps) {
  const { position, altitudeKm, measured, orbitalSpeedKmS, elevationDeg } = telemetry;
  const phase = Math.max(0, Math.min(1, telemetry.orbitalPhase));
  const minutesLeft = Math.max(0, Math.round((1 - phase) * ISS_MEAN_PERIOD_MIN));
  const sunSide = elevationDeg >= 0 ? 'above' : 'below';

  const facts: [string, string, string][] = [
    ['Position', position ? formatLatLon(position.lat, position.lon) : 'Locating', ''],
    [
      'Altitude',
      `${Math.round(altitudeKm)} km`,
      `${measured ? 'measured' : 'estimated'}, ${altitudeAsEverestMultiple(altitudeKm).toFixed(0)} Everests up`,
    ],
    [
      'Speed',
      orbitalSpeedKmS === null
        ? 'Measuring'
        : `${Math.round(orbitalSpeedKmS * 3600).toLocaleString()} km/h`,
      orbitalSpeedKmS === null
        ? ''
        : `${orbitalSpeedKmS.toFixed(2)} km/s, ${speedAsJetMultiple(orbitalSpeedKmS).toFixed(0)} times a jetliner`,
    ],
    [
      'Sunlight',
      SUNLIGHT[solarState],
      `sun ${Math.abs(elevationDeg).toFixed(0)}° ${sunSide} the horizon on the ground`,
    ],
    ['This orbit', `${minutesLeft} min to go`, `${Math.round(phase * 100)}% done`],
  ];

  return (
    <dl className="facts" aria-label="Live station numbers">
      {facts.map(([label, value, note]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <b>{value}</b>
            {note && <span>{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
