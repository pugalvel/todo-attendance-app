import type { Db } from '../types';
import { DuplicateError, ValidationError } from '../types';
import { compareRoll, isValidDateKey, nowIso } from '../../utils/format';

export type Status = 'PRESENT' | 'ABSENT';

export interface SessionRow {
  session_id: number;
  subject_id: number;
  attendance_date: string;
  period_number: number;
  is_cancelled: number;
  present: number;
  absent: number;
  total: number;
}

export interface RecordRow {
  student_id: number;
  roll_number: string;
  name: string;
  status: Status;
}

const SESSION_SELECT = `
  SELECT s.session_id, s.subject_id, s.attendance_date, s.period_number, s.is_cancelled,
         COALESCE(SUM(CASE WHEN r.attendance_status = 'PRESENT' THEN 1 ELSE 0 END), 0) AS present,
         COALESCE(SUM(CASE WHEN r.attendance_status = 'ABSENT' THEN 1 ELSE 0 END), 0) AS absent,
         COUNT(r.record_id) AS total
  FROM attendance_sessions s
  LEFT JOIN attendance_records r ON r.session_id = s.session_id`;

export function validateSessionKey(date: string, period: number): void {
  if (!isValidDateKey(date)) throw new ValidationError('Invalid date.');
  if (!Number.isInteger(period) || period < 1 || period > 12) throw new ValidationError('Period must be a whole number from 1 to 12.');
}

export async function findSession(db: Db, subjectId: number, date: string, period: number): Promise<SessionRow | null> {
  return db.first<SessionRow>(
    `${SESSION_SELECT} WHERE s.subject_id = ? AND s.attendance_date = ? AND s.period_number = ? AND s.is_cancelled = 0 GROUP BY s.session_id`,
    [subjectId, date, period],
  );
}

export async function getSession(db: Db, sessionId: number): Promise<SessionRow | null> {
  return db.first<SessionRow>(`${SESSION_SELECT} WHERE s.session_id = ? GROUP BY s.session_id`, [sessionId]);
}

/**
 * Creates a session and one record per ACTIVE student. Everyone is PRESENT except `absentIds`.
 * All-or-nothing: if anything fails, nothing is saved.
 * Session identity = subject + date + period (several periods per day are allowed).
 */
export async function createSession(
  db: Db,
  input: { subjectId: number; date: string; period: number; absentIds: number[] },
): Promise<number> {
  const ids = await createSessions(db, { subjectId: input.subjectId, date: input.date, periods: [input.period], absentIds: input.absentIds });
  return ids[0];
}

/**
 * One session per selected period, all with the same absentees, saved all-or-nothing:
 * if any period already has attendance, nothing is saved.
 */
export async function createSessions(
  db: Db,
  input: { subjectId: number; date: string; periods: number[]; absentIds: number[] },
): Promise<number[]> {
  const periods = [...new Set(input.periods)].sort((a, b) => a - b);
  if (periods.length === 0) throw new ValidationError('Select at least one period.');
  for (const p of periods) validateSessionKey(input.date, p);
  return db.transaction(async (tx) => {
    const subj = await tx.first<{ subject_id: number }>('SELECT subject_id FROM subjects WHERE subject_id = ?', [input.subjectId]);
    if (!subj) throw new ValidationError('Subject not found.');
    for (const p of periods) {
      if (await findSession(tx, input.subjectId, input.date, p)) {
        throw new DuplicateError(`Attendance for this subject, date and period ${p} is already saved. Open it from History to edit.`);
      }
    }
    const students = await tx.all<{ student_id: number }>('SELECT student_id FROM students WHERE is_active = 1');
    if (students.length === 0) throw new ValidationError('Add students before taking attendance.');
    const ids = new Set(students.map((s) => s.student_id));
    for (const a of input.absentIds) if (!ids.has(a)) throw new ValidationError('Unknown student marked absent.');
    const absent = new Set(input.absentIds);
    const t = nowIso();
    const created: number[] = [];
    for (const p of periods) {
      const r = await tx.run(
        'INSERT INTO attendance_sessions (subject_id, attendance_date, period_number, created_at, updated_at, is_cancelled) VALUES (?,?,?,?,?,0)',
        [input.subjectId, input.date, p, t, t],
      );
      const sid = r.lastInsertRowId;
      for (const s of students) {
        await tx.run('INSERT INTO attendance_records (session_id, student_id, attendance_status) VALUES (?,?,?)', [
          sid,
          s.student_id,
          absent.has(s.student_id) ? 'ABSENT' : 'PRESENT',
        ]);
      }
      created.push(sid);
    }
    return created;
  });
}

/** Records of a saved session (including students who were deleted later), sorted by roll number. */
export async function getSessionRecords(db: Db, sessionId: number): Promise<RecordRow[]> {
  const rows = await db.all<{ student_id: number; roll_number: string; name: string; attendance_status: Status }>(
    `SELECT r.student_id, st.roll_number, st.name, r.attendance_status
     FROM attendance_records r JOIN students st ON st.student_id = r.student_id
     WHERE r.session_id = ?`,
    [sessionId],
  );
  return rows
    .map((r) => ({ student_id: r.student_id, roll_number: r.roll_number, name: r.name, status: r.attendance_status }))
    .sort((a, b) => compareRoll(a.roll_number, b.roll_number));
}

/**
 * Applies edited statuses to a saved session. Only real changes are written, and each change adds an
 * audit_logs row (previous -> new) so corrections are never silent. Returns the number of changes.
 */
export async function updateSessionAttendance(db: Db, sessionId: number, newStatuses: Record<number, Status>): Promise<number> {
  return db.transaction(async (tx) => {
    const session = await getSession(tx, sessionId);
    if (!session || session.is_cancelled) throw new ValidationError('Session not found.');
    const current = await tx.all<{ student_id: number; attendance_status: Status }>(
      'SELECT student_id, attendance_status FROM attendance_records WHERE session_id = ?',
      [sessionId],
    );
    const t = nowIso();
    let changes = 0;
    for (const rec of current) {
      const next = newStatuses[rec.student_id];
      if (next === undefined || next === rec.attendance_status) continue;
      if (next !== 'PRESENT' && next !== 'ABSENT') throw new ValidationError('Invalid status.');
      await tx.run('UPDATE attendance_records SET attendance_status = ? WHERE session_id = ? AND student_id = ?', [
        next,
        sessionId,
        rec.student_id,
      ]);
      await tx.run(
        'INSERT INTO audit_logs (session_id, student_id, previous_status, new_status, changed_at) VALUES (?,?,?,?,?)',
        [sessionId, rec.student_id, rec.attendance_status, next, t],
      );
      changes++;
    }
    if (changes > 0) await tx.run('UPDATE attendance_sessions SET updated_at = ? WHERE session_id = ?', [t, sessionId]);
    return changes;
  });
}

/** Cancelled sessions are kept in the database (not deleted) but hidden everywhere and free their date/period. */
export async function cancelSession(db: Db, sessionId: number): Promise<void> {
  const r = await db.run('UPDATE attendance_sessions SET is_cancelled = 1, updated_at = ? WHERE session_id = ? AND is_cancelled = 0', [
    nowIso(),
    sessionId,
  ]);
  if (r.changes === 0) throw new ValidationError('Session not found.');
}

/** Sessions of one subject, oldest first (date, then period). */
export async function listSessionsForSubject(db: Db, subjectId: number, newestFirst = false): Promise<SessionRow[]> {
  const dir = newestFirst ? 'DESC' : 'ASC';
  return db.all<SessionRow>(
    `${SESSION_SELECT} WHERE s.subject_id = ? AND s.is_cancelled = 0 GROUP BY s.session_id
     ORDER BY s.attendance_date ${dir}, s.period_number ${dir}`,
    [subjectId],
  );
}

export interface RecentSession extends SessionRow {
  course_name: string;
}

export async function listRecentSessions(db: Db, limit = 5): Promise<RecentSession[]> {
  return db.all<RecentSession>(
    `SELECT s.session_id, s.subject_id, s.attendance_date, s.period_number, s.is_cancelled, sub.course_name AS course_name,
            COALESCE(SUM(CASE WHEN r.attendance_status = 'PRESENT' THEN 1 ELSE 0 END), 0) AS present,
            COALESCE(SUM(CASE WHEN r.attendance_status = 'ABSENT' THEN 1 ELSE 0 END), 0) AS absent,
            COUNT(r.record_id) AS total
     FROM attendance_sessions s
     JOIN subjects sub ON sub.subject_id = s.subject_id
     LEFT JOIN attendance_records r ON r.session_id = s.session_id
     WHERE s.is_cancelled = 0
     GROUP BY s.session_id
     ORDER BY s.created_at DESC, s.session_id DESC LIMIT ?`,
    [limit],
  );
}

export async function countSessions(db: Db): Promise<number> {
  const r = await db.first<{ c: number }>('SELECT COUNT(*) AS c FROM attendance_sessions WHERE is_cancelled = 0');
  return r?.c ?? 0;
}

export interface AuditRow {
  student_id: number;
  roll_number: string;
  name: string;
  previous_status: string;
  new_status: string;
  changed_at: string;
}

export async function listAudit(db: Db, sessionId: number): Promise<AuditRow[]> {
  return db.all<AuditRow>(
    `SELECT a.student_id, st.roll_number, st.name, a.previous_status, a.new_status, a.changed_at
     FROM audit_logs a JOIN students st ON st.student_id = a.student_id
     WHERE a.session_id = ? ORDER BY a.log_id DESC`,
    [sessionId],
  );
}
