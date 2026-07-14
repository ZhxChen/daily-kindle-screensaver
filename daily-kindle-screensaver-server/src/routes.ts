import type { FastifyInstance, FastifyReply } from 'fastify';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { appConfig, resolveQueryDimensions } from './config.js';
import { fetchWeatherData, getMockWeatherData } from './weather/weatherTransform.js';
import { buildCalendarData } from './calendar/calendarTransform.js';
import { renderScreensaverSvg } from './render/renderScreensaverSvg.js';
import { MemoryCache } from './cache/memoryCache.js';
import {
  parseScreensaverQuery,
  screensaverQuerySchema,
  type ScreensaverQuery,
  type ScreensaverQueryInput,
} from './queryParams.js';
import sharp from 'sharp';

const weatherCache = new MemoryCache<ReturnType<typeof getMockWeatherData>>(
  appConfig.cacheTtlMs,
  60_000,
  appConfig.cacheMaxEntries,
);
const pngCache = new MemoryCache<Buffer>(
  appConfig.cacheTtlMs,
  60_000,
  appConfig.cacheMaxEntries,
);

// Static asset roots. public/ ships the config UI; the city list CSV lives at
// the project root (also copied into the Docker image alongside /app).
const ROOT_DIR = process.cwd();
const PUBLIC_DIR = join(ROOT_DIR, 'public');

/** Split a "ZH|EN" key into its two halves (EN unused server-side, kept for UI compat). */
function splitPair(s: string): [string, string] {
  const i = s.indexOf('|');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
}

// Reverse index: Location_ID → { name, adm2, adm1 }. Lets the server render the
// location header from a locationId-only URL (no locationName query param).
// Built once at startup from public/cities.json; empty if the file is absent.
const ID_TO_NAME = buildIdToName(join(PUBLIC_DIR, 'cities.json'));
function buildIdToName(file: string): Map<string, { name: string; adm2: string; adm1: string }> {
  const m = new Map<string, { name: string; adm2: string; adm1: string }>();
  try {
    if (!existsSync(file)) return m;
    const data = JSON.parse(readFileSync(file, 'utf-8'));
    for (const provKey of Object.keys(data)) {
      const [provZh] = splitPair(provKey);
      for (const cityKey of Object.keys(data[provKey])) {
        const [cityZh] = splitPair(cityKey);
        for (const distKey of Object.keys(data[provKey][cityKey])) {
          const [distZh] = splitPair(distKey);
          const id = data[provKey][cityKey][distKey];
          if (id) m.set(String(id), { name: distZh, adm2: cityZh, adm1: provZh });
        }
      }
    }
  } catch {
    /* ignore — fast path falls back to configured defaults */
  }
  return m;
}

/** Safely serve a file from `baseDir`, rejecting path traversal. */
function serveStatic(reply: FastifyReply, baseDir: string, relPath: string, contentType: string): boolean {
  const safeBase = baseDir.endsWith(sep) ? baseDir : baseDir + sep;
  const safe = normalize(join(baseDir, relPath));
  if (!safe.startsWith(safeBase)) return false;
  if (!existsSync(safe) || !safe.match(/^[\w./\\-]+$/)) return false;
  reply.header('Content-Type', contentType);
  reply.send(readFileSync(safe));
  return true;
}

/** Release cache timers (called on process shutdown). */
export function disposeCaches(): void {
  weatherCache.destroy();
  pngCache.destroy();
}

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  // Configuration UI (single-page). Registered before the catch-all so /, /index.html
  // resolve; existing /screensaver.png /preview.svg /health are still exact-match GETs.
  app.get('/', async (_req, reply) => {
    if (!serveStatic(reply, PUBLIC_DIR, 'index.html', 'text/html; charset=utf-8')) {
      reply.code(404).send('index.html not found');
    }
  });
  app.get('/index.html', async (_req, reply) => {
    if (!serveStatic(reply, PUBLIC_DIR, 'index.html', 'text/html; charset=utf-8')) {
      reply.code(404).send('index.html not found');
    }
  });
  app.get('/cities.json', async (_req, reply) => {
    if (!serveStatic(reply, PUBLIC_DIR, 'cities.json', 'application/json; charset=utf-8')) {
      reply.code(404).send('city list not found');
    }
  });

  // Health check
  app.get('/health', async () => ({ ok: true, timestamp: new Date().toISOString() }));

  // SVG preview (debug)
  app.get<{ Querystring: ScreensaverQueryInput }>(
    '/preview.svg',
    { schema: { querystring: screensaverQuerySchema } },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
      const params = parseScreensaverQuery(req.query);
      const { width, height } = resolveQueryDimensions(params.width, params.height);
      const { svg } = await renderSvg(width, height, params);
      reply.header('Content-Type', 'image/svg+xml; charset=utf-8');
      return reply.send(svg);
    },
  );

  // PNG screensaver (main endpoint)
  app.get<{ Querystring: ScreensaverQueryInput }>(
    '/screensaver.png',
    { schema: { querystring: screensaverQuerySchema } },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
      const params = parseScreensaverQuery(req.query);
      const { width, height } = resolveQueryDimensions(params.width, params.height);

      // norotate=1 skips the Kindle-display rotation (270°) so the browser preview
      // shows the upright landscape render. The Kindle URL omits this param.
      const noRotate = params.norotate;

      // Build a cache key incorporating location details, display tag, mock and rotation flags
      const locKey = `${params.locationId || ''}:${params.locationName || ''}:${params.locationAdm2 || ''}:${params.locationAdm1 || ''}:${params.displayTag || ''}`;
      const mockFlag = params.mock ? '1' : '0';
      const cacheKey = `${width}x${height}:${params.night ?? 'default'}:${locKey}:mock=${mockFlag}:norotate=${noRotate ? '1' : '0'}`;

      let png = pngCache.get(cacheKey);
      if (png) {
        reply.header('Content-Type', 'image/png');
        return reply.send(png);
      }

      const rotateDeg = noRotate ? 0 : 270;
      try {
        const { svg, cacheable } = await renderSvg(width, height, params);
        png = await sharp(Buffer.from(svg)).rotate(rotateDeg).grayscale().removeAlpha().toColourspace('b-w').png().toBuffer();
        // Do not cache fallback (API-failure) frames so the next request can recover promptly.
        if (cacheable) {
          pngCache.set(cacheKey, png);
        }
        reply.header('Content-Type', 'image/png');
        return reply.send(png);
      } catch (err: unknown) {
        // Fallback: render a minimal error PNG (no internal error details on the image)
        app.log.error(err);
        const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <rect width="${width}" height="${height}" fill="#fff"/>
        <text x="${width / 2}" y="${height / 2}" font-family="sans-serif" font-size="32" fill="#111" text-anchor="middle">Service temporarily unavailable</text>
      </svg>`;
        png = await sharp(Buffer.from(fallbackSvg)).rotate(rotateDeg).grayscale().removeAlpha().toColourspace('b-w').png().toBuffer();
        reply.header('Content-Type', 'image/png');
        return reply.send(png);
      }
    },
  );
}

/** Render result: SVG string + whether PNG/weather side-effects may be cached. */
async function renderSvg(
  width: number,
  height: number,
  params: ScreensaverQuery,
): Promise<{ svg: string; cacheable: boolean }> {
  const mockMode = params.mock;

  // Resolve the display name + adm2. Prefer explicit query params (backward
  // compat); otherwise reverse-lookup from locationId via cities.json so the
  // URL can carry only locationId and still render the correct header.
  let displayName = params.locationName || '';
  let displayAdm2 = params.locationAdm2 || '';
  if (params.locationId && ID_TO_NAME.has(params.locationId)) {
    const m = ID_TO_NAME.get(params.locationId)!;
    if (!displayName) displayName = m.name;
    if (!displayAdm2) displayAdm2 = m.adm2;
  }

  let weather;
  let cacheable = true;
  if (mockMode) {
    // Preview mode: use mock data without calling the weather API.
    // Override the mock location fields with the resolved selection so the
    // header region line reflects the user's settings.
    weather = getMockWeatherData();
    if (displayName) weather.current.locationName = displayName;
    if (displayAdm2) weather.current.locationAdm2 = displayAdm2;
  } else {
    const reqConfig = params.locationName
      ? {
          ...appConfig.weather,
          locationName: params.locationName,
          locationAdm2: params.locationAdm2 || '',
          locationAdm1: params.locationAdm1 || '',
        }
      : appConfig.weather;

    // Prefer Location_ID from the city list; weather is always fetched by ID
    // (query locationId or server default). Display names only affect the header.
    const locationId = params.locationId || undefined;

    // Cache weather under a location-specific key (prefer locationId when present).
    const weatherCacheKey = locationId
      ? `weather:id:${locationId}`
      : `weather:default:${reqConfig.locationId}`;

    weather = weatherCache.get(weatherCacheKey);
    if (!weather) {
      try {
        weather = await fetchWeatherData(reqConfig, {
          locationId,
          displayName: displayName || undefined,
          displayAdm2: displayAdm2 || undefined,
        });
        weatherCache.set(weatherCacheKey, weather);
      } catch (err) {
        // API failure: serve labeled mock, but do NOT cache under the real key
        // (avoids sticking on fake weather for the full TTL after a blip).
        console.error('Weather fetch failed, using fallback mock:', err);
        weather = getMockWeatherData();
        weather.isFallback = true;
        if (displayName) weather.current.locationName = displayName;
        if (displayAdm2) weather.current.locationAdm2 = displayAdm2;
        cacheable = false;
      }
    }
  }

  const now = new Date();
  const calendar = buildCalendarData(now, appConfig.render.timezone);

  // Determine night mode
  const nightPref = params.night ?? appConfig.render.nightMode;
  // displayTag is a hex bitmask (0–F): bit0 = show adm2, bit1 = show 区/县/市
  // suffix. Accept hex ("3", "0x3"); default 0x3 (both on). bits 2–3 reserved.
  const dtRaw = params.displayTag;
  const dtParsed = dtRaw == null || dtRaw === '' ? NaN : parseInt(String(dtRaw), 16);
  const displayTag = Number.isNaN(dtParsed) ? 0x3 : Math.max(0, Math.min(0xF, dtParsed));

  const svg = renderScreensaverSvg(weather, calendar, width, height, nightPref, displayTag);
  return { svg, cacheable };
}
