import { Clock } from 'lucide-react';
import { useState, useEffect, useMemo } from 'preact/hooks';
import { createClock } from './clock';
import { getLanguageFromCountryCode } from './utils';

export function ClockCard({ timezone, countryCode }: { timezone: string; countryCode?: string | null }) {
  const locale = getLanguageFromCountryCode(countryCode ?? undefined) ?? 'en-US';
  const format = useMemo(() => createClock(timezone, locale), [timezone, locale]);
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { timeString, dateString, timeZoneName, hour, isSummerTime } = format(currentTime);
  let timeOfDayGreeting = 'Hello';
  if (hour >= 5 && hour < 12) timeOfDayGreeting = 'Good Morning';
  else if (hour >= 12 && hour < 17) timeOfDayGreeting = 'Good Afternoon';
  else if (hour >= 17 && hour < 22) timeOfDayGreeting = 'Good Evening';
  else timeOfDayGreeting = 'Good Night';

  return (
    <section className="card datetime-card stagger-1">
      <div className="card-header">
        <Clock className="icon text-orange" />
        <h2>Local Time</h2>
      </div>
      <div className="card-body">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '1.2rem', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>{timeOfDayGreeting}!</span>
            <span style={{ fontSize: '2rem', fontWeight: 'bold', fontFamily: 'monospace', color: 'var(--text-primary)' }}>{timeString}</span>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{dateString}</span>
          </div>
          <div className="details-grid">
            <div className="detail-item">
              <span className="label">Timezone</span>
              <span className="value">{timeZoneName}</span>
            </div>
            <div className="detail-item">
              <span className="label">Summer Time Status</span>
              <span className="value" style={{ color: isSummerTime ? 'var(--accent-orange)' : 'var(--text-secondary)' }}>
                {isSummerTime ? 'Active (DST)' : 'Inactive / Standard'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
