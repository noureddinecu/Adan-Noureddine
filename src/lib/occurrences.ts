import type { AppData, Occurrence, Payment } from './types';
import { daysInMonth, diffDays, monthIndex, parseISO, toISO, addDays } from './dates';

export function paidKey(paymentId: string, date: string): string {
  return `${paymentId}|${date}`;
}

function monthStep(p: Payment): number {
  switch (p.frequency) {
    case 'monthly':
      return 1;
    case 'quarterly':
      return 3;
    case 'yearly':
      return 12;
    default:
      return 0;
  }
}

/** Occurrences of one payment falling inside a given month (m is 0-based). */
export function occurrencesInMonth(p: Payment, y: number, m: number): { date: string; index: number }[] {
  const start = parseISO(p.startDate);
  const withinCount = (i: number) => p.count === undefined || i < p.count;

  if (p.frequency === 'once') {
    return start.y === y && start.m === m ? [{ date: p.startDate, index: 1 }] : [];
  }

  if (p.frequency === 'weekly') {
    const first = toISO(y, m, 1);
    const last = toISO(y, m, daysInMonth(y, m));
    const out: { date: string; index: number }[] = [];
    let i = Math.max(0, Math.ceil(diffDays(p.startDate, first) / 7));
    for (;;) {
      if (!withinCount(i)) break;
      const date = addDays(p.startDate, i * 7);
      if (date > last) break;
      out.push({ date, index: i + 1 });
      i++;
    }
    return out;
  }

  const step = monthStep(p);
  const diff = monthIndex(y, m) - monthIndex(start.y, start.m);
  if (diff < 0 || diff % step !== 0) return [];
  const i = diff / step;
  if (!withinCount(i)) return [];
  const day = Math.min(start.d, daysInMonth(y, m));
  return [{ date: toISO(y, m, day), index: i + 1 }];
}

export function monthOccurrences(data: AppData, y: number, m: number): Occurrence[] {
  const out: Occurrence[] = [];
  for (const p of data.payments) {
    for (const o of occurrencesInMonth(p, y, m)) {
      out.push({ payment: p, date: o.date, index: o.index, paid: Boolean(data.paid[paidKey(p.id, o.date)]) });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.payment.name.localeCompare(b.payment.name)));
}

/** Occurrences between two dates inclusive (used for reminders and "upcoming"). */
export function occurrencesBetween(data: AppData, from: string, to: string): Occurrence[] {
  const a = parseISO(from);
  const b = parseISO(to);
  const out: Occurrence[] = [];
  for (let mi = monthIndex(a.y, a.m); mi <= monthIndex(b.y, b.m); mi++) {
    const y = Math.floor(mi / 12);
    const m = mi % 12;
    for (const o of monthOccurrences(data, y, m)) {
      if (o.date >= from && o.date <= to) out.push(o);
    }
  }
  return out;
}

export interface MonthSummary {
  total: number;
  paid: number;
  left: number;
  overdue: number;
  count: number;
}

export function summarize(occ: Occurrence[], today: string): MonthSummary {
  let total = 0;
  let paid = 0;
  let overdue = 0;
  for (const o of occ) {
    total += o.payment.amount;
    if (o.paid) paid += o.payment.amount;
    else if (o.date < today) overdue += o.payment.amount;
  }
  return { total, paid, left: total - paid, overdue, count: occ.length };
}

/** Yearly cost of a payment, assuming it keeps going (for the "cost per year" hint). */
export function yearlyCost(p: Payment): number {
  switch (p.frequency) {
    case 'monthly':
      return p.amount * 12;
    case 'quarterly':
      return p.amount * 4;
    case 'yearly':
      return p.amount;
    case 'weekly':
      return p.amount * 52;
    default:
      return p.amount;
  }
}
