import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { appConfig, resolveQueryDimensions } from './config.js';
import { fetchWeatherData, getMockWeatherData } from './weather/weatherTransform.js';
import { buildCalendarData } from './calendar/calendarTransform.js';
import { renderScreensaverSvg } from './render/renderScreensaverSvg.js';
import { layout } from './render/layouts.js';
import { Profiles, defaults, validate, type Profile } from './profiles.js';
import { statelessTemplates, templates } from './templates.js';
import { News, fetchFeed, type Article } from './news.js';
import { Summaries } from './summary.js';
import { localDay } from './countdowns.js';
import { MemoryCache } from './cache/memoryCache.js';
import {
  parseScreensaverQuery,
  screensaverQuerySchema,
  type ScreensaverQuery,
  type ScreensaverQueryInput,
} from './queryParams.js';
import type { WeatherData } from './types.js';
import sharp from 'sharp';

/** Thrown when the weather API fails after all retries — the image should not be refreshed. */
class WeatherUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WeatherUnavailableError';
  }
}

const pendingWeather = new Map<string, Promise<WeatherData>>();
const weatherCache = new MemoryCache<WeatherData>(
  appConfig.cacheTtlMs,
  60_000,
  appConfig.cacheMaxEntries,
);
const pngCache = new MemoryCache<Buffer>(
  appConfig.cacheTtlMs,
  60_000,
  appConfig.cacheMaxEntries,
  appConfig.stalePngMs,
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

  const dir = process.env.DATA_DIR || './data';
  const profiles = new Profiles(dir);
  const news = new News();
  const summaries = new Summaries(dir);
  const authorized = (req: FastifyRequest) => !process.env.ADMIN_TOKEN ||
    req.headers.authorization === 'Bearer ' + process.env.ADMIN_TOKEN;
  app.get('/api/profiles', async (_, reply) => reply.header('Cache-Control', 'no-store').send({
    profiles: profiles.all, templates, statelessTemplates: Object.keys(statelessTemplates),
    aiConfigured: !!process.env.OPENAI_API_KEY,
    adminAuthEnabled: !!process.env.ADMIN_TOKEN,
  }));
  for (const method of ['PUT', 'DELETE'] as const) {
    app.route<{ Params: { profile: string } }>({ method, url: '/api/profiles/:profile',
      handler: async (req, reply) => {
        if (!authorized(req)) return reply.code(401).send({ error: '管理令牌无效' });
        const name = req.params.profile;
        try {
          const result = profiles.change(name, method === 'PUT' ? req.body ?? {} : undefined);
          pngCache.deletePrefix(name + ':');
          return result ?? { ok: true };
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code) return reply.code(500).send({ error: '无法保存配置' });
          return reply.code(400).send({ error: (err as Error).message });
        }
      },
    });
  }
  app.post<{ Body: { url: string } }>('/api/rss/test', async (req, reply) => {
    if (!authorized(req)) return reply.code(401).send({ error: '管理令牌无效' });
    const start = Date.now();
    try {
      const items = (await fetchFeed(req.body?.url)).slice(0, 3).map(({ title, summary }) => ({ title, summary }));
      return { items, elapsedMs: Date.now() - start };
    } catch (error) {
      const message = (error as Error).message;
      return reply.code(400).send({ elapsedMs: Date.now() - start,
        error: /^(禁止访问私网|仅支持 HTTP 或 HTTPS|RSS 超过 2 MB|重定向超过 3 次)$/.test(message)
          ? message : '抓取失败，请检查地址、响应格式或超时' });
    }
  });

  async function respond(reply: FastifyReply, params: ScreensaverQuery, png: boolean,
    saved?: Profile, name = '', draft = false, long = false) {
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    reply.header('Pragma', 'no-cache').header('Expires', '0');
    const p = { ...(saved ?? defaults(params.template ?? 'classic')) };
    const { width, height } = resolveQueryDimensions(saved?.width ?? params.width, saved?.height ?? params.height);
    const portrait = p.orientation === 'portrait';
    // Preserve explicit dimensions for legacy callers without a template.
    const swap = (saved || params.template) && (portrait ? width > height : height > width);
    p.width = swap ? height : width;
    p.height = swap ? width : height;
    if (!saved) {
      p.night = params.night ?? p.night;
      p.displayTag = params.displayTag ?? p.displayTag;
    }
    const now = new Date();
    const key = imageKey(name, p.configVersion, params, now);
    const cached = png && !draft && pngCache.get(key);
    if (cached) return reply.type('image/png').send(cached);
    try {
      const weather = await labeledWeather(params, saved?.locationId);
      const calendar = buildCalendarData(now, appConfig.render.timezone);
      let articles: Article[] = [];
      if (p.template.startsWith('weather-news')) {
        articles = params.mock ? mockNews(p, long) :
          await summaries.apply(await news.read(p.news), p.news.aiSummary && p.news.summaryLines > 0);
      }
      const svg = !saved && !params.template
        ? renderScreensaverSvg(weather, calendar, width, height, p.night, parseInt(p.displayTag, 16))
        : layout(weather, calendar, p, articles);
      if (!png) return reply.type('image/svg+xml; charset=utf-8').send(svg);
      const buffer = await sharp(Buffer.from(svg)).rotate(portrait || params.norotate ? 0 : 270)
        .grayscale().removeAlpha().toColourspace('b-w').png().toBuffer();
      if (!draft && (!saved || profiles.get(name) === saved)) pngCache.set(key, buffer);
      return reply.type('image/png').send(buffer);
    } catch (err) {
      if (err instanceof WeatherUnavailableError) {
        const stale = png && !draft && pngCache.get(key, true);
        if (stale) return reply.header('X-Weather-Status', 'stale').type('image/png').send(stale);
        return reply.code(503).send(err.message);
      }
      app.log.error(err);
      return reply.code(500).send('Screensaver rendering failed');
    }
  }

  for (const png of [true, false]) {
    const path = png ? '/screensaver.png' : '/preview.svg';
    app.get<{ Querystring: ScreensaverQueryInput }>(path, { schema: { querystring: screensaverQuerySchema } },
      async (req, reply) => respond(reply, parseScreensaverQuery(req.query), png));
    app.get<{ Params: { profile: string }; Querystring: ScreensaverQueryInput }>('/p/:profile' + path,
      async (req, reply) => {
        const name = req.params.profile;
        const p = profiles.get(name);
        if (!p) return reply.code(404).send({ error: '档位不存在' });
        const { mock, norotate } = req.query;
        return respond(reply, parseScreensaverQuery({ mock, norotate }), png, p, name);
      });
    app.post<{ Querystring: { mock?: string; long?: string } }>('/api/preview.' + (png ? 'png' : 'svg'),
      async (req, reply) => {
        const mock = req.query.mock === '1';
        let p: Profile;
        try { p = validate({ ...req.body as object, configVersion: 1 }); }
        catch { return reply.code(400).send({ error: '请检查档位、倒数日与 RSS 参数' }); }
        // A live draft with user-supplied feeds can perform the same requests as /api/rss/test.
        if (!mock && p.template.startsWith('weather-news') && p.news.feeds.some(f => f.enabled !== false)
            && !authorized(req)) return reply.code(401).send({ error: '管理令牌无效' });
        return respond(reply, { mock, norotate: true }, png, p, '', true, req.query.long === '1');
      });
  }
}

export function imageKey(name: string, version: number, params: ScreensaverQuery, now: Date) {
  return name + ':' + JSON.stringify([localDay(now), version, params]);
}

function mockNews(p: Profile, long: boolean): Article[] {
  const stories = [
    ['文化', '城市图书馆周末延时开放，新增夜间自习座位',
      '本周六起，市图书馆总馆周末闭馆时间从下午六点延至晚上九点。二楼阅览室新增三百个自习座位，读者可提前一天预约。少儿馆仍按原时间开放，夜间还书可使用东门外的自助设备。'],
    ['城市', '沿江步道新增三处观景台',
      '滨江公园北段完成改造，沿线三处观景台今天向市民开放。新建的两公里无障碍坡道连接地铁站和亲水平台，沿途增设十二处饮水点。汛期水位上涨时，低处步道将临时关闭，游客可从堤顶绕行。'],
    ['阅读', '社区书展开幕，旧书换阅持续一周',
      '全市二十家社区书屋联合举办春季书展，首批上架图书超过一万册。居民可携带闲置图书到场交换，每人每天最多换取五本。活动结束后，剩余书籍将分类送往六所乡村学校，补充班级图书角。'],
    ['交通', '周末增开六趟市郊列车',
      '铁路部门将在周六和周日增开六趟市郊列车，重点覆盖上午进城和傍晚返程时段。增开列车沿途停靠四站，最短发车间隔缩至十五分钟。车站同步调整公交接驳时间，末班车延后半小时发车。'],
    ['艺术', '城市摄影展首次展出百年前街景',
      '市美术馆新展选取一百二十组老照片与当代摄影作品，以相同视角记录老城街巷、码头和市场的变化。展厅提供口述史录音和街区地图，观众可免费入场。展览持续六周，每周一闭馆。'],
  ];
  return stories.slice(0, p.news.limit).map(([tag, title, summary], i) => ({
    title: long ? title + ' · 超长新闻标题与 Kindle 阅读排版测试'.repeat(5) : title,
    summary: summary.repeat(long ? 5 : 1),
    publishedAt: ['09:42', '09:15', '08:37', '07:55', '07:20'][i],
    link: '', guid: '', tag: p.news.feeds[i % p.news.feeds.length]?.tag || tag,
  }));
}

// Share only upstream results. Each render applies its own display labels.
async function getWeather(locationId: string): Promise<WeatherData> {
  if (!appConfig.weather.apiKey) throw new WeatherUnavailableError('Weather API key missing');
  const cached = weatherCache.get(locationId);
  if (cached) return cached;

  const pending = pendingWeather.get(locationId);
  if (pending) return pending;
  const request = fetchWeatherData({ ...appConfig.weather, locationId })
    .then(weather => {
      weatherCache.set(locationId, weather);
      return weather;
    })
    .catch(() => {
      throw new WeatherUnavailableError('Weather data unavailable for location ' + locationId);
    })
    .finally(() => pendingWeather.delete(locationId));
  pendingWeather.set(locationId, request);
  return request;
}

async function labeledWeather(params: ScreensaverQuery, id?: string): Promise<WeatherData> {
  const locationId = id ?? params.locationId ?? appConfig.weather.locationId;
  const data = params.mock ? getMockWeatherData() : await getWeather(locationId);
  const city = (id ?? params.locationId) ? ID_TO_NAME.get(locationId) : undefined;
  const locationName = params.locationName ?? city?.name ??
    ((id ?? params.locationId) ? locationId : appConfig.weather.locationName);
  const locationAdm2 = params.locationAdm2 ?? city?.adm2 ??
    ((id ?? params.locationId) || params.locationName ? '' : appConfig.weather.locationAdm2);
  return {
    ...data,
    current: { ...data.current, locationName, locationAdm2 },
  };
}
