/**
 * Simplified SVG weather icon generation.
 * Instead of webfonts, we use SVG path strings keyed by OWM weather ID + day/night.
 */

export type IconSet = 'clear' | 'cloud' | 'rain' | 'snow' | 'thunder' | 'fog' | 'night-clear' | 'night-cloud' | 'night-rain';

function categorize(code: number): IconSet {
  // 1. Clear / Sunny
  if (code === 100) return 'clear';
  if (code === 150) return 'night-clear';

  // 2. Clouds / Overcast
  if (code === 101 || code === 102 || code === 103 || code === 104) return 'cloud';
  if (code === 151 || code === 152 || code === 153) return 'night-cloud';

  // 3. Thunder
  if (code === 302 || code === 303 || code === 304 || code === 352 || code === 353 || code === 354) return 'thunder';

  // 4. Rain
  if (code >= 300 && code <= 399) {
    if (code >= 350) return 'night-rain';
    return 'rain';
  }

  // 5. Snow
  if (code >= 400 && code <= 499) return 'snow';

  // 6. Fog / Haze / Dust
  if (code >= 500 && code <= 515) return 'fog';

  // Fallback
  return 'clear';
}

/**
 * Returns an SVG markup string for a simplified weather icon.
 * All icons are designed to fit within a 128x128 viewBox.
 */
export function renderWeatherSvg(iconCode: number, size: number): string {
  const cat = categorize(iconCode);
  const vb = 128;

  const paths: string[] = [];

  switch (cat) {
    case 'clear': {
      paths.push(`<circle cx="64" cy="64" r="27"/>`);
      paths.push(`<line x1="64" y1="10" x2="64" y2="24"/>`);
      paths.push(`<line x1="64" y1="104" x2="64" y2="118"/>`);
      paths.push(`<line x1="10" y1="64" x2="24" y2="64"/>`);
      paths.push(`<line x1="104" y1="64" x2="118" y2="64"/>`);
      paths.push(`<line x1="26" y1="26" x2="36" y2="36"/>`);
      paths.push(`<line x1="92" y1="92" x2="102" y2="102"/>`);
      paths.push(`<line x1="26" y1="102" x2="36" y2="92"/>`);
      paths.push(`<line x1="92" y1="36" x2="102" y2="26"/>`);
      break;
    }
    case 'night-clear': {
      paths.push(`<path d="M78 30a30 30 0 1 0 22 52 38 38 0 0 1-22-52Z"/>`);
      break;
    }
    case 'cloud':
    case 'night-cloud': {
      paths.push(`<path d="M38 88a20 20 0 0 1 0-40 24 24 0 0 1 44-12 28 28 0 0 1 20 52Z"/>`);
      break;
    }
    case 'rain':
    case 'night-rain': {
      paths.push(`<path d="M38 80a20 20 0 0 1 0-40 24 24 0 0 1 44-12 28 28 0 0 1 20 52Z"/>`);
      paths.push(`<line x1="48" y1="92" x2="42" y2="112"/>`);
      paths.push(`<line x1="66" y1="92" x2="60" y2="112"/>`);
      paths.push(`<line x1="84" y1="92" x2="78" y2="112"/>`);
      break;
    }
    case 'snow': {
      paths.push(`<path d="M38 80a20 20 0 0 1 0-40 24 24 0 0 1 44-12 28 28 0 0 1 20 52Z"/>`);
      paths.push(`<circle cx="48" cy="102" r="4" fill="currentColor" stroke="none"/>`);
      paths.push(`<circle cx="66" cy="102" r="4" fill="currentColor" stroke="none"/>`);
      paths.push(`<circle cx="84" cy="102" r="4" fill="currentColor" stroke="none"/>`);
      break;
    }
    case 'thunder': {
      paths.push(`<path d="M38 80a20 20 0 0 1 0-40 24 24 0 0 1 44-12 28 28 0 0 1 20 52Z"/>`);
      paths.push(`<polygon points="65,76 51,98 67,98 55,122 77,92 61,92" fill="currentColor" stroke="none"/>`);
      break;
    }
    case 'fog': {
      paths.push(`<line x1="20" y1="44" x2="108" y2="44"/>`);
      paths.push(`<line x1="20" y1="68" x2="108" y2="68"/>`);
      paths.push(`<line x1="20" y1="92" x2="108" y2="92"/>`);
      break;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</svg>`;
}

/** Moon phase icon as SVG. Used in the calendar section. */
export function renderMoonPhaseSvg(phase: number, size: number): string {
  const r = 22;
  const cx = 32;
  const cy = 32;
  let path = '';

  let p = phase % 1;
  if (p < 0) p += 1;

  // Consistent moon colors: unlit is dark gray/black, lit is white
  const unlitBg = '#2d3748';
  const border = '#4a5568';
  const litColor = '#ffffff';

  if (p < 0.02 || p > 0.98) {
    // New Moon
    path = '';
  } else if (Math.abs(p - 0.5) < 0.02) {
    // Full Moon
    path = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${litColor}"/>`;
  } else {
    const cosPhase = Math.cos(2 * Math.PI * p);
    const minor = Math.abs(cosPhase) * r;
    const waxing = p < 0.5;
    const outerSweep = waxing ? 1 : 0;
    const innerSweep = (waxing === (cosPhase < 0)) ? 1 : 0;
    path = `<path d="M 32 10 A 22 22 0 0 ${outerSweep} 32 54 A ${minor} 22 0 0 ${innerSweep} 32 10 Z" fill="${litColor}"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${unlitBg}" stroke="${border}" stroke-width="2"/>
    ${path}
  </svg>`;
}

/** Sunrise icon: sun rising over horizon. */
export function renderSunriseSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <line x1="6" y1="48" x2="58" y2="48" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="10" y1="56" x2="18" y2="56" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="46" y1="56" x2="54" y2="56" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M 16 48 A 16 16 0 0 1 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="32" y1="6" x2="32" y2="16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="14" y1="18" x2="20" y2="24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="50" y1="18" x2="44" y2="24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="6" y1="34" x2="14" y2="34" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="50" y1="34" x2="58" y2="34" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

/** Sunset icon: sun setting below horizon. */
export function renderSunsetSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <line x1="6" y1="48" x2="58" y2="48" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="10" y1="56" x2="18" y2="56" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="46" y1="56" x2="54" y2="56" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M 16 48 A 16 16 0 0 1 48 48 Z" fill="currentColor"/>
    <line x1="32" y1="6" x2="32" y2="16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="14" y1="18" x2="20" y2="24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="50" y1="18" x2="44" y2="24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

/** Generic moon icon. */
export function renderMoonIconSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <path d="M 44 14 A 22 22 0 1 0 44 50 A 16 16 0 1 1 44 14" fill="currentColor"/>
  </svg>`;
}

/** Generic sun icon (small, simpler than the big weather icon). */
export function renderSunIconSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" stroke-width="3"/>
    <line x1="32" y1="6" x2="32" y2="14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="32" y1="50" x2="32" y2="58" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="6" y1="32" x2="14" y2="32" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="50" y1="32" x2="58" y2="32" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="14" y1="14" x2="20" y2="20" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="44" y1="44" x2="50" y2="50" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="14" y1="50" x2="20" y2="44" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <line x1="44" y1="20" x2="50" y2="14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}
