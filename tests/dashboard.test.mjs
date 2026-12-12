import assert from 'node:assert/strict';
import test from 'node:test';
import { createClock } from '../src/clock.ts';
import { getGreeting, getCommonNames } from '../src/localization.ts';
import { getLocation, getWeather, getLocalStations } from '../src/utils.ts';

test('local data works offline and retains the unknown-country defaults', t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected request'));
  assert.equal(getGreeting('Finland'), 'Hei');
  assert.deepEqual(getCommonNames('FI'), { maleName: 'Leo', femaleName: 'Olivia' });
  assert.equal(getGreeting('Unknown'), 'Hello');
  assert.deepEqual(getCommonNames('ZZ'), { maleName: 'John', femaleName: 'Jane' });
  assert.equal(getCommonNames(null), null);
  assert.equal(fetch.mock.callCount(), 0);
});

test('one clock follows DST transitions and year changes in its own timezone', () => {
  const helsinki = createClock('Europe/Helsinki', 'fi-FI');
  const before = helsinki(new Date('2026-03-29T00:59:59Z'));
  const after = helsinki(new Date('2026-03-29T01:00:00Z'));
  assert.equal(before.hour, 2);
  assert.equal(before.isSummerTime, false);
  assert.equal(after.hour, 4);
  assert.equal(after.isSummerTime, true);
  assert.equal(helsinki(new Date('2026-10-25T01:00:00Z')).isSummerTime, false);
  const january = new Date('2027-01-01T00:00:00Z');
  assert.equal(helsinki(january).isSummerTime, false);
  assert.equal(createClock('Australia/Sydney', 'en-AU')(january).isSummerTime, true);
  assert.equal(createClock('UTC', 'en-US')(january).isSummerTime, false);
  assert.ok(createClock('invalid', 'en-US')(january).timeString);
});

test('missing fields do not produce invalid readings or discard usable stations', async t => {
  const responses = [
    { country_code: 'fi', city: 3 },
    [{ capitalInfo: { latlng: 'invalid' }, latlng: [60, 25] }],
    { current_weather: { temperature: 0 } },
    { current_weather: {} },
    [null, { lastcheckok: 1 }, { stationuuid: 'id', lastcheckok: 1, url_resolved: 'https://radio.example/live' }],
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  const location = await getLocation();
  assert.equal(location.city, null);
  assert.equal(location.countryCode, 'FI');
  assert.equal(location.lat, 60);
  assert.deepEqual(await getWeather(60, 25), { temperature: 0, code: null, isDay: null, windSpeed: null });
  await assert.rejects(getWeather(60, 25), /Missing current weather/);
  const stations = await getLocalStations('FI', 60, 25);
  assert.deepEqual(stations.map(s => s.title), ['id']);
});
