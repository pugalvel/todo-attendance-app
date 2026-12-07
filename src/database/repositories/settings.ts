import type { Db } from '../types';

export async function getSetting(db: Db, key: string, fallback = ''): Promise<string> {
  const r = await db.first<{ setting_value: string }>('SELECT setting_value FROM app_settings WHERE setting_key = ?', [key]);
  return r ? r.setting_value : fallback;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.run(
    'INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value',
    [key, value],
  );
}
