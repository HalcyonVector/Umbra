import { formatRelativeTime } from '../lib/formatTime';

export type View = 'window' | 'map' | 'sky';

const VIEWS: [View, string][] = [
  ['window', 'Window'],
  ['map', 'Map'],
  ['sky', 'Sky tonight'],
];

export interface FeedState {
  consecutiveFailures: number;
  lastFixMs: number | null;
  source: string | null;
  /** True when a position calculated from the published orbit can stand in for the live feed. */
  calculated: boolean;
}

interface TopBarProps {
  view: View;
  nowMs: number;
  feed: FeedState;
  onShowHelp: () => void;
}

function feedMessage(feed: FeedState, nowMs: number): string {
  const { consecutiveFailures, lastFixMs, source, calculated } = feed;
  if (consecutiveFailures > 1) {
    if (calculated) return 'Live feed down, position calculated';
    if (lastFixMs === null) return 'Live feed unreachable, trying again';
    return `Signal lost, last position ${formatRelativeTime(lastFixMs, nowMs)}`;
  }
  if (lastFixMs === null) return calculated ? 'Calculated, live feed connecting' : 'Connecting';
  return source ? `Live from ${source}` : 'Live';
}

const clock = (nowMs: number, timeZone?: string) =>
  new Date(nowMs).toLocaleTimeString('en-GB', { timeZone });

/** Name, the three views, where the position comes from and the time here and in UTC. */
export function TopBar({ view, nowMs, feed, onShowHelp }: TopBarProps) {
  return (
    <header className="topbar">
      <a className="brand" href="#window">
        Umbra
      </a>
      <p className="feed" role="status">
        {feedMessage(feed, nowMs)}
      </p>
      <nav aria-label="Views">
        {VIEWS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <p className="clocks">
        <span>
          Local <b>{clock(nowMs)}</b>
        </span>
        <span>
          UTC <b>{clock(nowMs, 'UTC')}</b>
        </span>
      </p>
      <button type="button" className="text-btn" onClick={onShowHelp}>
        How it works
      </button>
    </header>
  );
}
