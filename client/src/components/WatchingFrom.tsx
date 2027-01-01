import { useEffect, useState, type FormEvent } from 'react';
import { formatDurationShort } from '../lib/formatTime';
import type { StoredObserver } from '../lib/localSettings';
import type { LocalTwilightTransition } from '../orbital/eventPrediction';
import type { GeolocationStatus } from '../state/useObserver';

const LOCATION_PROBLEMS: Partial<Record<GeolocationStatus, string>> = {
  denied: 'Location permission was denied. Pick a spot on the map or type coordinates instead.',
  unsupported:
    'This browser cannot share your location. Pick a spot on the map or type coordinates instead.',
  error: 'Could not get your location. Pick a spot on the map or type coordinates instead.',
};

interface WatchingFromProps {
  observer: StoredObserver | null;
  onSetObserver: (loc: StoredObserver) => void;
  minElevationDeg: number;
  onMinElevationChange: (deg: number) => void;
  geolocationStatus: GeolocationStatus;
  onUseMyLocation: () => void;
  pickingOnMap: boolean;
  onTogglePickOnMap: () => void;
  twilight: LocalTwilightTransition | null;
  closestKm: number | null;
  nowMs: number;
}

/** Where the visitor is watching from, and how high a pass must climb to count. */
export function WatchingFrom(props: WatchingFromProps) {
  const { observer, minElevationDeg, geolocationStatus, pickingOnMap, twilight, closestKm } = props;
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const locating = geolocationStatus === 'locating';
  const problem = inputError ?? LOCATION_PROBLEMS[geolocationStatus];

  // The place can also change from the map or from the device's location.
  useEffect(() => {
    if (!observer) return;
    setLat(observer.lat.toFixed(4));
    setLon(observer.lon.toFixed(4));
    setInputError(null);
  }, [observer]);

  const applyTyped = (event: FormEvent) => {
    event.preventDefault();
    const typed = { lat: Number(lat), lon: Number(lon) };
    if (lat.trim() === '' || !(Math.abs(typed.lat) <= 90)) {
      setInputError('Latitude must be between -90 and 90.');
    } else if (lon.trim() === '' || !(Math.abs(typed.lon) <= 180)) {
      setInputError('Longitude must be between -180 and 180.');
    } else {
      setInputError(null);
      props.onSetObserver(typed);
    }
  };

  return (
    <section className="watching" id="watching-from">
      <h2>Watching from</h2>
      <div className="btn-row">
        <button type="button" className="btn" onClick={props.onUseMyLocation} disabled={locating}>
          {locating ? 'Locating…' : 'Use my location'}
        </button>
        <button
          type="button"
          className="btn btn--quiet"
          onClick={props.onTogglePickOnMap}
          aria-pressed={pickingOnMap}
        >
          {pickingOnMap ? 'Click the map' : 'Pick on map'}
        </button>
      </div>
      <form onSubmit={applyTyped}>
        <label>
          Latitude
          <input
            name="latitude"
            inputMode="text"
            autoComplete="off"
            placeholder="22.57"
            value={lat}
            onChange={(event) => setLat(event.target.value)}
          />
        </label>
        <label>
          Longitude
          <input
            name="longitude"
            inputMode="text"
            autoComplete="off"
            placeholder="88.36"
            value={lon}
            onChange={(event) => setLon(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn--quiet">
          Set
        </button>
      </form>
      <p className="problem" role="status">
        {problem}
      </p>
      <label className="range">
        <span>
          Minimum height above the horizon <b>{minElevationDeg}°</b>
        </span>
        <input
          type="range"
          min={5}
          max={60}
          value={minElevationDeg}
          onChange={(event) => props.onMinElevationChange(Number(event.target.value))}
        />
        <span className="quiet">
          Lower finds more passes. Higher finds ones clear of trees and buildings.
        </span>
      </label>
      {observer && twilight && (
        <p>
          Your sky gets {twilight.becomingDark ? 'dark' : 'bright'} in{' '}
          <b>{formatDurationShort(twilight.atMs - props.nowMs)}</b>.
        </p>
      )}
      {observer && closestKm !== null && (
        <p>
          Closest it has come to you since you opened this tab:{' '}
          <b>{Math.round(closestKm).toLocaleString()} km</b>.
        </p>
      )}
    </section>
  );
}
