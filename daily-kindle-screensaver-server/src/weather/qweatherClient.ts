import type { WeatherConfig } from '../types.js';
import { appConfig } from '../config.js';



export interface QWeatherNow {
  temp: string;
  feelsLike: string;
  icon: string;
  text: string;
  windScale: string;
  windDir: string;
  windSpeed: string;
  humidity: string;
  pressure: string;
  obsTime: string;
}

export interface QWeatherHourlyItem {
  fxTime: string;
  temp: string;
  icon: string;
  text: string;
}

export interface QWeatherDailyItem {
  fxDate: string;
  tempMax: string;
  tempMin: string;
}

export interface QWeatherSun {
  sunrise: string;
  sunset: string;
}

export interface QWeatherMoonPhase {
  value: string;
  name: string;
}



function buildWeatherUrl(config: WeatherConfig, path: string, locationId: string, extraParams = ''): string {
  // locationId is expected to be pre-validated alphanumeric text; still encode for defense in depth.
  const loc = encodeURIComponent(locationId);
  const lang = encodeURIComponent(config.lang);
  const unit = encodeURIComponent(config.units);
  return `https://${config.apiHost}/v7/${path}?location=${loc}&lang=${lang}&unit=${unit}${extraParams}`;
}

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;

async function request<T>(url: string, apiKey: string): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: {
          'X-QW-Api-Key': apiKey,
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!resp.ok) {
        const text = await resp.text().catch(() => 'unknown');
        throw new Error(`QWeather API error ${resp.status}: ${text.slice(0, 200)}`);
      }

      const data = (await resp.json()) as any;
      if (data.code !== '200') {
        throw new Error(`QWeather response error code ${data.code}`);
      }

      return data as T;
    } catch (err) {
      lastErr = err;
      // Only retry on transient network errors (DNS failure, connection refused, etc.).
      // Do NOT retry on HTTP-level errors (4xx/5xx) or API logic errors.
      const isTransient = err instanceof TypeError && err.message === 'fetch failed';
      if (isTransient && attempt < MAX_RETRIES) {
        console.error(`QWeather request failed (attempt ${attempt + 1}/${MAX_RETRIES + 1}), retrying in ${RETRY_DELAY_MS}ms...`, err);
        await new Promise<void>(r => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}



export async function fetchWeatherNow(locationId: string, config?: WeatherConfig): Promise<QWeatherNow> {
  const cfg = config ?? appConfig.weather;
  const url = buildWeatherUrl(cfg, 'weather/now', locationId);
  const data = await request<{ now: QWeatherNow }>(url, cfg.apiKey);
  return data.now;
}

export async function fetchHourlyForecast(locationId: string, config?: WeatherConfig): Promise<QWeatherHourlyItem[]> {
  const cfg = config ?? appConfig.weather;
  const url = buildWeatherUrl(cfg, 'weather/24h', locationId);
  const data = await request<{ hourly: QWeatherHourlyItem[] }>(url, cfg.apiKey);
  return data.hourly;
}

export async function fetchDailyForecast(locationId: string, config?: WeatherConfig): Promise<QWeatherDailyItem[]> {
  const cfg = config ?? appConfig.weather;
  const url = buildWeatherUrl(cfg, 'weather/3d', locationId);
  const data = await request<{ daily: QWeatherDailyItem[] }>(url, cfg.apiKey);
  return data.daily ?? [];
}

export async function fetchSunData(locationId: string, dateStr: string, config?: WeatherConfig): Promise<QWeatherSun> {
  const cfg = config ?? appConfig.weather;
  const url = buildWeatherUrl(cfg, 'astronomy/sun', locationId, `&date=${dateStr}`);
  return request<QWeatherSun>(url, cfg.apiKey);
}

export async function fetchMoonData(locationId: string, dateStr: string, config?: WeatherConfig): Promise<QWeatherMoonPhase> {
  const cfg = config ?? appConfig.weather;
  const url = buildWeatherUrl(cfg, 'astronomy/moon', locationId, `&date=${dateStr}`);
  const data = await request<{ moonPhase: QWeatherMoonPhase[] }>(url, cfg.apiKey);
  const phase = data.moonPhase?.[0];
  if (!phase) {
    throw new Error('Moon phase data not found');
  }
  return phase;
}
