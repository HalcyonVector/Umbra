import { useEffect, useRef, useState } from 'react';
import seed from '../data/seed.json';
import type { CrewMember } from '../types';
import { fetchCrew, parseCrew } from './feeds';

const POLL_MS = 5 * 60_000; // who's in space changes on the order of days, not seconds

// The list bundled at build time, shown until the live one answers. Dropped
// once it is old enough that a crew may have changed since.
const MAX_BUNDLED_AGE_MS = 7 * 24 * 60 * 60_000;
const bundled =
  seed.crew && Date.now() - Date.parse(seed.crew.fetchedAt) < MAX_BUNDLED_AGE_MS
    ? parseCrew(seed.crew)
    : null;

/**
 * Polls the crew census. Deliberately slow: the
 * roster only changes when a crew launches or lands.
 */
export function useCrewFeed(pollMs: number = POLL_MS) {
  const [count, setCount] = useState<number | null>(bundled?.count ?? null);
  const [people, setPeople] = useState<CrewMember[]>(bundled?.people ?? []);
  const [expedition, setExpedition] = useState<number | null>(bundled?.expedition ?? null);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;

    async function poll() {
      try {
        const data = await fetchCrew();
        if (cancelledRef.current) return;
        setCount(data.count);
        setPeople(data.people);
        setExpedition(data.expedition ?? null);
        setError(null);
      } catch (err) {
        if (!cancelledRef.current)
          setError(err instanceof Error ? err.message : 'astros feed fetch failed');
      }
    }

    poll();
    const id = setInterval(poll, pollMs);
    return () => {
      cancelledRef.current = true;
      clearInterval(id);
    };
  }, [pollMs]);

  return { count, people, expedition, error };
}
