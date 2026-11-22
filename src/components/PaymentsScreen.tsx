import { useMemo, useState } from 'react';
import type { AppData, Payment } from '../lib/types';
import { FREQUENCY_LABELS } from '../lib/types';
import { CATEGORIES } from '../data/categories';
import { MONTHS_AR, parseISO, todayISO, addDays } from '../lib/dates';
import { occurrencesBetween, yearlyCost } from '../lib/occurrences';
import { money } from '../lib/format';
import Badge from './Badge';

export default function PaymentsScreen({ data, onEdit, onAdd }: { data: AppData; onEdit: (p: Payment) => void; onAdd: () => void }) {
  const [q, setQ] = useState('');
  const today = todayISO();

  const nextDue = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of occurrencesBetween(data, today, addDays(today, 400))) {
      if (!o.paid && !map.has(o.payment.id)) map.set(o.payment.id, o.date);
    }
    return map;
  }, [data, today]);

  const filtered = data.payments.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  const groups = CATEGORIES.map((c) => ({ c, items: filtered.filter((p) => p.category === c.id) })).filter((g) => g.items.length);

  const monthlyEquivalent = data.payments
    .filter((p) => p.frequency !== 'once')
    .reduce((s, p) => s + yearlyCost(p) / 12, 0);

  return (
    <div className="payments-screen">
      <h1 className="page-title">الأداءات ديالي</h1>

      {data.payments.length > 0 && (
        <div className="card stats">
          <div>
            <div className="muted small">المعدل فالشهر</div>
            <div className="stat">{money(Math.round(monthlyEquivalent))} درهم</div>
          </div>
          <div>
            <div className="muted small">فالعام</div>
            <div className="stat">{money(Math.round(monthlyEquivalent * 12))} درهم</div>
          </div>
          <div>
            <div className="muted small">العدد</div>
            <div className="stat">{data.payments.length}</div>
          </div>
        </div>
      )}

      {data.payments.length > 3 && <input className="input search" placeholder="🔍 قلب..." value={q} onChange={(e) => setQ(e.target.value)} />}

      {groups.map(({ c, items }) => (
        <section key={c.id} className="group">
          <h2 className="group-title">
            {c.emoji} {c.label}
          </h2>
          {items.map((p) => {
            const nd = nextDue.get(p.id);
            const nextLabel = nd ? `${parseISO(nd).d} ${MONTHS_AR[parseISO(nd).m]}` : 'سالا';
            return (
              <button key={p.id} className="card pay-item" onClick={() => onEdit(p)}>
                <Badge payment={p} size="md" />
                <div className="occ-info">
                  <div className="occ-name">{p.name}</div>
                  <div className="muted small">
                    {FREQUENCY_LABELS[p.frequency]}
                    {p.count ? ` · ${p.count} مرات` : ''} · الجاي: {nextLabel}
                  </div>
                  {p.count ? (
                    <div className="muted small">المجموع: {money(p.amount * p.count)} درهم</div>
                  ) : p.frequency !== 'once' && p.frequency !== 'yearly' ? (
                    <div className="muted small">كيكلفك {money(yearlyCost(p))} درهم فالعام</div>
                  ) : null}
                </div>
                <div className="occ-amount">
                  {money(p.amount)}
                  <span className="currency">درهم</span>
                </div>
              </button>
            );
          })}
        </section>
      ))}

      {data.payments.length === 0 && (
        <div className="empty-state card">
          <div className="empty-emoji">🧾</div>
          <div className="empty-title">ما زال ما زدتي حتى أداء</div>
          <button className="btn-primary" onClick={onAdd}>
            زيد أداء
          </button>
        </div>
      )}
    </div>
  );
}
