import { statelessTemplates, type StatelessTemplate } from './templates.js';
/**
 * Typed parsing/validation for /screensaver.png and /preview.svg query strings.
 * Query values arrive as strings (or string[]); we coerce and clamp safely.
 */

export interface ScreensaverQuery {
  template?: StatelessTemplate;
  width?: number;
  height?: number;
  night?: string;
  locationId?: string;
  locationName?: string;
  locationAdm2?: string;
  locationAdm1?: string;
  displayTag?: string;
  mock: boolean;
  norotate: boolean;
}

export interface ScreensaverQueryInput {
  template?: StatelessTemplate;
  width?: number;
  height?: number;
  night?: string;
  locationId?: string;
  locationName?: string;
  locationAdm2?: string;
  locationAdm1?: string;
  displayTag?: string;
  mock?: string;
  norotate?: string;
}

// The bundled city list includes short alphanumeric IDs such as CA3 and 1B6D3.
export const locationIdPattern = /^[A-Za-z0-9]{3,12}$/;

export const screensaverQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    template: { type: 'string', enum: Object.keys(statelessTemplates) },
    width: { type: 'integer', minimum: 400, maximum: 2500 },
    height: { type: 'integer', minimum: 400, maximum: 2500 },
    night: { type: 'string', pattern: '^(?:off|on|auto|(?:[01]?\\d|2[0-3])-(?:[01]?\\d|2[0-3]))$' },
    locationId: { type: 'string', pattern: locationIdPattern.source },
    locationName: { type: 'string', minLength: 1, maxLength: 64 },
    locationAdm2: { type: 'string', minLength: 1, maxLength: 64 },
    locationAdm1: { type: 'string', minLength: 1, maxLength: 64 },
    displayTag: { type: 'string', pattern: '^(?:0[xX])?[0-9a-fA-F]$' },
    mock: { type: 'string', pattern: '^(?:0|1|false|true)$' },
    norotate: { type: 'string', pattern: '^(?:0|1|false|true)$' },
  },
} as const;

function asString(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (Array.isArray(v)) return asString(v[0]);
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return undefined;
}

function parseBoolFlag(v: unknown): boolean {
  const s = asString(v);
  if (s == null || s === '') return false;
  return s !== '0' && s.toLowerCase() !== 'false';
}

/**
 * Accept only bounded ASCII alphanumeric QWeather IDs so
 * it cannot inject extra query parameters into the upstream URL.
 */
export function sanitizeLocationId(raw: unknown): string | undefined {
  const s = asString(raw)?.trim();
  if (!s) return undefined;
  if (!locationIdPattern.test(s)) return undefined;
  return s;
}

/** Cap free-text header overrides (names only; never used in API URLs). */
function sanitizeDisplayText(raw: unknown, maxLen = 64): string | undefined {
  const s = asString(raw)?.trim();
  if (!s) return undefined;
  // Strip control chars; keep CJK/letters/spaces/punctuation used in place names.
  const cleaned = s.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, maxLen);
  return cleaned || undefined;
}

/** Night mode: off | on | auto | HH-HH */
export function sanitizeNightMode(raw: unknown): string | undefined {
  const s = asString(raw)?.trim();
  if (!s) return undefined;
  if (s === 'off' || s === 'on' || s === 'auto') return s;
  if (/^(?:[01]?\d|2[0-3])-(?:[01]?\d|2[0-3])$/.test(s)) return s;
  return undefined;
}

export function parseScreensaverQuery(raw: ScreensaverQueryInput | undefined | null): ScreensaverQuery {
  const q = raw ?? {};
  const widthRaw = asString(q.width);
  const heightRaw = asString(q.height);
  const width = widthRaw != null && widthRaw !== '' ? Number(widthRaw) : undefined;
  const height = heightRaw != null && heightRaw !== '' ? Number(heightRaw) : undefined;

  return {
    template: q.template,
    width: width != null && Number.isFinite(width) ? width : undefined,
    height: height != null && Number.isFinite(height) ? height : undefined,
    night: sanitizeNightMode(q.night),
    locationId: sanitizeLocationId(q.locationId),
    locationName: sanitizeDisplayText(q.locationName),
    locationAdm2: sanitizeDisplayText(q.locationAdm2),
    locationAdm1: sanitizeDisplayText(q.locationAdm1),
    displayTag: asString(q.displayTag)?.trim() || undefined,
    mock: parseBoolFlag(q.mock),
    norotate: parseBoolFlag(q.norotate),
  };
}
