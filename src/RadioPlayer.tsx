import { useState, useEffect, useRef } from 'preact/hooks';
import { Radio, Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { getLocalStations, type DashboardLocation, type Station } from './utils';

export function RadioPlayer({ coords }: { coords: DashboardLocation | null | undefined }) {
  const [channels, setChannels] = useState<Station[]>();
  const [selectedChannel, setSelectedChannel] = useState<Station | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.15);
  const [failedFavicons, setFailedFavicons] = useState<Record<string, boolean>>({});
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (coords === undefined) return;
    if (!coords?.countryCode) {
      setChannels([]);
      setSelectedChannel(null);
      return;
    }
    let active = true;
    getLocalStations(coords.countryCode, coords.lat, coords.lon).then(stations => {
      if (!active) return;
      setChannels(stations);
      setSelectedChannel(stations[0] ?? null);
    });
    return () => { active = false; };
  }, [coords]);

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play().catch(e => console.error("Audio play failed", e));
      }
    }
  };

  // Handle selected channel auto-play effectively if already playing
  useEffect(() => {
    if (audioRef.current && selectedChannel && isPlaying) {
      audioRef.current.play().catch(e => {
        console.error("Audio play failed", e);
        setIsPlaying(false);
      });
    }
  }, [selectedChannel]);

  // Sync volume with audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume, selectedChannel]);

  return (
    <section className="card radio-card stagger-7">
      <div className="card-header">
        <Radio className="icon text-purple" />
        <h2>Local Radio Streams</h2>
      </div>
      <div className="card-body">
        {!channels?.length ? (
          <p role="status">{channels === undefined ? 'Loading stations…' : 'No local stations available.'}</p>
        ) : (
          <div className="radio-controls">
            <div className="channel-list">
              {channels.map(c => (
                <button
                  key={c.id}
                  className={`channel-btn ${selectedChannel?.id === c.id ? 'active' : ''}`}
                  onClick={() => setSelectedChannel(c)}
                >
                  {c.title}
                </button>
              ))}
            </div>

            {selectedChannel && (
              <div className="player-container">
                <button className="play-btn" aria-label={isPlaying ? 'Pause' : 'Play'} onClick={togglePlay}>
                  {isPlaying ? <Pause className="text-purple" size={24} /> : <Play className="text-purple" size={24} />}
                </button>
                <div className="now-playing">
                  <span className="label">Now Playing</span>
                  <div className="now-playing-title">
                    {selectedChannel.favicon && !failedFavicons[selectedChannel.favicon] && (
                      <img
                        key={selectedChannel.favicon}
                        src={selectedChannel.favicon}
                        alt=""
                        className="station-favicon"
                        onError={() => {
                          const url = selectedChannel.favicon;
                          setFailedFavicons(prev => (prev[url] ? prev : { ...prev, [url]: true }));
                        }}
                      />
                    )}
                    {selectedChannel.homepage ? (
                      <a href={selectedChannel.homepage} target="_blank" rel="noopener noreferrer" className="value truncate station-homepage-link">{selectedChannel.title}</a>
                    ) : (
                      <span className="value truncate">{selectedChannel.title}</span>
                    )}
                  </div>
                </div>
                <div className="volume-control">
                  {volume === 0 ? (
                    <VolumeX className="icon text-secondary" size={20} />
                  ) : (
                    <Volume2 className="icon text-secondary" size={20} />
                  )}
                  <input
                    type="range"
                    aria-label="Volume"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onInput={(e) => setVolume(parseFloat(e.currentTarget.value))}
                    className="volume-slider"
                  />
                </div>
              </div>
            )}

            {selectedChannel && (
              <audio
                key={selectedChannel.id}
                ref={audioRef}
                preload="none"
                onError={e => {
                  const audio = e.currentTarget;
                  if (audio !== audioRef.current || !audio.error || audio.error.code === MediaError.MEDIA_ERR_ABORTED) return;
                  const remaining = channels.filter(c => c.streamUrl !== selectedChannel.streamUrl);
                  setIsPlaying(false);
                  setChannels(remaining);
                  setSelectedChannel(remaining[0] ?? null);
                }}
                src={selectedChannel.streamUrl}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
