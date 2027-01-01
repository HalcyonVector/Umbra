import { directionName } from '../lib/compass';
import {
  formatClockTime,
  formatDayLabel,
  formatDurationShort,
  formatMinutes,
} from '../lib/formatTime';
import { isNotablePass, type PassPrediction } from '../orbital/eventPrediction';

const DAY_MS = 24 * 60 * 60_000;
const LISTED_PASSES = 8;

export function passQuality(pass: PassPrediction): string {
  if (isNotablePass(pass)) return 'Great';
  return pass.peakElevationDeg >= 25 ? 'Good' : 'Low';
}

interface NextPassProps {
  pass: PassPrediction | null;
  hasObserver: boolean;
  /** False until there is an orbit to predict from. */
  ready: boolean;
  nowMs: number;
  onSetPlace: () => void;
}

/** The next time to go outside, in a sentence someone could follow in the dark. */
export function NextPass({ pass, hasObserver, ready, nowMs, onSetPlace }: NextPassProps) {
  if (!hasObserver) {
    return (
      <section className="next-pass">
        <h2>See it from where you are</h2>
        <p>
          Set your place and Umbra works out when the station is bright enough to see with your own
          eyes.
        </p>
        <button type="button" className="btn" onClick={onSetPlace}>
          Set my place
        </button>
      </section>
    );
  }
  if (!pass) {
    return (
      <section className="next-pass">
        <h2>Next visible pass</h2>
        <p>
          {ready
            ? 'Nothing bright enough in the next 10 days from here. Try a lower minimum height.'
            : 'Measuring the orbit from the live feed, about 10 seconds.'}
        </p>
      </section>
    );
  }

  const inProgress = pass.startMs <= nowMs;
  const rises = directionName(pass.startAzimuthDeg);
  const leaves = directionName(pass.endAzimuthDeg);
  return (
    <section className="next-pass">
      <h2>{inProgress ? 'Visible now, look up' : 'Next visible pass'}</h2>
      <p className="next-pass-time">
        {formatDayLabel(pass.startMs, nowMs)}, {formatClockTime(pass.startMs)}
      </p>
      <p>
        {inProgress
          ? `Gone in ${formatDurationShort(pass.endMs - nowMs)}. `
          : `In ${formatDurationShort(pass.startMs - nowMs)}. `}
        Look {rises}. It climbs to {Math.round(pass.peakElevationDeg)}° and is gone in{' '}
        {formatMinutes(pass.endMs - pass.startMs)}, towards the {leaves}.
      </p>
      {pass.startMs - nowMs > DAY_MS && (
        <p className="quiet">
          Nothing bright enough in the next 24 hours, so this is the next one.
        </p>
      )}
    </section>
  );
}

interface PassListProps {
  passes: PassPrediction[];
  nowMs: number;
  selectedMs: number | null;
  onSelect: (startMs: number) => void;
}

/** Upcoming passes. Choosing one draws its path on the sky chart. */
export function PassList({ passes, nowMs, selectedMs, onSelect }: PassListProps) {
  if (passes.length === 0) return null;
  return (
    <section className="pass-list">
      <h2>Coming up in the next 10 days</h2>
      <ol>
        {passes.slice(0, LISTED_PASSES).map((pass) => (
          <li key={pass.startMs}>
            <button
              type="button"
              aria-pressed={pass.startMs === selectedMs}
              onClick={() => onSelect(pass.startMs)}
            >
              <b>{formatDayLabel(pass.startMs, nowMs)}</b>
              <span>{formatClockTime(pass.startMs)}</span>
              <span>{formatMinutes(pass.endMs - pass.startMs)}</span>
              <span>{Math.round(pass.peakElevationDeg)}° high</span>
              <span className="quiet">{passQuality(pass)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
