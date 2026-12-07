import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Screen, Card, Button, Chip, Empty, Section, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import { listSubjects } from '../database/repositories/subjects';
import { listSessionsForSubject } from '../database/repositories/attendance';
import { listReports } from '../database/repositories/reports';
import { formatDate, formatLocalDateTime } from '../utils/format';
import { PdfActions } from '../ui/PdfActions';
import { dailyPdfHtml, historyPdfHtml } from '../services/pdf/build';
import { exportToFolder, shareFile } from '../services/files/storage';

export function ReportsScreen() {
  const { db, toast } = useApp();
  const nav = useNav();
  const s = useStyles();
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const subjects = useLoad(() => listSubjects(db, { includeArchived: true }));
  const sessions = useLoad(async () => (subjectId === null ? [] : listSessionsForSubject(db, subjectId, true)), [subjectId]);
  const reports = useLoad(() => listReports(db, 15));

  if (subjects.loading && !subjects.data) return <Screen title="Reports" onBack={nav.pop}><Loading /></Screen>;
  const subs = subjects.data ?? [];
  const sess = sessions.data ?? [];

  return (
    <Screen title="Reports" onBack={nav.pop} scroll>
      <Section>Subject</Section>
      {subs.length === 0 ? <Empty title="No subjects yet" hint="Add subjects and attendance to generate reports." /> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
          {subs.map((x) => <Chip key={x.subject_id} label={x.course_name} selected={subjectId === x.subject_id} onPress={() => { setSubjectId(x.subject_id); setSessionId(null); }} />)}
        </View>
      )}
      {subjectId !== null ? (
        <>
          <Section>Complete subject history</Section>
          <Card>
            {sess.length === 0 ? <Text style={s.sub}>No attendance saved for this subject.</Text> : (
              <>
                <Text style={[s.sub, { marginBottom: 8 }]}>All {sess.length} sessions in one PDF</Text>
                <PdfActions kind="HISTORY" build={() => historyPdfHtml(db, subjectId)} onSaved={reports.reload} />
              </>
            )}
          </Card>
          <Section>Daily report: pick a session</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
            {sess.map((x) => <Chip key={x.session_id} label={`${formatDate(x.attendance_date)} · P${x.period_number}`} selected={sessionId === x.session_id} onPress={() => setSessionId(x.session_id)} />)}
          </View>
          {sessionId !== null ? <Card><PdfActions kind="DAILY" build={() => dailyPdfHtml(db, sessionId)} onSaved={reports.reload} /></Card> : null}
        </>
      ) : null}
      <Section>Generated PDFs</Section>
      {(reports.data ?? []).length === 0 ? <Card><Text style={s.sub}>PDFs you save or share appear here.</Text></Card> : (reports.data ?? []).map((r) => (
        <Card key={r.report_id}>
          <Text style={s.body} numberOfLines={2}>{r.file_name}</Text>
          <Text style={s.sub}>{r.kind === 'DAILY' ? 'Daily report' : 'Subject history'} · {formatLocalDateTime(r.created_at)}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Button label="Share" small style={{ flex: 1 }} onPress={() => shareFile(r.file_uri, 'application/pdf', 'Share PDF').catch((e) => toast(`File not found or cannot be shared: ${(e as Error).message}`, 'error'))} />
            <Button label="Save to folder" kind="secondary" small style={{ flex: 1 }} onPress={async () => {
              try { const ok = await exportToFolder(r.file_uri, r.file_name, 'application/pdf'); if (ok) toast('Saved'); } catch (e) { toast((e as Error).message, 'error'); }
            }} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
