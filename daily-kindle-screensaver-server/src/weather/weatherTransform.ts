import type { WeatherConfig, CurrentWeather, ForecastItem, WeatherData } from '../types.js';
import { appConfig } from '../config.js';
import {
  fetchWeatherNow,
  fetchHourlyForecast,
  fetchDailyForecast,
  fetchSunData,
  fetchMoonData,
} from './qweatherClient.js';
import { localDateISO, parseTodayTemperature } from './todayTemperature.js';

function isQWeatherNightIcon(code: number): boolean {
  return (code >= 150 && code <= 199) || (code >= 350 && code <= 399) || (code >= 450 && code <= 499);
}



export async function fetchWeatherData(
  configOverride?: WeatherConfig,
  opts?: { locationId?: string; displayName?: string; displayAdm2?: string },
): Promise<WeatherData> {
  try {
    const cfg = configOverride ?? appConfig.weather;

    // Resolve Location_ID: prefer query/opts locationId (from cities.json);
    // otherwise use the server default from env. Display names are independent
    // of the weather API call (header only).
    let locationId: string;
    let locationName: string;
    let locationAdm2: string;
    const timezoneOffset = 28800; // +08:00 default; QWeather fx times are ISO with offset

    if (opts?.locationId) {
      locationId = opts.locationId;
      locationName = opts.displayName || cfg.locationName;
      locationAdm2 = opts.displayAdm2 || '';
    } else {
      locationId = cfg.locationId;
      locationName = opts?.displayName || cfg.locationName;
      locationAdm2 = opts?.displayAdm2 || cfg.locationAdm2 || '';
    }

    // Format date to yyyyMMdd
    const now = new Date();
    const dateStr = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');

    const dailyPromise = fetchDailyForecast(locationId, cfg).catch((err) => {
      console.warn('Daily forecast unavailable, skip todayTemperature', err);
      return null;
    });

    // Fetch all weather and astronomy endpoints in parallel. Daily forecast is
    // intentionally isolated so its failure does not break the screensaver.
    const [nowRaw, forecastRaw, sunRaw, moonRaw, dailyRaw] = await Promise.all([
      fetchWeatherNow(locationId, cfg),
      fetchHourlyForecast(locationId, cfg),
      fetchSunData(locationId, dateStr, cfg),
      fetchMoonData(locationId, dateStr, cfg),
      dailyPromise,
    ]);

    const displayLocation = locationAdm2 && locationAdm2 !== locationName
      ? `${locationName} · ${locationAdm2}`
      : locationName;

    const currentWeather: CurrentWeather = {
      location: displayLocation,
      locationName,
      locationAdm2,
      description: nowRaw.text,
      temp: Math.round(Number(nowRaw.temp)),
      feelsLike: Math.round(Number(nowRaw.feelsLike)),
      humidity: Number(nowRaw.humidity),
      windSpeed: nowRaw.windScale,
      windDir: nowRaw.windDir,
      pressure: Number(nowRaw.pressure),
      iconCode: Number(nowRaw.icon),
      sunrise: new Date(sunRaw.sunrise),
      sunset: new Date(sunRaw.sunset),
      moonPhaseValue: Number(moonRaw.value),
      moonPhaseName: moonRaw.name,
      timezoneOffset,
      updatedAt: new Date(nowRaw.obsTime),
    };

    // Keep the full 24h hourly series — the render layer picks 5 items spaced by
  // the displayTag-encoded interval (1–4h), so it may index up to 4*4=16.
  const forecast: ForecastItem[] = forecastRaw.slice(0, 24).map((item) => {
      const code = Number(item.icon);
      return {
        time: new Date(item.fxTime),
        temp: Math.round(Number(item.temp)),
        description: item.text,
        iconCode: code,
        isDay: !isQWeatherNightIcon(code),
      };
    });

    return {
      current: currentWeather,
      todayTemperature: parseTodayTemperature(dailyRaw ?? undefined),
      forecast,
      forecastType: 'hour',
    };
  } catch (err) {
    console.error('Error fetching QWeather data:', err);
    throw err;
  }
}

/** Build a 24-hour mock forecast so the preview can fill 5 slots at any
 *  displayTag-encoded interval (1–4h, max index 16). Simple diurnal curve
 *  with rotating conditions — values are illustrative, not realistic. */
function buildMockHourlyForecast(now: Date): ForecastItem[] {
  const descs = ['晴', '多云', '少云', '阴'];
  const icons = [100, 101, 102, 104];
  const hourMs = 3600000;
  // Snap the start to the next whole hour so every mock slot lands on HH:00,
  // matching QWeather's 24h hourly forecast whose fxTime is always top-of-hour.
  // Without this, mock times carry now's minutes (e.g. 14:35, 15:35…) and only
  // the real-API path renders integer hours.
  const baseHour = new Date(now);
  baseHour.setMinutes(0, 0, 0);
  const start = baseHour.getTime() + hourMs;
  return Array.from({ length: 24 }, (_, i) => {
    const t = new Date(start + i * hourMs);
    const hour = t.getHours();
    // Diurnal temperature curve: trough ~05:00, peak ~15:00, base 22°C, ±8°C.
    const temp = Math.round(22 + 8 * Math.sin(((hour - 9) / 24) * Math.PI * 2));
    const isDay = hour >= 6 && hour < 18;
    return {
      time: t,
      temp,
      description: descs[i % descs.length],
      iconCode: icons[i % icons.length],
      isDay,
    };
  });
}

/** Create a simple placeholder/mock weather for development or fallback. */
export function getMockWeatherData(): WeatherData {
  const now = new Date();
  const sunrise = new Date(now);
  sunrise.setHours(4, 52, 0, 0);
  const sunset = new Date(now);
  sunset.setHours(19, 3, 0, 0);

  return {
    current: {
      location: '金华',
      locationName: '金华',
      locationAdm2: '金华',
      description: '晴',
      temp: 27,
      feelsLike: 29,
      humidity: 62,
      windSpeed: '3',
      windDir: '东南',
      pressure: 1008,
      iconCode: 100,
      sunrise,
      sunset,
      moonPhaseValue: 0.5,
      moonPhaseName: '望月',
      timezoneOffset: 28800,
      updatedAt: now,
    },
    todayTemperature: {
      date: localDateISO(now),
      tempMax: 31,
      tempMin: 24,
    },
    forecast: buildMockHourlyForecast(now),
    forecastType: 'hour',
  };
}
