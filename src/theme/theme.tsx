import React, { createContext, useContext } from 'react';

export interface Palette {
  bg: string; card: string; text: string; sub: string; border: string;
  primary: string; onPrimary: string; primarySoft: string;
  present: string; presentSoft: string; absent: string; absentSoft: string;
  danger: string; shadow: string;
}

export const light: Palette = {
  bg: '#F4F6FB', card: '#FFFFFF', text: '#12182B', sub: '#5E6785', border: '#E2E6F0',
  primary: '#3D5AFE', onPrimary: '#FFFFFF', primarySoft: '#E8ECFF',
  present: '#1B8A4B', presentSoft: '#E3F6EA', absent: '#C62839', absentSoft: '#FCE8EB',
  danger: '#C62839', shadow: '#1A2250',
};

export const dark: Palette = {
  bg: '#0E1220', card: '#171C30', text: '#EEF1FB', sub: '#9BA5C7', border: '#273050',
  primary: '#7C92FF', onPrimary: '#0E1220', primarySoft: '#222B52',
  present: '#4CD08A', presentSoft: '#173326', absent: '#FF7B89', absentSoft: '#3A1B22',
  danger: '#FF7B89', shadow: '#000000',
};

export type ThemeMode = 'light' | 'dark' | 'system';

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 10, md: 14, lg: 20 };
export const font = { small: 13, body: 15, title: 18, h1: 24 };

const Ctx = createContext<Palette>(light);
export const ThemeProvider = Ctx.Provider;
export function useColors(): Palette {
  return useContext(Ctx);
}
