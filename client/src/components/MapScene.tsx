import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { createEarthLayer, type EarthLayer } from '../map/earthTiles';
import type { LatLonLike } from '../map/projection';

// Place names come as a transparent layer from Esri that needs no API key,
// drawn above the pictures of Earth so they stay readable on the night side.
const LABEL_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTRIBUTION =
  'Place names &copy; <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const TILE_MAX_NATIVE_ZOOM = 16;

const OBSERVED_TRAIL_COLOR = '#ffffff';
const PREDICTED_TRAIL_COLOR = '#ffc45c';
/** How often the edge of night is redrawn. It moves a quarter of a degree a minute. */
const SUN_REFRESH_MS = 2 * 60_000;

// The observed ("living cartography") trail renders as this many discrete
// polyline segments instead of one dashed line, each a little more opaque
// than the last toward the ISS's current position, a fading trail reads
// clearly as "recent path" at a glance, where a uniform dotted line (the
// previous approach) all but disappeared against a real map's own detail.
const OBSERVED_TRAIL_SEGMENTS = 20;
const OBSERVED_TRAIL_MIN_OPACITY = 0.12;
const OBSERVED_TRAIL_MAX_OPACITY = 0.85;

/**
 * Converts a chronological lat/lon trail into a continuous (unwrapped)
 * longitude sequence, Leaflet, like any Mercator map, expects consecutive
 * points that actually cross the antimeridian to keep going past +-180deg
 * rather than jumping straight from 179 to -179, or it draws a spurious line
 * all the way across the map. The ISS crosses the antimeridian roughly once
 * an orbit, so this matters for every trail on this map.
 */
function unwrapTrail(points: LatLonLike[]): [number, number][] {
  if (points.length === 0) return [];
  const result: [number, number][] = [[points[0].lat, points[0].lon]];
  let offset = 0;
  for (let i = 1; i < points.length; i++) {
    const delta = points[i].lon - points[i - 1].lon;
    if (delta > 180) offset -= 360;
    else if (delta < -180) offset += 360;
    result.push([points[i].lat, points[i].lon + offset]);
  }
  return result;
}

interface TrailSegment {
  latlngs: [number, number][];
  opacity: number;
}

/**
 * Leaflet's tile layer redraws seamlessly as you drag past +-180deg
 * (worldCopyJump), but plain vector layers (Marker, Polyline, Polygon) only
 * ever exist at the one longitude they were given, they don't get
 * duplicated into whichever "world copy" is currently in view. Left alone,
 * every custom layer on this map (the ISS marker, both trails, the observer
 * marker, the night-shading polygon) would appear to vanish the moment you
 * drag one world-width away from where they were last positioned, and
 * reappear/flicker as you drag back, exactly the "ghosting" and breakage
 * this fixes. The remedy: whenever the map's own view shifts, re-anchor
 * every custom layer's longitude to the copy nearest the current view
 * center, shifting a whole shape by one consistent offset so it keeps its
 * form (rather than shifting each point independently, which would tear a
 * trail apart right at the antimeridian of whichever copy is in view).
 */
function nearestWorldCopyOffset(anchorLon: number, referenceLon: number): number {
  return Math.round((referenceLon - anchorLon) / 360) * 360;
}

function shiftLatLngs(latlngs: [number, number][], referenceLon: number): [number, number][] {
  if (latlngs.length === 0) return latlngs;
  const shift = nearestWorldCopyOffset(latlngs[0][1], referenceLon);
  if (shift === 0) return latlngs;
  return latlngs.map(([lat, lon]) => [lat, lon + shift]);
}

function shiftLatLng(latlng: [number, number], referenceLon: number): [number, number] {
  const shift = nearestWorldCopyOffset(latlng[1], referenceLon);
  return shift === 0 ? latlng : [latlng[0], latlng[1] + shift];
}

/** Splits an already-unwrapped trail into `count` segments (each overlapping its neighbor by one point, so the line reads as continuous) with opacity rising toward the newest (last) point. */
function buildFadingSegments(unwrapped: [number, number][], count: number): TrailSegment[] {
  const n = unwrapped.length;
  if (n < 2) return [];
  const segLen = Math.max(2, Math.ceil(n / count));
  const segments: TrailSegment[] = [];
  for (let start = 0; start < n - 1; start += segLen - 1) {
    const end = Math.min(n, start + segLen);
    const slice = unwrapped.slice(start, end);
    if (slice.length < 2) continue;
    const ageFraction = (start + end) / 2 / (n - 1); // 0 = oldest point, 1 = newest
    const opacity =
      OBSERVED_TRAIL_MIN_OPACITY +
      ageFraction * (OBSERVED_TRAIL_MAX_OPACITY - OBSERVED_TRAIL_MIN_OPACITY);
    segments.push({ latlngs: slice, opacity });
  }
  return segments;
}

interface MapSceneProps {
  position: LatLonLike | null;
  observedTrail: LatLonLike[];
  predictedTrail: LatLonLike[];
  observer: LatLonLike | null;
  nowMs: number;
  /** When true the map keeps the ISS centered; any manual drag turns it off. */
  follow: boolean;
  onFollowChange: (follow: boolean) => void;
  /** When true, the next click on the map sets the observer location. */
  pickMode: boolean;
  onPick: (loc: { lat: number; lon: number }) => void;
}

function normalizeLon(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

// A ring around a solid dot, an HTML marker (not a
// Leaflet CircleMarker) so it's a plain div, animatable with ordinary CSS
// (see .iss-marker-icon in styles/) rather than fighting SVG presentation
// attributes.
const ISS_ICON = L.divIcon({
  className: 'iss-marker-icon',
  html: '<span class="iss-halo"></span><span class="iss-dot"></span><span class="iss-tag">Station</span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const OBSERVER_ICON = L.divIcon({
  className: 'observer-marker-icon',
  html: '<span class="observer-pin"></span><span class="observer-tag">You</span>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

/**
 * The flat map: Earth by day and night, the station, the path it has flown
 * (kept between visits, see lib/trailStore.ts), the next 3 hours and the
 * visitor's own place. Drag to pan, scroll or pinch to zoom; it wraps round
 * the date line.
 */
export default function MapScene({
  position,
  observedTrail,
  predictedTrail,
  observer,
  nowMs,
  follow,
  onFollowChange,
  pickMode,
  onPick,
}: MapSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const issMarkerRef = useRef<L.Marker | null>(null);
  const observerMarkerRef = useRef<L.Marker | null>(null);
  const followRef = useRef(follow);
  const pickModeRef = useRef(pickMode);
  const onFollowChangeRef = useRef(onFollowChange);
  const onPickRef = useRef(onPick);
  followRef.current = follow;
  pickModeRef.current = pickMode;
  onFollowChangeRef.current = onFollowChange;
  onPickRef.current = onPick;
  const observedLineRefs = useRef<L.Polyline[]>([]);
  const predictedLineRef = useRef<L.Polyline | null>(null);
  const earthLayerRef = useRef<EarthLayer | null>(null);
  const hasCenteredRef = useRef(false);

  // Raw (un-shifted, canonical +-180deg) coordinates for every custom layer,
  // kept alongside the Leaflet objects so a 'move' handler can re-anchor
  // them to whichever world copy is currently in view without needing the
  // latest React props in scope (see nearestWorldCopyOffset above).
  const rawPositionRef = useRef<[number, number] | null>(null);
  const rawObservedSegmentsRef = useRef<TrailSegment[]>([]);
  const rawPredictedRef = useRef<[number, number][]>([]);
  const rawObserverRef = useRef<[number, number] | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      worldCopyJump: true,
      minZoom: 2,
      maxZoom: 10,
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.5,
    }).setView([20, 0], 2);
    map.attributionControl.setPrefix(false);

    // A manual drag means the user wants to look somewhere else.
    map.on('dragstart', () => {
      if (followRef.current) onFollowChangeRef.current(false);
    });
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pickModeRef.current) return;
      onPickRef.current({
        lat: Math.max(-85, Math.min(85, e.latlng.lat)),
        lon: normalizeLon(e.latlng.lng),
      });
    });

    const earth = createEarthLayer(Date.now());
    earth.addTo(map);
    earthLayerRef.current = earth;

    // Labels sit in their own pane above the overlay pane (night shading,
    // trails) but below markers, and never intercept clicks.
    const labelPane = map.createPane('labels');
    labelPane.style.zIndex = '450';
    labelPane.style.pointerEvents = 'none';
    L.tileLayer(LABEL_TILE_URL, {
      pane: 'labels',
      attribution: TILE_ATTRIBUTION,
      maxNativeZoom: TILE_MAX_NATIVE_ZOOM,
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;

    const resyncWorldCopies = () => {
      const referenceLon = map.getCenter().lng;

      if (rawPositionRef.current && issMarkerRef.current) {
        issMarkerRef.current.setLatLng(shiftLatLng(rawPositionRef.current, referenceLon));
      }
      if (rawObserverRef.current && observerMarkerRef.current) {
        observerMarkerRef.current.setLatLng(shiftLatLng(rawObserverRef.current, referenceLon));
      }
      if (rawPredictedRef.current.length > 0 && predictedLineRef.current) {
        predictedLineRef.current.setLatLngs(shiftLatLngs(rawPredictedRef.current, referenceLon));
      }
      const lines = observedLineRefs.current;
      rawObservedSegmentsRef.current.forEach((seg, i) => {
        lines[i]?.setLatLngs(shiftLatLngs(seg.latlngs, referenceLon));
      });
    };
    map.on('moveend', resyncWorldCopies);

    return () => {
      map.off('moveend', resyncWorldCopies);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !position) return;
    const raw: [number, number] = [position.lat, position.lon];
    rawPositionRef.current = raw;
    const latlng = shiftLatLng(raw, map.getCenter().lng);
    if (!issMarkerRef.current) {
      issMarkerRef.current = L.marker(latlng, { icon: ISS_ICON, interactive: false }).addTo(map);
    } else {
      issMarkerRef.current.setLatLng(latlng);
    }
    if (!hasCenteredRef.current) {
      map.setView(latlng, 3);
      hasCenteredRef.current = true;
    } else if (followRef.current) {
      map.panTo(latlng, { animate: true, duration: 0.8 });
    }
  }, [position]);

  // Turning follow back on snaps straight to the station.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !follow || !rawPositionRef.current) return;
    map.setView(
      shiftLatLng(rawPositionRef.current, map.getCenter().lng),
      Math.max(map.getZoom(), 3),
      { animate: true },
    );
  }, [follow]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const referenceLon = map.getCenter().lng;
    const segments = buildFadingSegments(unwrapTrail(observedTrail), OBSERVED_TRAIL_SEGMENTS);
    rawObservedSegmentsRef.current = segments;
    const lines = observedLineRefs.current;

    segments.forEach((seg, i) => {
      const latlngs = shiftLatLngs(seg.latlngs, referenceLon);
      if (!lines[i]) {
        lines[i] = L.polyline(latlngs, {
          color: OBSERVED_TRAIL_COLOR,
          weight: 2.2,
          opacity: seg.opacity,
          interactive: false,
        }).addTo(map);
      } else {
        lines[i].setLatLngs(latlngs);
        lines[i].setStyle({ opacity: seg.opacity });
      }
    });
    // Fewer segments than last time (e.g. trail was pruned), drop the leftovers.
    for (let i = segments.length; i < lines.length; i++) {
      map.removeLayer(lines[i]);
    }
    lines.length = segments.length;
  }, [observedTrail]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const raw = unwrapTrail(predictedTrail);
    rawPredictedRef.current = raw;
    const latlngs = shiftLatLngs(raw, map.getCenter().lng);
    if (!predictedLineRef.current) {
      predictedLineRef.current = L.polyline(latlngs, {
        color: PREDICTED_TRAIL_COLOR,
        weight: 2.2,
        dashArray: '2 7',
        lineCap: 'round',
        opacity: 0.95,
        interactive: false,
      }).addTo(map);
    } else {
      predictedLineRef.current.setLatLngs(latlngs);
    }
  }, [predictedTrail]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !observer) return;
    const raw: [number, number] = [observer.lat, observer.lon];
    rawObserverRef.current = raw;
    const latlng = shiftLatLng(raw, map.getCenter().lng);
    if (!observerMarkerRef.current) {
      observerMarkerRef.current = L.marker(latlng, {
        icon: OBSERVER_ICON,
        interactive: false,
        keyboard: false,
      }).addTo(map);
    } else {
      observerMarkerRef.current.setLatLng(latlng);
    }
  }, [observer]);

  const sunKey = Math.floor(nowMs / SUN_REFRESH_MS);
  useEffect(() => {
    earthLayerRef.current?.setTime(sunKey * SUN_REFRESH_MS);
  }, [sunKey]);

  const zoom = (delta: number) => mapRef.current?.setZoom(mapRef.current.getZoom() + delta);

  return (
    <div className={`map-shell${pickMode ? ' map-shell--picking' : ''}`}>
      <div
        ref={containerRef}
        className="map-viewport"
        role="application"
        aria-label="Live world map showing the ISS position and ground track. Drag to pan, scroll or pinch to zoom."
      />

      <div className="map-controls" role="group" aria-label="Map controls">
        <button
          type="button"
          className={`map-btn map-btn--follow${follow ? ' is-on' : ''}`}
          onClick={() => onFollowChange(!follow)}
          aria-pressed={follow}
        >
          {follow ? 'Following the station' : 'Follow the station'}
        </button>
        <div className="map-zoom">
          <button type="button" className="map-btn" onClick={() => zoom(1)} aria-label="Zoom in">
            +
          </button>
          <button type="button" className="map-btn" onClick={() => zoom(-1)} aria-label="Zoom out">
            −
          </button>
        </div>
      </div>

      {pickMode && (
        <div className="pick-hint" role="status">
          Click anywhere on the map to set your viewing spot
        </div>
      )}

      <ul className="map-legend" aria-label="Map legend">
        <li>
          <i className="lg-line lg-line--past" />
          Past track
        </li>
        <li>
          <i className="lg-line lg-line--future" />
          Next 3 hours
        </li>
        <li>
          <i className="lg-dot" />
          City lights, on the night side
        </li>
      </ul>
    </div>
  );
}
