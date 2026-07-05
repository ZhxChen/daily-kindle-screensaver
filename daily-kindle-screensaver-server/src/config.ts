import dotenv from 'dotenv';
import type { WeatherConfig, RenderConfig } from './types.js';
dotenv.config();

function envStr(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function envNum(key: string, fallback: number): number {
  const v = process.env[key];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export interface AppConfig {
  port: number;
  host: string;
  weather: WeatherConfig;
  render: RenderConfig;
  cacheTtlMs: number;
}

function loadAppConfig(): AppConfig {
  const kindleWidth = envNum('KINDLE_WIDTH', 1680);
  const kindleHeight = envNum('KINDLE_HEIGHT', 1264);
  const clampedW = Math.max(400, Math.min(2500, kindleWidth));
  const clampedH = Math.max(400, Math.min(2500, kindleHeight));

  return {
    port: envNum('PORT', 3000),
    host: envStr('HOST', '0.0.0.0'),
    weather: {
      apiKey: envStr('QWEATHER_API_KEY', ''),
      apiHost: envStr('QWEATHER_API_HOST', 'devapi.qweather.com'),
      locationId: envStr('QWEATHER_LOCATION_ID', '101210910'),
      locationName: envStr('QWEATHER_LOCATION_NAME', 'Jindong'),
      locationAdm2: envStr('QWEATHER_LOCATION_ADM2', 'Jinhua'),
      locationAdm1: envStr('QWEATHER_LOCATION_ADM1', 'Zhejiang'),
      range: envStr('QWEATHER_RANGE', 'cn'),
      units: (envStr('QWEATHER_UNITS', 'm') as 'm'),
      lang: envStr('QWEATHER_LANG', 'zh-hans'),
    } as WeatherConfig,
    render: {
      width: clampedW,
      height: clampedH,
      nightMode: (envStr('KINDLE_NIGHT_MODE', 'auto') as 'auto'),
      timezone: envStr('KINDLE_TIMEZONE', 'Asia/Shanghai'),
    } as RenderConfig,
    cacheTtlMs: envNum('CACHE_TTL_SECONDS', 60) * 1000,
  };
}

export const appConfig = loadAppConfig();

/** Validate dimensions from query params, falls back to config defaults. */
export function resolveQueryDimensions(
  w?: number, h?: number
): { width: number; height: number } {
  const width = w && Number.isFinite(w)
    ? Math.max(400, Math.min(2500, w))
    : appConfig.render.width;
  const height = h && Number.isFinite(h)
    ? Math.max(400, Math.min(2500, h))
    : appConfig.render.height;
  return { width, height };
}
