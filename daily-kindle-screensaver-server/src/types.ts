export interface WeatherConfig {
  apiKey: string;
  apiHost: string;
  locationId: string;
  locationName: string;
  locationAdm2?: string;
  locationAdm1?: string;
  range: string;
  units: 'm' | 'i';
  lang: string;
}

export interface RenderConfig {
  width: number;
  height: number;
  /** off | on | auto | HH-HH (e.g. 22-06) */
  nightMode: string;
  timezone: string;
}

export interface CurrentWeather {
  locationName?: string;
  locationAdm2?: string;
  description: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: string;
  windDir: string;
  pressure: number;
  iconCode: number;
  sunrise: Date;
  sunset: Date;
  moonPhaseValue: number;
  moonPhaseName: string;
  timezoneOffset: number;
  updatedAt: Date;
}

export interface ForecastItem {
  time: Date;
  temp: number;
  tempMin?: number;
  tempMax?: number;
  description: string;
  iconCode: number;
  isDay: boolean;
}

export interface TodayTemperature {
  date: string;
  tempMax: number;
  tempMin: number;
}

export interface WeatherData {
  temperatureUnit: '°C' | '°F';
  current: CurrentWeather;
  todayTemperature?: TodayTemperature;
  forecast: ForecastItem[];
  forecastType: 'hour' | 'daily';
}

export interface CalendarDay {
  solarDay: number;
  lunarDay: string;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSolarTerm?: boolean;
}

export interface CalendarData {
  today: Date;
  year: number;
  month: number;
  weekday: string;
  lunarYear: string;
  lunarMonth: string;
  lunarDay: string;
  days: CalendarDay[];
}

export interface ScreensaverData {
  weather: WeatherData;
  calendar: CalendarData;
  theme: 'light' | 'dark';
}
