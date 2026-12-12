import assert from 'node:assert/strict';
import test from 'node:test';
import { createWeatherRefresh } from '../src/weatherRefresh.ts';

function setup(t, load) {
  // Start at 00:15:00, thirty seconds before the scheduled refresh.
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 900_000 });
  const readings = [];
  const failures = [];
  const updating = [];
  const scheduler = createWeatherRefresh(load, value => readings.push(value),
    error => failures.push(error), busy => updating.push(busy));
  t.after(scheduler.stop);
  return { ...scheduler, readings, failures, updating };
}

test('failed scheduled refresh recovers in 30 seconds and resumes the slot schedule', async t => {
  let attempts = 0;
  const { refresh, readings, failures } = setup(t, async () => {
    if (++attempts === 2) throw new Error('offline');
    return attempts;
  });
  await refresh();
  t.mock.timers.tick(30_000);
  await Promise.resolve();
  assert.equal(failures.length, 1);
  assert.deepEqual(readings, [1]);
  t.mock.timers.tick(29_999);
  assert.equal(attempts, 2);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.deepEqual(readings, [1, 3]);
  t.mock.timers.tick(869_999);
  assert.equal(attempts, 3);
  t.mock.timers.tick(1);
  assert.equal(attempts, 4);
});

test('manual refresh replaces a pending retry and cannot overlap another request', async t => {
  const pending = Promise.withResolvers();
  let attempts = 0;
  const { refresh, readings, updating, stop } = setup(t, () => {
    if (++attempts === 1) return Promise.reject(new Error('offline'));
    return pending.promise;
  });
  await refresh();
  const manual = refresh();
  await refresh();
  t.mock.timers.tick(31_000);
  assert.equal(attempts, 2);
  pending.resolve(12);
  await manual;
  assert.deepEqual(readings, [12]);
  assert.deepEqual(updating, [true, false, true, false]);
  stop();
  t.mock.timers.tick(900_000);
  assert.equal(attempts, 2);
});

test('cleanup ignores a late failure and cancels retries', async t => {
  const load = t.mock.fn(async () => { throw new Error('offline'); });
  const { refresh, failures, stop } = setup(t, load);
  const request = refresh();
  stop();
  await request;
  t.mock.timers.tick(60_000);
  assert.deepEqual(failures, []);
  assert.equal(load.mock.callCount(), 1);
});
