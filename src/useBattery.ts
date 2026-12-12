import { useEffect, useState } from 'preact/hooks';

interface BatteryStatus {
  level: number;
  charging: boolean;
}

type BatteryManager = EventTarget & BatteryStatus;

export function useBattery() {
  const [battery, setBattery] = useState<BatteryStatus | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (!nav.getBattery) return;
    let active = true;
    let manager: BatteryManager | undefined;
    const update = () => {
      if (manager) setBattery({ level: manager.level, charging: manager.charging });
    };

    nav.getBattery().then(result => {
      if (!active) return;
      manager = result;
      update();
      manager.addEventListener('levelchange', update);
      manager.addEventListener('chargingchange', update);
    }).catch(error => console.warn('Battery API error', error));

    return () => {
      active = false;
      manager?.removeEventListener('levelchange', update);
      manager?.removeEventListener('chargingchange', update);
    };
  }, []);

  return battery;
}
