import type { TodayTemperature } from '../types.js';

export function localDateISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseTodayTemperature(
  daily: Array<{ fxDate?: string; tempMax?: string; tempMin?: string }> | null | undefined,
  now = new Date(),
): TodayTemperature | undefined {
  if (!Array.isArray(daily) || daily.length === 0) {
    return undefined;
  }

  const today = daily.find((item) => item?.fxDate === localDateISO(now)) ?? daily[0];
  if (!today || typeof today.fxDate !== 'string' || today.fxDate.length === 0) {
    return undefined;
  }

  const tempMax = Math.round(Number(today.tempMax));
  const tempMin = Math.round(Number(today.tempMin));
  if (!Number.isFinite(tempMax) || !Number.isFinite(tempMin) || tempMax < tempMin) {
    return undefined;
  }

  return {
    date: today.fxDate,
    tempMax,
    tempMin,
  };
}
