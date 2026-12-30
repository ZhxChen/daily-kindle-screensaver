export interface Countdown {
  title: string;
  targetDate: string;
  repeat: 'none' | 'yearly' | 'countup';
  pinned: boolean;
  note?: string;
}

export function localDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

export function dateOf(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function upcoming(items: Countdown[], now: Date) {
  const today = dateOf(localDay(now));
  return items.map(item => {
    let target = dateOf(item.targetDate);
    if (item.repeat === 'yearly') {
      const m = target.getMonth(), d = target.getDate();
      const occurrence = (year: number) =>
        new Date(year, m, Math.min(d, new Date(year, m + 1, 0).getDate()));
      target = occurrence(today.getFullYear());
      if (target < today) target = occurrence(today.getFullYear() + 1);
    }
    // Subtract local midnights and compensate for DST offset changes.
    const offset = target.getTimezoneOffset() - today.getTimezoneOffset();
    const daysLeft = Math.round((+target - +today - offset * 60000) / 86400000);
    return { ...item, targetDate: localDay(target), daysLeft };
  }).filter(item => item.daysLeft >= 0 || item.repeat === 'countup')
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Math.abs(a.daysLeft) - Math.abs(b.daysLeft))
    .slice(0, 3);
}
