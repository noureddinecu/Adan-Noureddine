import type { CategoryId } from '../data/categories';

export type Frequency = 'monthly' | 'quarterly' | 'yearly' | 'weekly' | 'once';

export interface Payment {
  id: string;
  name: string;
  providerId?: string;
  category: CategoryId;
  amount: number;
  frequency: Frequency;
  /** First due date, YYYY-MM-DD */
  startDate: string;
  /** Total number of payments (installments). Undefined = no end. */
  count?: number;
  /** For daret: the occurrence number (1-based) when it's your turn to collect. */
  daretTurn?: number;
  /** For daret: how much you collect on your turn. */
  daretPayout?: number;
  remindDaysBefore: number;
  color: string;
  note?: string;
  createdAt: string;
}

export interface Occurrence {
  payment: Payment;
  /** YYYY-MM-DD */
  date: string;
  /** 1-based index of this occurrence */
  index: number;
  paid: boolean;
}

export interface Settings {
  /** Monthly income, optional; used for "what's left" */
  income?: number;
  /** Hour of day (0-23) to send reminders */
  reminderHour: number;
}

export interface AppData {
  version: 1;
  payments: Payment[];
  /** keys: `${paymentId}|${date}` -> ISO paid-at timestamp */
  paid: Record<string, string>;
  settings: Settings;
}

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  monthly: 'كل شهر',
  quarterly: 'كل 3 شهور',
  yearly: 'كل عام',
  weekly: 'كل سيمانة',
  once: 'مرة وحدة',
};
