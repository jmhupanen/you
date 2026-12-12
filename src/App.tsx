import { useState, useEffect } from 'preact/hooks';
import { checkAdBlocker, getFingerprint, getLocation, type DashboardLocation, type Fingerprint } from './utils';
import { getGreeting, getCommonNames } from './localization';
import { ClockCard } from './ClockCard';
import { OrientationCard } from './OrientationCard';
import { WeatherCard } from './WeatherCard';
import { RadioPlayer } from './RadioPlayer';
import { useBattery } from './useBattery';
import { Globe, Monitor, Cpu, Network, BatteryCharging, Battery, Moon, Sun, ShieldAlert } from 'lucide-react';
import { FaWindows, FaApple, FaLinux, FaAndroid } from 'react-icons/fa';

function PlatformIcon({ platform }: { platform: string }) {
  const p = platform.toLowerCase();
  const props = { size: 16, style: { marginRight: '0.35rem', flexShrink: 0 } };
  if (p.includes('win')) return <FaWindows {...props} />;
  if (p.includes('mac') || p.includes('iphone') || p.includes('ipad')) return <FaApple {...props} />;
  if (p.includes('android')) return <FaAndroid {...props} />;
  if (p.includes('linux')) return <FaLinux {...props} />;
  return null;
}

function App() {
  const [fingerprint, setFingerprint] = useState<Fingerprint>(getFingerprint);
  // Undefined means pending, null means unavailable.
  const [adBlocker, setAdBlocker] = useState<boolean | null>();
  const [coords, setCoords] = useState<DashboardLocation | null>();
  const greeting = getGreeting(coords?.country);
  const names = getCommonNames(coords?.countryCode);
  const battery = useBattery();

  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(true);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDarkMode(mql.matches);
    const handler = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    const updateConnectivity = () => {
      const online = navigator.onLine;
      setFingerprint(previous => previous.online === online ? previous : { ...previous, online });
    };
    window.addEventListener('online', updateConnectivity);
    window.addEventListener('offline', updateConnectivity);
    updateConnectivity();
    return () => {
      window.removeEventListener('online', updateConnectivity);
      window.removeEventListener('offline', updateConnectivity);
    };
  }, []);

  useEffect(() => {
    checkAdBlocker().then(setAdBlocker, () => setAdBlocker(null));
    getLocation().then(setCoords, err => {
      console.warn('Location unavailable', err);
      setCoords(null);
    });
  }, []);

  return (
    <div className="dashboard">
      <header className="header">
        <div className="header-bg-glow"></div>
        <h1 aria-live="polite">
          <span className="greeting">{greeting}{names && `, ${names.maleName}/${names.femaleName}`}</span>
          {names && (
            <span
              className="name-tooltip-trigger"
              data-tooltip="or whatever your name is"
            >
              *
            </span>
          )}
          <span className="greeting">!</span>
        </h1>
        {coords === undefined && <p role="status">Loading greeting and names…</p>}
        <p className="subtitle">Discover what your browser reveals about you.</p>
      </header>

      <main className="grid">
        <WeatherCard coords={coords} />

        <ClockCard timezone={coords?.timezone ?? fingerprint.timezone} countryCode={coords?.countryCode} />

        <section className="card device-card stagger-2">
          <div className="card-header">
            <Monitor className="icon text-blue" />
            <h2>Device Signature</h2>
          </div>
          <div className="card-body details-grid">
            <div className="detail-item">
              <span className="label">OS Theme</span>
              <span className="value" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {isDarkMode ? <Moon size={16} /> : <Sun size={16} />}
                {isDarkMode ? 'Dark' : 'Light'}
              </span>
            </div>
            <div className="detail-item">
              <span className="label">Platform</span>
              <span className="value" style={{ display: 'flex', alignItems: 'center' }}><PlatformIcon platform={fingerprint.platform} />{fingerprint.platform}</span>
            </div>
            <div className="detail-item">
              <span className="label">Resolution</span>
              <span className="value">{fingerprint.screenResolution}</span>
            </div>
            <div className="detail-item">
              <span className="label">Color Depth</span>
              <span className="value">{fingerprint.colorDepth}-bit</span>
            </div>
          </div>
        </section>

        <section className="card perf-card stagger-3">
          <div className="card-header">
            <Cpu className="icon text-purple" />
            <h2>System Capabilities</h2>
          </div>
          <div className="card-body details-grid">
            <div className="detail-item">
              <span className="label">Logical Cores</span>
              <span className="value">{fingerprint.hardwareConcurrency}</span>
            </div>
            <div className="detail-item">
              <span className="label">Device Memory</span>
              <span className="value">{fingerprint.deviceMemory}</span>
            </div>
            {battery && (
              <div className="detail-item">
                <span className="label">Battery</span>
                <span className="value" style={{
                  color: battery.charging || battery.level >= 0.8 ? 'var(--accent-green)' : (battery.level <= 0.2 ? '#ef4444' : 'var(--accent-yellow)'),
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  {battery.charging ? <BatteryCharging size={18} /> : <Battery size={18} />}
                  {Math.round(battery.level * 100)}% {battery.charging ? '(Charging)' : ''}
                </span>
              </div>
            )}
            <div className="detail-item">
              <span className="label">Timezone</span>
              <span className="value truncate">{fingerprint.timezone}</span>
            </div>
            {fingerprint.gpu && (
              <div className="detail-item full-width">
                <span className="label">GPU</span>
                <span className="value">{fingerprint.gpu}</span>
              </div>
            )}
          </div>
        </section>

        <section className="card connection-card stagger-4">
          <div className="card-header">
            <Network className="icon text-green" />
            <h2>Connection</h2>
          </div>
          <div className="card-body details-grid">
            {!coords && <p role="status">{coords === undefined ? 'Loading location…' : 'Location unavailable.'}</p>}
            {coords?.ip && (
              <div className="detail-item">
                <span className="label">IP Address</span>
                <span className="value code-like">{coords.ip}</span>
              </div>
            )}
            {coords?.isp && (
              <div className="detail-item">
                <span className="label">ISP</span>
                <span className="value truncate">{coords.isp}</span>
              </div>
            )}
            {coords?.city && (
              <div className="detail-item">
                <span className="label">City</span>
                <span className="value">{coords.city}{coords.region ? `, ${coords.region}` : ''}</span>
              </div>
            )}
            {fingerprint.connectionType && (
              <div className="detail-item">
                <span className="label">Link Type</span>
                <span className="value">{fingerprint.connectionType.toUpperCase()}{fingerprint.downlink != null ? ` · ${fingerprint.downlink} Mbps` : ''}</span>
              </div>
            )}
          </div>
        </section>

        <OrientationCard />

        <section className="card browser-card stagger-6">
          <div className="card-header">
            <Globe className="icon text-green" />
            <h2>Browser Footprint</h2>
          </div>
          <div className="card-body">
            <div className="detail-item full-width">
              <span className="label">User Agent</span>
              <span className="value code-like">{fingerprint.userAgent}</span>
            </div>
            <div className="details-grid mt-4">
              <div className="detail-item">
                <span className="label">Browser</span>
                <span className="value">{fingerprint.browser}</span>
              </div>
              <div className="detail-item">
                <span className="label">Primary Language</span>
                <span className="value">{fingerprint.language}</span>
              </div>
              <div className="detail-item">
                <span className="label">Accepted Languages</span>
                <span className="value truncate">{fingerprint.languages}</span>
              </div>
              <div className="detail-item">
                <span className="label">Cookies Enabled</span>
                <span className="value">{fingerprint.cookiesEnabled ? 'Yes' : 'No'}</span>
              </div>
              <div className="detail-item">
                <span className="label">Network Status</span>
                <span className="value" role="status">
                  <span className={`status-dot ${fingerprint.online ? 'online' : 'offline'}`}></span>
                  {fingerprint.online ? 'Online' : 'Offline'}
                </span>
              </div>
              <div className="detail-item">
                <span className="label">Ad Blocker / Filter</span>
                <span className="value" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: adBlocker == null ? 'inherit' : adBlocker ? 'var(--accent-orange)' : 'var(--accent-green)' }}>
                  {adBlocker && <ShieldAlert size={16} />}
                  {adBlocker === undefined ? 'Checking…' : adBlocker === null ? 'Unavailable' : adBlocker ? 'Detected (Active)' : 'Not Detected'}
                </span>
              </div>
              <div className="detail-item">
                <span className="label">Referred From</span>
                <span className="value" style={{ wordBreak: 'break-all' }}>{fingerprint.referrer || 'Direct'}</span>
              </div>
            </div>
          </div>
        </section>

        <RadioPlayer coords={coords} />
      </main>
    </div>
  );
}

export default App;
