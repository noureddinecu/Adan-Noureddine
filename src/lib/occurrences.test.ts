import { describe, expect, it } from 'vitest';
import { occurrencesInMonth, monthOccurrences, summarize, paidKey } from './occurrences';
import type { AppData, Payment } from './types';

const base: Payment = {
  id: 'p', name: 'X', category: 'other', amount: 100, frequency: 'monthly',
  startDate: '2026-01-31', remindDaysBefore: 1, color: '#000', createdAt: '',
};

describe('occurrencesInMonth', () => {
  it('clamps monthly day 31 to end of February', () => {
    expect(occurrencesInMonth(base, 2026, 1)).toEqual([{ date: '2026-02-28', index: 2 }]);
  });
  it('returns nothing before start', () => {
    expect(occurrencesInMonth(base, 2025, 11)).toEqual([]);
  });
  it('stops after count installments', () => {
    const p = { ...base, startDate: '2026-03-24', count: 10 };
    expect(occurrencesInMonth(p, 2026, 11)).toEqual([{ date: '2026-12-24', index: 10 }]);
    expect(occurrencesInMonth(p, 2027, 0)).toEqual([]);
  });
  it('handles quarterly and yearly', () => {
    const q = { ...base, frequency: 'quarterly' as const, startDate: '2026-01-15' };
    expect(occurrencesInMonth(q, 2026, 3)).toEqual([{ date: '2026-04-15', index: 2 }]);
    expect(occurrencesInMonth(q, 2026, 4)).toEqual([]);
    const y = { ...base, frequency: 'yearly' as const, startDate: '2024-02-29' };
    expect(occurrencesInMonth(y, 2026, 1)).toEqual([{ date: '2026-02-28', index: 3 }]);
  });
  it('handles weekly across month boundary', () => {
    const w = { ...base, frequency: 'weekly' as const, startDate: '2026-11-27' };
    expect(occurrencesInMonth(w, 2026, 10).map((o) => o.date)).toEqual(['2026-11-27']);
    expect(occurrencesInMonth(w, 2026, 11).map((o) => o.date)).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
    expect(occurrencesInMonth(w, 2026, 11)[0].index).toBe(2);
  });
  it('handles once', () => {
    const o = { ...base, frequency: 'once' as const, startDate: '2026-11-03' };
    expect(occurrencesInMonth(o, 2026, 10)).toEqual([{ date: '2026-11-03', index: 1 }]);
    expect(occurrencesInMonth(o, 2026, 11)).toEqual([]);
  });
});

describe('summarize', () => {
  it('splits paid, left and overdue', () => {
    const a = { ...base, id: 'a', startDate: '2026-11-05' };
    const b = { ...base, id: 'b', amount: 250, startDate: '2026-11-25' };
    const c = { ...base, id: 'c', amount: 40, startDate: '2026-11-10' };
    const data: AppData = { version: 1, payments: [a, b, c], paid: { [paidKey('a', '2026-11-05')]: 'x' }, settings: { reminderHour: 9 } };
    const s = summarize(monthOccurrences(data, 2026, 10), '2026-11-22');
    expect(s).toEqual({ total: 390, paid: 100, left: 290, overdue: 40, count: 3 });
  });
});
