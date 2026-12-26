import { locationIdPattern } from './queryParams.js';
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

function parseUnits(raw: string): 'm' | 'i' {
  if (raw === 'm' || raw === 'i') return raw;
  throw new Error(`[config] Invalid QWEATHER_UNITS="${raw}"; expected "m" or "i"`);
}

/** Accept off | on | auto | HH-HH (e.g. 22-06). */
function parseNightMode(raw: string): string {
  if (raw === 'off' || raw === 'on' || raw === 'auto') return raw;
  if (/^(?:[01]?\d|2[0-3])-(?:[01]?\d|2[0-3])$/.test(raw)) return raw;
  throw new Error(
    `[config] Invalid KINDLE_NIGHT_MODE="${raw}"; expected "off", "on", "auto", or an HH-HH range`,
  );
}

function parseLocationId(raw: string, fallback: string): string {
  if (locationIdPattern.test(raw)) return raw;
  if (raw) {
    console.warn(`[config] Invalid QWEATHER_LOCATION_ID="${raw}", falling back to "${fallback}"`);
  }
  return fallback;
}

export interface AppConfig {
  port: number;
  host: string;
  weather: WeatherConfig;
  render: RenderConfig;
  cacheTtlMs: number;
  stalePngMs: number;
  /** Max entries for in-memory weather + PNG caches (each). */
  cacheMaxEntries: number;
  trustProxy: boolean;
}

function loadAppConfig(): AppConfig {
  const kindleWidth = envNum('KINDLE_WIDTH', 1680);
  const kindleHeight = envNum('KINDLE_HEIGHT', 1264);
  const clampedW = Math.max(400, Math.min(2500, kindleWidth));
  const clampedH = Math.max(400, Math.min(2500, kindleHeight));
  const trustProxyRaw = envStr('TRUST_PROXY', 'true').toLowerCase();

  return {
    port: envNum('PORT', 3000),
    host: envStr('HOST', '0.0.0.0'),
    weather: {
      apiKey: envStr('QWEATHER_API_KEY', ''),
      apiHost: envStr('QWEATHER_API_HOST', 'devapi.qweather.com'),
      locationId: parseLocationId(envStr('QWEATHER_LOCATION_ID', '101210910'), '101210910'),
      locationName: envStr('QWEATHER_LOCATION_NAME', 'Jindong'),
      locationAdm2: envStr('QWEATHER_LOCATION_ADM2', 'Jinhua'),
      locationAdm1: envStr('QWEATHER_LOCATION_ADM1', 'Zhejiang'),
      range: envStr('QWEATHER_RANGE', 'cn'),
      units: parseUnits(envStr('QWEATHER_UNITS', 'm')),
      lang: envStr('QWEATHER_LANG', 'zh-hans'),
    },
    render: {
      width: clampedW,
      height: clampedH,
      nightMode: parseNightMode(envStr('KINDLE_NIGHT_MODE', 'auto')),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    },
    cacheTtlMs: Math.max(0, envNum('CACHE_TTL_SECONDS', 60)) * 1000,
    stalePngMs: Math.max(0, envNum('PNG_STALE_SECONDS', 3600)) * 1000,
    cacheMaxEntries: Math.max(8, envNum('CACHE_MAX_ENTRIES', 128)),
    trustProxy: trustProxyRaw !== '0' && trustProxyRaw !== 'false',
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
