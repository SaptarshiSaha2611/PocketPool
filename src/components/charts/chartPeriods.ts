export type ChartPeriod =
  | 'this_month'
  | 'last_working_day'
  | 'next_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'all_time';

export const PERIOD_OPTIONS: Array<{ value: ChartPeriod; label: string }> = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_working_day', label: 'Last working day of the month' },
  { value: 'next_month', label: 'Next month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'this_year', label: 'This year' },
  { value: 'all_time', label: 'All time' },
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function daysBetweenInclusive(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

/**
 * Returns the ISO date (YYYY-MM-DD) of the last weekday (Mon-Fri) of a given
 * 1-indexed month. Saturday and Sunday roll back to Friday.
 */
export function getLastWorkingDayOfMonth(year: number, month: number): string {
  const d = new Date(year, month, 0);
  const dow = d.getDay();
  if (dow === 0) {
    d.setDate(d.getDate() - 2);
  } else if (dow === 6) {
    d.setDate(d.getDate() - 1);
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getPeriodRange(
  period: ChartPeriod,
  todayIso: string,
  entries: Array<{ date: string }>
): { start: string; end: string; daysForAvg: number } {
  const [y, m] = todayIso.split('-').map(Number);
  if (period === 'this_month') {
    const start = `${y}-${pad2(m)}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${y}-${pad2(m)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  if (period === 'last_working_day') {
    const prev = new Date(y, m - 2, 1);
    const start = getLastWorkingDayOfMonth(prev.getFullYear(), prev.getMonth() + 1);
    const end = getLastWorkingDayOfMonth(y, m);
    return {
      start,
      end,
      daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end),
    };
  }
  if (period === 'next_month') {
    const next = new Date(y, m, 1);
    const ny = next.getFullYear();
    const nm = next.getMonth() + 1;
    const lastDay = new Date(ny, nm, 0).getDate();
    const start = `${ny}-${pad2(nm)}-01`;
    const end = `${ny}-${pad2(nm)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, end) };
  }
  if (period === 'last_month') {
    const prev = new Date(y, m - 2, 1);
    const py = prev.getFullYear();
    const pm = prev.getMonth() + 1;
    const lastDay = new Date(py, pm, 0).getDate();
    const start = `${py}-${pad2(pm)}-01`;
    const end = `${py}-${pad2(pm)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, end) };
  }
  if (period === 'this_quarter') {
    const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
    const qEndMonth = qStartMonth + 2;
    const lastDay = new Date(y, qEndMonth, 0).getDate();
    const start = `${y}-${pad2(qStartMonth)}-01`;
    const end = `${y}-${pad2(qEndMonth)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  if (period === 'this_year') {
    const start = `${y}-01-01`;
    const end = `${y}-12-31`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  // all_time
  const dates = entries.map((e) => e.date).filter((d) => d && d.length === 10).sort();
  const start = dates[0] || todayIso;
  const end = dates[dates.length - 1] && dates[dates.length - 1] > todayIso ? dates[dates.length - 1] : todayIso;
  return { start, end, daysForAvg: daysBetweenInclusive(start, end) };
}
