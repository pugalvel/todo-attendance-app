import React from 'react';
import { Text, View } from 'react-native';
import { Screen, Card, Button, Section, Empty, Badge, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { countStudents } from '../database/repositories/students';
import { countSubjects } from '../database/repositories/subjects';
import { countSessions, listRecentSessions } from '../database/repositories/attendance';
import { listReports } from '../database/repositories/reports';
import { formatDate, formatLocalDateTime } from '../utils/format';

function Stat({ value, label }: { value: number; label: string }) {
  const s = useStyles();
  return (
    <Card style={{ flex: 1, marginHorizontal: 4, alignItems: 'center', paddingVertical: 14 }}>
      <Text style={[s.h1, { flex: 0 }]}>{value}</Text>
      <Text style={s.sub}>{label}</Text>
    </Card>
  );
}

export function DashboardScreen() {
  const { db } = useApp();
  const nav = useNav();
  const s = useStyles();
  const { data, loading, error } = useLoad(async () => ({
    students: await countStudents(db),
    subjects: await countSubjects(db),
    sessions: await countSessions(db),
    recent: await listRecentSessions(db, 5),
    reports: await listReports(db, 3),
  }));
  if (loading && !data) return <Screen title="Zebra"><Loading /></Screen>;
  if (!data) return <Screen title="Zebra"><Empty title="Could not load" hint={error ?? ''} /></Screen>;
  return (
    <Screen title="Zebra" scroll>
      <View style={{ flexDirection: 'row', paddingHorizontal: 12 }}>
        <Stat value={data.students} label="Students" />
        <Stat value={data.subjects} label="Subjects" />
        <Stat value={data.sessions} label="Sessions" />
      </View>
      <View style={{ marginHorizontal: 16, marginTop: 8 }}>
        <Button label="Take Attendance" onPress={() => nav.goTab('attendance')} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Button label="Manage Students" kind="secondary" style={{ flex: 1 }} onPress={() => nav.goTab('students')} />
          <Button label="Manage Subjects" kind="secondary" style={{ flex: 1 }} onPress={() => nav.push({ name: 'subjects' })} />
        </View>
      </View>
      {data.students === 0 || data.subjects === 0 ? (
        <Card><Text style={s.body}>Getting started: add your students{data.subjects === 0 ? ' and subjects' : ''}, then take attendance.</Text></Card>
      ) : null}
      <Section>Recent attendance</Section>
      {data.recent.length === 0 ? <Card><Text style={s.sub}>No attendance saved yet.</Text></Card> : data.recent.map((r) => (
        <Card key={r.session_id} onPress={() => nav.push({ name: 'session', sessionId: r.session_id })}>
          <Text style={s.title} numberOfLines={1}>{r.course_name}</Text>
          <Text style={s.sub}>{formatDate(r.attendance_date)} · Period {r.period_number}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Badge label={`${r.present} present`} tone="present" />
            <Badge label={`${r.absent} absent`} tone="absent" />
          </View>
        </Card>
      ))}
      <Section>Recent reports</Section>
      {data.reports.length === 0 ? <Card><Text style={s.sub}>No PDFs generated yet.</Text></Card> : data.reports.map((r) => (
        <Card key={r.report_id} onPress={() => nav.push({ name: 'reports' })}>
          <Text style={s.body} numberOfLines={1}>{r.file_name}</Text>
          <Text style={s.sub}>{r.kind === 'DAILY' ? 'Daily report' : 'Subject history'} · {formatLocalDateTime(r.created_at)}</Text>
        </Card>
      ))}
    </Screen>
  );
}
