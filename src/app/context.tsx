import React, { createContext, useContext } from 'react';
import type { Db } from '../database/types';
import type { ThemeMode } from '../theme/theme';

export interface AppCtxValue {
  db: Db;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => void;
  toast: (message: string, tone?: 'ok' | 'error') => void;
  lockEnabled: boolean;
  setLockEnabled: (v: boolean) => void;
}

export const AppCtx = createContext<AppCtxValue | null>(null);

export function useApp(): AppCtxValue {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppCtx missing');
  return v;
}
