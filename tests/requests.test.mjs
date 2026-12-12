import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocation, getWeather, getLocalStations } from '../src/utils.ts';

test('missing location or invalid country code cannot trigger a country lookup', async t => {
  const responses = [null, {}, { latitude: 91, longitude: 25, country_code: 'FIN' }];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  await assert.rejects(getLocation(), /Missing GeoJS response/);
  await assert.rejects(getLocation(), /Could not determine location/);
  await assert.rejects(getLocation(), /Could not determine location/);
  assert.equal(fetch.mock.callCount(), 3);
});

test('invalid GeoJS coordinates fall back to the capital before the country center', async t => {
  const responses = [
    { latitude: '60', longitude: '-181', country_code: 'fi' },
    [{ capitalInfo: { latlng: [60, 25] }, latlng: [64, 26] }],
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  const { lat, lon } = await getLocation();
  assert.deepEqual([lat, lon], [60, 25]);
  assert.equal(fetch.mock.calls[1].arguments[0], 'https://restcountries.com/v3.1/alpha/FI');
});

test('HTTP errors reject location and weather requests and leave radio empty', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(getLocation(), /get\.geojs\.io returned HTTP 503/);
  await assert.rejects(getWeather(60, 25), /api\.open-meteo\.com returned HTTP 503/);
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(await getLocalStations('FI', 60, 25), []);
});

for (const stage of ['headers', 'body']) {
  test('weather times out after eight seconds waiting for ' + stage, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    // Native AbortSignal.timeout uses an internal timer outside Node's mock clock.
    t.mock.method(AbortSignal, 'timeout', ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms);
      return controller.signal;
    });
    let signal;
    const stalled = () => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    t.mock.method(globalThis, 'fetch', async (_, options) => {
      signal = options.signal;
      return stage === 'headers' ? stalled() : { ok: true, json: stalled };
    });

    const result = assert.rejects(getWeather(60, 25), { name: 'TimeoutError' });
    await Promise.resolve();
    t.mock.timers.tick(7999);
    assert.equal(signal.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(signal.aborted, true);
    await result;
  });
}
