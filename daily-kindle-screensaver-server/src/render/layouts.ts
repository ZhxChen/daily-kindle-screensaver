import type { CalendarData, WeatherData } from '../types.js';
import { getSolarTermName } from '../calendar/lunar.js';
import { renderWeatherSvg, renderMoonPhaseSvg, renderSunriseSvg, renderSunsetSvg } from '../weather/weatherIcons.js';
import { isNightMode } from '../weather/astronomy.js';
import { resolveTheme, type ThemeColors } from './theme.js';
import { esc, fmtTime, fmtDate } from './svgUtils.js';
import { locationLabel, renderScreensaverSvg } from './renderScreensaverSvg.js';
import { upcoming } from '../countdowns.js';
import { clean, wrapText, type Article } from '../news.js';
import type { Profile } from '../profiles.js';

const serif = '&quot;Noto Serif CJK SC&quot;, &quot;Songti SC&quot;, Georgia, serif';

function place(svg: string, x: number, y: number, color: string) {
  return `<g transform="translate(${x} ${y})">${svg.replaceAll('currentColor', color)}</g>`;
}
function weatherIconSvg(code: number, x: number, y: number, size: number, color: string) {
  return place(renderWeatherSvg(code, size), x, y, color);
}
function term(today: Date) {
  const d = new Date(today);
  for (let i = 0; i <= 20; i++, d.setDate(d.getDate() + 1)) {
    const name = getSolarTermName(d);
    if (name) return i ? name + '将至' : '今日' + name;
  }
  return '';
}

const short = (s: string, width: number) => esc(wrapText(clean(s), width, 1)[0] ?? '');
function buildScene(w: WeatherData, c: CalendarData, tag: number) {
  const cur = w.current;
  const windDir = cur.windDir?.trim() ?? '';
  const curve = w.forecast.slice(0, 24);
  const angle = Math.PI * Math.max(0, Math.min(1,
    (+c.today - +cur.sunrise) / (+cur.sunset - +cur.sunrise) || 0));
  return {
    calendar: { ...c, day: c.today.getDate(), solarTerm: term(c.today), lunarYear: c.lunarYear + '年',
      lunarMonth: c.lunarMonth.endsWith('月') ? c.lunarMonth : c.lunarMonth + '月' },
    weather: {
      unit: w.temperatureUnit,
      current: { ...cur, locationName: short(locationLabel(w, tag), 13), icon: cur.iconCode,
        description: short(cur.description, 5), windDir: short(windDir && !windDir.endsWith('风') ? windDir + '风' : windDir, 6), windSpeed: short(cur.windSpeed, 5) + ' 级',
        moonPhaseName: short(cur.moonPhaseName, 5), updatedAt: fmtTime(cur.updatedAt),
        sunrise: fmtTime(cur.sunrise), sunset: fmtTime(cur.sunset) },
      forecast: w.forecast.filter((_, i) => i % (1 + (tag >> 2)) === 0).slice(0, 5)
        .map(f => ({ time: fmtTime(f.time), icon: f.iconCode, desc: short(f.description, 5), temp: f.temp })),
      hourlyCurve: curve.map(f => f.temp), curveLabels: curve.map(f => fmtTime(f.time).slice(0, 2) + 'h'),
      todayTemperature: w.todayTemperature ?? { tempMax: '—', tempMin: '—' },
      spread: w.todayTemperature ? w.todayTemperature.tempMax - w.todayTemperature.tempMin : '—',
      sunX: 1314 - 200 * Math.cos(angle), sunY: 378 - 132 * Math.sin(angle),
    },
  };
}
type Scene = ReturnType<typeof buildScene>;

export function layout(w: WeatherData, c: CalendarData, p: Profile, articles: Article[]) {
  const tag = parseInt(p.displayTag, 16);
  const t = resolveTheme(isNightMode(c.today, w.current.sunrise, w.current.sunset, p.night));
  const scene = buildScene(w, c, tag);
  const renderers = {
    classic: () => {
      const svg = renderScreensaverSvg(w, c, 1680, 1264, p.night, tag);
      return svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'));
    },
    tearoff: renderTearoff, swiss: renderSwissMinimal, dashboard: renderDashboard,
    inkserif: renderInkSerif, portrait: renderPortraitDesk,
  };
  const content = p.template in renderers
    ? renderers[p.template as keyof typeof renderers](scene, t)
    : renderDigest(scene, t, p, articles);
  // Inherit the same font stack in all layouts, including classic.
  const body = content.replaceAll(' font-family="sans-serif"', '');
  // Fill any letterboxing caused by differing screen aspect ratios.
  const view = p.orientation === 'portrait' ? '1264 1680' : '1680 1264';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}" height="${p.height}" viewBox="0 0 ${view}" font-family="&quot;Noto Sans CJK SC&quot;, sans-serif">
    <rect x="-10000" y="-10000" width="22000" height="22000" fill="${t.bg}"/>${body}</svg>`;
}

function temperatureCurve(w: Scene['weather'], t: ThemeColors,
  x0: number, y0: number, cw: number, ch: number) {
  if (w.hourlyCurve.length < 2) {
    return `<text x="${x0}" y="${y0 + ch / 2}" font-size="26" fill="${t.muted}">暂无逐小时预报</text>`;
  }
  const pts = w.hourlyCurve;
  const minT = Math.min(...pts) - 2, maxT = Math.max(...pts) + 2;
  const coords = pts.map((v, i) => {
    const px = x0 + (i / (pts.length - 1)) * cw;
    const py = y0 + ch - ((v - minT) / (maxT - minT)) * ch;
    return [px, py, v];
  });
  // Smooth cubic bezier path
  let pathD = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    pathD += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  const areaD = `${pathD} L ${(x0 + cw).toFixed(1)} ${(y0 + ch).toFixed(1)} L ${x0.toFixed(1)} ${(y0 + ch).toFixed(1)} Z`;

  let curveMarks = '';
  coords.forEach((p, i) => {
    if (i % 4 === 0 || i === coords.length - 1) {
      curveMarks += `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${p[0].toFixed(1)}" y2="${y0 + ch}" stroke="${t.hair}" stroke-width="1.5" stroke-dasharray="4 5"/>`;
      curveMarks += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="6" fill="${t.bg}" stroke="${t.text}" stroke-width="3.5"/>`;
      curveMarks += `<text x="${p[0].toFixed(1)}" y="${(p[1] - 18).toFixed(1)}" font-weight="800" font-size="22" fill="${t.text}" text-anchor="middle">${p[2]}°</text>`;
      curveMarks += `<text x="${p[0].toFixed(1)}" y="${y0 + ch + 34}" font-weight="600" font-size="20" fill="${t.muted}" text-anchor="middle">${w.curveLabels[i] ?? ''}</text>`;
    }
  });

  return `<path d="${areaD}" fill="${t.wash}"/>
    <path d="${pathD}" fill="none" stroke="${t.line}" stroke-width="4.5" stroke-linecap="round"/>
    ${curveMarks}`;
}

function renderTearoff(scene: Scene, t: ThemeColors) {
  const w = scene.weather, c = scene.calendar, cur = w.current;
  const dayStr = String(c.day).padStart(2, '0');
  const monthEn = ['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'][c.month - 1];

  // Clean borderless 5-slot forecast strip
  let strip = '';
  const slotW = 768 / 5;
  w.forecast.forEach((item, i) => {
    const cx = 840 + (i + 0.5) * slotW;
    if (i > 0) {
      strip += `<line x1="${(840 + i * slotW).toFixed(1)}" y1="974" x2="${(840 + i * slotW).toFixed(1)}" y2="1178" stroke="${t.hair}" stroke-width="1.5"/>`;
    }
    strip += `<text x="${cx.toFixed(1)}" y="998" font-weight="700" font-size="23" fill="${t.muted}" text-anchor="middle">${item.time}</text>`;
    strip += weatherIconSvg(item.icon, cx - 34, 1020, 68, t.text);
    strip += `<text x="${cx.toFixed(1)}" y="1132" font-weight="900" font-size="36" fill="${t.text}" text-anchor="middle">${item.temp}°</text>`;
    strip += `<text x="${cx.toFixed(1)}" y="1170" font-weight="600" font-size="21" fill="${t.muted}" text-anchor="middle">${item.desc}</text>`;
  });

  return `
    <rect x="64" y="64" width="692" height="72" rx="8" fill="${t.highlight}"/>
    <text x="94" y="111" font-family="${serif}" font-weight="700" font-size="30" fill="${t.highlightText}" letter-spacing="3">${c.year} · ${monthEn}</text>
    <text x="726" y="111" font-weight="700" font-size="28" fill="${t.highlightText}" text-anchor="end">${c.month}月 · ${c.weekday}</text>

    <text x="410" y="668" font-family="${serif}" font-weight="700" font-size="476" fill="${t.text}" text-anchor="middle" letter-spacing="-18">${dayStr}</text>

    <line x1="64" y1="786" x2="756" y2="786" stroke="${t.line}" stroke-width="3"/>
    <text x="64" y="860" font-family="${serif}" font-weight="700" font-size="48" fill="${t.text}">农历${c.lunarMonth}${c.lunarDay}</text>
    <rect x="576" y="814" width="180" height="58" rx="29" fill="none" stroke="${t.line}" stroke-width="3"/>
    <text x="666" y="853" font-family="${serif}" font-weight="700" font-size="28" fill="${t.text}" text-anchor="middle">${c.solarTerm}</text>
    <text x="64" y="918" font-weight="600" font-size="26" fill="${t.muted}">${c.lunarYear}　·　${cur.locationName}</text>

    <line x1="64" y1="984" x2="756" y2="984" stroke="${t.hair}" stroke-width="2"/>
    ${place(renderSunriseSvg(48), 130, 1009, t.text)}
    ${place(renderSunsetSvg(48), 374, 1009, t.text)}
    ${place(renderMoonPhaseSvg(cur.moonPhaseValue, 48), 624, 1009, t.text)}
    <text x="64" y="1044" font-weight="600" font-size="22" fill="${t.muted}">日出</text>
    <text x="64" y="1096" font-weight="900" font-size="36" fill="${t.text}">${cur.sunrise}</text>

    <text x="308" y="1044" font-weight="600" font-size="22" fill="${t.muted}">日落</text>
    <text x="308" y="1096" font-weight="900" font-size="36" fill="${t.text}">${cur.sunset}</text>

    <text x="556" y="1044" font-weight="600" font-size="22" fill="${t.muted}">月相</text>
    <text x="556" y="1096" font-weight="900" font-size="34" fill="${t.text}">${cur.moonPhaseName}</text>

    <text x="64" y="1182" font-weight="600" font-size="21" fill="${t.dim}">更新于 ${cur.updatedAt}</text>

    <line x1="798" y1="64" x2="798" y2="1200" stroke="${t.hair}" stroke-width="2"/>

    <text x="840" y="110" font-weight="800" font-size="26" fill="${t.muted}" letter-spacing="4">WEATHER</text>
    <text x="1608" y="110" font-weight="700" font-size="26" fill="${t.muted}" text-anchor="end">高 ${w.todayTemperature.tempMax}${w.unit} / 低 ${w.todayTemperature.tempMin}${w.unit}</text>
    <line x1="840" y1="136" x2="1608" y2="136" stroke="${t.line}" stroke-width="3"/>

    ${weatherIconSvg(cur.icon, 840, 178, 176, t.text)}
    <text x="1044" y="330" font-family="sans-serif" fill="${t.text}"><tspan font-weight="900" font-size="172">${cur.temp}</tspan><tspan font-weight="800" font-size="52" dx="4" dy="-78">${w.unit}</tspan></text>
    <text x="1608" y="294" font-weight="900" font-size="60" fill="${t.text}" text-anchor="end">${cur.description}</text>
    <text x="1608" y="344" font-weight="700" font-size="26" fill="${t.muted}" text-anchor="end">体感 ${cur.feelsLike}${w.unit}</text>

    <rect x="840" y="400" width="768" height="114" rx="14" fill="${t.wash}"/>
    <text x="936" y="444" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">相对湿度</text>
    <text x="936" y="488" font-weight="900" font-size="34" fill="${t.text}" text-anchor="middle">${cur.humidity}%</text>
    <line x1="1032" y1="424" x2="1032" y2="490" stroke="${t.hair}" stroke-width="2"/>

    <text x="1128" y="444" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">${cur.windDir}</text>
    <text x="1128" y="488" font-weight="900" font-size="34" fill="${t.text}" text-anchor="middle">${cur.windSpeed}</text>
    <line x1="1224" y1="424" x2="1224" y2="490" stroke="${t.hair}" stroke-width="2"/>

    <text x="1320" y="444" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">体感温度</text>
    <text x="1320" y="488" font-weight="900" font-size="34" fill="${t.text}" text-anchor="middle">${cur.feelsLike}${w.unit}</text>
    <line x1="1416" y1="424" x2="1416" y2="490" stroke="${t.hair}" stroke-width="2"/>

    <text x="1512" y="444" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">大气压强</text>
    <text x="1512" y="488" font-weight="900" font-size="32" fill="${t.text}" text-anchor="middle">${cur.pressure}</text>

    <text x="840" y="592" font-weight="800" font-size="26" fill="${t.text}">24小时温度走势</text>
    ${temperatureCurve(w, t, 840, 646, 768, 186)}

    <line x1="840" y1="934" x2="1608" y2="934" stroke="${t.line}" stroke-width="2.5"/>
    ${strip}
  `;
}

// Template 2: Swiss Minimal (极简大字报 / 桌面远视摆件)
function renderSwissMinimal(scene: Scene, t: ThemeColors) {
  const w = scene.weather, c = scene.calendar, cur = w.current;
  // Find the week containing today
  const todayIdx = Math.max(0, c.days.findIndex(d => d.isToday));
  const weekStart = Math.floor(todayIdx / 7) * 7;
  const weekDays = c.days.slice(weekStart, weekStart + 7);
  const dowNames = ['周一','周二','周三','周四','周五','周六','周日'];

  let weekSvg = '';
  const ww = 1560 / 7;
  weekDays.forEach((d, i) => {
    const x = 60 + i * ww;
    if (d.isToday) {
      weekSvg += `<rect x="${x + 8}" y="704" width="${ww - 16}" height="186" rx="16" fill="${t.highlight}"/>`;
    } else {
      weekSvg += `<rect x="${x + 8}" y="704" width="${ww - 16}" height="186" rx="16" fill="${t.wash}"/>`;
    }
    const fg = d.isToday ? t.highlightText : t.text;
    const sub = d.isToday ? t.highlightText : t.muted;
    weekSvg += `<text x="${x + ww/2}" y="746" font-weight="700" font-size="24" fill="${sub}" text-anchor="middle">${dowNames[i]}</text>`;
    weekSvg += `<text x="${x + ww/2}" y="820" font-weight="900" font-size="64" fill="${fg}" text-anchor="middle">${d.solarDay}</text>`;
    weekSvg += `<text x="${x + ww/2}" y="866" font-weight="700" font-size="24" fill="${sub}" text-anchor="middle">${d.lunarDay}</text>`;
  });

  let fcSvg = '';
  const fw = 1560 / 5;
  w.forecast.forEach((item, i) => {
    const cx = 60 + (i + 0.5) * fw;
    if (i > 0) fcSvg += `<line x1="${60 + i * fw}" y1="964" x2="${60 + i * fw}" y2="1186" stroke="${t.hair}" stroke-width="2"/>`;
    fcSvg += `<text x="${cx}" y="998" font-weight="800" font-size="28" fill="${t.muted}" text-anchor="middle">${item.time}</text>`;
    fcSvg += weatherIconSvg(item.icon, cx - 44, 1020, 88, t.text);
    fcSvg += `<text x="${cx}" y="1156" font-weight="900" font-size="48" fill="${t.text}" text-anchor="middle">${item.temp}° <tspan font-size="26" font-weight="700" fill="${t.muted}">${item.desc}</tspan></text>`;
  });

  return `
    <rect x="60" y="54" width="1560" height="92" rx="12" fill="${t.highlight}"/>
    <text x="96" y="116" font-weight="900" font-size="44" fill="${t.highlightText}">${cur.locationName}</text>
    <text x="1584" y="114" font-weight="800" font-size="34" fill="${t.highlightText}" text-anchor="end">${c.year}.${String(c.month).padStart(2,'0')}.${String(c.day).padStart(2,'0')}  ${c.weekday}  ·  农历${c.lunarMonth}${c.lunarDay}</text>

    <text x="60" y="520" font-weight="900" font-size="360" fill="${t.text}" letter-spacing="-14">${cur.temp}°</text>

    ${weatherIconSvg(cur.icon, 860, 210, 220, t.text)}
    <text x="1120" y="316" font-weight="900" font-size="96" fill="${t.text}">${cur.description}</text>
    <text x="1120" y="392" font-weight="800" font-size="42" fill="${t.muted}">最高 ${w.todayTemperature.tempMax}${w.unit}  /  最低 ${w.todayTemperature.tempMin}${w.unit}</text>

    <line x1="860" y1="454" x2="1620" y2="454" stroke="${t.line}" stroke-width="4"/>
    <text x="860" y="504" font-weight="700" font-size="24" fill="${t.muted}">体感温度</text>
    <text x="860" y="556" font-weight="900" font-size="40" fill="${t.text}">${cur.feelsLike}${w.unit}</text>
    <text x="1055" y="504" font-weight="700" font-size="24" fill="${t.muted}">相对湿度</text>
    <text x="1055" y="556" font-weight="900" font-size="40" fill="${t.text}">${cur.humidity}%</text>
    <text x="1250" y="504" font-weight="700" font-size="24" fill="${t.muted}">${cur.windDir}</text>
    <text x="1250" y="556" font-weight="900" font-size="40" fill="${t.text}">${cur.windSpeed}</text>
    <text x="1445" y="504" font-weight="700" font-size="24" fill="${t.muted}">日出 / 日落</text>
    <text x="1445" y="556" font-weight="900" font-size="32" fill="${t.text}">${cur.sunrise}-${cur.sunset}</text>

    <text x="60" y="672" font-weight="900" font-size="28" fill="${t.text}">${c.year}年${c.month}月</text>
    <text x="1620" y="672" font-weight="700" font-size="24" fill="${t.muted}" text-anchor="end">月相 ${cur.moonPhaseName} · 更新于 ${cur.updatedAt}</text>
    ${weekSvg}

    <line x1="60" y1="934" x2="1620" y2="934" stroke="${t.line}" stroke-width="4"/>
    ${fcSvg}
  `;
}

// Template 3: E-Ink Weather Dashboard (极简Bento气象仪表盘)
function renderDashboard(scene: Scene, t: ThemeColors) {
  const w = scene.weather, c = scene.calendar, cur = w.current;

  // Clean unified 5-hour forecast strip inside bottom-left card
  let fcCols = '';
  const slotW = 916 / 5;
  w.forecast.forEach((item, i) => {
    const cx = 64 + (i + 0.5) * slotW;
    if (i > 0) {
      fcCols += `<line x1="${(64 + i * slotW).toFixed(1)}" y1="958" x2="${(64 + i * slotW).toFixed(1)}" y2="1172" stroke="${t.hair}" stroke-width="1.5"/>`;
    }
    fcCols += `<text x="${cx.toFixed(1)}" y="984" font-weight="800" font-size="23" fill="${t.muted}" text-anchor="middle">${item.time}</text>`;
    fcCols += weatherIconSvg(item.icon, cx - 34, 1004, 68, t.text);
    fcCols += `<text x="${cx.toFixed(1)}" y="1116" font-weight="900" font-size="36" fill="${t.text}" text-anchor="middle">${item.temp}°</text>`;
    fcCols += `<text x="${cx.toFixed(1)}" y="1156" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">${item.desc}</text>`;
  });

  // Compact Monthly Calendar on Bottom Right (X: 1012 to 1616)
  const dows = ['一','二','三','四','五','六','日'];
  const gx0 = 1040, gy0 = 674, cw2 = 548 / 7, ch2 = 478 / 6;
  let miniCal = '';
  dows.forEach((d, i) => {
    miniCal += `<text x="${(gx0 + i * cw2 + cw2/2).toFixed(1)}" y="${gy0 - 18}" font-weight="800" font-size="21" fill="${i >= 5 ? t.muted : t.text}" text-anchor="middle">${d}</text>`;
  });
  c.days.forEach((d, idx) => {
    const col = idx % 7, row = Math.floor(idx / 7);
    const x = gx0 + col * cw2, y = gy0 + row * ch2;
    if (d.isToday) {
      miniCal += `<rect x="${(x + 7).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${(cw2 - 14).toFixed(1)}" height="${(ch2 - 8).toFixed(1)}" rx="12" fill="${t.highlight}"/>`;
    }
    const fg = d.isToday ? t.highlightText : (d.isCurrentMonth ? t.text : t.dim);
    const sub = d.isToday ? t.highlightText : (d.isCurrentMonth ? (d.isSolarTerm ? t.text : t.muted) : t.dim);
    miniCal += `<text x="${(x + cw2/2).toFixed(1)}" y="${(y + 39).toFixed(1)}" font-weight="800" font-size="30" fill="${fg}" text-anchor="middle">${d.solarDay}</text>`;
    miniCal += `<text x="${(x + cw2/2).toFixed(1)}" y="${(y + 64).toFixed(1)}" font-weight="${d.isSolarTerm ? 800 : 600}" font-size="16" fill="${sub}" text-anchor="middle">${d.lunarDay}</text>`;
  });

  return `
    <text x="64" y="100" font-weight="900" font-size="44" fill="${t.text}">${cur.locationName}</text>
    <text x="64" y="132" font-weight="600" font-size="21" fill="${t.muted}">实时气象仪表盘 · 更新于 ${cur.updatedAt}</text>
    <text x="1616" y="98" font-weight="800" font-size="34" fill="${t.text}" text-anchor="end">${c.year}年${c.month}月${c.day}日 · ${c.weekday}</text>
    <text x="1616" y="132" font-weight="600" font-size="22" fill="${t.muted}" text-anchor="end">农历${c.lunarMonth}${c.lunarDay} · ${c.lunarYear}</text>

    <rect x="64" y="162" width="916" height="312" rx="20" fill="${t.wash}"/>
    ${weatherIconSvg(cur.icon, 104, 198, 160, t.text)}
    <text x="296" y="338" font-family="sans-serif" fill="${t.text}"><tspan font-weight="900" font-size="158">${cur.temp}</tspan><tspan font-weight="800" font-size="48" dx="4" dy="-72">${w.unit}</tspan></text>
    <text x="936" y="264" font-weight="900" font-size="56" fill="${t.text}" text-anchor="end">${cur.description}</text>
    <text x="936" y="320" font-weight="700" font-size="28" fill="${t.muted}" text-anchor="end">最高 ${w.todayTemperature.tempMax}${w.unit} · 最低 ${w.todayTemperature.tempMin}${w.unit}</text>

    <line x1="104" y1="382" x2="940" y2="382" stroke="${t.hair}" stroke-width="2"/>
    <text x="208" y="420" font-weight="700" font-size="20" fill="${t.muted}" text-anchor="middle">体感温度</text>
    <text x="208" y="454" font-weight="900" font-size="30" fill="${t.text}" text-anchor="middle">${cur.feelsLike}${w.unit}</text>
    <text x="418" y="420" font-weight="700" font-size="20" fill="${t.muted}" text-anchor="middle">相对湿度</text>
    <text x="418" y="454" font-weight="900" font-size="30" fill="${t.text}" text-anchor="middle">${cur.humidity}%</text>
    <text x="628" y="420" font-weight="700" font-size="20" fill="${t.muted}" text-anchor="middle">${cur.windDir}</text>
    <text x="628" y="454" font-weight="900" font-size="30" fill="${t.text}" text-anchor="middle">${cur.windSpeed}</text>
    <text x="836" y="420" font-weight="700" font-size="20" fill="${t.muted}" text-anchor="middle">大气压强</text>
    <text x="836" y="454" font-weight="900" font-size="28" fill="${t.text}" text-anchor="middle">${cur.pressure} hPa</text>

    <rect x="1012" y="162" width="604" height="358" rx="20" fill="${t.bg}" stroke="${t.hair}" stroke-width="2.5"/>
    <text x="1048" y="212" font-weight="800" font-size="25" fill="${t.text}">日照轨迹</text>
    <text x="1580" y="212" font-weight="700" font-size="23" fill="${t.muted}" text-anchor="end">${c.solarTerm}</text>

    <path d="M 1114 378 A 200 132 0 0 1 1514 378" fill="none" stroke="${t.hair}" stroke-width="4.5" stroke-dasharray="9 8"/>
    <path d="M 1114 378 A 200 132 0 0 1 ${w.sunX} ${w.sunY}" fill="none" stroke="${t.line}" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="${w.sunX}" cy="${w.sunY}" r="13" fill="${t.highlight}"/>
    <circle cx="${w.sunX}" cy="${w.sunY}" r="22" fill="none" stroke="${t.line}" stroke-width="2" opacity="0.35"/>
    <line x1="1064" y1="378" x2="1564" y2="378" stroke="${t.line}" stroke-width="2.5"/>

    <text x="1114" y="426" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">日出</text>
    <text x="1114" y="468" font-weight="900" font-size="32" fill="${t.text}" text-anchor="middle">${cur.sunrise}</text>

    <line x1="1214" y1="406" x2="1214" y2="480" stroke="${t.hair}" stroke-width="1.5"/>
    <text x="1314" y="426" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">日落</text>
    <text x="1314" y="468" font-weight="900" font-size="32" fill="${t.text}" text-anchor="middle">${cur.sunset}</text>

    <line x1="1414" y1="406" x2="1414" y2="480" stroke="${t.hair}" stroke-width="1.5"/>
    <text x="1514" y="426" font-weight="700" font-size="21" fill="${t.muted}" text-anchor="middle">月相</text>
    <text x="1514" y="468" font-weight="900" font-size="30" fill="${t.text}" text-anchor="middle">${cur.moonPhaseName}</text>

    <rect x="64" y="506" width="916" height="390" rx="20" fill="${t.bg}" stroke="${t.hair}" stroke-width="2.5"/>
    <text x="104" y="556" font-weight="800" font-size="26" fill="${t.text}">24小时温度走势</text>
    <text x="940" y="556" font-weight="600" font-size="21" fill="${t.muted}" text-anchor="end">温差 ${w.spread}${w.unit}</text>
    ${temperatureCurve(w, t, 104, 594, 836, 188)}

    <rect x="64" y="928" width="916" height="272" rx="20" fill="${t.bg}" stroke="${t.hair}" stroke-width="2.5"/>
    ${fcCols}

    <rect x="1012" y="552" width="604" height="648" rx="20" fill="${t.bg}" stroke="${t.hair}" stroke-width="2.5"/>
    <text x="1044" y="608" font-weight="900" font-size="32" fill="${t.text}">${c.year}年${c.month}月</text>
    <text x="1584" y="608" font-weight="700" font-size="23" fill="${t.muted}" text-anchor="end">农历${c.lunarMonth}</text>
    <line x1="1040" y1="630" x2="1588" y2="630" stroke="${t.line}" stroke-width="2"/>
    ${miniCal}
  `;
}

// Template 4: Ink & Serif (现代新中式 · 宣纸书卷风)
function renderInkSerif(scene: Scene, t: ThemeColors) {
  const w = scene.weather, c = scene.calendar, cur = w.current;
  const dows = ['一','二','三','四','五','六','日'];
  const gx0 = 674, gy0 = 326, cw = 900 / 7, ch = 556 / 6;
  let calSvg = '';
  dows.forEach((d, i) => {
    calSvg += `<text x="${(gx0 + i * cw + cw/2).toFixed(1)}" y="294" font-family="${serif}" font-weight="700" font-size="24" fill="${i >= 5 ? t.muted : t.text}" text-anchor="middle">${d}</text>`;
  });
  c.days.forEach((d, idx) => {
    const col = idx % 7, row = Math.floor(idx / 7);
    const x = gx0 + col * cw, y = gy0 + row * ch;
    calSvg += `<line x1="${x.toFixed(1)}" y1="${(y + ch).toFixed(1)}" x2="${(x + cw).toFixed(1)}" y2="${(y + ch).toFixed(1)}" stroke="${t.hair}" stroke-width="1"/>`;
    if (d.isToday) {
      calSvg += `<rect x="${(x + 16).toFixed(1)}" y="${(y + 7).toFixed(1)}" width="${(cw - 32).toFixed(1)}" height="${(ch - 14).toFixed(1)}" rx="10" fill="${t.highlight}"/>`;
    }
    const fg = d.isToday ? t.highlightText : (d.isCurrentMonth ? t.text : t.dim);
    const sub = d.isToday ? t.highlightText : (d.isCurrentMonth ? (d.isSolarTerm ? t.text : t.muted) : t.dim);
    calSvg += `<text x="${(x + cw/2).toFixed(1)}" y="${(y + 46).toFixed(1)}" font-family="${serif}" font-weight="700" font-size="38" fill="${fg}" text-anchor="middle">${d.solarDay}</text>`;
    calSvg += `<text x="${(x + cw/2).toFixed(1)}" y="${(y + 76).toFixed(1)}" font-family="${serif}" font-weight="${d.isSolarTerm ? 700 : 400}" font-size="19" fill="${sub}" text-anchor="middle">${d.lunarDay}</text>`;
  });

  let fcSvg = '';
  const fcW = 900 / 5;
  w.forecast.forEach((item, i) => {
    const cx = 674 + (i + 0.5) * fcW;
    if (i > 0) {
      fcSvg += `<line x1="${(674 + i * fcW).toFixed(1)}" y1="956" x2="${(674 + i * fcW).toFixed(1)}" y2="1156" stroke="${t.hair}" stroke-width="1"/>`;
    }
    fcSvg += `<text x="${cx.toFixed(1)}" y="978" font-family="${serif}" font-size="24" fill="${t.muted}" text-anchor="middle">${item.time}</text>`;
    fcSvg += weatherIconSvg(item.icon, cx - 32, 998, 64, t.text);
    fcSvg += `<text x="${cx.toFixed(1)}" y="1104" font-family="${serif}" font-weight="700" font-size="36" fill="${t.text}" text-anchor="middle">${item.temp}°</text>`;
    fcSvg += `<text x="${cx.toFixed(1)}" y="1144" font-family="${serif}" font-size="22" fill="${t.muted}" text-anchor="middle">${item.desc}</text>`;
  });

  // 2x2 traditional square seal characters (e.g., 丙午 / 马年)
  const sealChars = (c.lunarYear + '岁次').slice(0, 4);

  return `
    <rect x="52" y="52" width="1576" height="1160" fill="none" stroke="${t.hair}" stroke-width="2"/>
    <path d="M 52 84 L 52 52 L 84 52 M 1596 52 L 1628 52 L 1628 84 M 52 1180 L 52 1212 L 84 1212 M 1596 1212 L 1628 1212 L 1628 1180" fill="none" stroke="${t.line}" stroke-width="4"/>

    <line x1="620" y1="96" x2="620" y2="1168" stroke="${t.hair}" stroke-width="2"/>

    <text x="98" y="160" font-family="${serif}" font-weight="700" font-size="${Math.min(46, 350 / Math.max(1, cur.locationName.length))}" fill="${t.text}">${cur.locationName}</text>
    <text x="98" y="210" font-family="${serif}" font-size="25" fill="${t.muted}">${c.year}年${c.month}月${c.day}日 · ${c.weekday}</text>
    <text x="98" y="252" font-family="${serif}" font-weight="700" font-size="27" fill="${t.text}">农历${c.lunarMonth}${c.lunarDay}　${c.solarTerm}</text>

    <rect x="486" y="108" width="88" height="88" rx="6" fill="${t.highlight}"/>
    <text x="550" y="146" font-family="${serif}" font-weight="700" font-size="30" fill="${t.highlightText}" text-anchor="middle">${sealChars[0]}</text>
    <text x="550" y="182" font-family="${serif}" font-weight="700" font-size="30" fill="${t.highlightText}" text-anchor="middle">${sealChars[1]}</text>
    <text x="510" y="146" font-family="${serif}" font-weight="700" font-size="30" fill="${t.highlightText}" text-anchor="middle">${sealChars[2]}</text>
    <text x="510" y="182" font-family="${serif}" font-weight="700" font-size="30" fill="${t.highlightText}" text-anchor="middle">${sealChars[3]}</text>

    <line x1="98" y1="296" x2="574" y2="296" stroke="${t.line}" stroke-width="2"/>

    ${weatherIconSvg(cur.icon, 98, 352, 168, t.text)}
    <text x="292" y="492" font-family="${serif}" font-weight="700" font-size="148" fill="${t.text}">${cur.temp}°</text>
    <text x="98" y="592" font-family="${serif}" font-weight="700" font-size="50" fill="${t.text}">${cur.description}</text>
    <text x="574" y="588" font-family="${serif}" font-size="30" fill="${t.muted}" text-anchor="end">${w.todayTemperature.tempMin}° ~ ${w.todayTemperature.tempMax}${w.unit}</text>

    <line x1="98" y1="646" x2="574" y2="646" stroke="${t.hair}" stroke-width="1.5"/>
    <text x="98" y="704" font-family="${serif}" font-size="24" fill="${t.muted}">体感</text>
    <text x="98" y="748" font-family="${serif}" font-weight="700" font-size="34" fill="${t.text}">${cur.feelsLike}${w.unit}</text>
    <text x="352" y="704" font-family="${serif}" font-size="24" fill="${t.muted}">湿度</text>
    <text x="352" y="748" font-family="${serif}" font-weight="700" font-size="34" fill="${t.text}">${cur.humidity}%</text>

    <text x="98" y="820" font-family="${serif}" font-size="24" fill="${t.muted}">${cur.windDir}</text>
    <text x="98" y="864" font-family="${serif}" font-weight="700" font-size="34" fill="${t.text}">${cur.windSpeed}</text>
    <text x="352" y="820" font-family="${serif}" font-size="24" fill="${t.muted}">气压</text>
    <text x="352" y="864" font-family="${serif}" font-weight="700" font-size="32" fill="${t.text}">${cur.pressure} hPa</text>

    <line x1="98" y1="924" x2="574" y2="924" stroke="${t.line}" stroke-width="2"/>
    <rect x="98" y="958" width="476" height="128" rx="12" fill="${t.wash}"/>
    ${place(renderMoonPhaseSvg(cur.moonPhaseValue, 80), 124, 982, t.text)}
    <text x="230" y="1014" font-family="${serif}" font-weight="700" font-size="32" fill="${t.text}">${cur.moonPhaseName}</text>
    <text x="230" y="1056" font-family="${serif}" font-size="25" fill="${t.muted}">日出 ${cur.sunrise}　·　日落 ${cur.sunset}</text>

    <text x="98" y="1148" font-family="${serif}" font-size="22" fill="${t.dim}">更新于 ${cur.updatedAt}</text>

    <text x="674" y="164" font-family="${serif}" font-weight="700" font-size="52" fill="${t.text}">${c.year}年 ${c.month}月</text>
    <text x="1574" y="164" font-family="${serif}" font-size="27" fill="${t.muted}" text-anchor="end">农历${c.lunarMonth} · ${c.lunarYear}</text>
    <line x1="674" y1="214" x2="1574" y2="214" stroke="${t.line}" stroke-width="2"/>
    <line x1="674" y1="316" x2="1574" y2="316" stroke="${t.hair}" stroke-width="1.5"/>
    ${calSvg}

    <line x1="674" y1="914" x2="1574" y2="914" stroke="${t.line}" stroke-width="2"/>
    ${fcSvg}
  `;
}

// Template 5: Portrait Native Desk (竖屏原生排版 · 1264x1680)
function renderPortraitDesk(scene: Scene, t: ThemeColors) {
  const w = scene.weather, c = scene.calendar, cur = w.current;
  const dows = ['一','二','三','四','五','六','日'];
  const gx0 = 64, gy0 = 786, cw = 1136 / 7, ch = 564 / 6;
  let calSvg = '';
  dows.forEach((d, i) => {
    calSvg += `<text x="${gx0 + i * cw + cw/2}" y="758" font-weight="900" font-size="26" fill="${i >= 5 ? t.muted : t.text}" text-anchor="middle">${d}</text>`;
  });
  c.days.forEach((d, idx) => {
    const col = idx % 7, row = Math.floor(idx / 7);
    const x = gx0 + col * cw, y = gy0 + row * ch;
    calSvg += `<line x1="${x}" y1="${y + ch}" x2="${x + cw}" y2="${y + ch}" stroke="${t.hair}" stroke-width="1"/>`;
    if (d.isToday) {
      calSvg += `<rect x="${x + 18}" y="${y + 8}" width="${cw - 36}" height="${ch - 16}" rx="14" fill="${t.highlight}"/>`;
    }
    const fg = d.isToday ? t.highlightText : (d.isCurrentMonth ? t.text : t.dim);
    const sub = d.isToday ? t.highlightText : (d.isCurrentMonth ? (d.isSolarTerm ? t.text : t.muted) : t.dim);
    calSvg += `<text x="${x + cw/2}" y="${y + 50}" font-weight="800" font-size="42" fill="${fg}" text-anchor="middle">${d.solarDay}</text>`;
    calSvg += `<text x="${x + cw/2}" y="${y + 80}" font-weight="${d.isSolarTerm ? 800 : 500}" font-size="21" fill="${sub}" text-anchor="middle">${d.lunarDay}</text>`;
  });

  let fcSvg = '';
  const fw = 1136 / 5;
  w.forecast.forEach((item, i) => {
    const cx = 64 + (i + 0.5) * fw;
    if (i > 0) fcSvg += `<line x1="${64 + i * fw}" y1="1408" x2="${64 + i * fw}" y2="1610" stroke="${t.hair}" stroke-width="2"/>`;
    fcSvg += `<text x="${cx}" y="1444" font-weight="800" font-size="26" fill="${t.muted}" text-anchor="middle">${item.time}</text>`;
    fcSvg += weatherIconSvg(item.icon, cx - 38, 1462, 76, t.text);
    fcSvg += `<text x="${cx}" y="1584" font-weight="900" font-size="38" fill="${t.text}" text-anchor="middle">${item.temp}°</text>`;
    fcSvg += `<text x="${cx}" y="1618" font-weight="700" font-size="22" fill="${t.muted}" text-anchor="middle">${item.desc}</text>`;
  });

  return `
    <text x="64" y="106" font-weight="900" font-size="${Math.min(46, 350 / Math.max(1, cur.locationName.length))}" fill="${t.text}">${cur.locationName}</text>
    <text x="1200" y="96" font-weight="800" font-size="32" fill="${t.text}" text-anchor="end">${c.year}年${c.month}月${c.day}日 · ${c.weekday}</text>
    <text x="1200" y="132" font-weight="600" font-size="24" fill="${t.muted}" text-anchor="end">农历${c.lunarMonth}${c.lunarDay} · ${c.lunarYear}</text>
    <line x1="64" y1="158" x2="1200" y2="158" stroke="${t.line}" stroke-width="4"/>

    <rect x="64" y="192" width="1136" height="440" rx="22" fill="${t.wash}" stroke="${t.hair}" stroke-width="2.5"/>
    ${weatherIconSvg(cur.icon, 112, 238, 178, t.text)}
    <text x="330" y="382" font-family="sans-serif" fill="${t.text}"><tspan font-weight="900" font-size="152" letter-spacing="-4">${cur.temp}</tspan><tspan font-weight="800" font-size="44" dx="4" dy="-68">${w.unit}</tspan></text>
    <text x="1148" y="318" font-weight="900" font-size="56" fill="${t.text}" text-anchor="end">${cur.description}</text>
    <text x="1148" y="378" font-weight="700" font-size="31" fill="${t.muted}" text-anchor="end">最高 ${w.todayTemperature.tempMax}${w.unit}　/　最低 ${w.todayTemperature.tempMin}${w.unit}</text>

    <line x1="112" y1="454" x2="1152" y2="454" stroke="${t.hair}" stroke-width="2"/>
    <text x="112" y="518" font-weight="700" font-size="27" fill="${t.muted}">体感 <tspan font-weight="900" fill="${t.text}">${cur.feelsLike}${w.unit}</tspan></text>
    <text x="360" y="518" font-weight="700" font-size="27" fill="${t.muted}">湿度 <tspan font-weight="900" fill="${t.text}">${cur.humidity}%</tspan></text>
    <text x="615" y="518" font-weight="700" font-size="27" fill="${t.muted}">${cur.windDir} <tspan font-weight="900" fill="${t.text}">${cur.windSpeed}</tspan></text>
    <text x="1152" y="518" font-weight="700" font-size="27" fill="${t.muted}" text-anchor="end">气压 <tspan font-weight="900" fill="${t.text}">${cur.pressure} hPa</tspan></text>

    <text x="112" y="584" font-weight="700" font-size="25" fill="${t.muted}">日出 <tspan font-weight="900" fill="${t.text}">${cur.sunrise}</tspan>　日落 <tspan font-weight="900" fill="${t.text}">${cur.sunset}</tspan>　月相 <tspan font-weight="900" fill="${t.text}">${cur.moonPhaseName}</tspan></text>
    <text x="1152" y="584" font-weight="600" font-size="23" fill="${t.dim}" text-anchor="end">更新 ${cur.updatedAt}</text>

    <text x="64" y="706" font-weight="900" font-size="36" fill="${t.text}">${c.year}年${c.month}月</text>
    <text x="1200" y="706" font-weight="700" font-size="26" fill="${t.muted}" text-anchor="end">农历${c.lunarMonth} · ${c.solarTerm}</text>
    <line x1="64" y1="776" x2="1200" y2="776" stroke="${t.line}" stroke-width="3"/>
    ${calSvg}

    <line x1="64" y1="1384" x2="1200" y2="1384" stroke="${t.line}" stroke-width="4"/>
    ${fcSvg}
  `;
}

// Mixed layouts use a common masthead and calendar. Coordinates are in the native viewBox.
function text(x: number, y: number, size: number, value: string | number, fill: string,
  anchor = 'start', weight = 700, book = false) {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}"${book ? ` font-family="${serif}"` : ''}>${value}</text>`;
}
function rect(x: number, y: number, width: number, height: number, fill: string, radius = 0,
  stroke = 'none', opacity = 1) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="2" opacity="${opacity}"/>`;
}
function clipped(id: string, x: number, y: number, width: number, height: number, body: string) {
  return `<clipPath id="${id}">${rect(0, 0, width, height, 'white', 16)}</clipPath>
    <g transform="translate(${x} ${y})" clip-path="url(#${id})">${body}</g>`;
}

function digestWeather(w: Scene['weather'], t: ThemeColors, portrait: boolean, focus: boolean, news: boolean) {
  const cur = w.current, range = `${w.todayTemperature.tempMin}° ~ ${w.todayTemperature.tempMax}${w.unit}`;
  const wind = cur.windDir + ' ' + cur.windSpeed;
  const stats = `体感 ${cur.feelsLike}°　湿度 ${cur.humidity}%`;
  const sun = `日出 ${cur.sunrise}　日落 ${cur.sunset}`;
  const size = portrait ? (news || focus ? 96 : 120) : focus ? 138 : 122;
  const temp = (x: number, y: number) => text(x, y, Math.min(size, (portrait ? 330 : focus ? 300 : 228) /
    (String(cur.temp).length * .65 + .45)), `${cur.temp}<tspan font-size="34" dy="-40">${w.unit}</tspan>`, t.text, 'start', 900);
  if (portrait) {
    const h = news || focus ? 140 : 176, mid = 180 + h / 2;
    return rect(64, 180, 1136, h, t.wash, 18) +
      weatherIconSvg(cur.icon, 94, mid - size / 2, size, t.text) + temp(240, mid + size * .35) +
      text(525, mid - 10, 42, cur.description, t.text, 'start', 900) +
      text(525, mid + 36, 21, range + ' · ' + stats, t.text) +
      text(1168, mid - 14, 22, wind + ' · ' + cur.moonPhaseName, t.muted, 'end') +
      text(1168, mid + 36, 21, sun, t.muted, 'end');
  }
  const edge = focus ? 736 : 616;
  return rect(64, 182, focus ? 704 : 584, focus ? 304 : 316, t.wash, 18) +
    weatherIconSvg(cur.icon, 94, 212, focus ? 144 : 134, t.text) + temp(focus ? 268 : 240, 322) +
    text(edge, 268, Math.min(46, (focus ? 165 : 134) / cur.description.length), cur.description, t.text, 'end', 900) +
    text(edge, 318, 21, range, t.muted, 'end') + rect(94, 364, edge - 94, 2, t.hair) +
    text(94, 410, 22, stats, t.text) + text(edge, 410, 21, wind, t.text, 'end') +
    text(94, 454, 21, sun, t.muted) + text(edge, 454, 21, '月相 ' + cur.moonPhaseName, t.muted, 'end');
}

function digestCalendar(c: Scene['calendar'], t: ThemeColors, portrait: boolean, focus: boolean, news: boolean) {
  const x = portrait ? 64 : 92, width = portrait ? 1136 : focus ? 648 : 528;
  const top = portrait ? (focus ? 708 : news ? 414 : 464) : focus ? 640 : 656;
  const bottom = portrait ? (focus ? 1242 : news ? 726 : 944) : 1172;
  const cw = width / 7, ch = (bottom - top) / 6;
  const y = portrait ? top - 55 : top - 76;
  let svg = portrait ? '' : rect(64, focus ? 518 : 526, width + 56, focus ? 682 : 674, t.bg, 18, t.hair);
  svg += text(x, y, 29, `${c.year}年${c.month}月`, t.text, 'start', 900) +
    text(x + width, y, 21, '农历' + c.lunarMonth + ' · ' + c.solarTerm, t.muted, 'end') +
    rect(x, top - (portrait ? 6 : 54), width, 2, t.line);
  [...'一二三四五六日'].forEach((day, i) => {
    svg += text(x + (i + .5) * cw, top - 17, 21, day, i >= 5 ? t.muted : t.text, 'middle');
  });
  c.days.forEach((d, i) => {
    const cx = x + (i % 7 + .5) * cw, row = top + Math.floor(i / 7) * ch;
    if (portrait) svg += rect(cx - cw / 2, row + ch, cw, 1, t.hair);
    if (d.isToday) svg += rect(cx - cw * .39, row + 3, cw * .78, ch - 6, t.highlight, 9);
    const fg = d.isToday ? t.highlightText : d.isCurrentMonth ? t.text : t.dim;
    const sub = d.isToday || d.isSolarTerm || !d.isCurrentMonth ? fg : t.muted;
    const compact = portrait && news;
    svg += text(cx - (compact ? 26 : 0), row + ch * (compact ? .68 : .48),
      compact ? 28 : 32, d.solarDay, fg, 'middle', 800) +
      text(cx + (compact ? 28 : 0), row + ch * (compact ? .64 : .79), 17, d.lunarDay, sub, 'middle', 500);
  });
  return svg;
}

function digestForecast(w: Scene['weather'], t: ThemeColors) {
  let svg = rect(800, 922, 816, 278, t.bg, 18, t.hair);
  w.forecast.forEach((f, i) => {
    const cx = 800 + (i + .5) * 816 / w.forecast.length;
    if (i) svg += rect(cx - 408 / w.forecast.length, 950, 2, 220, t.hair);
    svg += text(cx, 975, 23, f.time, t.muted, 'middle') + weatherIconSvg(f.icon, cx - 36, 996, 72, t.text) +
      text(cx, 1120, 36, f.temp + '°', t.text, 'middle', 900) + text(cx, 1160, 22, f.desc, t.muted, 'middle');
  });
  return svg;
}

type CountdownStyle = 'split' | 'badge' | 'bento';
type EventDay = ReturnType<typeof upcoming>[number];

function countdownCard(t: ThemeColors, item: EventDay, index: number, x: number, y: number,
  width: number, height: number, style: CountdownStyle) {
  const hero = index === 0, elapsed = item.daysLeft < 0;
  const fg = hero ? t.highlightText : t.text, sub = hero ? fg : t.muted;
  const repeat = { yearly: '每年循环', countup: '正计时', none: '倒计时' }[item.repeat];
  const date = (item.pinned ? '★ 置顶 · ' : '') + item.targetDate + ' · ' + repeat;
  const digits = String(Math.abs(item.daysLeft)), label = elapsed ? '已过' : '剩余';
  const progress = elapsed ? 1 : Math.max(.05, Math.min(1, 1 - item.daysLeft / (item.repeat === 'yearly' ? 365 : 90)));
  const bar = (left: number, top: number, span: number, captions: boolean) =>
    rect(left, top, span, 10, fg, 5, 'none', .23) + rect(left, top, span * progress, 10, fg, 5) +
    (captions ? text(left, top + 35, 18, elapsed ? '起始日至今' : '距目标日进度', sub) +
      text(left + span, top + 35, 18, elapsed ? '持续记录中' : Math.round(progress * 100) + '%', sub, 'end') : '');
  const number = (cx: number, baseline: number, space: number, maxSize: number, color: string, anchor = 'end') =>
    text(cx, baseline, Math.min(maxSize, (space - 42) / (.67 * digits.length)),
      digits + '<tspan font-size="28" dx="6">天</tspan>', color, anchor, 700, true);
  const info = (left: number, span: number, titleY: number, noteY: number, size: number, noteSize = 22) =>
    clipped('details' + index, left, 0, span, height,
      text(0, titleY, size, short(item.title, span / size), fg, 'start', 700, true) +
      text(0, noteY, noteSize, short(item.note ?? '', span / noteSize), sub, 'start', 500));
  let body = `<title>${label} ${digits} 天</title>`;
  if (style === 'bento') {
    const tall = height > 400;
    body += text(30, 48, 21, (item.pinned ? '★ ' : '') + item.targetDate, sub) +
      text(width - 30, 48, 20, repeat, sub, 'end') +
      info(30, width - 60, tall ? 130 : 110, tall ? 176 : 152, 38, 21) +
      rect(30, tall ? 226 : 182, width - 60, 2, t.hair) +
      text(30, tall ? 278 : 227, 21, label, sub) +
      number(width - 30, height - 72, width - 130, tall ? 138 : 94, fg) +
      bar(30, height - 46, width - 60, elapsed);
  } else if (style === 'badge') {
    const large = height > 400, badgeW = large ? 328 : width > 1000 ? 304 : 268;
    const left = width - badgeW - 36, cx = left + badgeW / 2;
    const badgeY = large ? 112 : 32, badgeH = large ? 236 : height - 64;
    body += text(36, 50, 21, date, fg) +
      info(36, left - 70, large ? 184 : height * .46, large ? 244 : height * .46 + 48, large ? 52 : 46) +
      rect(left, badgeY, badgeW, badgeH, t.bg, 16) +
      text(cx, badgeY + 44, 21, label + '天数', t.muted, 'middle') +
      number(cx, badgeY + badgeH - 36, badgeW - 20, badgeH * .55, t.text, 'middle') +
      bar(36, height - (large ? 86 : 54), large ? width - 72 : left - 76, large || elapsed);
    if (large) body += rect(36, 80, width - 72, 2, fg, 0, 'none', .25);
  } else {
    const tall = height >= 260, divider = width === 932 ? 580 : width === 816 ? 564 : 782;
    const size = tall ? 44 : height < 170 ? 36 : 40;
    const caption = elapsed && !tall ? ' · 起始日至今 / 持续记录中' : '';
    const meta = tall ? rect(34, 30, 110, 34, hero ? fg : t.highlight, 17, 'none', hero ? .2 : 1) +
      text(89, 54, 18, item.pinned ? '★ 置顶' : repeat, t.highlightText, 'middle', 800) +
      text(160, 54, 21, item.targetDate + (item.pinned ? ' · ' + repeat : ''), sub) :
      text(34, 41, 19, date + caption, sub);
    body += meta +
      info(34, divider - 72, tall ? height * .45 : height * .56, tall ? height * .45 + 48 : height * .56 + 36, size, 21) +
      `<path d="M${divider} 26 v${height - 52}" stroke="${fg}" opacity=".3" stroke-width="2" stroke-dasharray="5 5"/>` +
      text(width - 36, tall ? 62 : 46, 21, label + (tall ? '天数' : ''), sub, 'end') +
      number(width - 36, height * (tall ? .66 : .79), width - divider - 56, tall ? 126 : height * .5, fg);
    if (!tall) body += rect(34, height - 14, divider - 78, 5, fg, 2, 'none', .23) +
      rect(34, height - 14, (divider - 78) * progress, 5, fg, 2);
    if (tall) body += bar(34, height - 62, divider - 78, true) +
      text(width - 36, height - 40, 20, item.targetDate.replaceAll('-', '.'), sub, 'end');
  }
  return rect(x, y, width, height, hero ? t.highlight : t.wash, 18, hero ? 'none' : t.hair) +
    clipped('event' + index, x, y, width, height, body);
}

function renderCountdown(scene: Scene, t: ThemeColors, p: Profile) {
  const items = upcoming(p.countdowns, scene.calendar.today);
  const portrait = p.orientation === 'portrait', focus = p.template.includes('-focus');
  const x = portrait ? 64 : focus ? 800 : 684, width = portrait ? 1136 : focus ? 816 : 932;
  const card = (i: number, y: number, h: number, style: CountdownStyle = 'split',
    left = x, span = width) => items[i] ? countdownCard(t, items[i], i, left, y, span, h, style) : '';
  const empty = (y: number, h: number) => rect(x, y, width, h, t.wash, 18) +
    text(x + width / 2, y + h / 2 + 12, 34, '暂无倒数日', t.muted, 'middle');
  if (focus) {
    const y = portrait ? 344 : 182, h = portrait ? 248 : 304;
    return (items.length ? card(0, y, h, 'badge') : empty(y, h)) +
      (portrait ? card(1, 1282, 154) + card(2, 1456, 154) :
        card(1, 518, 176) + card(2, 718, 176) + digestForecast(scene.weather, t));
  }
  if (p.template.includes('-bento')) {
    const y = portrait ? 978 : 182, h = portrait ? 278 : 494;
    const row = portrait ? 1282 : 698, subH = portrait ? 334 : 502, half = (width - 24) / 2;
    if (!items.length) return empty(y, h);
    return card(0, y, h, 'badge') + (items.length === 3 ?
      card(1, row, subH, 'bento', x, half) + card(2, row, subH, 'bento', x + half + 24, half) :
      card(1, row, subH));
  }
  const top = portrait ? 1024 : 266, h = portrait ? 184 : 292;
  return text(x, top - (portrait ? 22 : 40), portrait ? 30 : 34, '倒数日 · 重要日程', t.text, 'start', 700, true) +
    text(x + width, top - (portrait ? 22 : 40), 20, 'COUNTDOWN · ' + items.length + ' 项', t.muted, 'end') +
    (portrait ? '' : rect(x, 244, width, 3, t.line)) +
    (items.length ? items.map((_, i) => card(i, top + i * (portrait ? 202 : 316), h)).join('') : empty(top, h));
}

function storyCard(t: ThemeColors, article: Article, index: number, x: number, y: number,
  width: number, height: number, summaryLines: number) {
  const lead = index === 0, wide = width > 800, tall = height >= 400;
  const pad = wide ? 28 : 20, span = width - 2 * pad;
  const spacious = wide && height >= 320;
  const preferred = wide ? (spacious ? 44 : lead ? 36 : 32) : tall ? 33 : 28;
  const title = clean(article.title);
  // Slightly reduce near-fitting headlines to avoid an orphaned final character.
  const reduced = Math.ceil(preferred * .9);
  const titleSize = wrapText(title, span / reduced, 2).length === 1 &&
    wrapText(title, span / preferred, 2).length > 1 ? reduced : preferred;
  const size = spacious ? 28 : tall ? 25 : wide && height > 250 ? 23 : 21;
  const leading = Math.round(size * (tall ? 1.55 : 1.34));
  const titles = wrapText(title, span / titleSize, 2);
  const titleTop = tall ? 84 : 51;
  const titleStep = Math.round(titleSize * 1.2);
  const summaryTop = titleTop + titles.length * titleStep + (tall ? 20 : 8);
  const fit = Math.max(0, Math.floor((height - summaryTop - size - 14) / leading) + 1);
  const rows = wrapText(clean(article.summary), span / size, Math.min(summaryLines, fit));
  const tag = short(article.tag || '', 7);
  // Distribute spare height without shrinking the available line count.
  const spare = height - summaryTop - rows.length * leading - 10;
  const inset = Math.max(0, Math.min(wide ? height : height * .12, Math.floor(spare * .36)));
  const metaY = (tall ? 48 : 36) + inset;
  let body = rect(pad, metaY - 22, 62, 30, t.highlight, 5) +
    text(pad + 31, metaY, 18, lead ? '头条' : String(index + 1).padStart(2, '0'), t.highlightText, 'middle', 800) +
    text(pad + 76, metaY, 19, tag, t.muted) +
    text(width - pad, metaY, 19, esc(article.publishedAt ?? ''), t.muted, 'end');
  titles.forEach((line, i) => {
    body += text(pad, inset + titleTop + titleSize + i * titleStep, titleSize, esc(line), t.text, 'start', 700, true);
  });
  rows.forEach((line, i) => {
    body += text(pad, inset + summaryTop + size + i * leading, size, esc(line), t.text, 'start', 500);
  });
  return rect(x, y, width, height, lead ? t.wash : t.bg, 16, lead ? t.line : t.hair) +
    clipped('story' + index, x, y, width, height, body);
}

function renderNews(t: ThemeColors, p: Profile, articles: Article[]) {
  const portrait = p.orientation === 'portrait';
  const x = portrait ? 64 : 684, width = portrait ? 1136 : 932;
  const top = portrait ? 804 : 252, height = (portrait ? 1616 : 1200) - top;
  const items = articles.slice(0, p.news.limit), count = items.length;
  let svg = text(x, top - 34, 36, '每日新闻', t.text, 'start', 700, true) +
    text(x + width, top - 36, 20, `DAILY BRIEF · ${count} 条精选`, t.muted, 'end') +
    rect(x, top - 18, width, 3, t.line);
  if (!count) return svg + text(x, top + 90, 32, '暂无新闻 / RSS 源暂不可用', t.muted);
  const gap = 18, half = (width - gap) / 2;
  const lead = count === 1 ? height : count === 2 ? (height - gap) / 2 :
    count === 3 ? (portrait ? 328 : 366) : (portrait ? 242 : 282);
  const rows = count > 3 ? 2 : 1;
  const rowHeight = (height - lead) / rows - gap;
  items.forEach((item, i) => {
    const full = !i || count === 2 || (count === 4 && i === 3);
    const left = full || i % 2 ? x : x + half + gap;
    const y = i ? top + lead + gap + Math.floor((i - 1) / 2) * (rowHeight + gap) : top;
    svg += storyCard(t, item, i, left, y, full ? width : half, i ? rowHeight : lead, p.news.summaryLines);
  });
  return svg;
}

function renderDigest(scene: Scene, t: ThemeColors, profile: Profile, articles: Article[]) {
  const portrait = profile.orientation === 'portrait', focus = profile.template.includes('-focus');
  const news = profile.template.startsWith('weather-news');
  const { weather: w, calendar: c } = scene;
  const right = portrait ? 1200 : 1616;
  return text(64, 96, 42, w.current.locationName, t.text, 'start', 900) +
    text(right, 94, 31, fmtDate(c.today) + ' · ' + c.weekday, t.text, 'end', 800) +
    text(64, 132, 21, '更新 ' + w.current.updatedAt, t.muted) +
    text(right, 132, 22, '农历' + c.lunarMonth + c.lunarDay + ' · ' + c.lunarYear, t.muted, 'end') +
    rect(64, 156, right - 64, 4, t.line) +
    digestWeather(w, t, portrait, focus, news) + digestCalendar(c, t, portrait, focus, news) +
    (news ? renderNews(t, profile, articles) : renderCountdown(scene, t, profile));
}
