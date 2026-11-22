/** All dates are handled as local calendar dates in YYYY-MM-DD form. */

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toISO(y: number, m: number, d: number): string {
  // m is 0-based
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

export function parseISO(s: string): { y: number; m: number; d: number } {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m: m - 1, d };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export function todayISO(now: Date = new Date()): string {
  return toISO(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseISO(iso);
  const dt = new Date(y, m, d + days);
  return toISO(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  const pa = parseISO(a);
  const pb = parseISO(b);
  const ta = Date.UTC(pa.y, pa.m, pa.d);
  const tb = Date.UTC(pb.y, pb.m, pb.d);
  return Math.round((tb - ta) / 86400000);
}

export function monthIndex(y: number, m: number): number {
  return y * 12 + m;
}

export const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو',
  'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر',
];

/** Week starts on Monday. */
export const WEEKDAYS_AR = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
export const WEEKDAYS_SHORT_AR = ['إث', 'ثلا', 'أرب', 'خم', 'جم', 'سب', 'أح'];

/** 0 = Monday ... 6 = Sunday */
export function weekdayMon0(iso: string): number {
  const { y, m, d } = parseISO(iso);
  return (new Date(y, m, d).getDay() + 6) % 7;
}

export function formatDayLong(iso: string): string {
  const { m, d } = parseISO(iso);
  return `${WEEKDAYS_AR[weekdayMon0(iso)]} ${d} ${MONTHS_AR[m]}`;
}
