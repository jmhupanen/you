import { createWeatherRefresh } from './weatherRefresh';
import { useState, useEffect, useRef } from 'preact/hooks';
import { MapPin, RefreshCw, Thermometer, Wind } from 'lucide-react';
import { getWeather, type DashboardLocation, type Weather } from './utils';

function getWeatherSymbol(weathercode: number | null, isDay: boolean | null): string {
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

export function WeatherCard({ coords }: { coords: DashboardLocation | null | undefined }) {
  const [weather, setWeather] = useState<Weather | null>();
  const [weatherTimestamp, setWeatherTimestamp] = useState<Date | null>(null);
  const [isWeatherUpdating, setIsWeatherUpdating] = useState(false);
  const refreshWeather = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (coords === undefined) return;
    if (!coords) {
      setWeather(null);
      return;
    }

    const scheduler = createWeatherRefresh(
      () => getWeather(coords.lat, coords.lon),
      result => {
        setWeather(result);
        setWeatherTimestamp(new Date());
      },
      error => {
        console.warn('Weather unavailable', error);
        setWeather(previous => previous ?? null);
      },
      setIsWeatherUpdating,
    );
    refreshWeather.current = scheduler.refresh;
    void scheduler.refresh();
    return () => {
      scheduler.stop();
      refreshWeather.current = null;
    };
  }, [coords]);

  return (
    <section className="card weather-card stagger-1">
      <div className="card-bg-pulse"></div>
      <div className="card-header" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Thermometer className="icon text-orange" />
          <h2>Current Weather</h2>
        </div>
        <button
          onClick={() => refreshWeather.current?.()}
          className="refresh-btn"
          disabled={!coords || weather === undefined || isWeatherUpdating}
          title="Refresh Weather"
        >
          <RefreshCw size={18} className={`text-orange ${isWeatherUpdating ? 'spinning' : ''}`} />
        </button>
      </div>
      <div className="card-body" style={{ width: '100%' }}>
        {weather && isWeatherUpdating && <p role="status">Updating weather…</p>}
        {!weather && (
          <p role="status">{weather === undefined ? 'Loading weather…'
            : coords ? 'Weather unavailable.' : 'Weather unavailable without a location.'}</p>
        )}
        {weather && (
          <div className="weather-main">
            <span className="weather-symbol">{getWeatherSymbol(weather.code, weather.isDay)}</span>
            <span className="temp">{weather.temperature}&deg;C</span>
            {weather.windSpeed !== null && <span className="wind"><Wind size={16} /> {weather.windSpeed} km/h</span>}
          </div>
        )}
        {coords && (
          <div className="location-info">
            <MapPin size={16} />
            <span>{coords?.countryCode ? `${coords.countryCode} · ` : ''}Lat: {coords?.lat.toFixed(2)}, Lon: {coords?.lon.toFixed(2)}</span>
          </div>
        )}
        {weatherTimestamp && (
          <div className="timestamp-info" style={{ marginTop: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Last updated: {weatherTimestamp.toLocaleTimeString()}
          </div>
        )}
      </div>
    </section>
  );
}
