import { useState } from 'react';
import type { AppData } from '../lib/types';
import { ensurePermission, rescheduleAll } from '../lib/notifications';

interface Props {
  data: AppData;
  onUpdate: (s: Partial<AppData['settings']>) => void;
  onReplace: (d: AppData) => void;
}

export default function SettingsScreen({ data, onUpdate, onReplace }: Props) {
  const [income, setIncome] = useState(data.settings.income ? String(data.settings.income) : '');
  const [msg, setMsg] = useState('');
  const [backup, setBackup] = useState('');

  const testNotifications = async () => {
    const ok = await ensurePermission();
    if (!ok) {
      setMsg('خاصك تعطي الإذن ديال الإشعارات من الإعدادات ديال التيليفون.');
      return;
    }
    const n = await rescheduleAll(data);
    setMsg(`✅ الإشعارات خدامة. ${n} تذكير مبرمج فـ 60 يوم الجايين.`);
  };

  const exportData = async () => {
    const json = JSON.stringify(data);
    setBackup(json);
    try {
      await navigator.clipboard.writeText(json);
      setMsg('✅ تكوبيات النسخة الاحتياطية. حطها فبلاصة مضمونة (مثلا ميساج لراسك).');
    } catch {
      setMsg('كوبي النص اللي لتحت وحطو فبلاصة مضمونة.');
    }
  };

  const importData = () => {
    try {
      const parsed = JSON.parse(backup) as AppData;
      if (!Array.isArray(parsed.payments) || typeof parsed.paid !== 'object') throw new Error('bad');
      if (!confirm('غادي تبدل كاع البيانات الحالية بهادي. متأكد؟')) return;
      onReplace({ ...parsed, version: 1, settings: { ...parsed.settings, reminderHour: parsed.settings?.reminderHour ?? 9 } });
      setMsg('✅ ترجعات البيانات.');
    } catch {
      setMsg('❌ النص ماشي نسخة احتياطية صحيحة.');
    }
  };

  return (
    <div className="settings-screen">
      <h1 className="page-title">الإعدادات</h1>

      <section className="card form">
        <label className="field">
          <span>الدخل الشهري (الصالير) — اختياري</span>
          <input
            className="input"
            inputMode="decimal"
            placeholder="مثلا 8000"
            value={income}
            onChange={(e) => setIncome(e.target.value)}
            onBlur={() => {
              const n = parseFloat(income.replace(',', '.'));
              onUpdate({ income: Number.isFinite(n) && n > 0 ? n : undefined });
            }}
          />
          <small className="muted">كنستعملوه باش نقولو ليك شحال كيبقى ليك من بعد الأداءات.</small>
        </label>

        <label className="field">
          <span>ساعة التذكير</span>
          <select className="input" value={data.settings.reminderHour} onChange={(e) => onUpdate({ reminderHour: Number(e.target.value) })}>
            {Array.from({ length: 16 }, (_, i) => i + 7).map((h) => (
              <option key={h} value={h}>
                {h}:00
              </option>
            ))}
          </select>
        </label>

        <button className="btn-secondary" onClick={testNotifications}>
          🔔 فعّل وجرب الإشعارات
        </button>
      </section>

      <section className="card form">
        <h2 className="group-title">💾 النسخة الاحتياطية</h2>
        <small className="muted">البيانات ديالك كتبقى غير فالتيليفون ديالك. ما كنصيفطو والو لشي سيرفر.</small>
        <button className="btn-secondary" onClick={exportData}>
          📤 صدّر (كوبي)
        </button>
        <textarea className="input" rows={3} placeholder="لصق هنا النسخة الاحتياطية باش ترجعها" value={backup} onChange={(e) => setBackup(e.target.value)} />
        <button className="btn-secondary" onClick={importData} disabled={!backup}>
          📥 رجّع البيانات
        </button>
      </section>

      {msg && <div className="toast-inline">{msg}</div>}

      <div className="muted small center">فكرني · النسخة 0.1.0</div>
    </div>
  );
}
