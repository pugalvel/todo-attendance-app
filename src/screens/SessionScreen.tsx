import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Screen, Card, Button, Badge, Empty, Loading, Section, Chip, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { getSubject } from '../database/repositories/subjects';
import { cancelSession, getSession, getSessionRecords, listAudit } from '../database/repositories/attendance';
import { formatDate, formatLocalDateTime } from '../utils/format';
import { PdfActions } from '../ui/PdfActions';
import { dailyPdfHtml } from '../services/pdf/build';

export function SessionScreen({ sessionId }: { sessionId: number }) {
  const { db, toast } = useApp();
  const nav = useNav();
  const s = useStyles();
  const [tab, setTab] = useState<'ABSENT' | 'PRESENT'>('ABSENT');
  const { data, loading, error } = useLoad(async () => {
    const session = await getSession(db, sessionId);
    if (!session) throw new Error('Session not found.');
    return {
      session,
      subject: await getSubject(db, session.subject_id),
      records: await getSessionRecords(db, sessionId),
      audit: await listAudit(db, sessionId),
    };
  }, [sessionId]);
  if (loading && !data) return <Screen title="Session" onBack={nav.pop}><Loading /></Screen>;
  if (!data) return <Screen title="Session" onBack={nav.pop}><Empty title="Could not open" hint={error ?? ''} /></Screen>;
  const { session, subject, records, audit } = data;
  const list = records.filter((r) => r.status === tab);

  function cancel() {
    Alert.alert('Cancel this session?', 'It will be removed from History and reports, and its date and period become free again. The records are kept in the database.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel session', style: 'destructive', onPress: async () => {
        try { await cancelSession(db, sessionId); toast('Session cancelled'); nav.pop(); } catch (e) { toast((e as Error).message, 'error'); }
      } },
    ]);
  }

  return (
    <Screen title={subject?.course_name ?? 'Session'} onBack={nav.pop} scroll>
      <Card>
        <Text style={s.title}>{formatDate(session.attendance_date)}</Text>
        <Text style={s.sub}>Period {session.period_number}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Badge label={`${session.present} present`} tone="present" />
          <Badge label={`${session.absent} absent`} tone="absent" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button label="Edit attendance" kind="secondary" small style={{ flex: 1 }} onPress={() => nav.push({ name: 'edit', sessionId })} />
          <Button label="Cancel session" kind="ghost" small onPress={cancel} />
        </View>
      </Card>
      <Section>Daily PDF</Section>
      <Card><PdfActions kind="DAILY" build={() => dailyPdfHtml(db, sessionId)} /></Card>
      <Section>Students</Section>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
        <Chip label={`Absent (${session.absent})`} selected={tab === 'ABSENT'} onPress={() => setTab('ABSENT')} />
        <Chip label={`Present (${session.present})`} selected={tab === 'PRESENT'} onPress={() => setTab('PRESENT')} />
      </View>
      {list.length === 0 ? <Card><Text style={s.sub}>{tab === 'ABSENT' ? 'No absentees.' : 'Nobody present.'}</Text></Card> : (
        <Card style={{ paddingVertical: 6 }}>
          {list.map((r) => (
            <View key={r.student_id} style={{ flexDirection: 'row', paddingVertical: 7 }}>
              <Text style={[s.title, { width: 70 }]}>{r.roll_number}</Text>
              <Text style={[s.body, { flex: 1 }]}>{r.name}</Text>
            </View>
          ))}
        </Card>
      )}
      {audit.length > 0 ? (
        <>
          <Section>Edit log</Section>
          <Card style={{ paddingVertical: 6 }}>
            {audit.map((a, i) => (
              <Text key={i} style={[s.sub, { paddingVertical: 4 }]}>
                {formatLocalDateTime(a.changed_at)} · {a.roll_number} {a.name}: {a.previous_status.toLowerCase()} → {a.new_status.toLowerCase()}
              </Text>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
