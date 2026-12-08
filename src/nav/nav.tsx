import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';

export type TabName = 'home' | 'attendance' | 'history' | 'students' | 'more';

export type Route =
  | { name: 'tab'; tab: TabName }
  | { name: 'subjects' }
  | { name: 'reports' }
  | { name: 'settings' }
  | { name: 'mark'; subjectId: number; date: string; periods: number[] }
  | { name: 'edit'; sessionId: number }
  | { name: 'subjectHistory'; subjectId: number }
  | { name: 'session'; sessionId: number };

interface Nav {
  route: Route;
  push: (r: Route) => void;
  pop: () => void;
  replace: (r: Route) => void;
  goTab: (t: TabName) => void;
  canPop: boolean;
}

const NavCtx = createContext<Nav | null>(null);

export function NavProvider({ children, initial }: { children: React.ReactNode; initial?: TabName }) {
  const [stack, setStack] = useState<Route[]>([{ name: 'tab', tab: initial ?? 'home' }]);
  const push = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const pop = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const replace = useCallback((r: Route) => setStack((s) => [...s.slice(0, -1), r]), []);
  const goTab = useCallback((t: TabName) => setStack([{ name: 'tab', tab: t }]), []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) { pop(); return true; }
      const only = stack[0];
      if (only.name === 'tab' && only.tab !== 'home') { goTab('home'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack, pop, goTab]);

  const value = useMemo<Nav>(
    () => ({ route: stack[stack.length - 1], push, pop, replace, goTab, canPop: stack.length > 1 }),
    [stack, push, pop, replace, goTab],
  );
  return <NavCtx.Provider value={value}>{children}</NavCtx.Provider>;
}

export function useNav(): Nav {
  const n = useContext(NavCtx);
  if (!n) throw new Error('NavProvider missing');
  return n;
}
