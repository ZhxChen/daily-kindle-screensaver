import type { CalendarData, CalendarDay } from '../types.js';
import { solarToLunar, getShortLunarDay, getSolarTermName } from './lunar.js';


const WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function buildCalendarData(now: Date, _timezone: string): CalendarData {
  // Local calendar fields use the Node process/system timezone. Docker users
  // can select it with the standard TZ environment variable.
  // The timezone argument is kept for API stability / future explicit conversion.
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-based
  const weekday = WEEKDAY_NAMES[now.getDay()];

  const lunar = solarToLunar(now);

  // First day of month
  const firstDay = new Date(year, now.getMonth(), 1);
  const startDow = firstDay.getDay(); // 0=Sun
  // Convert to Monday-based: 0=Mon, 6=Sun
  const startDowMon = startDow === 0 ? 6 : startDow - 1;

  // Days in month
  const daysInMonth = new Date(year, now.getMonth() + 1, 0).getDate();

  // Days in previous month (for filler cells)
  const prevMonthDays = new Date(year, now.getMonth(), 0).getDate();

  const days: CalendarDay[] = [];

  // Previous month filler
  for (let i = 0; i < startDowMon; i++) {
    const d = prevMonthDays - startDowMon + 1 + i;
    const date = new Date(year, now.getMonth() - 1, d);
    days.push({
      solarDay: d,
      lunarDay: getShortLunarDay(date),
      isCurrentMonth: false,
      isToday: false,
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, now.getMonth(), d);
    const term = getSolarTermName(date);
    days.push({
      solarDay: d,
      lunarDay: term || getShortLunarDay(date),
      isCurrentMonth: true,
      isToday: d === now.getDate(),
      isSolarTerm: !!term,
    });
  }

  // Next month filler (to complete the grid, at most 6 rows = 42 cells)
  const remaining = 42 - days.length;
  for (let d = 1; d <= remaining; d++) {
    const date = new Date(year, now.getMonth() + 1, d);
    days.push({
      solarDay: d,
      lunarDay: getShortLunarDay(date),
      isCurrentMonth: false,
      isToday: false,
    });
  }

  return {
    today: now,
    year,
    month,
    weekday,
    lunarYear: `${lunar.yearName}${lunar.animal}`,
    lunarMonth: lunar.monthName,
    lunarDay: lunar.dayName,
    days,
  };
}
