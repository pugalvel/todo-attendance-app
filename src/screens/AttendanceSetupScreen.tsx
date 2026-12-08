import React, { useState } from 'react';
import { Alert, Text, View, Pressable } from 'react-native';
import { Screen, Card, Button, Chip, Empty, Field, Section, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { listSubjects } from '../database/repositories/subjects';
import { countStudents } from '../database/repositories/students';
import { findSession } from '../database/repositories/attendance';
import { addDays, formatDate, isValidDateKey, toDateKey } from '../utils/format';
import { useColors } from '../theme/theme';

export function AttendanceSetupScreen() {
  const { db, toast } = useApp();
  const nav = useNav();
  const s = useStyles();
  const c = useColors();
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [date, setDate] = useState(toDateKey(new Date()));
  const [periods, setPeriods] = useState<number[]>([1]);
  const togglePeriod = (p: number) => setPeriods((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort((x, y) => x - y)));
  const { data, loading } = useLoad(async () => ({ subjects: await listSubjects(db), students: await countStudents(db) }));

  if (loading && !data) return <Screen title="Take Attendance"><Loading /></Screen>;
  const subjects = data?.subjects ?? [];
  if (!data || data.students === 0 || subjects.length === 0) {
    return (
      <Screen title="Take Attendance">
        <Empty
          title={data && data.students === 0 ? 'Add students first' : 'Add a subject first'}
          hint="Attendance needs at least one student and one subject."
          action={<Button label={data && data.students === 0 ? 'Go to Students' : 'Go to Subjects'} onPress={() => (data && data.students === 0 ? nav.goTab('students') : nav.push({ name: 'subjects' }))} />}
        />
      </Screen>
    );
  }
  const selected = subjectId ?? (subjects.length === 1 ? subjects[0].subject_id : null);

  async function start() {
    if (selected === null) { toast('Select a subject first.', 'error'); return; }
    if (!isValidDateKey(date)) { toast('Enter the date as YYYY-MM-DD.', 'error'); return; }
    if (periods.length === 0) { toast('Select at least one period.', 'error'); return; }
    let existing = null;
    for (const p of periods) {
      existing = await findSession(db, selected, date, p);
      if (existing) break;
    }
    if (existing) {
      Alert.alert('Already saved', `Attendance for this subject on ${formatDate(date)}, period ${existing.period_number} is already saved. Open it to edit, or untick that period.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open', onPress: () => nav.push({ name: 'session', sessionId: existing.session_id }) },
      ]);
      return;
    }
    nav.push({ name: 'mark', subjectId: selected, date, periods });
  }

  return (
    <Screen title="Take Attendance" scroll footer={<View style={{ padding: 16 }}><Button label="Next: mark absentees" onPress={start} /></View>}>
      <Section>1. Subject</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
        {subjects.map((sub) => (
          <Chip key={sub.subject_id} label={sub.course_name} selected={selected === sub.subject_id} onPress={() => setSubjectId(sub.subject_id)} />
        ))}
      </View>
      <Section>2. Date</Section>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => isValidDateKey(date) && setDate(addDays(date, -1))} accessibilityLabel="Previous day" style={{ padding: 12 }}><Text style={{ color: c.primary, fontSize: 28 }}>‹</Text></Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={s.title}>{formatDate(date)}</Text>
          </View>
          <Pressable onPress={() => isValidDateKey(date) && setDate(addDays(date, 1))} accessibilityLabel="Next day" style={{ padding: 12 }}><Text style={{ color: c.primary, fontSize: 28 }}>›</Text></Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" maxLength={10} /></View>
          <Button label="Today" kind="secondary" small onPress={() => setDate(toDateKey(new Date()))} />
        </View>
      </Card>
      <Section>3. Periods (tap to select one or more)</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => <Chip key={p} label={`Period ${p}`} selected={periods.includes(p)} onPress={() => togglePeriod(p)} />)}
      </View>
    </Screen>
  );
}
