import { useMemo, useState } from 'react';
import type { AppData, Occurrence, Payment } from '../lib/types';
import { CATEGORIES, CATEGORY_BY_ID, type CategoryId } from '../data/categories';
import { daysInMonth, formatDayLong, MONTHS_AR, parseISO, todayISO, toISO, WEEKDAYS_SHORT_AR, weekdayMon0 } from '../lib/dates';
import { monthOccurrences, summarize } from '../lib/occurrences';
import { money } from '../lib/format';
import Badge from './Badge';

interface Props {
  data: AppData;
  selectedDate: string;
  onSelectDate: (d: string) => void;
  onTogglePaid: (paymentId: string, date: string) => void;
  onEdit: (p: Payment) => void;
  onAdd: (date?: string) => void;
}

export default function CalendarScreen({ data, selectedDate, onSelectDate, onTogglePaid, onEdit, onAdd }: Props) {
  const sel = parseISO(selectedDate);
  const [view, setView] = useState({ y: sel.y, m: sel.m });
  const [filter, setFilter] = useState<CategoryId | 'all'>('all');
  const today = todayISO();

  const allOcc = useMemo(() => monthOccurrences(data, view.y, view.m), [data, view]);
  const occ = useMemo(() => (filter === 'all' ? allOcc : allOcc.filter((o) => o.payment.category === filter)), [allOcc, filter]);
  const summary = useMemo(() => summarize(occ, today), [occ, today]);

  const byDate = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const o of occ) {
      const list = map.get(o.date) ?? [];
      list.push(o);
      map.set(o.date, list);
    }
    return map;
  }, [occ]);

  const usedCategories = useMemo(() => {
    const ids = new Set(data.payments.map((p) => p.category));
    return CATEGORIES.filter((c) => ids.has(c.id));
  }, [data.payments]);

  const goMonth = (delta: number) => {
    const mi = view.y * 12 + view.m + delta;
    const y = Math.floor(mi / 12);
    const m = mi % 12;
    setView({ y, m });
    const isCurrent = y === parseISO(today).y && m === parseISO(today).m;
    onSelectDate(isCurrent ? today : toISO(y, m, 1));
  };

  const first = toISO(view.y, view.m, 1);
  const lead = weekdayMon0(first);
  const nDays = daysInMonth(view.y, view.m);
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: nDays }, (_, i) => toISO(view.y, view.m, i + 1))];
  while (cells.length % 7) cells.push(null);

  const dayOcc = byDate.get(selectedDate) ?? [];
  const dayTotal = dayOcc.reduce((s, o) => s + o.payment.amount, 0);
  const income = data.settings.income;

  return (
    <div className="calendar-screen">
      <header className="summary card">
        <div className="summary-label">باقي خاصك تخلص ف{MONTHS_AR[view.m]}</div>
        <div className="summary-amount">
          {money(summary.left)} <span className="currency">درهم</span>
        </div>
        <div className="summary-sub">
          <span>✅ {money(summary.paid)} تخلصات</span>
          {summary.overdue > 0 && <span className="overdue">⚠️ {money(summary.overdue)} متأخرة</span>}
        </div>
        {income ? (
          <div className="summary-income">
            من الدخل ديالك ({money(income)}) كيبقى ليك <b>{money(income - summary.total)}</b> درهم
          </div>
        ) : null}
        {summary.total > 0 && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${(summary.paid / summary.total) * 100}%` }} />
          </div>
        )}
      </header>

      {usedCategories.length > 1 && (
        <div className="chips">
          <button className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            الكل
          </button>
          {usedCategories.map((c) => (
            <button key={c.id} className={`chip ${filter === c.id ? 'active' : ''}`} onClick={() => setFilter(c.id)}>
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      )}

      <section className="card calendar">
        <div className="month-nav">
          <button className="icon-btn" onClick={() => goMonth(-1)} aria-label="الشهر اللي فات">
            ›
          </button>
          <div className="month-title">
            {MONTHS_AR[view.m]} {view.y}
          </div>
          <button className="icon-btn" onClick={() => goMonth(1)} aria-label="الشهر الجاي">
            ‹
          </button>
        </div>
        <div className="grid weekdays">
          {WEEKDAYS_SHORT_AR.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        <div className="grid days">
          {cells.map((iso, i) => {
            if (!iso) return <div key={`e${i}`} className="day empty" />;
            const list = byDate.get(iso) ?? [];
            const allPaid = list.length > 0 && list.every((o) => o.paid);
            const late = list.some((o) => !o.paid && iso < today);
            const cls = ['day', iso === selectedDate && 'selected', iso === today && 'today', list.length > 0 && 'has', allPaid && 'all-paid', late && 'late']
              .filter(Boolean)
              .join(' ');
            return (
              <button key={iso} className={cls} onClick={() => onSelectDate(iso)}>
                <span className="day-num">{parseISO(iso).d}</span>
                <span className="day-badges">
                  {list.slice(0, 2).map((o) => (
                    <Badge key={o.payment.id} payment={o.payment} size="xs" dimmed={o.paid} />
                  ))}
                  {list.length > 2 && <span className="more">+{list.length - 2}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="day-panel">
        <div className="day-panel-head">
          <div>
            <div className="day-title">{formatDayLong(selectedDate)}</div>
            <div className="muted">
              {dayOcc.length === 0 ? 'والو ما كاين' : `${dayOcc.length} ${dayOcc.length === 1 ? 'أداء' : 'أداءات'} · ${money(dayTotal)} درهم`}
            </div>
          </div>
          <button className="btn-ghost" onClick={() => onAdd(selectedDate)}>
            + زيد
          </button>
        </div>

        {dayOcc.map((o) => (
          <OccurrenceRow key={o.payment.id} o={o} today={today} onToggle={() => onTogglePaid(o.payment.id, o.date)} onEdit={() => onEdit(o.payment)} />
        ))}

        {data.payments.length === 0 && (
          <div className="empty-state card">
            <div className="empty-emoji">🗓️</div>
            <div className="empty-title">مرحبا بيك ف فكرني!</div>
            <div className="muted">زيد أول أداء ديالك (الضو، الأنترنيت، الكريدي، دارت...) وغادي نفكروك قبل الأجل.</div>
            <button className="btn-primary" onClick={() => onAdd(selectedDate)}>
              زيد أول أداء
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function OccurrenceRow({ o, today, onToggle, onEdit }: { o: Occurrence; today: string; onToggle: () => void; onEdit: () => void }) {
  const p = o.payment;
  const cat = CATEGORY_BY_ID[p.category];
  const late = !o.paid && o.date < today;
  const isDaretTurn = p.category === 'daret' && p.daretTurn === o.index;
  return (
    <div className={`occ card ${o.paid ? 'paid' : ''} ${late ? 'late' : ''}`}>
      <button className="occ-main" onClick={onEdit}>
        <Badge payment={p} size="md" />
        <div className="occ-info">
          <div className="occ-name">{p.name}</div>
          <div className="muted small">
            {cat.emoji} {cat.label}
            {p.count ? ` · ${o.index} من ${p.count}` : ''}
          </div>
          {isDaretTurn && <div className="daret-turn">🎉 هادي النوبة ديالك! غادي تشد {p.daretPayout ? `${money(p.daretPayout)} درهم` : 'الفلوس'}</div>}
          {p.count ? (
            <div className="progress thin">
              <div className="progress-bar" style={{ width: `${((o.index - (o.paid ? 0 : 1)) / p.count) * 100}%`, background: p.color }} />
            </div>
          ) : null}
        </div>
        <div className="occ-amount">
          {money(p.amount)}
          <span className="currency">درهم</span>
        </div>
      </button>
      <button className={`pay-btn ${o.paid ? 'done' : ''}`} onClick={onToggle}>
        {o.paid ? '✓ تخلص' : late ? 'متأخر · خلصت؟' : 'خلصت'}
      </button>
    </div>
  );
}
