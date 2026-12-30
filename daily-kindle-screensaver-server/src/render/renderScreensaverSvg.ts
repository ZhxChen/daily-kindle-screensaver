import type { WeatherData, CalendarData } from '../types.js';
import { renderWeatherSvg, renderSunriseSvg, renderSunsetSvg, renderMoonPhaseSvg } from '../weather/weatherIcons.js';
import { isNightMode } from '../weather/astronomy.js';
import { resolveTheme } from './theme.js';
import { esc, fs, fmtTime, scale } from './svgUtils.js';
import { getLeapMonthName, solarToLunar } from '../calendar/lunar.js';

export function renderScreensaverSvg(
  weather: WeatherData,
  calendar: CalendarData,
  width: number,
  height: number,
  nightModePref: string,
  displayTag = 0x3,
): string {
  const sunrise = weather.current.sunrise;
  const sunset = weather.current.sunset;
  const now = calendar.today;
  const isNight = isNightMode(now, sunrise, sunset, nightModePref);
  const theme = resolveTheme(isNight);

  const sx = (v: number) => scale(v, width, 1680);
  const sy = (v: number) => scale(v, height, 1264);
  const f = (px: number) => fs(px, width);

  const lines: string[] = [];

  // Background
  lines.push(`<rect width="${width}" height="${height}" fill="${theme.bg}"/>`);

  // ==========================================
  // HEADER
  // ==========================================
  // Baseline coords at 1680x1264:
  // City X: 56, Y: 104
  // Update X: 56, Y: 137
  // Date X: 1624, Y: 104
  // Lunar X: 1624, Y: 137
  // Header divider at Y: 157, stroke-width: 4
  const headerLineY = sy(157);
  const headerStroke = sx(4);

  // displayTag is a hex bitmask (0–F):
  //   bit 0 (0x1): showAdm2  — also display the prefecture-level city (adm2)
  //   bit 1 (0x2): showSuffix — keep the 区/县/市 suffix on the district name
  //   bits 2–3 (0x4, 0x8): bottom hourly-forecast interval, encoded as
  //     (interval - 1) → 0..3 meaning 1..4 hours between the 5 slots.
  //     Default 0x3 → bits 2–3 = 0 → interval 1h (consecutive hours).
  const hourInterval = ((displayTag >> 2) & 0x3) + 1;
  const townName = locationLabel(weather, displayTag);

  lines.push(`<text x="${sx(56)}" y="${sy(104)}" font-family="sans-serif" font-weight="800" font-size="${f(58)}" fill="${theme.text}">${esc(townName)}</text>`);
  lines.push(`<text x="${sx(56)}" y="${sy(137)}" font-family="sans-serif" font-weight="600" font-size="${f(21)}" fill="${theme.muted}">${esc(`更新 ${fmtTime(weather.current.updatedAt)}`)}</text>`);

  const dateStr = `${String(calendar.year)}年${String(calendar.month)}月${String(calendar.today.getDate())}日 · ${calendar.weekday}`;
  lines.push(`<text x="${sx(1624)}" y="${sy(104)}" font-family="sans-serif" font-weight="800" font-size="${f(34)}" fill="${theme.text}" text-anchor="end">${dateStr}</text>`);
  const lunarTodayStr = `农历${calendar.lunarDay} · ${calendar.lunarYear}年`;
  lines.push(`<text x="${sx(1624)}" y="${sy(137)}" font-family="sans-serif" font-weight="600" font-size="${f(23)}" fill="${theme.muted}" text-anchor="end">${lunarTodayStr}</text>`);

  lines.push(`<line x1="${sx(56)}" y1="${headerLineY}" x2="${sx(1624)}" y2="${headerLineY}" stroke="${theme.line}" stroke-width="${headerStroke}"/>`);

  // ==========================================
  // MIDDLE SECTION (Y: 187 to 890)
  // ==========================================
  // Divider line between weather (left) and calendar (right) at X: 654
  lines.push(`<line x1="${sx(654)}" y1="${sy(187)}" x2="${sx(654)}" y2="${sy(890)}" stroke="${theme.line}" stroke-width="${sx(4)}"/>`);

  // ------------------------------------------
  // LEFT COLUMN: WEATHER (X: 56 to 596)
  // ------------------------------------------
  // Current weather icon at X: 56, Y: 187, size: 200
  const curIconSize = sx(200);
  const curIconX = sx(56);
  const curIconY = sy(187);
  const weatherIconSvg = renderWeatherSvg(weather.current.iconCode, curIconSize);
  lines.push(`<g transform="translate(${curIconX}, ${curIconY})" color="${theme.text}">${weatherIconSvg}</g>`);

  // Temperature number (172px) at X: 284, Y: 347
  // Temperature unit (54px) using tspan with dx=6, dy=-80
  lines.push(`<text x="${sx(284)}" y="${sy(347)}" font-family="sans-serif" fill="${theme.text}">` +
    `<tspan font-weight="900" font-size="${f(172)}">${weather.current.temp}</tspan>` +
    `<tspan font-weight="800" font-size="${f(54)}" dx="${sx(6)}" dy="-${sy(80)}">${weather.temperatureUnit}</tspan>` +
    `</text>`);

  // Weather description at X: 56, Y: 468
  lines.push(`<text x="${sx(56)}" y="${sy(468)}" font-family="sans-serif" font-weight="800" font-size="${f(54)}" fill="${theme.text}">${esc(weather.current.description)}</text>`);

  const today = weather.todayTemperature;
  if (today && Number.isFinite(today.tempMax) && Number.isFinite(today.tempMin)) {
    const temperatureTriangleStroke = sx(3);
    lines.push(`<polygon points="${sx(334)},${sy(447)} ${sx(324)},${sy(465)} ${sx(344)},${sy(465)}" fill="none" stroke="${theme.text}" stroke-width="${temperatureTriangleStroke}" stroke-linejoin="round"/>`);
    lines.push(`<text x="${sx(352)}" y="${sy(468)}" font-family="sans-serif" font-weight="800" font-size="${f(32)}" fill="${theme.text}">${today.tempMax}${weather.temperatureUnit}</text>`);
    lines.push(`<text x="${sx(439)}" y="${sy(468)}" font-family="sans-serif" font-weight="400" font-size="${f(30)}" fill="${theme.dim}">/</text>`);
    lines.push(`<polygon points="${sx(464)},${sy(450)} ${sx(484)},${sy(450)} ${sx(474)},${sy(469)}" fill="none" stroke="${theme.text}" stroke-width="${temperatureTriangleStroke}" stroke-linejoin="round"/>`);
    lines.push(`<text x="${sx(492)}" y="${sy(468)}" font-family="sans-serif" font-weight="800" font-size="${f(32)}" fill="${theme.text}">${today.tempMin}${weather.temperatureUnit}</text>`);
  }

  // Meta grid: 2 columns starting at X: 56, Y: 541 and 595
  const metaY1 = sy(541);
  const metaY2 = sy(595);
  const metaX1 = sx(56);
  const metaX2 = sx(326);
  const mFont = f(32);

  // Col 1, Row 1: feelsLike
  lines.push(`<text x="${metaX1}" y="${metaY1}" font-family="sans-serif" font-weight="700" font-size="${mFont}" fill="${theme.muted}">体感 <tspan font-weight="800" fill="${theme.text}">${weather.current.feelsLike}${weather.temperatureUnit}</tspan></text>`);
  // Col 2, Row 1: humidity
  lines.push(`<text x="${metaX2}" y="${metaY1}" font-family="sans-serif" font-weight="700" font-size="${mFont}" fill="${theme.muted}">湿度 <tspan font-weight="800" fill="${theme.text}">${weather.current.humidity}%</tspan></text>`);
  // Col 1, Row 2: wind
  lines.push(`<text x="${metaX1}" y="${metaY2}" font-family="sans-serif" font-weight="700" font-size="${mFont}" fill="${theme.muted}">${esc(weather.current.windDir)}风 <tspan font-weight="800" fill="${theme.text}">${weather.current.windSpeed} 级</tspan></text>`);
  // Col 2, Row 2: pressure
  lines.push(`<text x="${metaX2}" y="${metaY2}" font-family="sans-serif" font-weight="700" font-size="${mFont}" fill="${theme.muted}">气压 <tspan font-weight="800" fill="${theme.text}">${weather.current.pressure} hPa</tspan></text>`);

  // Astro Block (bottom of weather column): Y: 714 to 890
  // Top divider at Y: 714 (from X: 56 to 596), stroke-width: 4
  lines.push(`<line x1="${sx(56)}" y1="${sy(714)}" x2="${sx(596)}" y2="${sy(714)}" stroke="${theme.line}" stroke-width="${sx(4)}"/>`);

  // Astro Column vertical dividers at X: 236 and 416 (from Y: 744 to 890)
  lines.push(`<line x1="${sx(236)}" y1="${sy(744)}" x2="${sx(236)}" y2="${sy(890)}" stroke="${theme.hair}" stroke-width="${sx(2)}"/>`);
  lines.push(`<line x1="${sx(416)}" y1="${sy(744)}" x2="${sx(416)}" y2="${sy(890)}" stroke="${theme.hair}" stroke-width="${sx(2)}"/>`);

  // Astro items
  const moonPhaseVal = weather.current.moonPhaseValue;
  const astroItems = [
    { label: '日出', value: fmtTime(weather.current.sunrise), icon: renderSunriseSvg(sx(64)) },
    { label: '日落', value: fmtTime(weather.current.sunset), icon: renderSunsetSvg(sx(64)) },
    { label: '月相', value: weather.current.moonPhaseName, icon: renderMoonPhaseSvg(moonPhaseVal, sx(64)) },
  ];
  const astroCenters = [146, 326, 506];

  astroItems.forEach((item, i) => {
    const cx = sx(astroCenters[i]);
    // Icon (64x64) at Y: 744
    lines.push(`<g transform="translate(${cx - sx(32)}, ${sy(744)})" color="${theme.text}">${item.icon}</g>`);
    // Label at Y: 839
    lines.push(`<text x="${cx}" y="${sy(839)}" font-family="sans-serif" font-weight="800" font-size="${f(24)}" fill="${theme.muted}" text-anchor="middle">${item.label}</text>`);
    // Value at Y: 880
    lines.push(`<text x="${cx}" y="${sy(880)}" font-family="sans-serif" font-weight="900" font-size="${f(30)}" fill="${theme.text}" text-anchor="middle">${esc(item.value)}</text>`);
  });

  // ------------------------------------------
  // RIGHT COLUMN: CALENDAR (X: 712 to 1624)
  // ------------------------------------------
  // Subtitle with leap month if present
  const lunar = solarToLunar(now);
  const leapMonth = getLeapMonthName(lunar.year);
  const calSubStr = leapMonth ? `农历${calendar.lunarMonth}月 · 闰${leapMonth}月` : `农历${calendar.lunarMonth}月`;

  // Calendar title (34px, with 26px year) at Y: 221
  lines.push(`<text x="${sx(712)}" y="${sy(221)}" font-family="sans-serif" font-weight="800" font-size="${f(34)}" fill="${theme.text}">` +
    `<tspan font-weight="700" font-size="${f(26)}" fill="${theme.muted}">${calendar.year}年</tspan>${calendar.month}月` +
    `</text>`);
  // Subtitle at Y: 221 (right-aligned)
  lines.push(`<text x="${sx(1624)}" y="${sy(221)}" font-family="sans-serif" font-weight="700" font-size="${f(24)}" fill="${theme.muted}" text-anchor="end">${calSubStr}</text>`);

  // DOW Row: Y: 235, height 38. Line at Y: 273 (thickness 3)
  lines.push(`<line x1="${sx(712)}" y1="${sy(273)}" x2="${sx(1624)}" y2="${sy(273)}" stroke="${theme.line}" stroke-width="${sx(3)}"/>`);
  const dows = ['一', '二', '三', '四', '五', '六', '日'];
  const cellW = 912 / 7;
  const cellH = 617 / 6;

  dows.forEach((name, ci) => {
    const cx = sx(712 + ci * cellW + cellW / 2);
    const isWeekend = ci >= 5;
    lines.push(`<text x="${cx}" y="${sy(258)}" font-family="sans-serif" font-weight="900" font-size="${f(23)}" fill="${isWeekend ? theme.muted : theme.text}" text-anchor="middle">${name}</text>`);
  });

  // Grid Days: Y: 273 to 890
  calendar.days.forEach((day, index) => {
    const col = index % 7;
    const row = Math.floor(index / 7);
    if (row >= 6) return;

    const gx = 712 + col * cellW;
    const gy = 273 + row * cellH;

    // Draw bottom cell border
    lines.push(`<line x1="${sx(gx)}" y1="${sy(gy + cellH)}" x2="${sx(gx + cellW)}" y2="${sy(gy + cellH)}" stroke="${theme.hair}" stroke-width="${sx(1)}"/>`);

    const isHighlight = day.isToday;
    if (isHighlight) {
      // Draw 实心黑块 (today mark)
      const markX = sx(gx + cellW * 0.14);
      const markY = sy(gy + 8);
      const markW = sx(cellW * 0.72);
      const markH = sy(cellH - 16);
      lines.push(`<rect x="${markX}" y="${markY}" width="${markW}" height="${markH}" rx="${sx(14)}" fill="${theme.highlight}"/>`);
    }

    const solColor = isHighlight ? theme.highlightText : (day.isCurrentMonth ? theme.text : theme.dim);
    const lunColor = isHighlight ? theme.highlightText : (day.isCurrentMonth ? (day.isSolarTerm ? theme.text : theme.muted) : theme.dim);
    const lunWeight = day.isSolarTerm ? 800 : 500;

    // Solar Day (font size 46, baseline Y: gy + 52)
    lines.push(`<text x="${sx(gx + cellW / 2)}" y="${sy(gy + 52)}" font-family="sans-serif" font-weight="800" font-size="${f(46)}" fill="${solColor}" text-anchor="middle">${day.solarDay}</text>`);

    // Lunar Day (font size 22, baseline Y: gy + 85)
    lines.push(`<text x="${sx(gx + cellW / 2)}" y="${sy(gy + 85)}" font-family="sans-serif" font-weight="${lunWeight}" font-size="${f(22)}" fill="${lunColor}" text-anchor="middle">${esc(day.lunarDay)}</text>`);
  });

  // ==========================================
  // FORECAST SECTION (Y: 916 to 1216)
  // ==========================================
  // Top divider at Y: 916, stroke-width: 4
  lines.push(`<line x1="${sx(56)}" y1="${sy(916)}" x2="${sx(1624)}" y2="${sy(916)}" stroke="${theme.line}" stroke-width="${sx(4)}"/>`);

  const fcColW = 1568 / 5;
  // Draw forecast column dividers (X: 56 + i * 313.6, Y: 920 to 1216)
  for (let i = 1; i < 5; i++) {
    const dx = sx(56 + i * fcColW);
    lines.push(`<line x1="${dx}" y1="${sy(920)}" x2="${dx}" y2="${sy(1216)}" stroke="${theme.hair}" stroke-width="${sx(2)}"/>`);
  }

  // Draw 5 forecast items, spaced by the displayTag-encoded hour interval.
  const items = weather.forecast;
  for (let i = 0; i < 5; i++) {
    const item = items[i * hourInterval];
    if (!item) continue;

    const itemCenterX = 56 + (i + 0.5) * fcColW;
    const cx = sx(itemCenterX);

    // Time (baseline Y: 973)
    const timeLabel = fmtTime(item.time);
    lines.push(`<text x="${cx}" y="${sy(973)}" font-family="sans-serif" font-weight="800" font-size="${f(27)}" fill="${theme.muted}" text-anchor="middle" font-variant-numeric="tabular-nums" style="font-variant-numeric: tabular-nums;">${timeLabel}</text>`);

    // Weather Icon (96x96) at Y: 995.5
    const iconSize = sx(96);
    const iconX = cx - iconSize / 2;
    const iconY = sy(995.5);
    const iconSvg = renderWeatherSvg(item.iconCode, iconSize);
    lines.push(`<g transform="translate(${iconX}, ${iconY})" color="${theme.text}">${iconSvg}</g>`);

    // Temp number (baseline Y: 1142, font size 42)
    // Offset degree unit based on character length
    const tempVal = item.temp;
    const numChars = String(tempVal).length;
    const degX = sx(itemCenterX + numChars * 12);
    lines.push(`<text x="${cx}" y="${sy(1142)}" font-family="sans-serif" font-weight="900" font-size="${f(42)}" fill="${theme.text}" text-anchor="middle" font-variant-numeric="tabular-nums" style="font-variant-numeric: tabular-nums;">${tempVal}</text>`);
    lines.push(`<text x="${degX}" y="${sy(1136)}" font-family="sans-serif" font-weight="800" font-size="${f(32)}" fill="${theme.text}">°</text>`);

    // Description (baseline Y: 1180, font size 24)
    const descStr = item.description.length > 4 ? item.description.slice(0, 4) : item.description;
    lines.push(`<text x="${cx}" y="${sy(1180)}" font-family="sans-serif" font-weight="700" font-size="${f(24)}" fill="${theme.muted}" text-anchor="middle">${esc(descStr)}</text>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${lines.join('\n')}
</svg>`;
}

export function locationLabel(weather: WeatherData, displayTag: number) {
  const showAdm2Bit = (displayTag & 0x1) !== 0;
  const showSuffixBit = (displayTag & 0x2) !== 0;

  const rawName = weather.current.locationName || '';
  const adm2Raw = weather.current.locationAdm2 || '';
  // The suffix bit governs BOTH names: district (区/县/市) and adm2 (市).
  const stripDistrict = (s: string) => s.replace(/[区县市]$/, '');
  const stripAdm2 = (s: string) => s.replace(/市$/, '');
  const districtName = showSuffixBit ? rawName : stripDistrict(rawName);
  const adm2Display = showSuffixBit ? adm2Raw : stripAdm2(adm2Raw);

  // Suppress adm2 when it would duplicate the district (e.g. the prefecture
  // node "金华" vs adm2 "金华市"), regardless of the showAdm2 bit — compare
  // the suffix-stripped cores so the dedup holds under either suffix setting.
  const districtCore = stripDistrict(districtName);
  const adm2Core = stripAdm2(adm2Display);
  const isSame = !!adm2Raw && districtCore === adm2Core;
  const showAdm2 = showAdm2Bit && !!adm2Raw && !isSame;
  return showAdm2 ? `${districtName} · ${adm2Display}` : districtName;
}
