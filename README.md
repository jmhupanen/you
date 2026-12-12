# You

Discover what your browser reveals about you.

This dashboard uses Preact, TypeScript and Vite. It runs in the browser without an application backend or API keys. Several features contact third parties automatically.

## What loads when

The dashboard immediately shows local details such as screen resolution, CPU count, browser language and time zone. Battery and orientation readings depend on browser support and permissions. Device details remain visible if network requests fail.

The app checks for ad blocking and looks up your approximate location by IP in parallel. Once location resolves, the dashboard looks up greetings and common names locally while weather and radio requests run independently. If location fails, the greeting stays at “Hello” and the location-dependent features show fallbacks.

Weather loads immediately once coordinates are available. It refreshes 30 seconds after each quarter hour (for example, 10:00:30 and 10:15:30). You can also refresh manually. Failed requests keep the last successful reading and retry after 30 seconds.

Radio Browser supplies popular stations in your country. The app sorts them by distance locally, puts stations with unknown distances last and selects the first station. Press Play to listen.

## External requests and privacy

Each host you contact can see your public IP address and browser request headers. Depending on browser settings, these may include a referrer or cookies. The app does not upload the collected device profile as a report.

| Service | When contacted | What the browser requests or sends |
| --- | --- | --- |
| Google Fonts | When the page styles load | Styles for Inter and JetBrains Mono from `fonts.googleapis.com` and font files from `fonts.gstatic.com` as needed. |
| GeoJS | On startup | An IP lookup at `get.geojs.io`. GeoJS estimates location from the request IP. |
| REST Countries | Only if GeoJS returns a country code but no valid coordinates | The country code to look up the capital’s coordinates or, failing that, the country center. |
| AppNexus, Amazon Ads, Carbon Ads, Google DoubleClick and Google AdSense | During the startup ad blocker check if the browser reports it is online | Requests to fixed ad URLs. The check also loads Google’s `adsbygoogle.js`, which can run in the page and make further requests. |
| GeoJS and Open-Meteo | If an ad request appears blocked and the browser reports it is online | Connectivity checks using the IP lookup and a forecast for fixed coordinates (0, 0). |
| Open-Meteo | On initial weather load, automatic and manual refreshes, and retries | Approximate latitude and longitude for current conditions. |
| [Radio Browser](https://www.radio-browser.info) | Once a country code is available from the location lookup | Country code and station search options. The search omits listener coordinates. |
| Station and media hosts | On station selection, playback or link clicks | The selected station’s icon may load immediately. The audio element requests no preload. Playback requests the stream, and clicking the station link opens its homepage. |

## Bundled data

[Localization](src/localization.ts) keeps the first greeting per country from [novellac’s greetings](https://github.com/novellac/multilanguage-hello-json) (MIT) and the first rank-one romanized name per gender and country code from [sigpwned’s common forenames](https://github.com/sigpwned/popular-names-by-country-dataset) (CC0 1.0). Vite copies the [data notices](public/data-notices.txt) into the published site. No runtime GitHub requests are needed.

## Development

Use Node.js 26 and npm. Run these commands from the project root.

```bash
npm ci                       # Install locked dependencies
npm run dev                  # Start the HTTPS development server
node --test tests/*.test.mjs # Run offline radio and weather tests
npm run build                # Type-check and build into dist/
npm run preview              # Serve the production build locally
```

Deploy the contents of `dist/` to a static host such as GitHub Pages. Vite uses `base: './'` for relative asset URLs.
