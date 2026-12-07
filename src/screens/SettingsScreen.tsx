import React, { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import { Screen, Card, Button, Chip, Section, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { setSetting, getSetting } from '../database/repositories/settings';
import { countStudents } from '../database/repositories/students';
import { countSubjects } from '../database/repositories/subjects';
import { countSessions } from '../database/repositories/attendance';
import { backupFileName, createBackup, parseAndValidateBackup, restoreBackup } from '../services/backup/backup';
import { exportToFolder, readTextFile, shareFile, writeBackupFile } from '../services/files/storage';
import { SCHEMA_VERSION } from '../database/migrations';
import { formatDate } from '../utils/format';

export function SettingsScreen() {
  const { db, toast, themeMode, setThemeMode, lockEnabled, setLockEnabled } = useApp();
  const nav = useNav();
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useLoad(async () => ({
    students: await countStudents(db), subjects: await countSubjects(db), sessions: await countSessions(db),
    lastBackup: await getSetting(db, 'last_backup', ''),
  }));

  async function makeBackup(): Promise<{ uri: string; name: string }> {
    const backup = await createBackup(db);
    const name = backupFileName();
    const uri = await writeBackupFile(name, JSON.stringify(backup));
    await setSetting(db, 'last_backup', new Date().toISOString());
    reload();
    return { uri, name };
  }
  async function backupShare() {
    if (busy) return;
    setBusy(true);
    try { const b = await makeBackup(); await shareFile(b.uri, 'application/json', 'Share DODO backup'); }
    catch (e) { toast(`Backup failed: ${(e as Error).message}`, 'error'); }
    finally { setBusy(false); }
  }
  async function backupSave() {
    if (busy) return;
    setBusy(true);
    try {
      const b = await makeBackup();
      const ok = await exportToFolder(b.uri, b.name, 'application/json');
      toast(ok ? `Backup saved: ${b.name}` : `Backup kept inside DODO: ${b.name}`);
    } catch (e) { toast(`Backup failed: ${(e as Error).message}`, 'error'); }
    finally { setBusy(false); }
  }
  async function restore() {
    if (busy) return;
    try {
      const pick = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
      if (pick.canceled || !pick.assets?.length) return;
      const text = await readTextFile(pick.assets[0].uri);
      const backup = parseAndValidateBackup(text); // throws a readable error for corrupt / incompatible files
      const c = backup.counts;
      Alert.alert(
        'Replace all current data?',
        `This backup has ${c.students} students, ${c.subjects} subjects and ${c.attendance_sessions} attendance sessions (made ${formatDate(backup.createdAt.slice(0, 10))}).\n\nALL current data on this phone will be replaced. A safety backup of the current data is saved first.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace data', style: 'destructive', onPress: async () => {
            setBusy(true);
            try {
              await makeBackup(); // safety copy of what is about to be replaced
              const r = await restoreBackup(db, backup);
              toast(`Restored ${r.students} students, ${r.subjects} subjects, ${r.sessions} sessions`);
              nav.goTab('home');
            } catch (e) { toast(`Restore failed, current data is unchanged: ${(e as Error).message}`, 'error'); }
            finally { setBusy(false); }
          } },
        ],
      );
    } catch (e) { toast((e as Error).message, 'error'); }
  }
  async function toggleLock(v: boolean) {
    try {
      if (v) {
        const hw = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        if (!hw || !enrolled) { toast('Set up a screen lock or fingerprint in your phone settings first.', 'error'); return; }
        const res = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm to turn on app lock' });
        if (!res.success) { toast('App lock not changed.', 'error'); return; }
      }
      await setSetting(db, 'app_lock', v ? '1' : '0');
      setLockEnabled(v);
      toast(v ? 'App lock on' : 'App lock off');
    } catch (e) { toast((e as Error).message, 'error'); }
  }

  if (loading && !data) return <Screen title="Settings" onBack={nav.pop}><Loading /></Screen>;
  return (
    <Screen title="Settings" onBack={nav.pop} scroll>
      <Section>Appearance</Section>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
        {(['light', 'dark', 'system'] as const).map((m) => <Chip key={m} label={m[0].toUpperCase() + m.slice(1)} selected={themeMode === m} onPress={() => setThemeMode(m)} />)}
      </View>
      <Section>Backup and restore</Section>
      <Card>
        <Text style={s.body}>All data lives only on this phone. Make a backup regularly and keep a copy somewhere else (WhatsApp to yourself, Drive, email).</Text>
        <Text style={[s.sub, { marginTop: 6 }]}>{data?.lastBackup ? `Last backup: ${formatDate(data.lastBackup.slice(0, 10))}` : 'No backup made yet.'}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button label="Backup + share" style={{ flex: 1 }} small onPress={backupShare} disabled={busy} />
          <Button label="Save to folder" kind="secondary" style={{ flex: 1 }} small onPress={backupSave} disabled={busy} />
        </View>
        <Button label="Restore from backup file" kind="secondary" small style={{ marginTop: 8 }} onPress={restore} disabled={busy} />
      </Card>
      <Section>Security</Section>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={s.body}>App lock</Text>
            <Text style={s.sub}>Ask for fingerprint, face or phone PIN when opening the app.</Text>
          </View>
          <Switch value={lockEnabled} onValueChange={toggleLock} />
        </View>
      </Card>
      <Section>Data</Section>
      <Card>
        <Text style={s.body}>{data?.students ?? 0} students · {data?.subjects ?? 0} subjects · {data?.sessions ?? 0} sessions</Text>
        <Text style={[s.sub, { marginTop: 6 }]}>Deleted students and archived subjects keep their past attendance. Cancelled sessions are hidden but kept. Edits to saved attendance are logged.</Text>
      </Card>
      <Section>About</Section>
      <Card>
        <Text style={s.title}>DODO</Text>
        <Text style={s.sub}>Offline attendance manager for class representatives. Version 1.0.0 · database v{SCHEMA_VERSION}. No internet, accounts or cloud.</Text>
      </Card>
    </Screen>
  );
}
