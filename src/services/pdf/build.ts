import type { Db } from '../../database/types';
import { ValidationError } from '../../database/types';
import { getSession, getSessionRecords, listSessionsForSubject } from '../../database/repositories/attendance';
import { getSubject } from '../../database/repositories/subjects';
import { buildDailyHtml, buildHistoryHtml } from './html';

/** Both builders read from the database at the moment of generation, never from screen state. */
export async function dailyPdfHtml(db: Db, sessionId: number): Promise<{ html: string; label: string; subjectId: number }> {
  const s = await getSession(db, sessionId);
  if (!s) throw new ValidationError('Session not found.');
  const subject = await getSubject(db, s.subject_id);
  if (!subject) throw new ValidationError('Subject not found.');
  const records = await getSessionRecords(db, sessionId);
  return {
    html: buildDailyHtml(subject.course_name, { date: s.attendance_date, records }),
    label: `Attendance-${subject.course_name}-${s.attendance_date}-P${s.period_number}`,
    subjectId: subject.subject_id,
  };
}

export async function historyPdfHtml(db: Db, subjectId: number): Promise<{ html: string; label: string; subjectId: number }> {
  const subject = await getSubject(db, subjectId);
  if (!subject) throw new ValidationError('Subject not found.');
  const sessions = await listSessionsForSubject(db, subjectId);
  const model = [];
  for (const s of sessions) model.push({ date: s.attendance_date, records: await getSessionRecords(db, s.session_id) });
  return { html: buildHistoryHtml(subject.course_name, model), label: `History-${subject.course_name}`, subjectId };
}
