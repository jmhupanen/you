import assert from 'node:assert/strict';
import test from 'node:test';
import { getWeatherSymbol, parseBrowser } from '../src/utils.ts';

test('browser names and major versions prefer specific tokens over Chrome and Safari', () => {
  const chrome = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/130.0.1 Safari/537.36';
  for (const [ua, expected] of [
    [chrome, 'Chrome 130'],
    [chrome + ' Edg/131.0', 'Edge 131'],
    [chrome + ' OPR/115.2', 'Opera 115'],
    ['SamsungBrowser/27.1 ' + chrome, 'Samsung Internet 27'],
    ['Mozilla/5.0 Gecko/20100101 Firefox/132.0', 'Firefox 132'],
    ['Mozilla/5.0 Version/18.2 Safari/605.1.15', 'Safari 18'],
    ['Mozilla/5.0 Safari/605.1.15', 'Unknown'],
    ['Other/1.0', 'Unknown'],
    ['', 'Unknown'],
  ]) {
    assert.equal(parseBrowser(ua), expected, ua);
  }
});

test('clear and partly cloudy skies require a known day or night', () => {
  for (const code of [0, 1, 2]) {
    assert.equal(getWeatherSymbol(code, true), code === 0 ? '☀️' : '🌤️');
    assert.equal(getWeatherSymbol(code, false), '🌙');
    assert.equal(getWeatherSymbol(code, null), '');
  }
});

test('other weather symbols are independent of daylight and unknown codes stay blank', () => {
  for (const [code, symbol] of [
    [3, '☁️'], [48, '🌫️'], [57, '🌦️'], [67, '🌧️'], [77, '❄️'],
    [82, '🌧️'], [86, '🌨️'], [95, '⛈️'], [99, '⛈️'],
    [null, ''], [-1, ''], [100, ''],
  ]) {
    for (const daylight of [true, false, null]) {
      assert.equal(getWeatherSymbol(code, daylight), symbol, String(code));
    }
  }
});
