import { EARTH_RADIUS_KM } from '../orbital/greatCircle';
import type { SessionTotals } from '../state/useSession';
import type { CrewMember } from '../types';

const EARTH_CIRCUMFERENCE_KM = 2 * Math.PI * EARTH_RADIUS_KM;
const COUNTRIES_IN_BRIEF = 8;

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

interface SessionProps {
  totals: SessionTotals;
  /** The country under the station, if any. */
  country: string | null;
  /** Shortens a long list of countries. */
  brief?: boolean;
}

/** What the station has done since this tab was opened. */
export function Session({ totals, country, brief = false }: SessionProps) {
  const { distanceKm, laps, sunrises, sunsets, countries } = totals;
  const round = distanceKm / EARTH_CIRCUMFERENCE_KM;
  const share =
    round < 1
      ? `${Math.round(round * 100)}% of the way round Earth`
      : `${round.toFixed(2)} times round Earth`;
  const newestFirst = [...countries].reverse();
  const listed = brief ? newestFirst.slice(0, COUNTRIES_IN_BRIEF) : newestFirst;
  const hidden = countries.length - listed.length;

  return (
    <section className="session">
      <h2>Since you opened this tab</h2>
      <p>
        <b>{Math.round(distanceKm).toLocaleString()} km</b> flown, {share}. {plural(laps, 'orbit')}{' '}
        finished, {plural(sunrises, 'sunrise')} and {plural(sunsets, 'sunset')}.
      </p>
      <p>
        {countries.length === 0 ? (
          'No countries yet. Most of each orbit is over water, so give it a few minutes.'
        ) : (
          <>
            {countries.length} {countries.length === 1 ? 'country' : 'countries'}:{' '}
            {listed.map((name, index) => (
              <span key={name} className={name === country ? 'is-now' : undefined}>
                {index > 0 && ', '}
                {name}
                {name === country && ' (now)'}
              </span>
            ))}
            {hidden > 0 && ` and ${hidden} more`}
          </>
        )}
      </p>
    </section>
  );
}

interface CrewProps {
  crew: CrewMember[];
  count: number | null;
  expedition: number | null;
  /** Names only, for the band under the window. */
  brief?: boolean;
}

const isIssCraft = (craft: string) => /iss|international|dragon|soyuz|starliner/i.test(craft);

/** Everyone in space right now, grouped by craft. */
export function Crew({ crew, count, expedition, brief = false }: CrewProps) {
  const stationName = `International Space Station${expedition ? `, Expedition ${expedition}` : ''}`;
  const groups = new Map<string, CrewMember[]>();
  const stationFirst = [...crew].sort(
    (a, b) => Number(isIssCraft(b.craft)) - Number(isIssCraft(a.craft)),
  );
  for (const member of stationFirst) {
    const craft = isIssCraft(member.craft) ? stationName : member.craft;
    groups.set(craft, [...(groups.get(craft) ?? []), member]);
  }

  return (
    <section className="crew">
      <h2>{count === null ? 'People in space' : `${count} people in space`}</h2>
      {crew.length === 0 && (
        <p>
          {count === null ? 'Loading the crew list.' : 'The crew list is unavailable right now.'}
        </p>
      )}
      {[...groups].map(([craft, members]) =>
        brief ? (
          <p key={craft}>
            <span className="quiet">{craft}:</span> {members.map((m) => m.name).join(', ')}
          </p>
        ) : (
          <div key={craft}>
            <h3>{craft}</h3>
            <ul>
              {members.map((member) => (
                <li key={member.name}>
                  <span>{member.name}</span>
                  <span className="quiet">
                    {[member.role, member.agency].filter(Boolean).join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ),
      )}
    </section>
  );
}
