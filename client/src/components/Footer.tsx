import type { ReactNode } from 'react';

const REPOSITORY = 'https://github.com/HalcyonVector/Umbra';

function Out({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <p>
        For skywatching, not navigation. Position from{' '}
        <Out to="https://wheretheiss.at/w/developer">wheretheiss.at</Out>, orbit from{' '}
        <Out to="https://celestrak.org/">CelesTrak</Out>, Earth from{' '}
        <Out to="https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api">
          NASA GIBS
        </Out>
        , places from <Out to="https://www.naturalearthdata.com/">Natural Earth</Out>, stars from{' '}
        <Out to="https://github.com/ofrohn/d3-celestial">d3-celestial</Out>.
      </p>
      <p>
        Built by <b>Sagnik</b> <Out to="https://github.com/HalcyonVector">@HalcyonVector</Out>{' '}
        <Out to={REPOSITORY}>Source code</Out>{' '}
        <Out to={`${REPOSITORY}/blob/main/LICENSE`}>MIT License</Out>
      </p>
    </footer>
  );
}
