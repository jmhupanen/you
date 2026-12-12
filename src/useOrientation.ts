import { useEffect, useState } from 'preact/hooks';

type OrientationSensor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<PermissionState>;
};

export function useOrientation() {
  const [orientation, setOrientation] = useState<{ alpha: number; beta: number; gamma: number } | null>(null);
  const [orientationSupport, setOrientationSupport] = useState<'checking' | 'available' | 'needs-permission' | 'denied' | 'unavailable'>('checking');

  const [permissionGranted, setPermissionGranted] = useState(false);
  const sensor = window.DeviceOrientationEvent as OrientationSensor | undefined;

  useEffect(() => {
    if (!sensor) {
      setOrientationSupport('unavailable');
      return;
    }
    // Some non-iOS browsers also expose requestPermission. iPads can report a Mac user agent.
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (!permissionGranted && isIOS && typeof sensor.requestPermission === 'function') {
      setOrientationSupport('needs-permission');
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const handle = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (alpha === null && beta === null && gamma === null) return;
      clearTimeout(timer);
      setOrientationSupport('available');
      setOrientation({ alpha: alpha ?? 0, beta: beta ?? 0, gamma: gamma ?? 0 });
    };
    window.addEventListener('deviceorientation', handle);
    timer = setTimeout(() => {
      window.removeEventListener('deviceorientation', handle);
      setOrientationSupport('unavailable');
    }, 3000);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('deviceorientation', handle);
    };
  }, [sensor, permissionGranted]);

  const requestOrientationPermission = async () => {
    try {
      if (await sensor?.requestPermission?.() === 'granted') {
        setOrientationSupport('checking');
        setPermissionGranted(true);
      } else {
        setOrientationSupport('denied');
      }
    } catch {
      setOrientationSupport('denied');
    }
  };

  return { orientation, orientationSupport, requestOrientationPermission };
}
