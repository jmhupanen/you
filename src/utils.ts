// src/utils.ts

function parseBrowser(ua: string): string {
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
  'https://raw.githubusercontent.com/novellac/multilanguage-hello-json/master/hello.json',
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
      const adsg = (window as any).adsbygoogle;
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

export function getFingerprint() {
  const nav = window.navigator as any;
  const conn = (navigator as any).connection;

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

async function request(url: string, options?: { format?: 'json'; headers?: HeadersInit }): Promise<any>;
async function request(url: string, options: { format: 'text' }): Promise<string>;
async function request(url: string, { format = 'json', headers }: { format?: 'json' | 'text'; headers?: HeadersInit } = {}) {
  // The signal also bounds reading the body if the server only sends headers.
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);
  return format === 'text' ? response.text() : response.json();
}

export async function getLocation(): Promise<{ lat: number, lon: number, countryCode?: string, country?: string, ip?: string, isp?: string, city?: string, region?: string, timezone?: string }> {
  const geoData = await request('https://get.geojs.io/v1/ip/geo.json');
  const countryCode = geoData.country_code;
  const country = geoData.country;
  const ip = geoData.ip || null;
  const isp = geoData.organization_name || (geoData.organization ? geoData.organization.replace(/^AS\d+\s+/, '') : null);
  const city = geoData.city || null;
  const region = geoData.region || null;
  const timezone = geoData.timezone || null;
  const location = parseCoordinates(geoData.latitude, geoData.longitude);
  if (location) {
    return { ...location, countryCode, country, ip, isp, city, region, timezone };
  }

  // Fallback: Fetch coordinates using restcountries API by country code
  if (countryCode) {
    const countryInfo = await request(`https://restcountries.com/v3.1/alpha/${countryCode}`);
    const capital = countryInfo[0].capitalInfo?.latlng;
    const center = countryInfo[0].latlng;
    const fallback = parseCoordinates(capital?.[0], capital?.[1]) ?? parseCoordinates(center?.[0], center?.[1]);
    if (!fallback) throw new Error('Missing country coordinates');
    const countryName = countryInfo[0].name?.common || countryCode;
    // Note: timezone from restcountries might be an array, but we'll try to keep it simple
    const timezone = countryInfo[0].timezones?.[0] || null;
    return { ...fallback, countryCode, country: countryName, ip, isp, city, region, timezone };
  }

  throw new Error('Could not determine location from GeoJS API');
}

export async function getWeather(lat: number, lon: number) {
  // Using Open-Meteo API which is free and doesn't require an API key
  const data = await request(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`);
  if (!Number.isFinite(data.current_weather?.temperature)) throw new Error('Missing current weather');
  return data.current_weather;
}

export async function getGreeting(country: string) {
  try {
    const data = await request(`https://raw.githubusercontent.com/novellac/multilanguage-hello-json/master/hello.json`);
    const match = Object.values(data).find((v: any) => v.country === country);
    if (match && (match as any).hello) {
      return (match as any).hello;
    }
  } catch (err) {
    console.warn("Could not fetch greeting from multilanguage-hello-json", err);
  }
  return 'Hello';
}

export async function getCommonNames(countryCode: string) {
  let maleName = 'John';
  let femaleName = 'Jane';
  try {
    const text = await request('https://raw.githubusercontent.com/sigpwned/popular-names-by-country-dataset/master/common-forenames-by-country.csv', { format: 'text' });
    const lines = text.split('\n');
    let foundM = false;
    let foundF = false;

    for (const line of lines) {
      if (line.startsWith(countryCode + ',')) {
        const parts = line.split(',');
        if (parts.length >= 12) {
          const index = parts[7];
          const gender = parts[9];
          const name = parts[11].trim();

          if (index === '1') {
            if (gender === 'M' && !foundM) {
              maleName = name;
              foundM = true;
            }
            if (gender === 'F' && !foundF) {
              femaleName = name;
              foundF = true;
            }
          }
        }
      }
      if (foundM && foundF) break;
    }
  } catch (err) {
    console.warn("Could not fetch common names from CSV", err);
  }
  return { maleName, femaleName };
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

export async function getLocalStations(countryCode: string, lat: number, lon: number, limit = 20) {
  try {
    const url = `https://de1.api.radio-browser.info/json/stations/search?countrycode=${countryCode}&limit=40&order=clickcount&reverse=true&hidebroken=true`;
    const stations: any[] = await request(url, { headers: { 'User-Agent': 'you-app/1.0' } });

    const listener = parseCoordinates(lat, lon);
    const audio = typeof Audio === 'undefined' ? null : new Audio();
    const available = stations.filter(s => {
      if (s?.lastcheckok !== 1 || typeof s.url_resolved !== 'string') return false;
      let url: URL;
      try {
        url = new URL(s.url_resolved);
      } catch {
        return false;
      }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
      const hls = s.hls === 1 || /\.m3u8$/i.test(url.pathname);
      return !hls || !audio || !!audio.canPlayType('application/vnd.apple.mpegurl')
        || !!audio.canPlayType('application/x-mpegURL');
    });

    const withDist = available.map(s => {
      const station = parseCoordinates(s.geo_lat, s.geo_long);
      const distance = listener && station
        ? haversineDistance(listener.lat, listener.lon, station.lat, station.lon)
        : Infinity;
      return { id: s.stationuuid, title: s.name.trim(), streamUrl: s.url_resolved, country: s.country, distance, favicon: s.favicon || '', homepage: s.homepage || '' };
    });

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
