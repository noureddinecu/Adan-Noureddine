import { useMemo, useState } from 'react';
import type { Frequency, Payment } from '../lib/types';
import { FREQUENCY_LABELS } from '../lib/types';
import { CATEGORIES, CATEGORY_BY_ID, type CategoryId } from '../data/categories';
import { PROVIDERS, PROVIDER_BY_ID, type Provider } from '../data/providers';
import { todayISO } from '../lib/dates';
import { uid } from '../lib/format';
import Badge from './Badge';

interface Props {
  editing?: Payment;
  defaultDate?: string;
  onClose: () => void;
  onSave: (p: Payment) => void;
  onDelete: (id: string) => void;
}

const REMIND_OPTIONS = [0, 1, 2, 3, 5, 7];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه');
}

export default function PaymentSheet({ editing, defaultDate, onClose, onSave, onDelete }: Props) {
  const [step, setStep] = useState<'pick' | 'form'>(editing ? 'form' : 'pick');
  const [draft, setDraft] = useState<Payment>(
    () =>
      editing ?? {
        id: uid(),
        name: '',
        category: 'other',
        amount: 0,
        frequency: 'monthly',
        startDate: defaultDate ?? todayISO(),
        remindDaysBefore: 2,
        color: CATEGORY_BY_ID.other.color,
        createdAt: new Date().toISOString(),
      },
  );
  const [amountText, setAmountText] = useState(editing ? String(editing.amount) : '');
  const [hasCount, setHasCount] = useState(Boolean(editing?.count));
  const [error, setError] = useState('');

  const set = <K extends keyof Payment>(k: K, v: Payment[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const pickProvider = (p: Provider) => {
    const isInstallment = p.category === 'credit' || p.category === 'daret';
    setDraft((d) => ({ ...d, name: p.name, providerId: p.id, category: p.category, color: p.color, frequency: p.frequency }));
    setHasCount(isInstallment);
    setStep('form');
  };

  const pickCustom = (category: CategoryId = 'other') => {
    setDraft((d) => ({ ...d, providerId: undefined, category, color: CATEGORY_BY_ID[category].color }));
    setHasCount(category === 'credit' || category === 'daret');
    setStep('form');
  };

  const save = () => {
    const amount = parseFloat(amountText.replace(',', '.'));
    if (!draft.name.trim()) return setError('كتب السمية');
    if (!Number.isFinite(amount) || amount <= 0) return setError('دخل مبلغ صحيح');
    if (!draft.startDate) return setError('ختار التاريخ');
    if (hasCount && (!draft.count || draft.count < 1)) return setError('دخل عدد المرات');
    const p: Payment = {
      ...draft,
      name: draft.name.trim(),
      amount,
      count: hasCount ? draft.count : undefined,
      daretTurn: draft.category === 'daret' ? draft.daretTurn : undefined,
      daretPayout: draft.category === 'daret' ? draft.daretPayout : undefined,
    };
    onSave(p);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {step === 'pick' ? (
          <ProviderPicker onPick={pickProvider} onCustom={pickCustom} onClose={onClose} />
        ) : (
          <div className="form">
            <div className="sheet-head">
              {!editing && (
                <button className="icon-btn" onClick={() => setStep('pick')} aria-label="رجع">
                  ›
                </button>
              )}
              <h2>{editing ? 'بدّل الأداء' : 'أداء جديد'}</h2>
              <button className="icon-btn" onClick={onClose} aria-label="سد">
                ✕
              </button>
            </div>

            <div className="form-preview">
              <Badge payment={draft} size="lg" />
              <div>
                <div className="occ-name">{draft.name || 'السمية'}</div>
                <div className="muted small">
                  {CATEGORY_BY_ID[draft.category].emoji} {CATEGORY_BY_ID[draft.category].label}
                  {draft.providerId && PROVIDER_BY_ID[draft.providerId] ? ` · ${PROVIDER_BY_ID[draft.providerId].ar}` : ''}
                </div>
              </div>
            </div>

            <label className="field">
              <span>السمية</span>
              <input className="input" value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="مثلا: الكرا، Netflix..." />
            </label>

            <div className="row">
              <label className="field">
                <span>المبلغ (درهم)</span>
                <input className="input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0" />
              </label>
              <label className="field">
                <span>{draft.frequency === 'once' ? 'التاريخ' : 'أول أجل'}</span>
                <input className="input" type="date" value={draft.startDate} onChange={(e) => set('startDate', e.target.value)} />
              </label>
            </div>

            <div className="field">
              <span>التكرار</span>
              <div className="segmented">
                {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => (
                  <button key={f} className={draft.frequency === f ? 'active' : ''} onClick={() => set('frequency', f)}>
                    {FREQUENCY_LABELS[f]}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>الصنف</span>
              <select
                className="input"
                value={draft.category}
                onChange={(e) => {
                  const c = e.target.value as CategoryId;
                  setDraft((d) => ({ ...d, category: c, color: d.providerId ? d.color : CATEGORY_BY_ID[c].color }));
                }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.label}
                  </option>
                ))}
              </select>
            </label>

            {draft.frequency !== 'once' && (
              <div className="field">
                <label className="switch-row">
                  <input type="checkbox" checked={hasCount} onChange={(e) => setHasCount(e.target.checked)} />
                  <span>{draft.category === 'daret' ? 'عدد الناس فدارت (عدد الدورات)' : 'عندو نهاية (أقساط / كريدي)'}</span>
                </label>
                {hasCount && (
                  <input
                    className="input"
                    inputMode="numeric"
                    placeholder={draft.category === 'daret' ? 'مثلا 10' : 'شحال من قسط؟ مثلا 12'}
                    value={draft.count ?? ''}
                    onChange={(e) => set('count', parseInt(e.target.value, 10) || undefined)}
                  />
                )}
              </div>
            )}

            {draft.category === 'daret' && (
              <div className="row">
                <label className="field">
                  <span>النوبة ديالي (رقم)</span>
                  <input className="input" inputMode="numeric" placeholder="مثلا 4" value={draft.daretTurn ?? ''} onChange={(e) => set('daretTurn', parseInt(e.target.value, 10) || undefined)} />
                </label>
                <label className="field">
                  <span>غادي نشد (درهم)</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    placeholder="مثلا 10000"
                    value={draft.daretPayout ?? ''}
                    onChange={(e) => set('daretPayout', parseFloat(e.target.value) || undefined)}
                  />
                </label>
              </div>
            )}

            <div className="field">
              <span>فكرني قبل</span>
              <div className="segmented">
                {REMIND_OPTIONS.map((n) => (
                  <button key={n} className={draft.remindDaysBefore === n ? 'active' : ''} onClick={() => set('remindDaysBefore', n)}>
                    {n === 0 ? 'نهار الأجل' : n === 1 ? 'نهار' : `${n} أيام`}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>ملاحظة (اختياري)</span>
              <input className="input" value={draft.note ?? ''} onChange={(e) => set('note', e.target.value || undefined)} placeholder="رقم العقد، رقم العداد..." />
            </label>

            {error && <div className="error">{error}</div>}

            <button className="btn-primary" onClick={save}>
              {editing ? 'سجل التغييرات' : 'زيد'}
            </button>
            {editing && (
              <button
                className="btn-danger"
                onClick={() => {
                  if (confirm(`تمسح "${editing.name}"؟`)) onDelete(editing.id);
                }}
              >
                مسح
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ProviderPicker({ onPick, onCustom, onClose }: { onPick: (p: Provider) => void; onCustom: (c?: CategoryId) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<CategoryId | 'all'>('all');

  const results = useMemo(() => {
    const nq = normalize(q.trim());
    return PROVIDERS.filter((p) => (cat === 'all' || p.category === cat) && (!nq || normalize(`${p.name} ${p.ar}`).includes(nq)));
  }, [q, cat]);

  return (
    <div className="picker">
      <div className="sheet-head">
        <h2>شنو بغيتي تزيد؟</h2>
        <button className="icon-btn" onClick={onClose} aria-label="سد">
          ✕
        </button>
      </div>
      <input className="input search" placeholder="🔍 قلب: inwi، الضو، Netflix، دارت..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <button className={`chip ${cat === 'all' ? 'active' : ''}`} onClick={() => setCat('all')}>
          الكل
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} className={`chip ${cat === c.id ? 'active' : ''}`} onClick={() => setCat(c.id)}>
            {c.emoji} {c.label}
          </button>
        ))}
      </div>
      <button className="card provider custom" onClick={() => onCustom(cat === 'all' ? 'other' : cat)}>
        <span className="badge badge-md" style={{ background: '#94A3B8' }}>
          ✎
        </span>
        <div className="occ-info">
          <div className="occ-name">أداء خاص بيا</div>
          <div className="muted small">كتب السمية بيدك</div>
        </div>
      </button>
      <div className="provider-list">
        {results.map((p) => (
          <button key={p.id} className="provider" onClick={() => onPick(p)}>
            <Badge payment={{ name: p.name, providerId: p.id, color: p.color } as Payment} size="md" />
            <div className="occ-info">
              <div className="occ-name">{p.name}</div>
              <div className="muted small">{p.ar}</div>
            </div>
          </button>
        ))}
        {results.length === 0 && <div className="muted center">ما لقينا والو. زيدو كأداء خاص بيك.</div>}
      </div>
    </div>
  );
}
