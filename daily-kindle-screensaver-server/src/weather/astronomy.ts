/** Night-mode utilities. */


/**
 * Night mode check. Supports 'off', 'on', 'auto' (via sunrise/sunset),
 * or 'HH-HH' interval (e.g. '22-06').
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
      const h = now.getHours();
      const sr = sunrise.getHours();
      const ss = sunset.getHours();
      return h < sr || h >= ss;
    }
    default: {
      // HH-HH format, supports wrap-around
      const m = mode.match(/^(\d{1,2})-(\d{1,2})$/);
      if (!m) return false;
      const from = parseInt(m[1], 10);
      const to = parseInt(m[2], 10);
      const h = now.getHours();
      if (from > to) return from <= h || to > h;
      return from <= h && to > h;
    }
  }
}
