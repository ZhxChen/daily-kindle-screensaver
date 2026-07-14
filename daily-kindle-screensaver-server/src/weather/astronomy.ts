/** Night-mode utilities. */


/**
 * Night mode check. Supports 'off', 'on', 'auto' (via sunrise/sunset),
 * or 'HH-HH' interval (e.g. '22-06').
 *
 * `auto` compares full timestamps (not hour-only), so e.g. 18:30 is still
 * daytime when sunset is 18:45.
 */
export function isNightMode(
  now: Date,
  sunrise: Date,
  sunset: Date,
  mode: string,
): boolean {
  switch (mode) {
    case 'on':
      return true;
    case 'off':
      return false;
    case 'auto': {
      const t = now.getTime();
      return t < sunrise.getTime() || t >= sunset.getTime();
    }
    default: {
      // HH-HH format, supports wrap-around (hour granularity by design)
      const m = mode.match(/^(\d{1,2})-(\d{1,2})$/);
      if (!m) return false;
      const from = parseInt(m[1], 10);
      const to = parseInt(m[2], 10);
      const h = now.getHours();
      if (from > to) return from <= h || h < to;
      return from <= h && h < to;
    }
  }
}
