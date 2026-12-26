import { useEffect, useRef, useState } from 'react';
import type { IssPosition } from '../types';
import { fetchIssPosition } from './feeds';

const POLL_MS = 5000;

/**
 * Polls the live ISS position on an interval, well inside the feed's limit of
 * 350 requests per 5 minutes for each visitor. The caller is responsible for noticing when
 * `position.timestampMs` actually changed (a new sample) vs. a repeat.
 */
export function useIssFeed(pollMs: number = POLL_MS) {
  const [position, setPosition] = useState<IssPosition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [consecutiveFailures, setConsecutiveFailures] = useState(0);
  const [lastFixMs, setLastFixMs] = useState<number | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;

    async function poll() {
      try {
        const next = await fetchIssPosition();
        if (cancelledRef.current) return;
        setPosition(next);
        setError(null);
        setConsecutiveFailures(0);
        setLastFixMs(Date.now());
      } catch (err) {
        if (!cancelledRef.current) {
          setError(err instanceof Error ? err.message : 'ISS feed fetch failed');
          setConsecutiveFailures((n) => n + 1);
        }
      } finally {
        if (!cancelledRef.current) setLoading(false);
      }
    }

    poll();
    const id = setInterval(poll, pollMs);
    return () => {
      cancelledRef.current = true;
      clearInterval(id);
    };
  }, [pollMs]);

  return { position, error, loading, consecutiveFailures, lastFixMs };
}
