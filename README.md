# Umbra: The Space Station, Right Now, From Its Own Window

Where is the International Space Station at this moment, what is beneath it, and when will it next be bright enough to see from where you stand? Umbra answers from the station's published orbit and a live position feed: it draws Earth as it is lit right now from the station's own height and place, puts the same moment on a map, and searches ten days ahead for passes that happen while the station is in sunlight and your sky is dark.

Built with React, TypeScript, WebGL 2 and Leaflet on public data from wheretheiss.at, CelesTrak, NASA GIBS and Natural Earth.

> **What it's for:** leave it open to watch cities and coastlines go by, then set your place and find out when to step outside and look up.

**Live demo:** [halcyonvector.github.io/Umbra](https://halcyonvector.github.io/Umbra/)

![The window view over India before dawn, with city lights, the next pass and the crew](docs/screenshots/window.jpg)

![The map view at the same moment: day and night sides of Earth, the path ahead, and ten days of passes](docs/screenshots/map.jpg)

---

## Disclaimer

This project is for personal and educational use. It is **not a spaceflight-tracking tool, a scientific instrument, or a safety-critical application of any kind**, and makes no claims to that effect. Position, altitude and speed come from free hobby APIs with no uptime guarantee. Pass times come from the published orbit, which changes whenever the station adjusts its height.

---

## Findings

Real problems found while building and running this, and what changed:

- **The old pass times went stale within hours.** Passes used to come from a simplified circular orbit worked out from two live positions. Measured against the published orbit run through SGP4, that model is 32 km out after half an hour, 266 km after 6 hours, 1,021 km after a day and 3,085 km after three days. Passes now come from the published orbit, and the simple model is only a stand-in when that is missing. `orbital/passesFromTle.test.ts` holds these figures for one fixed orbit.
- **The predictor was missing most real passes.** The visibility check treated the ISS as sunlit only when the ground directly beneath it was in daylight. From about 420 km up, the station keeps seeing the sun until the sun is roughly 20 degrees below the horizon under it, which is exactly why passes happen after dusk and before dawn. With the altitude-aware check (`isSatelliteSunlit`), locations that showed "no passes in 10 days" in testing now get several.
- **A fixed orbit plane made some cities look permanently unlucky.** Without J2 nodal precession (Earth's equatorial bulge swinging the orbit plane about 5 degrees per day), the ground track met an observer's dusk or dawn at almost the same times every day, so Bangalore showed no passes for the whole 10-day search. With precession modelled, visible-pass windows come and go the way they really do.
- **The map broke silently in production.** CARTO's free dark tiles started requiring an API key, so the deployed map was covered in "API KEY REQUIRED" watermarks. The map now uses NASA's pictures of Earth, which need no key, with place names from Esri.
- **The night shading had a hard edge at the date line.** The overlay covered only one copy of the world, so a view centred near 180 degrees left the far side unshaded. Night is now worked out inside each map tile, so there is no overlay to run out.
- **Altitude and speed were estimates.** Open Notify reports only latitude and longitude. Switching to wheretheiss.at gives measured altitude and velocity.
- **The first position took seconds, or half a minute on a cold start.** The page waited for a sleeping server and then for two live fixes. It now reads the feeds itself and calculates a first position from the published orbit. That calculation landed within 25 km of a live reading taken 17 hours after the orbit was measured.
- **A sunset was counted on every page load.** The sunlight state started as a placeholder "day", so the first real reading in Earth's shadow counted as a sunset. Counting now starts at the first real fix.
- **Countries near the antimeridian matched wrongly.** Fiji's bounding box wraps the 180 degree line, and a naive box test reported the station over Fiji while it was over Peru. Fixed in the country lookup.

---

## Features

### Window

- **Earth from the station,** drawn in WebGL from its real position and height, lit by where the sun is. City lights show on the night side, the blue edge of the air at dawn and dusk, and the faint green airglow in the dark.
- **Look around** by dragging or with the arrow keys, or face ahead, behind, towards the sun or towards your own place.
- **Sharper pictures on the way:** the page ships with two pictures of the whole Earth and fetches a closer one of the area ahead every few minutes. It fetches only the day or night picture it needs, and none when the browser asks to save data.
- **Names of the largest cities in view,** and 1,018 real stars above the horizon.

### Map

- **Day and night pictures joined along the real edge of night,** blended inside each tile, with the path already flown and the next 3 hours.
- **Follow mode** keeps the station centred. Drag the map and it lets go; one click brings it back.
- **Click the map to set your viewing spot.**
- The path you have seen **is kept between visits** (24 hours, capped at 4,000 points).

### Live Telemetry

- **Currently over:** the country or sea below the station, looked up offline in bundled outlines of countries and 29 seas.
- **Measured altitude and speed** from the live feed, with derived fallbacks when only position is available.
- **Sunlight:** whether the station itself is in sunlight or Earth's shadow, using the altitude-aware shadow test.
- **Orbit progress** through the current ~93 minute orbit.
- **Feed status** in the header: live, or a position calculated from the published orbit while the feed connects or is down.

### Sky Tonight

- **Ten days of passes** from the published orbit, each with day, time, length, height and a Great, Good or Low rating.
- **The next pass in one sentence:** where to look, how high it climbs, how long it lasts and where it goes.
- **A chart of your own sky at that minute,** with real stars and constellations and the station's path through them. Choosing another pass redraws it. East is on the left, as it is when the chart is held overhead.
- **Best view on Earth right now:** scans a ring around the station for the darkest place that can see it lit.
- **Minimum height slider** for horizons blocked by trees or buildings.

### Crew and Session

- **People in space:** the current crew with role and agency, grouped by station, plus the ISS expedition number.
- **This session:** distance flown, orbits completed, sunrises and sunsets the crew has seen, and every country overflown since the tab opened.
- **Short notices** for distance, countries and orbits.

### PWA

- Installable app shell (`manifest.webmanifest` and a small service worker that never caches the live feeds), network-first for the HTML so a new deploy is never stuck behind a stale cache.
- **Screen Wake Lock**, since leaving it open is the point.

### Resilience & Accessibility

- Malformed or non-finite coordinates are rejected rather than drawn.
- When the live feed is down the header says so, and the position is calculated from the published orbit with SGP4 instead. Orbits older than 14 days are not used.
- Top-level `ErrorBoundary` with a plain-language fallback and Refresh button; raw diagnostics only in dev builds.
- Labelled controls, `aria-live` status and toasts, visible focus rings, and `prefers-reduced-motion` respected for every animation.

---

## Data Source

| Source | Type | API Key? | What It Provides |
|--------|------|----------|-------------------|
| [wheretheiss.at](https://wheretheiss.at/w/developer) | REST | No | Live ISS position, altitude and velocity, and the published orbit (TLE) |
| [CelesTrak](https://celestrak.org/) | Text | No | Backup source for the published orbit at build time |
| [people-in-space](https://github.com/corquaid/international-space-station-APIs) | Static JSON | No | Crew roster with role, agency and ISS expedition |
| [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) | Map tiles and WMS | No | Blue Marble (day) and Black Marble 2016 (night) pictures of Earth |
| [Natural Earth](https://www.naturalearthdata.com/) | Bundled JSON | No | 3,116 cities and the outlines of 29 seas |
| [d3-celestial](https://github.com/ofrohn/d3-celestial) | Bundled JSON | No | 1,018 stars and the constellation lines |
| [Esri](https://www.esri.com) | Map tiles | No | Place names on the map |
| [world-atlas](https://github.com/topojson/world-atlas) | Bundled TopoJSON | No | 110m country borders for the offline "currently over" lookup |

---

## Tech Stack

| Layer | Technology | Details |
|-------|-----------|---------|
| **Frontend Framework** | React 18 + TypeScript | Vite dev server and build, strict TS config |
| **Window** | WebGL 2 | One fragment shader that follows each line of sight to the ground or past the horizon |
| **Map** | Leaflet | A tile layer that blends NASA's day and night pictures by the sun's height |
| **Orbital Math** | satellite.js + hand-written TypeScript | SGP4 for passes and the window; solar geometry, look angles, star positions and the stand-in orbit by hand |
| **PWA** | Web App Manifest + Service Worker + Wake Lock API | Installable shell, screen-sleep prevention |
| **Testing** | Vitest + Supertest | Unit tests for the client, HTTP route tests for the earlier server |
| **CI** | GitHub Actions | Server and client tests plus a client build on every push and PR |
| **Hosting** | GitHub Pages | Built and deployed by GitHub Actions on every push and once a day |

---

## Prerequisites

- **Node.js 18+**: [Download here](https://nodejs.org/)

No API keys, no database, no Docker required.

---

## Quick Start

```bash
npm install --prefix client
npm run dev --prefix client    # http://localhost:5275
```

Open `http://localhost:5275`, then open **Sky tonight** and choose **Use my location** or **Pick on map**.

### Production

```bash
node client/scripts/build-data.mjs    # only if cities, seas, stars or the base pictures should change
node client/scripts/update-seed.mjs   # refresh the bundled orbit and crew list
npm run build --prefix client         # static site in client/dist
```

`.github/workflows/pages.yml` runs both and deploys to GitHub Pages on every push to `main` and once a day.

### Tests

```bash
npm test --prefix client
```

---

## Project Structure

```
Umbra/
├── README.md
├── LICENSE
├── package.json, render.yaml            # Used only by the earlier Render deployment
├── .github/workflows/
│   ├── ci.yml                           # Tests and build on every push and PR
│   └── pages.yml                        # Daily and on-push deploy to GitHub Pages
├── docs/screenshots/                    # README images
│
├── server/                              # Earlier Express feed proxy, no longer used by the page
│
└── client/
    ├── index.html
    ├── public/                          # Manifest, service worker, icons
    ├── scripts/update-seed.mjs          # Fetches the orbit and crew list bundled with each build
    ├── scripts/build-data.mjs           # Builds cities, seas, stars and the base pictures, by hand
    └── src/
        ├── App.tsx                      # The three views and how they share the data
        ├── styles/                      # One stylesheet per section
        ├── state/                       # Station, passes, session, place and open view
        ├── window/                      # Camera, Earth shader, sharper pictures, labels
        ├── map/                         # Day and night tiles, sky chart projection
        ├── earth/placeNames.ts          # Country, sea and city names
        ├── components/                  # Window, map, sky chart, passes, crew, header, footer
        ├── orbital/
        │   ├── groundTrackPropagator.ts # Orbit determination and J2 propagation
        │   ├── publishedOrbit.ts        # The published orbit through SGP4
        │   ├── visibility.ts            # Look angles, station sunlight, visibility test
        │   ├── eventPrediction.ts       # Pass search, twilight timing, best view now
        │   ├── solarTerminator.ts       # Solar position and the day/night line
        │   ├── countryLookup.ts         # Offline point-in-polygon country lookup
        │   └── orbitalMechanics.ts, groundTrack.ts, greatCircle.ts
        ├── data/                        # Bundled orbit and crew, cities, seas, stars
        ├── inputs/                      # feeds.ts, useIssFeed, useCrewFeed, useWakeLock
        └── lib/                         # Formatting, compass, star positions, persistence, milestones
```

---

## Architecture

```
  Daily build                     In the browser
  update-seed.mjs                 wheretheiss.at            NASA GIBS
  published orbit, crew           position every 5 s        pictures of Earth
        |                               |                        |
  publishedOrbit.ts (SGP4)        useStation.ts             window/, map/earthTiles.ts
        |                         live numbers, map marker       |
        +-- usePasses.ts ---------------+------------------------+
        |   ten-day pass search         |
        +-- window camera               |
                                        v
                         Window  |  Map  |  Sky tonight
```

There is no server: every source answers requests from the page directly, and each visitor's polling stays well inside the position feed's limit of 350 requests per 5 minutes.

How a pass prediction is made:

1. **Orbit:** each daily build bundles the newest published orbit. If it is more than 3 days old, the page asks for a newer one.
2. **Propagate:** SGP4 steps it forward ten days, one position every 15 seconds.
3. **Stand-in:** without a usable published orbit, two live positions, the known inclination and the period give a simple one, and the page says so.
4. **Test:** at every step, the station must be above your minimum height, in sunlight, and your sky past civil twilight.
5. **Group:** consecutive visible steps become a pass with a rise-to-set azimuth/elevation track for the sky chart.

---

## Testing

```bash
npm test --prefix client
```

**Client (180 tests, Vitest):** every pure module in `orbital/`, `map/` and `lib/` has a suite with physical-sanity checks. The vis-viva speed reproduces the ISS's real ~7.66 km/s, the period-to-altitude round trip matches its ~92.7 minutes, J2 precession reproduces its real ~-5 degrees per day, the propagated track never exceeds the inclination, orbit determination recovers a known ground truth, and the visibility tests use geometrically engineered cases (a station just past the ground terminator but still sunlit, one deep in Earth's shadow, an observer just past civil twilight) rather than hoping a real pass exists on a given date. The calculated position is checked against a recorded live reading.

**Earlier server (11 tests, Supertest):** normalisation of both feeds, fallback switching when the primary fails, caching, and 502s (not crashes) on malformed coordinates or when every upstream is down, all against a mocked `fetch`.

The window and the map are checked in a real browser instead of unit tests; the camera, labels' geometry, picture area and star positions behind them are tested. Both suites run in CI on every push.

---

## Honest Limitations

- **The station changes its orbit.** Boosts and drag mean a pass several days away can shift, so check again on the day.
- **The window is a drawing, not a camera.** It uses NASA composites, so it has no clouds or weather, and the city lights are from 2016.
- **No atmospheric refraction** in the sunlight and twilight tests, so times right at the edges can be off by a little.
- **Coarse borders.** "Currently over" uses 110m-resolution outlines, so it can be wrong near coastlines and small islands.
- **Free upstream services.** None of the feeds has an uptime guarantee. When the position feed is down, the app calculates the position from the published orbit and says so in the header.
- **"People in space" isn't ISS-only.** The roster includes other crewed stations, such as Tiangong, grouped separately.
- **The map needs a connection.** The window has built-in pictures, but the sharper ones also come from NASA.
- **The calculated position is less exact than the live one,** by up to a few tens of kilometres, and gets worse as the published orbit ages.
- **Session stats reset on reload** by design; only the ground track persists.

---

## Suggested Future Features

- **Pass reminders** via browser notifications a few minutes before a visible pass.
- **City search** for setting the viewing location.
- **Brightness (magnitude) estimates** for each pass.
- **A log of observed passes** you confirm you actually saw.

---

## Author

**Sagnik**

GitHub: [@HalcyonVector](https://github.com/HalcyonVector)

---

## License

MIT License. See [LICENSE](./LICENSE). Free to use, modify, and distribute, with no warranty.
