import { useState } from 'react';
import {
  loadStoredMinElevation,
  loadStoredObserver,
  saveStoredMinElevation,
  saveStoredObserver,
  type StoredObserver,
} from '../lib/localSettings';

export type GeolocationStatus = 'idle' | 'locating' | 'denied' | 'unsupported' | 'error';

/** Where the visitor is watching from and how high a pass must climb to count. Kept in this browser only. */
export function useObserver() {
  const [observer, setObserverState] = useState<StoredObserver | null>(loadStoredObserver);
  const [minElevationDeg, setMinElevationState] = useState(() => loadStoredMinElevation(10));
  const [geolocationStatus, setGeolocationStatus] = useState<GeolocationStatus>('idle');

  const setObserver = (loc: StoredObserver) => {
    setObserverState(loc);
    saveStoredObserver(loc);
  };

  const setMinElevation = (deg: number) => {
    setMinElevationState(deg);
    saveStoredMinElevation(deg);
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeolocationStatus('unsupported');
      return;
    }
    setGeolocationStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setObserver({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setGeolocationStatus('idle');
      },
      (err) => setGeolocationStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return {
    observer,
    setObserver,
    minElevationDeg,
    setMinElevation,
    geolocationStatus,
    useMyLocation,
  };
}
