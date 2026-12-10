import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { Screen, Card, Button, Field, Empty, Loading, Badge, ErrorText, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { listStudents } from '../database/repositories/students';
import { getSubject } from '../database/repositories/subjects';
import {
  Status, createSessions, getSession, getSessionRecords, updateSessionAttendance,
} from '../database/repositories/attendance';
import { DuplicateError } from '../database/types';
import { formatDate } from '../utils/format';
import { withSerialNumbers } from '../utils/attendance';
import { useColors } from '../theme/theme';

export type MarkMode =
  | { kind: 'new'; subjectId: number; date: string; periods: number[] }
  | { kind: 'edit'; sessionId: number };

interface Row { id: number; roll: string; name: string; }
interface Loaded { rows: Row[]; courseName: string; date: string; period: number; periods?: number[]; originalAbsent: Set<number>; subjectId: number; }

export function MarkAttendanceScreen({ mode }: { mode: MarkMode }) {
  const { db, toast } = useApp();
  const nav = useNav();
  const s = useStyles();
  const c = useColors();
  const [absent, setAbsent] = useState<Set<number> | null>(null);
  const [undo, setUndo] = useState<Set<number>[]>([]);
  const [search, setSearch] = useState('');
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, loading, error } = useLoad<Loaded>(async () => {
    if (mode.kind === 'new') {
      const students = await listStudents(db);
      const subject = await getSubject(db, mode.subjectId);
      return {
        rows: students.map((x) => ({ id: x.student_id, roll: x.roll_number, name: x.name })),
        courseName: subject?.course_name ?? '',
        date: mode.date, period: mode.periods[0], periods: mode.periods, originalAbsent: new Set<number>(), subjectId: mode.subjectId,
      };
    }
    const session = await getSession(db, mode.sessionId);
    if (!session) throw new Error('Session not found.');
    const subject = await getSubject(db, session.subject_id);
    const recs = await getSessionRecords(db, mode.sessionId);
    return {
      rows: recs.map((r) => ({ id: r.student_id, roll: r.roll_number, name: r.name })),
      courseName: subject?.course_name ?? '', date: session.attendance_date, period: session.period_number,
      originalAbsent: new Set(recs.filter((r) => r.status === 'ABSENT').map((r) => r.student_id)), subjectId: session.subject_id,
    };
  });

  const current = absent ?? data?.originalAbsent ?? new Set<number>();
  const visible = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const numbered = withSerialNumbers(data.rows);
    return q ? numbered.filter((r) => r.roll.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) : numbered;
  }, [data, search]);

  if (loading && !data) return <Screen title="Attendance" onBack={nav.pop}><Loading /></Screen>;
  if (!data) return <Screen title="Attendance" onBack={nav.pop}><Empty title="Could not open" hint={error ?? ''} /></Screen>;

  const total = data.rows.length;
  const absentCount = current.size;
  const presentCount = total - absentCount;
  const isEdit = mode.kind === 'edit';
  const dirty = absent !== null && (absent.size !== data.originalAbsent.size || [...absent].some((x) => !data.originalAbsent.has(x)));

  function toggle(id: number) {
    setUndo((u) => [...u, new Set(current)]);
    const next = new Set(current);
    next.has(id) ? next.delete(id) : next.add(id);
    setAbsent(next);
  }
  function undoLast() {
    setUndo((u) => {
      if (u.length === 0) return u;
      setAbsent(u[u.length - 1]);
      return u.slice(0, -1);
    });
  }
  function resetAll() {
    setUndo((u) => [...u, new Set(current)]);
    setAbsent(isEdit ? new Set(data!.originalAbsent) : new Set());
  }

  const changes = isEdit ? data.rows.filter((r) => data.originalAbsent.has(r.id) !== current.has(r.id)) : [];

  async function doSave() {
    if (saving || !data) return;
    setSaving(true);
    setErr(null);
    try {
      if (mode.kind === 'new') {
        const sids = await createSessions(db, { subjectId: mode.subjectId, date: mode.date, periods: mode.periods, absentIds: [...current] });
        toast(`Saved ${sids.length} period${sids.length === 1 ? '' : 's'}: ${presentCount} present, ${absentCount} absent`);
        nav.replace({ name: 'session', sessionId: sids[0] });
      } else {
        const map: Record<number, Status> = {};
        for (const r of data.rows) map[r.id] = current.has(r.id) ? 'ABSENT' : 'PRESENT';
        const n = await updateSessionAttendance(db, mode.sessionId, map);
        toast(n === 0 ? 'No changes to save' : `Updated ${n} record${n === 1 ? '' : 's'}`);
        nav.pop();
      }
    } catch (e) {
      setErr(e instanceof DuplicateError ? e.message : `Not saved: ${(e as Error).message}`);
      setSaving(false);
    }
  }
  function confirmSave() {
    if (isEdit) {
      if (changes.length === 0) { toast('Nothing changed.'); return; }
      Alert.alert('Save changes?', `${changes.length} change${changes.length === 1 ? '' : 's'} will replace the saved attendance. Each change is recorded in the audit log.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save changes', onPress: doSave },
      ]);
    } else doSave();
  }
  function back() {
    if (dirty) {
      Alert.alert('Discard changes?', 'Attendance marks that are not saved will be lost.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: nav.pop },
      ]);
    } else nav.pop();
  }

  const header = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
      <Text style={s.sub} numberOfLines={1}>{data.courseName} · {formatDate(data.date)} · {data.periods && data.periods.length > 1 ? `Periods ${data.periods.join(', ')}` : `Period ${data.period}`}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <Badge label={`Present ${presentCount}`} tone="present" />
        <Badge label={`Absent ${absentCount}`} tone="absent" />
        <Badge label={`Total ${total}`} tone="info" />
      </View>
    </View>
  );

  if (review) {
    const list = isEdit ? changes : data.rows.filter((r) => current.has(r.id));
    return (
      <Screen title={isEdit ? 'Review changes' : 'Review'} onBack={() => setReview(false)}
        footer={<View style={{ padding: 16 }}><ErrorText message={err} /><Button label={saving ? 'Saving…' : isEdit ? 'Confirm and save changes' : 'Save attendance'} onPress={confirmSave} disabled={saving} style={{ marginTop: 8 }} /></View>}>
        {header}
        <FlatList
          data={list}
          keyExtractor={(r) => String(r.id)}
          ListHeaderComponent={<Text style={[s.sub, { marginHorizontal: 16, marginBottom: 4 }]}>{isEdit ? 'Changed students' : 'Absent students'}</Text>}
          ListEmptyComponent={<Empty title={isEdit ? 'No changes' : 'Everyone is present'} hint={isEdit ? 'The marks match what is saved.' : 'No absentees marked.'} />}
          renderItem={({ item }) => (
            <Card style={{ paddingVertical: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[s.title, { width: 70 }]}>{item.roll}</Text>
                <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{item.name}</Text>
                <Badge label={current.has(item.id) ? 'ABSENT' : 'PRESENT'} tone={current.has(item.id) ? 'absent' : 'present'} />
              </View>
            </Card>
          )}
        />
      </Screen>
    );
  }

  return (
    <Screen title={isEdit ? 'Edit attendance' : 'Mark absentees'} onBack={back}
      footer={<View style={{ padding: 16, flexDirection: 'row', gap: 8 }}>
        <Button label="Undo" kind="secondary" disabled={undo.length === 0} onPress={undoLast} style={{ flex: 1 }} />
        <Button label={isEdit ? 'Reset' : 'All present'} kind="secondary" onPress={resetAll} style={{ flex: 1 }} />
        <Button label="Review" onPress={() => { setSearch(''); setReview(true); }} style={{ flex: 1.3 }} />
      </View>}>
      {header}
      <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
        <Field placeholder="Search roll number or name" value={search} onChangeText={setSearch} />
      </View>
      <FlatList
        data={visible}
        extraData={current}
        keyExtractor={(r) => String(r.id)}
        initialNumToRender={25}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty title="No matching student" />}
        renderItem={({ item }) => {
          const isAbsent = current.has(item.id);
          return (
            <Pressable onPress={() => toggle(item.id)} accessibilityRole="checkbox" accessibilityState={{ checked: isAbsent }}
              accessibilityLabel={`${item.serialNo} ${item.roll} ${item.name} ${isAbsent ? 'absent' : 'present'}`}
              style={{
                flexDirection: 'row', alignItems: 'center', minHeight: 52, marginHorizontal: 16, marginVertical: 3, paddingHorizontal: 14, borderRadius: 12,
                backgroundColor: isAbsent ? c.absentSoft : c.card, borderWidth: 1, borderColor: isAbsent ? c.absent : c.border,
              }}>
              <Text style={[s.sub, { width: 28, textAlign: 'left' }]}>{item.serialNo}</Text>
              <Text style={[s.title, { width: 64 }]}>{item.roll}</Text>
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{item.name}</Text>
              <Badge label={isAbsent ? 'ABSENT' : 'PRESENT'} tone={isAbsent ? 'absent' : 'present'} />
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
