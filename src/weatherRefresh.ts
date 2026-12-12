const SLOT_MS = 15 * 60_000;
const OFFSET_MS = 30_000;
const RETRY_MS = 30_000;

export function createWeatherRefresh<T>(
  load: () => Promise<T>,
  onSuccess: (weather: T) => void,
  onFailure: (error: unknown) => void,
  setUpdating: (updating: boolean) => void,
) {
  let timer: ReturnType<typeof setTimeout>;
  let running = false;
  let stopped = false;

  async function refresh() {
    if (running || stopped) return;
    clearTimeout(timer);
    running = true;
    setUpdating(true);
    // A request crossing a slot boundary only covers the slot it started in.
    const slot = Math.floor((Date.now() - OFFSET_MS) / SLOT_MS);
    try {
      const weather = await load();
      if (stopped) return;
      onSuccess(weather);
      // Only a successful refresh advances the schedule to the next quarter hour + 30s.
      const nextSlot = (slot + 1) * SLOT_MS + OFFSET_MS;
      timer = setTimeout(refresh, Math.max(0, nextSlot - Date.now()));
    } catch (error) {
      if (stopped) return;
      timer = setTimeout(refresh, RETRY_MS);
      onFailure(error);
    } finally {
      running = false;
      if (!stopped) setUpdating(false);
    }
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  return { refresh, stop };
}
