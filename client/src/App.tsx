import { lazy, Suspense, useEffect, useState } from 'react';
import { Crew, Session } from './components/Mission';
import { Footer } from './components/Footer';
import { IntroCard } from './components/IntroCard';
import { NextPass, PassList } from './components/Passes';
import { SkyPlot } from './components/SkyPlot';
import { StationFacts } from './components/StationFacts';
import { ToastStack } from './components/ToastStack';
import { TopBar } from './components/TopBar';
import { WatchingFrom } from './components/WatchingFrom';
import { WindowView } from './components/WindowView';
import { loadSeas, placeUnder } from './earth/placeNames';
import { useCrewFeed } from './inputs/useCrewFeed';
import { useWakeLock } from './inputs/useWakeLock';
import { hasSeenOnboarding, markOnboardingSeen, type StoredObserver } from './lib/localSettings';
import { useObserver } from './state/useObserver';
import { usePasses } from './state/usePasses';
import { useSession } from './state/useSession';
import { useStation } from './state/useStation';
import { useView } from './state/useView';

// The map library is only needed once the map is opened.
const MapScene = lazy(() => import('./components/MapScene'));

export default function App() {
  const [view, showView] = useView();
  const [showTour, setShowTour] = useState(() => !hasSeenOnboarding());
  const [follow, setFollow] = useState(true);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [selectedMs, setSelectedMs] = useState<number | null>(null);

  const { count: crewCount, people, expedition } = useCrewFeed();
  const station = useStation(crewCount ?? 0);
  const { nowMs, telemetry, solarState, locate } = station;
  const { totals, toasts, addToast, dismissToast } = useSession(telemetry, station.totalDistanceKm);
  const watcher = useObserver();
  const { observer } = watcher;
  const { passes, twilight, bestViewCountry, closestKm } = usePasses(
    locate,
    observer,
    watcher.minElevationDeg,
    nowMs,
  );

  // The page is meant to be left open and watched.
  useWakeLock(true);

  // The sea outlines arrive after the first screen; the clock redraws the name.
  useEffect(() => {
    loadSeas().catch(() => {});
  }, []);

  const finishTour = () => {
    setShowTour(false);
    markOnboardingSeen();
  };

  const pickOnMap = (loc: StoredObserver) => {
    watcher.setObserver(loc);
    setPickingOnMap(false);
    addToast(`Watching from ${loc.lat.toFixed(2)}, ${loc.lon.toFixed(2)}`);
  };

  const togglePickOnMap = () => {
    setPickingOnMap(!pickingOnMap);
    if (pickingOnMap) return;
    setFollow(false);
    showView('map');
  };

  const { position, country } = telemetry;
  const place = position ? placeUnder(country, position.lat, position.lon) : 'Earth';
  const nextPass = passes[0] ?? null;
  const shownPass = passes.find((pass) => pass.startMs === selectedMs) ?? nextPass;

  const facts = <StationFacts telemetry={telemetry} solarState={solarState} />;
  const nextPassNote = (
    <NextPass
      pass={nextPass}
      hasObserver={observer !== null}
      ready={locate !== null}
      nowMs={nowMs}
      onSetPlace={() => showView('sky')}
    />
  );
  const passList = (
    <PassList
      passes={passes}
      nowMs={nowMs}
      selectedMs={shownPass?.startMs ?? null}
      onSelect={setSelectedMs}
    />
  );
  const watchingFrom = (
    <WatchingFrom
      observer={observer}
      onSetObserver={watcher.setObserver}
      minElevationDeg={watcher.minElevationDeg}
      onMinElevationChange={watcher.setMinElevation}
      geolocationStatus={watcher.geolocationStatus}
      onUseMyLocation={watcher.useMyLocation}
      pickingOnMap={pickingOnMap}
      onTogglePickOnMap={togglePickOnMap}
      twilight={twilight}
      closestKm={closestKm}
      nowMs={nowMs}
    />
  );

  return (
    <div className="umbra">
      <TopBar view={view} nowMs={nowMs} feed={station.feed} onShowHelp={() => setShowTour(true)} />

      <main>
        {view === 'window' && (
          <WindowView locate={locate} observer={observer} nowMs={nowMs} place={place}>
            {facts}
            <div className={observer ? 'pass-brief' : undefined}>
              {observer && <SkyPlot pass={nextPass} observer={observer} nowMs={nowMs} />}
              {nextPassNote}
            </div>
            <Session totals={totals} country={country} brief />
            <Crew crew={people} count={crewCount} expedition={expedition} brief />
          </WindowView>
        )}

        {view === 'map' && (
          <div className="map-view">
            <h1 className="sr-only">Map: the station is over {place}</h1>
            <div className="side">
              <Crew crew={people} count={crewCount} expedition={expedition} />
              <Session totals={totals} country={country} />
            </div>
            <div className="map-main">
              <Suspense fallback={<div className="map-shell" />}>
                <MapScene
                  position={position}
                  observedTrail={station.trail}
                  predictedTrail={station.predictedTrail}
                  observer={observer}
                  nowMs={nowMs}
                  follow={follow}
                  onFollowChange={setFollow}
                  pickMode={pickingOnMap}
                  onPick={pickOnMap}
                />
              </Suspense>
              <p className="map-over">Over {place}</p>
              {facts}
            </div>
            <div className="side">
              {nextPassNote}
              {observer && <SkyPlot pass={shownPass} observer={observer} nowMs={nowMs} />}
              {passList}
              {watchingFrom}
            </div>
          </div>
        )}

        {view === 'sky' && (
          <div className="sky-view">
            <h1 className="sr-only">Sky tonight</h1>
            <SkyPlot pass={shownPass} observer={observer} nowMs={nowMs} large />
            <div className="sky-side">
              {nextPassNote}
              {bestViewCountry && (
                <p>
                  Best view on Earth right now: <b>{bestViewCountry}</b>, where the sky is dark and
                  the station is sunlit.
                </p>
              )}
              {passList}
              {watchingFrom}
              <p className="quiet">
                {station.usesPublishedOrbit
                  ? 'Times come from the published orbit. The station changes height now and then, so check again on the day.'
                  : 'Times come from a simplified orbit while the published one is unavailable, so later ones can be well off.'}{' '}
                On the chart, east is on the left: hold it above your head, with north facing north.
              </p>
            </div>
          </div>
        )}
      </main>

      <Footer />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      {showTour && <IntroCard onFinish={finishTour} />}
    </div>
  );
}
