import type { Db, SqlParam } from '../../database/types';
import { ValidationError } from '../../database/types';
import { SCHEMA_VERSION } from '../../database/migrations';
import { nowIso } from '../../utils/format';

export const BACKUP_APP = 'DODO';
export const BACKUP_FORMAT = 1;

/** Order matters for restore (parents before children). */
const TABLES = [
  { name: 'students', cols: ['student_id', 'roll_number', 'name', 'created_at', 'updated_at', 'is_active'] },
  { name: 'subjects', cols: ['subject_id', 'course_code', 'course_name', 'created_at', 'updated_at', 'is_archived'] },
  { name: 'attendance_sessions', cols: ['session_id', 'subject_id', 'attendance_date', 'period_number', 'created_at', 'updated_at', 'is_cancelled'] },
  { name: 'attendance_records', cols: ['record_id', 'session_id', 'student_id', 'attendance_status'] },
  { name: 'audit_logs', cols: ['log_id', 'session_id', 'student_id', 'previous_status', 'new_status', 'changed_at'] },
  { name: 'app_settings', cols: ['setting_id', 'setting_key', 'setting_value'] },
] as const;

/** Settings that stay device-specific and are not restored from a backup. */
const LOCAL_ONLY_SETTINGS = ['app_lock', 'last_backup'];

type Row = Record<string, SqlParam>;
export interface BackupFile {
  app: string;
  format: number;
  schemaVersion: number;
  createdAt: string;
  counts: Record<string, number>;
  tables: Record<string, Row[]>;
}

export async function createBackup(db: Db): Promise<BackupFile> {
  const tables: Record<string, Row[]> = {};
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    let rows = await db.all<Row>(`SELECT ${t.cols.join(', ')} FROM ${t.name} ORDER BY ${t.cols[0]}`);
    if (t.name === 'app_settings') rows = rows.filter((r) => !LOCAL_ONLY_SETTINGS.includes(String(r.setting_key)));
    tables[t.name] = rows;
    counts[t.name] = rows.length;
  }
  return { app: BACKUP_APP, format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, createdAt: nowIso(), counts, tables };
}

export function backupFileName(d = new Date()): string {
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `DODO-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
}

function fail(msg: string): never {
  throw new ValidationError(`This backup cannot be used: ${msg}`);
}

/** Parses and fully validates backup text. Throws ValidationError with a readable reason. Never touches the database. */
export function parseAndValidateBackup(text: string): BackupFile {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('the file is not valid (corrupted or not a backup from this app).');
  }
  if (!data || typeof data !== 'object' || data.app !== BACKUP_APP) return fail('it is not a backup file from this app.');
  if (data.format !== BACKUP_FORMAT) return fail('it was made by an incompatible version.');
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion > SCHEMA_VERSION) return fail('it is from a newer version of the app.');
  if (!data.tables || typeof data.tables !== 'object') return fail('data tables are missing.');

  for (const t of TABLES) {
    const rows = data.tables[t.name];
    if (!Array.isArray(rows)) return fail(`table "${t.name}" is missing.`);
    if (data.counts && typeof data.counts[t.name] === 'number' && data.counts[t.name] !== rows.length) {
      return fail(`table "${t.name}" is incomplete.`);
    }
    for (const r of rows) {
      if (!r || typeof r !== 'object') return fail(`table "${t.name}" has a damaged row.`);
      for (const c of t.cols) {
        if (!(c in r)) return fail(`table "${t.name}" is missing column "${c}".`);
        const v = r[c];
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') return fail(`table "${t.name}" has an invalid value.`);
      }
    }
  }
  const T = data.tables as Record<string, Row[]>;
  const ids = (name: string, col: string) => new Set(T[name].map((r) => r[col]));
  const sIds = ids('students', 'student_id');
  const subIds = ids('subjects', 'subject_id');
  const sessIds = ids('attendance_sessions', 'session_id');
  for (const r of T.students) if (!String(r.name ?? '').trim() || !String(r.roll_number ?? '').trim()) return fail('a student has no name or roll number.');
  for (const r of T.attendance_sessions) if (!subIds.has(r.subject_id)) return fail('a session points to a missing subject.');
  const seen = new Set<string>();
  for (const r of T.attendance_records) {
    if (!sessIds.has(r.session_id) || !sIds.has(r.student_id)) return fail('an attendance record points to a missing session or student.');
    if (r.attendance_status !== 'PRESENT' && r.attendance_status !== 'ABSENT') return fail('an attendance record has an invalid status.');
    const k = `${r.session_id}:${r.student_id}`;
    if (seen.has(k)) return fail('duplicate attendance records found.');
    seen.add(k);
  }
  for (const r of T.audit_logs) if (!sessIds.has(r.session_id) || !sIds.has(r.student_id)) return fail('an audit entry points to a missing session or student.');
  return data as BackupFile;
}

export interface RestoreSummary {
  students: number;
  subjects: number;
  sessions: number;
}

/**
 * Replaces ALL current data with the backup, in one transaction. If anything fails the transaction is rolled back
 * and current data stays exactly as it was. The caller must have the user's explicit confirmation first.
 */
export async function restoreBackup(db: Db, backup: BackupFile): Promise<RestoreSummary> {
  await db.transaction(async (tx) => {
    const keepLocal = await tx.all<Row>(
      `SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (${LOCAL_ONLY_SETTINGS.map(() => '?').join(',')})`,
      LOCAL_ONLY_SETTINGS,
    );
    for (const name of ['audit_logs', 'attendance_records', 'attendance_sessions', 'reports', 'subjects', 'students', 'app_settings']) {
      await tx.run(`DELETE FROM ${name}`);
    }
    for (const t of TABLES) {
      const sql = `INSERT INTO ${t.name} (${t.cols.join(',')}) VALUES (${t.cols.map(() => '?').join(',')})`;
      for (const r of backup.tables[t.name]) {
        await tx.run(sql, t.cols.map((c) => r[c] as SqlParam));
      }
    }
    for (const k of keepLocal) {
      await tx.run('INSERT OR REPLACE INTO app_settings (setting_key, setting_value) VALUES (?,?)', [k.setting_key, k.setting_value]);
    }
  });
  return {
    students: backup.tables.students.length,
    subjects: backup.tables.subjects.length,
    sessions: backup.tables.attendance_sessions.length,
  };
}
