import { Compass } from 'lucide-react';
import { useOrientation } from './useOrientation';

export function OrientationCard() {
  const { orientation, orientationSupport, requestOrientationPermission } = useOrientation();

  return (
    <section className="card orientation-card stagger-5">
      <div className="card-header">
        <Compass className="icon text-blue" />
        <h2>Device Orientation</h2>
      </div>
      <div className="card-body">
        {orientationSupport === 'checking' && (
          <div className="orientation-unavailable"><p>Detecting orientation sensor...</p></div>
        )}
        {orientationSupport === 'needs-permission' && (
          <div className="orientation-permission">
            <p className="orientation-permission-text">This device has a gyroscope, but iOS requires permission to read it.</p>
            <button className="orientation-btn" onClick={requestOrientationPermission}>Enable Gyroscope</button>
          </div>
        )}
        {orientationSupport === 'denied' && (
          <div className="orientation-unavailable"><p>Gyroscope access was denied. Reload the page and tap "Allow" to enable it.</p></div>
        )}
        {orientationSupport === 'unavailable' && (
          <div className="orientation-unavailable"><p>No orientation sensor detected on this device.</p></div>
        )}
        {orientationSupport === 'available' && (
          <div className="orientation-live">
            <div className="orientation-visuals">
              {/* Compass */}
              <div className="compass-container">
                <div className="compass-ring" style={{ transform: `rotate(${orientation?.alpha ?? 0}deg)` }}>
                  <svg viewBox="0 0 160 160" width="160" height="160">
                    <circle cx="80" cy="80" r="76" fill="none" className="compass-outer-ring" strokeWidth="1.5" />
                    {[0, 90, 180, 270].map(deg => {
                      const rad = (deg - 90) * Math.PI / 180;
                      return <line key={deg} x1={80 + 68 * Math.cos(rad)} y1={80 + 68 * Math.sin(rad)} x2={80 + 76 * Math.cos(rad)} y2={80 + 76 * Math.sin(rad)} className="compass-tick-major" strokeWidth="2" />;
                    })}
                    {[45, 135, 225, 315].map(deg => {
                      const rad = (deg - 90) * Math.PI / 180;
                      return <line key={deg} x1={80 + 71 * Math.cos(rad)} y1={80 + 71 * Math.sin(rad)} x2={80 + 76 * Math.cos(rad)} y2={80 + 76 * Math.sin(rad)} className="compass-tick-minor" strokeWidth="1.5" />;
                    })}
                    {([['N', 0, null], ['E', 90, null], ['S', 180, null], ['W', 270, null]] as [string, number, null][]).map(([label, deg]) => {
                      const rad = (deg - 90) * Math.PI / 180;
                      return <text key={label} x={80 + 56 * Math.cos(rad)} y={80 + 56 * Math.sin(rad)} textAnchor="middle" dominantBaseline="central" className={label === 'N' ? 'compass-cardinal-north' : 'compass-cardinal-minor'} fontSize="13" fontWeight="700" fontFamily="Inter, sans-serif">{label}</text>;
                    })}
                    <g>
                      <polygon points="80,22 74,80 86,80" fill="#ef4444" opacity="0.9" />
                      <polygon points="80,138 74,80 86,80" className="compass-needle-south" opacity="0.9" />
                      <circle cx="80" cy="80" r="5" className="compass-center" strokeWidth="1" />
                    </g>
                  </svg>
                </div>
                <div className="compass-heading">{Math.round(orientation?.alpha ?? 0)}°</div>
              </div>

              {/* Bubble Level */}
              <div className="level-container">
                <div className="level-title">Tilt Level</div>
                <div className="level-arena">
                  <div className="level-crosshair-h" />
                  <div className="level-crosshair-v" />
                  <div className="level-target" />
                  {(() => {
                    const xPx = (Math.max(-45, Math.min(45, orientation?.gamma ?? 0)) / 45) * 56;
                    const yPx = (Math.max(-45, Math.min(45, orientation?.beta ?? 0)) / 45) * 56;
                    const centered = Math.abs(orientation?.gamma ?? 99) < 5 && Math.abs(orientation?.beta ?? 99) < 5;
                    return <div className={`level-bubble${centered ? ' level-bubble--centered' : ''}`} style={{ transform: `translate(calc(-50% + ${xPx}px), calc(-50% + ${yPx}px))` }} />;
                  })()}
                </div>
              </div>
            </div>

            {/* Numeric readouts */}
            <div className="orientation-readouts">
              <div className="readout-item">
                <span className="readout-label">Heading (α)</span>
                <span className="readout-value text-blue">{Math.round(orientation?.alpha ?? 0)}°</span>
                <span className="readout-sub">Compass</span>
              </div>
              <div className="readout-item">
                <span className="readout-label">Front/Back (β)</span>
                <span className="readout-value text-purple">{(orientation?.beta ?? 0).toFixed(1)}°</span>
                <span className="readout-sub">Pitch</span>
              </div>
              <div className="readout-item">
                <span className="readout-label">Left/Right (γ)</span>
                <span className="readout-value text-orange">{(orientation?.gamma ?? 0).toFixed(1)}°</span>
                <span className="readout-sub">Roll</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
