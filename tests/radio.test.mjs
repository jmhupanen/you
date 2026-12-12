import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocalStations, getLocation } from '../src/utils.ts';

function mockResponses(t, ...responses) {
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
}

function station(stationuuid, geo_lat, geo_long, name = stationuuid) {
  return { stationuuid, name, geo_lat, geo_long, lastcheckok: 1, url_resolved: `https://radio.example/${stationuuid}` };
}

test('failed checks and invalid streams cannot displace working stations', async t => {
  mockResponses(t, [
    { ...station('broken', 60, 25, 'Local'), lastcheckok: 0 },
    { ...station('empty'), url_resolved: '' },
    { ...station('invalid'), url_resolved: 'bad URL' },
    { ...station('unsupported'), url_resolved: 'ftp://radio.example/live' },
    station('backup', 61, 25, 'Local'),
    station('working'),
  ]);
  const stations = await getLocalStations('FI', 60, 25, 2);
  assert.deepEqual(stations.map(s => s.id), ['backup', 'working']);
});

test('HLS stations are included only with native playback support', async t => {
  const streams = [station('direct'), { ...station('playlist'), hls: 1 }];
  mockResponses(t, streams, streams);
  let support = '';
  globalThis.Audio = class { canPlayType() { return support; } };
  t.after(() => { delete globalThis.Audio; });
  assert.deepEqual((await getLocalStations('FI', 60, 25)).map(s => s.id), ['direct']);
  support = 'probably';
  assert.deepEqual((await getLocalStations('FI', 60, 25)).map(s => s.id), ['direct', 'playlist']);
});

test('distance outranks popularity and missing coordinates sort last', async t => {
  mockResponses(t, [
    station('missing'),
    station('popular', 62, 25),
    station('blank', ' ', 25),
    station('near', '60.01', '25'),
    station('invalid', 60, 181),
  ]);
  const stations = await getLocalStations('FI', 60, 25);
  assert.deepEqual(stations.map(s => s.id), ['near', 'popular', 'missing', 'blank', 'invalid']);
  assert.ok(stations.slice(2).every(s => s.distance === Infinity));
});

for (const [latitude, longitude] of [[0, 30], [51, 0]]) {
  test('zero is valid for listener and station at ' + [latitude, longitude], async t => {
    mockResponses(t, { latitude, longitude, country_code: 'XX' }, [
      station('missing', latitude || null, longitude || null),
      station('far', 40, 20),
      station('local', latitude, longitude),
    ]);
    const { lat, lon, countryCode } = await getLocation();
    const stations = await getLocalStations(countryCode, lat, lon);
    assert.deepEqual(stations.map(s => s.id), ['local', 'far', 'missing']);
    assert.equal(stations[0].distance, 0);
    assert.equal(stations[2].distance, Infinity);
  });
}

test('missing location and country coordinates do not become zero', async t => {
  mockResponses(t, { latitude: null, longitude: '', country_code: 'XX' }, [{}]);
  await assert.rejects(getLocation(), /Missing country coordinates/);
});

test('deduplication keeps international names, nearest variants and distinct unnamed IDs', async t => {
  mockResponses(t, [
    station('far', 36, 140, 'Radio-FM'),
    station('near', 35, 139, 'RADIO FM'),
    station('tokyo', null, null, '東京'),
    station('osaka', null, null, '大阪'),
    station('one', null, null, '!!!'),
    station('two', null, null, '???'),
    station('two', null, null, '???'),
  ]);
  const stations = await getLocalStations('JP', 35, 139);
  assert.deepEqual(stations.map(s => s.id), ['near', 'tokyo', 'osaka', 'one', 'two']);
});
