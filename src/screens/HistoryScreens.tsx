import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { Screen, Card, Badge, Button, Empty, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { getSubject, listSubjects } from '../database/repositories/subjects';
import { listSessionsForSubject } from '../database/repositories/attendance';
import { formatDate } from '../utils/format';
import { PdfActions } from '../ui/PdfActions';
import { historyPdfHtml } from '../services/pdf/build';

export function HistoryScreen() {
  const { db } = useApp();
  const nav = useNav();
  const s = useStyles();
  const { data, loading } = useLoad(async () => {
    const subjects = await listSubjects(db, { includeArchived: true });
    const rows = [];
    for (const sub of subjects) rows.push({ sub, count: (await listSessionsForSubject(db, sub.subject_id)).length });
    return rows;
  });
  if (loading && !data) return <Screen title="History"><Loading /></Screen>;
  return (
    <Screen title="History">
      <FlatList
        data={data ?? []}
        keyExtractor={(r) => String(r.sub.subject_id)}
        ListEmptyComponent={<Empty title="No subjects yet" hint="Add a subject and take attendance to see history here." />}
        renderItem={({ item }) => (
          <Card onPress={() => nav.push({ name: 'subjectHistory', subjectId: item.sub.subject_id })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{item.sub.course_name}</Text>
                <Text style={s.sub}>{item.sub.course_code ?? ''}</Text>
              </View>
              {item.sub.is_archived ? <Badge label="ARCHIVED" tone="info" /> : null}
              <Badge label={`${item.count} session${item.count === 1 ? '' : 's'}`} tone="info" />
            </View>
          </Card>
        )}
      />
    </Screen>
  );
}

export function SubjectHistoryScreen({ subjectId }: { subjectId: number }) {
  const { db } = useApp();
  const nav = useNav();
  const s = useStyles();
  const { data, loading } = useLoad(async () => ({
    subject: await getSubject(db, subjectId),
    sessions: await listSessionsForSubject(db, subjectId, true),
  }), [subjectId]);
  if (loading && !data) return <Screen title="History" onBack={nav.pop}><Loading /></Screen>;
  return (
    <Screen title={data?.subject?.course_name ?? 'History'} onBack={nav.pop}>
      {data && data.sessions.length > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
          <Text style={[s.sub, { marginBottom: 8 }]}>Complete subject history PDF ({data.sessions.length} sessions)</Text>
          <PdfActions kind="HISTORY" build={() => historyPdfHtml(db, subjectId)} />
        </View>
      ) : null}
      <FlatList
        data={data?.sessions ?? []}
        keyExtractor={(r) => String(r.session_id)}
        ListEmptyComponent={<Empty title="No attendance yet" hint="Saved sessions for this subject appear here." action={<Button label="Take attendance" onPress={() => nav.goTab('attendance')} />} />}
        renderItem={({ item }) => (
          <Card onPress={() => nav.push({ name: 'session', sessionId: item.session_id })}>
            <Text style={s.title}>{formatDate(item.attendance_date)} · Period {item.period_number}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Badge label={`${item.present} present`} tone="present" />
              <Badge label={`${item.absent} absent`} tone="absent" />
            </View>
          </Card>
        )}
      />
    </Screen>
  );
}
