// src/utils.ts

export function parseBrowser(ua: string): string {
  if (/Edg\/[\d.]+/.test(ua)) return `Edge ${ua.match(/Edg\/([\d]+)/)?.[1]}`;
  if (/OPR\/[\d.]+/.test(ua)) return `Opera ${ua.match(/OPR\/([\d]+)/)?.[1]}`;
  if (/SamsungBrowser\/[\d.]+/.test(ua)) return `Samsung Internet ${ua.match(/SamsungBrowser\/([\d]+)/)?.[1]}`;
  if (/Chrome\/[\d.]+/.test(ua)) return `Chrome ${ua.match(/Chrome\/([\d]+)/)?.[1]}`;
  if (/Firefox\/[\d.]+/.test(ua)) return `Firefox ${ua.match(/Firefox\/([\d]+)/)?.[1]}`;
  if (/Version\/[\d.]+/.test(ua) && /Safari/.test(ua)) return `Safari ${ua.match(/Version\/([\d]+)/)?.[1]}`;
  return 'Unknown';
}

function getGPUInfo(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || null;
    return gl.getParameter(gl.RENDERER) || null;
  } catch {
    return null;
  }
}

const AD_BAIT_URLS = [
  'https://ib.adnxs.com/ut/v3/prebid',
  'https://aax.amazon-adsystem.com/e/dtb/bid',
  'https://cdn.carbonads.com/carbon.js',
  'https://googleads.g.doubleclick.net/pagead/id',
  'https://pagead2.googlesyndication.com/pagead/gen_204',
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
];

const CONNECTIVITY_CHECK_URLS = [
  'https://get.geojs.io/v1/ip/geo.json',
  'https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0',
];

function raceTrue(checks: Promise<boolean>[]): Promise<boolean> {
  if (checks.length === 0) return Promise.resolve(false);
  return new Promise<boolean>(resolve => {
    let remaining = checks.length;
    let settled = false;

    for (const check of checks) {
      check
        .then(result => {
          if (settled) return;
          if (result) {
            settled = true;
            resolve(true);
            return;
          }
          remaining -= 1;
          if (remaining === 0) {
            settled = true;
            resolve(false);
          }
        })
        .catch(() => {
          if (settled) return;
          remaining -= 1;
          if (remaining === 0) {
            settled = true;
            resolve(false);
          }
        });
    }
  });
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  parentSignal: AbortSignal,
): Promise<'ok' | 'blocked' | 'aborted'> {
  if (parentSignal.aborted) return 'aborted';

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    res.body?.cancel().catch(() => {});
    return 'ok';
  } catch {
    if (controller.signal.aborted) return 'aborted';
    return 'blocked';
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function hasInternetAccess(parentSignal: AbortSignal): Promise<boolean> {
  if (!navigator.onLine || parentSignal.aborted) return false;
  return raceTrue(
    CONNECTIVITY_CHECK_URLS.map(url =>
      fetchWithTimeout(url, 4000, parentSignal).then(result => result === 'ok'),
    ),
  );
}

// Generic cosmetic filters in uBlock Origin are injected asynchronously by domSurveyor,
// so poll briefly instead of checking only after two animation frames.
function checkCosmeticBlocked(parentSignal: AbortSignal): Promise<boolean> {
  if (parentSignal.aborted || !document.body) return Promise.resolve(false);

  return new Promise<boolean>(resolve => {
    const el = document.createElement('div');
    el.className = 'adsbox pub_300x250 pub_300x250m pub_728x90 text-ad textAd text_ad ad-banner banner-ad adsbygoogle';
    el.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:10px;height:10px;pointer-events:none;';
    document.body.appendChild(el);

    let settled = false;
    let rafId = 0;

    const cleanup = () => {
      parentSignal.removeEventListener('abort', onAbort);
      cancelAnimationFrame(rafId);
      clearInterval(pollTimer);
      clearTimeout(maxTimer);
      el.remove();
    };

    const finish = (detected: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(detected);
    };

    const isHidden = () => {
      if (!el.isConnected || el.offsetHeight === 0 || el.offsetWidth === 0) return true;
      const style = getComputedStyle(el);
      return style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0';
    };

    const evaluate = () => {
      if (isHidden()) finish(true);
    };

    const onAbort = () => finish(false);
    parentSignal.addEventListener('abort', onAbort, { once: true });

    rafId = requestAnimationFrame(evaluate);
    const pollTimer = setInterval(evaluate, 50);
    const maxTimer = setTimeout(() => finish(isHidden()), 600);
  });
}

// Probe ad endpoints that do not use script redirect surrogates; confirm online connectivity
// via non-ad control URLs so offline states do not produce false positives.
async function checkNetworkBlocked(parentSignal: AbortSignal): Promise<boolean> {
  if (!navigator.onLine || parentSignal.aborted) return false;

  const anyBaitBlocked = await raceTrue(
    AD_BAIT_URLS.map(url =>
      fetchWithTimeout(url, 3000, parentSignal).then(result => result === 'blocked'),
    ),
  );

  if (!anyBaitBlocked || parentSignal.aborted) return false;
  return hasInternetAccess(parentSignal);
}

async function checkScriptBlocked(parentSignal: AbortSignal): Promise<boolean> {
  if (!navigator.onLine || parentSignal.aborted) return false;

  const result = await new Promise<'blocked' | 'surrogate' | 'ok' | 'aborted'>(resolve => {
    const s = document.createElement('script');
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

    let settled = false;
    const finish = (status: 'blocked' | 'surrogate' | 'ok' | 'aborted') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', onAbort);
      s.onload = null;
      s.onerror = null;
      s.remove();
      resolve(status);
    };

    const onAbort = () => finish('aborted');
    const timer = setTimeout(() => finish('aborted'), 3000);
    parentSignal.addEventListener('abort', onAbort, { once: true });

    s.onerror = () => finish('blocked');
    s.onload = () => {
      const adsg = (window as Window & { adsbygoogle?: { push?: unknown } }).adsbygoogle;
      const pushStr = typeof adsg?.push === 'function'
        ? adsg.push.toString().replace(/\s+/g, '')
        : '';
      const isSurrogate =
        pushStr === 'function(){}' ||
        pushStr.includes('enable_page_level_ads') ||
        pushStr.includes('noopfn');
      finish(isSurrogate ? 'surrogate' : 'ok');
    };

    document.head.appendChild(s);
  });

  if (result === 'surrogate') return true;
  if (result === 'blocked' && !parentSignal.aborted) {
    return hasInternetAccess(parentSignal);
  }
  return false;
}

export async function checkAdBlocker(): Promise<boolean> {
  const controller = new AbortController();
  const detected = await raceTrue([
    checkCosmeticBlocked(controller.signal),
    checkNetworkBlocked(controller.signal),
    checkScriptBlocked(controller.signal),
  ]);
  controller.abort();
  return detected;
}

export type Fingerprint = ReturnType<typeof getFingerprint>;

export function getFingerprint() {
  const nav = window.navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number };
  };
  const conn = nav.connection;

  return {
    gpu: getGPUInfo(),
    userAgent: navigator.userAgent,
    language: navigator.language,
    languages: navigator.languages.join(', '),
    platform: nav.platform,
    hardwareConcurrency: navigator.hardwareConcurrency || 'Unknown',
    deviceMemory: nav.deviceMemory ? `${nav.deviceMemory} GB` : 'Unknown',
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    colorDepth: window.screen.colorDepth,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    cookiesEnabled: navigator.cookieEnabled,
    online: navigator.onLine,
    browser: parseBrowser(navigator.userAgent),
    referrer: document.referrer || null,
    connectionType: conn?.effectiveType || null,
    downlink: conn?.downlink ?? null,
  };
}

function parseCoordinate(value: unknown, max: number): number | null {
  if (typeof value === 'string' && value.trim() !== '') value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max ? value : null;
}

function parseCoordinates(latitude: unknown, longitude: unknown) {
  const lat = parseCoordinate(latitude, 90);
  const lon = parseCoordinate(longitude, 180);
  return lat !== null && lon !== null ? { lat, lon } : null;
}

const REQUEST_TIMEOUT_MS = 8000;

async function request<T>(url: string, headers?: HeadersInit): Promise<T> {
  // The signal also bounds reading the body if the server only sends headers.
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);
  return response.json();
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

type GeoResponse = Partial<Record<
  'latitude' | 'longitude' | 'country_code' | 'country' | 'ip' | 'organization_name' |
  'organization' | 'city' | 'region' | 'timezone', unknown
>>;

interface CountryResponse {
  capitalInfo?: { latlng?: unknown };
  latlng?: unknown;
  name?: { common?: unknown };
  timezones?: unknown[];
}

export interface DashboardLocation {
  lat: number;
  lon: number;
  countryCode: string | null;
  country: string | null;
  ip: string | null;
  isp: string | null;
  city: string | null;
  region: string | null;
  timezone: string | null;
}

function coordinatePair(pair: unknown) {
  return Array.isArray(pair) ? parseCoordinates(pair[0], pair[1]) : null;
}

export async function getLocation(): Promise<DashboardLocation> {
  const geo = await request<GeoResponse | null>('https://get.geojs.io/v1/ip/geo.json');
  if (!geo) throw new Error('Missing GeoJS response');
  const code = text(geo.country_code);
  const countryCode = code && /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : null;
  const details = {
    countryCode,
    country: text(geo.country),
    ip: text(geo.ip),
    isp: text(geo.organization_name) ?? text(geo.organization)?.replace(/^AS\d+\s+/, '') ?? null,
    city: text(geo.city),
    region: text(geo.region),
    timezone: text(geo.timezone),
  };
  const location = parseCoordinates(geo.latitude, geo.longitude);
  if (location) return { ...location, ...details };
  if (!countryCode) throw new Error('Could not determine location from GeoJS API');

  const countries = await request<CountryResponse[] | null>('https://restcountries.com/v3.1/alpha/' + countryCode);
  const info = countries?.[0];
  const fallback = coordinatePair(info?.capitalInfo?.latlng) ?? coordinatePair(info?.latlng);
  if (!fallback) throw new Error('Missing country coordinates');
  return {
    ...fallback,
    ...details,
    country: text(info?.name?.common) ?? details.country ?? countryCode,
    timezone: details.timezone ?? text(info?.timezones?.[0]),
  };
}

export function getWeatherSymbol(weathercode: number | null, isDay: boolean | null): string {
  if (weathercode === null || weathercode < 0 || weathercode > 99) return '';
  if (weathercode <= 2 && isDay === null) return '';
  if (weathercode === 0) return isDay ? '☀️' : '🌙';
  if (weathercode <= 2) return isDay ? '🌤️' : '🌙';
  if (weathercode === 3) return '☁️';
  if (weathercode <= 48) return '🌫️';
  if (weathercode <= 57) return '🌦️';
  if (weathercode <= 67) return '🌧️';
  if (weathercode <= 77) return '❄️';
  if (weathercode <= 82) return '🌧️';
  if (weathercode <= 86) return '🌨️';
  return '⛈️';
}

interface ForecastResponse {
  current_weather?: Partial<Record<'temperature' | 'windspeed' | 'weathercode' | 'is_day', unknown>>;
}

export interface Weather {
  temperature: number;
  windSpeed: number | null;
  code: number | null;
  isDay: boolean | null;
}

export async function getWeather(lat: number, lon: number): Promise<Weather> {
  const data = await request<ForecastResponse | null>(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`);
  const current = data?.current_weather;
  if (typeof current?.temperature !== 'number' || !Number.isFinite(current.temperature)) {
    throw new Error('Missing current weather');
  }
  return {
    temperature: current.temperature,
    windSpeed: typeof current.windspeed === 'number' && Number.isFinite(current.windspeed) ? current.windspeed : null,
    code: typeof current.weathercode === 'number' && Number.isInteger(current.weathercode) ? current.weathercode : null,
    isDay: current.is_day === 1 ? true : current.is_day === 0 ? false : null,
  };
}

type RadioResponse = Partial<Record<
  'stationuuid' | 'name' | 'url_resolved' | 'lastcheckok' | 'hls' | 'geo_lat' |
  'geo_long' | 'country' | 'favicon' | 'homepage', unknown
>>;

export interface Station {
  id: string;
  title: string;
  streamUrl: string;
  country: string | null;
  distance: number;
  favicon: string;
  homepage: string;
}

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function getLocalStations(countryCode: string, lat: number, lon: number, limit = 20): Promise<Station[]> {
  try {
    const url = `https://de1.api.radio-browser.info/json/stations/search?countrycode=${countryCode}&limit=40&order=clickcount&reverse=true&hidebroken=true`;
    const stations = await request<RadioResponse[]>(url, { 'User-Agent': 'you-app/1.0' });
    if (!Array.isArray(stations)) return [];

    const listener = parseCoordinates(lat, lon);
    const audio = typeof Audio === 'undefined' ? null : new Audio();
    const withDist: Station[] = [];
    for (const s of stations) {
      if (s?.lastcheckok !== 1) continue;
      const id = text(s.stationuuid);
      const streamUrl = text(s.url_resolved);
      if (!id || !streamUrl) continue;
      let stream: URL;
      try {
        stream = new URL(streamUrl);
      } catch {
        continue;
      }
      if (stream.protocol !== 'https:' && stream.protocol !== 'http:') continue;
      const hls = s.hls === 1 || /\.m3u8$/i.test(stream.pathname);
      if (hls && audio && !audio.canPlayType('application/vnd.apple.mpegurl')
        && !audio.canPlayType('application/x-mpegURL')) continue;

      const station = parseCoordinates(s.geo_lat, s.geo_long);
      const distance = listener && station
        ? haversineDistance(listener.lat, listener.lon, station.lat, station.lon)
        : Infinity;
      withDist.push({
        id, title: text(s.name) ?? id, streamUrl, distance,
        country: text(s.country), favicon: text(s.favicon) ?? '', homepage: text(s.homepage) ?? '',
      });
    }

    // Prefer the nearest duplicate and preserve popularity order for ties.
    withDist.sort((a, b) => a.distance === b.distance ? 0 : a.distance - b.distance);
    const seen = new Set<string>();
    const unique = withDist.filter(s => {
      const name = s.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
      const key = name || 'id:' + s.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return unique.slice(0, limit);
  } catch (err) {
    console.error('Error fetching local stations', err);
    return [];
  }
}

export const countryToLang: Record<string, string> = {
  // Common mappings (ISO 3166-1 alpha-2 to BCP 47 language tags)
  'US': 'en-US', 'GB': 'en-GB', 'AU': 'en-AU', 'CA': 'en-CA', 'IE': 'en-IE', 'NZ': 'en-NZ',
  'FR': 'fr-FR', 'DE': 'de-DE', 'IT': 'it-IT', 'ES': 'es-ES', 'PT': 'pt-PT', 'NL': 'nl-NL',
  'SE': 'sv-SE', 'NO': 'no-NO', 'DK': 'da-DK', 'FI': 'fi-FI', 'EE': 'et-EE', 'LV': 'lv-LV',
  'LT': 'lt-LT', 'PL': 'pl-PL', 'CZ': 'cs-CZ', 'HU': 'hu-HU', 'RO': 'ro-RO', 'BG': 'bg-BG',
  'GR': 'el-GR', 'RU': 'ru-RU', 'UA': 'uk-UA', 'TR': 'tr-TR', 'IL': 'he-IL', 'EG': 'ar-EG',
  'SA': 'ar-SA', 'AE': 'ar-AE', 'IN': 'hi-IN', 'ZA': 'en-ZA', 'CN': 'zh-CN', 'TW': 'zh-TW',
  'JP': 'ja-JP', 'KR': 'ko-KR', 'MX': 'es-MX', 'AR': 'es-AR', 'CO': 'es-CO', 'BR': 'pt-BR',
  'CH': 'de-CH', 'AT': 'de-AT', 'BE': 'nl-BE', 'ID': 'id-ID', 'MY': 'ms-MY', 'TH': 'th-TH',
  'VN': 'vi-VN', 'PH': 'tl-PH'
};

export function getLanguageFromCountryCode(countryCode?: string): string | undefined {
  if (!countryCode) return undefined;
  return countryToLang[countryCode.toUpperCase()];
}
