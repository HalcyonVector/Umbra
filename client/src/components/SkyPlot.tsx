import { useMemo } from 'react';
import { directionName } from '../lib/compass';
import type { StoredObserver } from '../lib/localSettings';
import { skyAbove, type SkyPoint } from '../lib/sky';
import { projectSkyPlot } from '../map/projection';
import type { PassPrediction } from '../orbital/eventPrediction';

const CENTER = 110;
const RADIUS = 94;
const NAMED_STAR_MAGNITUDE = 1.3;
const FAINT_STAR_LIMIT = { large: 4.2, small: 2.6 };

interface SkyPlotProps {
  pass: PassPrediction | null;
  observer: StoredObserver | null;
  nowMs: number;
  /** The large chart adds constellations, star names and the rise, peak and set labels. */
  large?: boolean;
}

/** The brightest named stars, leaving out any whose name would run into another or off the chart. */
function namedStars(stars: { name: string; magnitude: number; x: number; y: number }[]) {
  const kept: typeof stars = [];
  for (const star of [...stars].sort((a, b) => a.magnitude - b.magnitude)) {
    if (!star.name || star.magnitude > NAMED_STAR_MAGNITUDE) continue;
    if (star.x > CENTER + RADIUS * 0.8 || Math.hypot(star.x - CENTER, star.y - CENTER) > 86)
      continue;
    if (kept.some((other) => Math.abs(other.x - star.x) < 26 && Math.abs(other.y - star.y) < 6))
      continue;
    kept.push(star);
  }
  return kept;
}

/**
 * The whole sky as a circle: straight up in the middle, the horizon round the
 * edge. East is on the left, as it is when the chart is held overhead.
 */
function place({ azimuthDeg, elevationDeg }: SkyPoint) {
  const { x, y } = projectSkyPlot(azimuthDeg, elevationDeg, RADIUS, 0, CENTER);
  return { x: CENTER - x, y };
}

const toPath = (points: SkyPoint[]) =>
  points
    .map((point, index) => {
      const { x, y } = place(point);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('');

export function SkyPlot({ pass, observer, nowMs, large = false }: SkyPlotProps) {
  // The stars turn a quarter of a degree a minute, so a ten-minute step is plenty.
  const atMs = pass?.peakMs ?? Math.floor(nowMs / 600_000) * 600_000;
  const sky = useMemo(
    () => (observer ? skyAbove(observer.lat, observer.lon, atMs) : null),
    [observer, atMs],
  );
  const limit = large ? FAINT_STAR_LIMIT.large : FAINT_STAR_LIMIT.small;
  const track = pass?.track ?? [];
  const first = track[0];
  const last = track[track.length - 1];
  const peak = track.find((point) => point.atMs === pass?.peakMs);
  const label =
    first && last && pass
      ? `Sky chart: the station appears in the ${directionName(first.azimuthDeg)}, climbs to ${Math.round(pass.peakElevationDeg)} degrees and leaves in the ${directionName(last.azimuthDeg)}`
      : 'Sky chart with no pass to show yet';

  const marks: [SkyPoint | undefined, string][] = [
    [first, 'Appears'],
    [peak, pass ? `${Math.round(pass.peakElevationDeg)}° high` : ''],
    [last, 'Gone'],
  ];

  return (
    <svg
      className={large ? 'sky-plot sky-plot--large' : 'sky-plot'}
      viewBox="0 0 220 220"
      role="img"
      aria-label={label}
    >
      <circle className="sky-plot-sky" cx={CENTER} cy={CENTER} r={RADIUS} />
      {[30, 60].map((elevation) => (
        <circle
          key={elevation}
          className="sky-plot-ring"
          cx={CENTER}
          cy={CENTER}
          r={RADIUS * (1 - elevation / 90)}
        />
      ))}
      {large &&
        sky?.constellations.map((line) => (
          <path key={toPath(line)} className="sky-plot-constellation" d={toPath(line)} />
        ))}
      {sky?.stars
        .filter((star) => star.magnitude < limit)
        .map((star) => {
          const { x, y } = place(star);
          return (
            <circle
              key={`${star.azimuthDeg}-${star.elevationDeg}`}
              className="sky-plot-star"
              cx={x}
              cy={y}
              r={Math.max(0.3, (large ? 1.3 : 1.7) - star.magnitude * 0.25)}
            />
          );
        })}
      {large &&
        sky &&
        namedStars(sky.stars.map((star) => ({ ...star, ...place(star) }))).map((star) => (
          <text key={star.name} className="sky-plot-name" x={star.x + 2.5} y={star.y + 1.5}>
            {star.name}
          </text>
        ))}
      {[
        ['N', CENTER, 11],
        ['S', CENTER, 217],
        ['E', 8, CENTER + 4],
        ['W', 212, CENTER + 4],
      ].map(([name, x, y]) => (
        <text key={name} className="sky-plot-compass" x={x} y={y}>
          {name}
        </text>
      ))}
      <path className="sky-plot-track" d={toPath(track)} />
      {last && <circle className="sky-plot-end" cx={place(last).x} cy={place(last).y} r={2.6} />}
      {large &&
        marks.map(([point, text]) => {
          if (!point) return null;
          const { x, y } = place(point);
          return (
            <text
              key={text}
              className="sky-plot-mark"
              x={x + (x > 150 ? -6 : 6)}
              y={point === peak ? y + 7 : y - 4}
              textAnchor={x > 150 ? 'end' : 'start'}
            >
              {text}
            </text>
          );
        })}
    </svg>
  );
}
