import { Preferences } from '@capacitor/preferences';
import type { AppData } from './types';

const KEY = 'fakkarni.data.v1';

export const EMPTY_DATA: AppData = {
  version: 1,
  payments: [],
  paid: {},
  settings: { reminderHour: 9 },
};

export async function loadData(): Promise<AppData> {
  try {
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return EMPTY_DATA;
    const parsed = JSON.parse(value) as AppData;
    return {
      ...EMPTY_DATA,
      ...parsed,
      settings: { ...EMPTY_DATA.settings, ...parsed.settings },
    };
  } catch {
    return EMPTY_DATA;
  }
}

export async function saveData(data: AppData): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(data) });
}
