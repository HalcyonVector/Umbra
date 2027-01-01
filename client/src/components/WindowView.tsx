import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { directionName } from '../lib/compass';
import type { StoredObserver } from '../lib/localSettings';
import { initialBearingDeg } from '../orbital/greatCircle';
import type { Locate } from '../orbital/publishedOrbit';
import { subsolarPoint } from '../orbital/solarTerminator';
import { clampPitch, REST_PITCH_DEG, travelHeadingDeg, type Look } from '../window/camera';
import { useEarthWindow } from '../window/useEarthWindow';

type Facing = 'ahead' | 'behind' | 'sun' | 'you';

const DRAG_DEG_PER_PX = 0.07;
const KEY_STEP_DEG = 5;
const KEY_TURNS: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP_DEG, 0],
  ArrowRight: [KEY_STEP_DEG, 0],
  ArrowUp: [0, -KEY_STEP_DEG],
  ArrowDown: [0, KEY_STEP_DEG],
};

interface WindowViewProps {
  locate: Locate | null;
  observer: StoredObserver | null;
  nowMs: number;
  /** What the station is over, for example "Pakistan" or "the Arabian Sea". */
  place: string;
  children: ReactNode;
}

/** The view out of the station: Earth as it is lit right now, drawn from where the station is. */
export function WindowView({ locate, observer, nowMs, place, children }: WindowViewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const earthRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [facing, setFacing] = useState<Facing>('ahead');
  const turnRef = useRef({ yaw: 0, pitch: REST_PITCH_DEG });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const getLook = (atMs: number): Look => {
    const { yaw, pitch } = turnRef.current;
    const station = locate?.(atMs);
    const soon = locate?.(atMs + 10_000);
    if (!station || !soon) return { headingDeg: yaw, pitchDeg: pitch };
    const towards = (to: { lat: number; lon: number }) =>
      initialBearingDeg(station.lat, station.lon, to.lat, to.lon);
    let base = travelHeadingDeg(station, soon);
    if (facing === 'behind') base += 180;
    if (facing === 'sun') base = towards(subsolarPoint(new Date(atMs)));
    if (facing === 'you' && observer) base = towards(observer);
    return { headingDeg: base + yaw, pitchDeg: pitch };
  };

  const { supported, ready, redraw } = useEarthWindow(frameRef, earthRef, overlayRef, {
    locate,
    observer,
    getLook,
  });

  const turn = (yaw: number, pitch: number) => {
    turnRef.current = {
      yaw: turnRef.current.yaw + yaw,
      pitch: clampPitch(turnRef.current.pitch + pitch),
    };
    redraw();
  };
  const face = (next: Facing) => {
    turnRef.current = { yaw: 0, pitch: REST_PITCH_DEG };
    setFacing(next);
    redraw();
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = dragRef.current;
    if (!from) return;
    const across = event.clientX - from.x;
    const down = event.clientY - from.y;
    turn(-across * DRAG_DEG_PER_PX, -down * DRAG_DEG_PER_PX);
    dragRef.current = { x: event.clientX, y: event.clientY };
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = KEY_TURNS[event.key];
    if (!step) return;
    event.preventDefault();
    turn(...step);
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  const direction = directionName(getLook(nowMs).headingDeg);
  const choices: [Facing, string][] = [
    ['ahead', 'Ahead'],
    ['behind', 'Behind'],
    ['sun', 'Towards the sun'],
  ];
  if (observer) choices.push(['you', 'Towards you']);

  return (
    <section className="window" aria-labelledby="window-title">
      <div
        ref={frameRef}
        className={`window-frame${ready ? ' is-ready' : ''}`}
        tabIndex={0}
        role="application"
        aria-label={`View from the station over ${place}, looking ${direction}. Drag or use the arrow keys to look around.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <canvas ref={earthRef} className="window-earth" />
        <canvas ref={overlayRef} className="window-overlay" />
        {!supported && (
          <p className="window-missing">
            This browser cannot draw the window view. The Map shows the same position.
          </p>
        )}
      </div>

      <div className="window-caption">
        <div>
          <p>Out of the station window, looking {direction}</p>
          <h1 id="window-title">Over {place}</h1>
        </div>
        <div className="window-facing" role="group" aria-label="Which way to look">
          {choices.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="text-btn"
              aria-pressed={facing === id}
              onClick={() => face(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="window-band">{children}</div>
      <p className="window-note">
        Drawn from NASA pictures of Earth by day and by night, lit by where the sun is now. Clouds
        and weather are not shown.
      </p>
    </section>
  );
}
