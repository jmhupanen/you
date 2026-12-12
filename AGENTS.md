# CLAUDE.md

## Commands

Use Node.js 26 from the repository root. The offline tests use Node’s built-in test runner and import TypeScript directly.

```bash
npm ci
npm run dev
node --test tests/*.test.mjs
npm run build
npm run preview
```

The build runs TypeScript checks before Vite writes `dist/`. The Vite configuration uses the Preact preset, basic SSL for local development and relative asset paths for static hosting.

## Dashboard lifecycle

- [main.tsx](src/main.tsx) renders the Preact dashboard. [App.tsx](src/App.tsx) owns shared dashboard state via `preact/hooks`. The lazy `useState(getFingerprint)` initializer reads browser APIs synchronously so local cards can render offline.
- On mount, `checkAdBlocker()` and `getLocation()` start independently. GeoJS uses the request IP. Only a response with a country code and invalid or missing coordinates triggers a REST Countries lookup by code. Prefer the capital, then the country center.
- Once location settles, independent effects start eligible requests concurrently. A country name enables greetings, a country code enables names and Radio Browser, and coordinates enable weather. Keep pending (`undefined`) distinct from unavailable (`null`, an empty station list or the default greeting).
- [utils.ts](src/utils.ts) wraps data requests in `request()`, which rejects non-success HTTP responses and applies an eight-second timeout through body consumption. Ad blocker probes use separate timers.

## Weather and radio

[weatherRefresh.ts](src/weatherRefresh.ts) schedules Open-Meteo requests using the resolved latitude and longitude. The location effect in [WeatherCard](src/WeatherCard.tsx) starts an immediate refresh and stops the scheduler on cleanup. Manual and automatic refreshes share an in-flight guard. Success schedules the next quarter hour plus 30 seconds based on the request start time. Failure preserves any previous reading and schedules a retry in 30 seconds.

`getLocalStations()` queries Radio Browser by country code for up to 40 popular stations. It filters streams, sorts by distance locally, deduplicates normalized station names and returns up to 20 results. Selection can fetch the station icon. Audio uses `preload="none"` and switching stations during playback starts the new stream. The homepage opens on click.

## External requests

Keep the [service and data inventory](README.md#external-requests-and-privacy) current when changing network behavior. All contacted hosts can see the request IP and headers. Check these less obvious requests alongside weather, location and radio.

- [index.css](src/index.css) requests Google Fonts styles and font files on page load. It also defines the dashboard grid and card animations.
- The online startup check probes AppNexus, Amazon Ads, Carbon Ads and Google ad endpoints and inserts the Google AdSense script. Suspected blocking can trigger connectivity checks against GeoJS and Open-Meteo at (0, 0).
- Greeting and name lookups use [bundled tables](src/localization.ts) after location resolves. Keep [data notices](public/data-notices.txt) with the build.
