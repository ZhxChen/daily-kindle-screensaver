import type { WeatherConfig, CurrentWeather, ForecastItem, WeatherData } from '../types.js';
import { appConfig } from '../config.js';
import {
  fetchWeatherNow,
  fetchHourlyForecast,
  fetchSunData,
  fetchMoonData,
} from './qweatherClient.js';

function isQWeatherNightIcon(code: number): boolean {
  return (code >= 150 && code <= 199) || (code >= 350 && code <= 399) || (code >= 450 && code <= 499);
}



export async function fetchWeatherData(
  configOverride?: WeatherConfig,
  opts?: { locationId?: string; displayName?: string; displayAdm2?: string },
): Promise<WeatherData> {
  try {
    const cfg = configOverride ?? appConfig.weather;

    // Resolve the Location_ID. If the caller already has one (from the city
    // list JSON), skip the GeoAPI lookup entirely — saves an API call and a
    // failure point. Otherwise fall back to the GeoAPI city lookup.
    let locationId: string;
    let locationName: string;
    let locationAdm2: string;
    let timezoneOffset = 28800; // default +08:00; only the GeoAPI path overrides this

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

    // 2. Fetch all weather and astronomy endpoints in parallel
    const [nowRaw, forecastRaw, sunRaw, moonRaw] = await Promise.all([
      fetchWeatherNow(locationId, cfg),
      fetchHourlyForecast(locationId, cfg),
      fetchSunData(locationId, dateStr, cfg),
      fetchMoonData(locationId, dateStr, cfg),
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

    const forecast: ForecastItem[] = forecastRaw.slice(0, 5).map((item) => {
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
      forecast,
      forecastType: 'hour',
    };
  } catch (err) {
    console.error('Error fetching QWeather data:', err);
    throw err;
  }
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
    forecast: [
      { time: new Date(now.getTime() + 3 * 3600000), temp: 28, description: '晴', iconCode: 100, isDay: true },
      { time: new Date(now.getTime() + 6 * 3600000), temp: 31, description: '多云', iconCode: 101, isDay: true },
      { time: new Date(now.getTime() + 9 * 3600000), temp: 30, description: '少云', iconCode: 102, isDay: true },
      { time: new Date(now.getTime() + 12 * 3600000), temp: 27, description: '阵雨', iconCode: 300, isDay: false },
      { time: new Date(now.getTime() + 24 * 3600000), temp: 28, tempMin: 25, tempMax: 31, description: '阴', iconCode: 104, isDay: false },
    ],
    forecastType: 'hour',
  };
}
