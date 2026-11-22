import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppData } from './types';
import { addDays, parseISO, todayISO } from './dates';
import { occurrencesBetween } from './occurrences';
import { money } from './format';

/** How far ahead reminders are scheduled. Rescheduled every time the app opens or data changes. */
const WINDOW_DAYS = 60;
/** Android caps pending alarms; stay well below. */
const MAX_NOTIFICATIONS = 150;

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2147483000 || 1;
}

export async function ensurePermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const status = await LocalNotifications.checkPermissions();
  if (status.display === 'granted') return true;
  const req = await LocalNotifications.requestPermissions();
  return req.display === 'granted';
}

export async function rescheduleAll(data: AppData, now: Date = new Date()): Promise<number> {
  if (!Capacitor.isNativePlatform()) return 0;
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') return 0;

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) {
    await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  }

  const today = todayISO(now);
  const hour = data.settings.reminderHour;
  const occ = occurrencesBetween(data, today, addDays(today, WINDOW_DAYS)).filter((o) => !o.paid);

  const notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle: boolean } }[] = [];
  const at = (iso: string) => {
    const { y, m, d } = parseISO(iso);
    return new Date(y, m, d, hour, 0, 0);
  };

  for (const o of occ) {
    const amount = `${money(o.payment.amount)} درهم`;
    const before = o.payment.remindDaysBefore;
    if (before > 0) {
      const when = at(addDays(o.date, -before));
      if (when > now) {
        notifications.push({
          id: hashId(`${o.payment.id}|${o.date}|pre`),
          title: `⏰ ${o.payment.name}`,
          body: `بقات ${before === 1 ? 'نهار واحد' : `${before} أيام`} على الأداء ديال ${amount}`,
          schedule: { at: when, allowWhileIdle: true },
        });
      }
    }
    const due = at(o.date);
    if (due > now) {
      notifications.push({
        id: hashId(`${o.payment.id}|${o.date}|due`),
        title: `💳 ${o.payment.name}`,
        body: `اليوم آخر أجل باش تخلص ${amount}`,
        schedule: { at: due, allowWhileIdle: true },
      });
    }
  }

  notifications.sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());
  const batch = notifications.slice(0, MAX_NOTIFICATIONS);
  if (batch.length) await LocalNotifications.schedule({ notifications: batch });
  return batch.length;
}
