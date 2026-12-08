import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';
import { getDb } from '../database/expoAdapter';
import { migrate } from '../database/migrations';
import type { Db } from '../database/types';
import { getSetting, setSetting } from '../database/repositories/settings';
import { ThemeMode, ThemeProvider, dark, light, useColors } from '../theme/theme';
import { AppCtx } from './context';
import { NavProvider, TabName, useNav } from '../nav/nav';
import { Button, Loading } from '../ui/components';
import { Intro } from '../ui/Intro';
import { DashboardScreen } from '../screens/DashboardScreen';
import { StudentsScreen } from '../screens/StudentsScreen';
import { SubjectsScreen } from '../screens/SubjectsScreen';
import { AttendanceSetupScreen } from '../screens/AttendanceSetupScreen';
import { MarkAttendanceScreen } from '../screens/MarkAttendanceScreen';
import { HistoryScreen, SubjectHistoryScreen } from '../screens/HistoryScreens';
import { SessionScreen } from '../screens/SessionScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { MoreScreen } from '../screens/MoreScreen';

const TABS: { key: TabName; label: string; glyph: string }[] = [
  { key: 'home', label: 'Home', glyph: '⌂' },
  { key: 'attendance', label: 'Attendance', glyph: '✓' },
  { key: 'history', label: 'History', glyph: '☰' },
  { key: 'students', label: 'Students', glyph: '☺' },
  { key: 'more', label: 'More', glyph: '⋯' },
];

function TabBar() {
  const { route, goTab } = useNav();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const active = route.name === 'tab' ? route.tab : null;
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border, paddingBottom: insets.bottom }}>
      {TABS.map((t) => {
        const on = active === t.key;
        return (
          <Pressable key={t.key} onPress={() => goTab(t.key)} accessibilityRole="button" accessibilityLabel={t.label}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 58 }}>
            <Text style={{ fontSize: 20, color: on ? c.primary : c.sub }}>{t.glyph}</Text>
            <Text style={{ fontSize: 11, fontWeight: on ? '700' : '500', color: on ? c.primary : c.sub }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Router() {
  const { route } = useNav();
  switch (route.name) {
    case 'tab':
      switch (route.tab) {
        case 'home': return <DashboardScreen />;
        case 'attendance': return <AttendanceSetupScreen />;
        case 'history': return <HistoryScreen />;
        case 'students': return <StudentsScreen />;
        case 'more': return <MoreScreen />;
      }
      return null;
    case 'subjects': return <SubjectsScreen />;
    case 'reports': return <ReportsScreen />;
    case 'settings': return <SettingsScreen />;
    case 'mark': return <MarkAttendanceScreen key={`${route.subjectId}|${route.date}|${route.periods.join(',')}`} mode={{ kind: 'new', subjectId: route.subjectId, date: route.date, periods: route.periods }} />;
    case 'edit': return <MarkAttendanceScreen key={`e${route.sessionId}`} mode={{ kind: 'edit', sessionId: route.sessionId }} />;
    case 'subjectHistory': return <SubjectHistoryScreen subjectId={route.subjectId} />;
    case 'session': return <SessionScreen key={route.sessionId} sessionId={route.sessionId} />;
  }
}

function Shell() {
  const { route } = useNav();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}><Router /></View>
      {route.name === 'tab' ? <TabBar /> : null}
    </View>
  );
}

function Toast({ msg }: { msg: { text: string; tone: 'ok' | 'error'; id: number } | null }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const op = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!msg) return;
    op.setValue(1);
    const a = Animated.timing(op, { toValue: 0, duration: 400, delay: msg.tone === 'error' ? 3800 : 2200, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [msg, op]);
  if (!msg) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 78 + insets.bottom, opacity: op, backgroundColor: msg.tone === 'error' ? c.danger : '#1F2937', padding: 14, borderRadius: 12, elevation: 8 }}>
      <Text style={{ color: '#fff', fontSize: 14 }}>{msg.text}</Text>
    </Animated.View>
  );
}

type Boot = { phase: 'loading' } | { phase: 'error'; message: string } | { phase: 'ready'; db: Db };

function Root() {
  const system = useColorScheme();
  const [boot, setBoot] = useState<Boot>({ phase: 'loading' });
  const [mode, setMode] = useState<ThemeMode>('light');
  const [lock, setLock] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [lockMsg, setLockMsg] = useState('');
  const [toastMsg, setToastMsg] = useState<{ text: string; tone: 'ok' | 'error'; id: number } | null>(null);
  const dbRef = useRef<Db | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const db = await getDb();
        await migrate(db);
        dbRef.current = db;
        setMode(((await getSetting(db, 'theme', 'light')) as ThemeMode) || 'light');
        setLock((await getSetting(db, 'app_lock', '0')) === '1');
        setBoot({ phase: 'ready', db });
      } catch (e) {
        setBoot({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, []);

  const authenticate = useCallback(async () => {
    try {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock z' });
      if (res.success) { setUnlocked(true); setLockMsg(''); }
      else setLockMsg('Not unlocked. Try again.');
    } catch {
      setLockMsg('Authentication failed. Try again.');
    }
  }, []);

  useEffect(() => {
    if (boot.phase === 'ready' && lock && !unlocked) authenticate();
  }, [boot.phase, lock, unlocked, authenticate]);

  // Re-lock after the app has been in the background for a while.
  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      else if (s === 'active' && leftAt && Date.now() - leftAt > 60_000) { leftAt = 0; setUnlocked(false); }
    });
    return () => sub.remove();
  }, []);

  const setThemeMode = useCallback((m: ThemeMode) => {
    setMode(m);
    if (dbRef.current) setSetting(dbRef.current, 'theme', m).catch(() => {});
  }, []);
  const toast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => setToastMsg({ text, tone, id: Date.now() }), []);

  const palette = mode === 'dark' || (mode === 'system' && system === 'dark') ? dark : light;

  if (boot.phase === 'loading') return <ThemeProvider value={palette}><Loading /></ThemeProvider>;
  if (boot.phase === 'error') {
    return (
      <ThemeProvider value={palette}>
        <View style={{ flex: 1, padding: 24, justifyContent: 'center', backgroundColor: palette.bg }}>
          <Text style={{ color: palette.text, fontSize: 18, fontWeight: '700' }}>z could not open its database</Text>
          <Text style={{ color: palette.sub, marginTop: 8 }}>{boot.message}</Text>
          <Text style={{ color: palette.sub, marginTop: 8 }}>Your data has not been changed. Close and reopen the app. If this keeps happening, do not uninstall; restore from a backup instead.</Text>
        </View>
      </ThemeProvider>
    );
  }
  if (lock && !unlocked) {
    return (
      <ThemeProvider value={palette}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.bg, padding: 24 }}>
          <Text style={{ color: palette.text, fontSize: 28, fontWeight: '800' }}>z</Text>
          <Text style={{ color: palette.sub, marginVertical: 12 }}>{lockMsg || 'Locked'}</Text>
          <Button label="Unlock" onPress={authenticate} />
        </View>
      </ThemeProvider>
    );
  }
  return (
    <ThemeProvider value={palette}>
      <AppCtx.Provider value={{ db: boot.db, themeMode: mode, setThemeMode, toast, lockEnabled: lock, setLockEnabled: setLock }}>
        <StatusBar style={palette === dark ? 'light' : 'dark'} />
        <NavProvider>
          <Shell />
        </NavProvider>
        <Toast msg={toastMsg} />
      </AppCtx.Provider>
    </ThemeProvider>
  );
}

export default function AppRoot() {
  const [intro, setIntro] = useState(true);
  const done = useCallback(() => setIntro(false), []);
  return (
    <SafeAreaProvider>
      <Root />
      {intro ? <Intro onDone={done} /> : null}
    </SafeAreaProvider>
  );
}
