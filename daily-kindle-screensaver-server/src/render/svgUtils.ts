/**
 * SVG utility helpers.
 */

export function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Calculate font size that scales proportionally in a bounding box. Returns numeric px value. */
export function fs(base: number, canvasWidth: number, refWidth = 1680): number {
  return (base * canvasWidth) / refWidth;
}

/** fmt for scale values like sy. */
export function scale(base: number, canvasSize: number, refSize = 1264): number {
  return (base * canvasSize) / refSize;
}

/** Format a Date to HH:mm. */
export function fmtTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Format a Date to local date string. */
export function fmtDate(d: Date): string {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
