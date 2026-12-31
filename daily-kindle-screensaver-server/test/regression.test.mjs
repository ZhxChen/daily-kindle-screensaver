import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import Fastify from 'fastify';
import sharp from 'sharp';

const dataDir = mkdtempSync((process.env.TEST_TMPDIR || 'tmp') + '/regression-');
Object.assign(process.env, {
  DATA_DIR: dataDir,
  TZ: 'Asia/Shanghai', QWEATHER_API_HOST: 'example.invalid', QWEATHER_API_KEY: 'test-only',
  QWEATHER_LOCATION_ID: 'CA3', QWEATHER_UNITS: 'i', CACHE_TTL_SECONDS: '60',
  PNG_STALE_SECONDS: '120', KINDLE_NIGHT_MODE: 'off',
});
const { appConfig } = await import('../src/config.ts');
const { registerRoutes, disposeCaches } = await import('../src/routes.ts');
const { sanitizeLocationId, screensaverQuerySchema } = await import('../src/queryParams.ts');
const { buildCalendarData } = await import('../src/calendar/calendarTransform.ts');
const app = Fastify();
await registerRoutes(app);
const get = url => app.inject({ method: 'GET', url });
const calls = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async url => {
  const u = new URL(url);
  calls.push(u);
  const id = u.searchParams.get('location');
  if (id === '99999') await new Promise(resolve => setTimeout(resolve, 10));
  return { ok: true, json: async () => ({
    code: '200',
    now: { text: '晴', temp: '77', feelsLike: '78', humidity: '60', pressure: '1000',
      icon: '100', windScale: '2', windDir: id === '88888' ? null : '东', obsTime: '2026-06-01T08:00+08:00' },
    hourly: [], daily: [{ fxDate: '2026-06-01', tempMax: '80', tempMin: '65' }],
    sunrise: '2026-06-01T06:00+08:00', sunset: '2026-06-01T18:00+08:00',
    moonPhase: [{ name: '望月', value: '0.50' }],
  }) };
};
after(async () => {
  globalThis.fetch = originalFetch;
  await app.close();
  disposeCaches();
  rmSync(dataDir, { recursive: true });
});

test('all city IDs pass schema and parser, including short IDs', async () => {
  const cities = JSON.parse(readFileSync('public/cities.json', 'utf8'));
  const entries = Object.values(cities).flatMap(p => Object.values(p).flatMap(c => Object.entries(c)));
  const pattern = new RegExp(screensaverQuerySchema.properties.locationId.pattern);
  assert.equal(appConfig.weather.locationId, 'CA3');
  for (const [, id] of entries) {
    assert.ok(pattern.test(id), id);
    assert.equal(sanitizeLocationId(id), id);
  }
  const names = entries.map(([name]) => name.split('|')[0]);
  for (const expected of ['加格达奇区', '土左旗', '四子王旗', '社旗县', '红旗区', '昌吉市']) {
    assert.ok(names.includes(expected), expected);
  }
  for (const id of ['CA3', '1B6D3', '1444B', '101010100']) {
    const response = await get('/preview.svg?mock=1&locationId=' + id);
    assert.equal(response.statusCode, 200);
    assert.ok(response.body.includes(entries.find(e => e[1] === id)[0].split('|')[0]));
  }
  assert.equal((await get('/preview.svg?mock=1&locationId=abc%26x')).statusCode, 400);
  assert.equal(calls.length, 0);
});

test('each curated calendar year has 24 distinct solar terms', () => {
  for (let year = 2020; year <= 2045; year++) {
    const terms = [];
    for (let month = 0; month < 12; month++) {
      const { days } = buildCalendarData(new Date(year, month, 1), 'Asia/Shanghai');
      assert.equal(days.length, 42);
      terms.push(...days.filter(d => d.isSolarTerm).map(d => d.lunarDay));
    }
    assert.equal(terms.length, 24, String(year));
    assert.equal(new Set(terms).size, 24, String(year));
  }
});

test('concurrent and cached requests share upstream data but isolate display labels', async () => {
  calls.length = 0;
  const url = '/preview.svg?locationId=99999&locationName=';
  const [a, b] = await Promise.all([get(url + 'Alpha'), get(url + 'Beta')]);
  assert.match(a.body, /Alpha/);
  assert.match(b.body, /Beta/);
  assert.doesNotMatch(b.body, /Alpha/);
  assert.match((await get(url + 'Gamma')).body, /Gamma/);
  assert.equal(calls.length, 5);
  assert.ok(calls.every(u => u.searchParams.get('unit') === 'i'));
  assert.match(a.body, /78°F/);
  assert.match(a.body, /80°F/);
  assert.doesNotMatch(a.body, /°C/);
});

test('real grayscale PNG rotation, bounded stale fallback and recovery', async () => {
  const url = '/screensaver.png?locationId=1B6D3&width=800&height=600';
  const image = await get(url);
  assert.equal(image.statusCode, 200);
  const meta = await sharp(image.rawPayload).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.channels], ['png', 600, 800, 1]);
  const originalNow = Date.now;
  const start = Date.now();
  const upstream = globalThis.fetch;
  try {
    Date.now = () => start + 61000;
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ code: '503' }) });
    const cached = await get(url);
    assert.equal(cached.headers['x-weather-status'], 'stale');
    assert.deepEqual(cached.rawPayload, image.rawPayload);
    Date.now = () => start + 181000;
    assert.equal((await get(url)).statusCode, 503);
    globalThis.fetch = upstream;
    assert.equal((await get(url)).statusCode, 200);
  } finally {
    Date.now = originalNow;
    globalThis.fetch = upstream;
  }
});

test('render error cannot replace a valid image', async () => {
  const response = await get('/screensaver.png?locationId=88888');
  assert.equal(response.statusCode, 500);
  assert.doesNotMatch(response.headers['content-type'], /image\/png/);
});

test('missing key fails offline, explicit mock preview works without requests', async () => {
  const key = appConfig.weather.apiKey;
  calls.length = 0;
  try {
    appConfig.weather.apiKey = '';
    assert.equal((await get('/screensaver.png')).statusCode, 503);
    assert.equal((await get('/preview.svg')).statusCode, 503);
    const preview = await get('/screensaver.png?mock=1&norotate=1&width=800&height=600');
    const meta = await sharp(preview.rawPayload).metadata();
    assert.deepEqual([meta.width, meta.height], [800, 600]);
    assert.match((await get('/preview.svg?mock=1')).body, /°C/);
    assert.equal(calls.length, 0);
  } finally {
    appConfig.weather.apiKey = key;
  }
});
