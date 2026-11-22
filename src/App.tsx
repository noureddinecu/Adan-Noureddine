import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { AppData, Payment } from './lib/types';
import { EMPTY_DATA, loadData, saveData } from './lib/storage';
import { ensurePermission, rescheduleAll } from './lib/notifications';
import { paidKey } from './lib/occurrences';
import { todayISO } from './lib/dates';
import CalendarScreen from './components/CalendarScreen';
import PaymentsScreen from './components/PaymentsScreen';
import SettingsScreen from './components/SettingsScreen';
import PaymentSheet from './components/PaymentSheet';

type Tab = 'calendar' | 'payments' | 'settings';

export interface SheetState {
  editing?: Payment;
  defaultDate?: string;
}

export default function App() {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('calendar');
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [selectedDate, setSelectedDate] = useState(todayISO());

  useEffect(() => {
    loadData().then((d) => {
      setData(d);
      setReady(true);
      ensurePermission().then(() => rescheduleAll(d)).catch(() => undefined);
    });
  }, []);

  // Persist and reschedule reminders whenever data changes (debounced).
  const firstSave = useRef(true);
  useEffect(() => {
    if (!ready) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    const t = setTimeout(() => {
      saveData(data);
      rescheduleAll(data).catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [data, ready]);

  // Refresh the reminder window when the app comes back to the foreground.
  const dataRef = useRef(data);
  dataRef.current = data;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('resume', () => {
      rescheduleAll(dataRef.current).catch(() => undefined);
    });
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);

  // Android back button: close sheet, then go back to calendar, then exit.
  const navRef = useRef({ sheet, tab });
  navRef.current = { sheet, tab };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = CapApp.addListener('backButton', () => {
      const { sheet: s, tab: t } = navRef.current;
      if (s) setSheet(null);
      else if (t !== 'calendar') setTab('calendar');
      else CapApp.exitApp();
    });
    return () => {
      sub.then((s) => s.remove());
    };
  }, []);

  const upsertPayment = useCallback((p: Payment) => {
    setData((d) => {
      const exists = d.payments.some((x) => x.id === p.id);
      return { ...d, payments: exists ? d.payments.map((x) => (x.id === p.id ? p : x)) : [...d.payments, p] };
    });
  }, []);

  const deletePayment = useCallback((id: string) => {
    setData((d) => {
      const paid = Object.fromEntries(Object.entries(d.paid).filter(([k]) => !k.startsWith(`${id}|`)));
      return { ...d, payments: d.payments.filter((x) => x.id !== id), paid };
    });
  }, []);

  const togglePaid = useCallback((paymentId: string, date: string) => {
    setData((d) => {
      const key = paidKey(paymentId, date);
      const paid = { ...d.paid };
      if (paid[key]) delete paid[key];
      else paid[key] = new Date().toISOString();
      return { ...d, paid };
    });
  }, []);

  const updateSettings = useCallback((s: Partial<AppData['settings']>) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...s } }));
  }, []);

  const replaceData = useCallback((d: AppData) => setData(d), []);

  const openNew = useCallback((date?: string) => setSheet({ defaultDate: date }), []);
  const openEdit = useCallback((p: Payment) => setSheet({ editing: p }), []);

  const screen = useMemo(() => {
    if (!ready) return <div className="loading">...</div>;
    switch (tab) {
      case 'calendar':
        return (
          <CalendarScreen
            data={data}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onTogglePaid={togglePaid}
            onEdit={openEdit}
            onAdd={openNew}
          />
        );
      case 'payments':
        return <PaymentsScreen data={data} onEdit={openEdit} onAdd={() => openNew()} />;
      case 'settings':
        return <SettingsScreen data={data} onUpdate={updateSettings} onReplace={replaceData} />;
    }
  }, [ready, tab, data, selectedDate, togglePaid, openEdit, openNew, updateSettings, replaceData]);

  return (
    <div className="app">
      <main className="screen" key={tab}>
        {screen}
      </main>

      {tab !== 'settings' && (
        <button className="fab" aria-label="زيد أداء" onClick={() => openNew(tab === 'calendar' ? selectedDate : undefined)}>
          +
        </button>
      )}

      <nav className="tabbar">
        <TabButton active={tab === 'calendar'} onClick={() => setTab('calendar')} icon="📅" label="الكالندري" />
        <TabButton active={tab === 'payments'} onClick={() => setTab('payments')} icon="🧾" label="الأداءات" />
        <TabButton active={tab === 'settings'} onClick={() => setTab('settings')} icon="⚙️" label="الإعدادات" />
      </nav>

      {sheet && (
        <PaymentSheet
          editing={sheet.editing}
          defaultDate={sheet.defaultDate}
          onClose={() => setSheet(null)}
          onSave={(p) => {
            upsertPayment(p);
            setSheet(null);
          }}
          onDelete={(id) => {
            deletePayment(id);
            setSheet(null);
          }}
        />
      )}
    </div>
  );
}

function TabButton(props: { active: boolean; onClick: () => void; icon: string; label: string }) {
  return (
    <button className={`tab ${props.active ? 'active' : ''}`} onClick={props.onClick}>
      <span className="tab-icon">{props.icon}</span>
      <span>{props.label}</span>
    </button>
  );
}
