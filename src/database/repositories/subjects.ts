import type { Db } from '../types';
import { ValidationError } from '../types';
import { nowIso } from '../../utils/format';

export interface Subject {
  subject_id: number;
  course_code: string | null;
  course_name: string;
  is_archived: number;
}

function clean(code: string | null | undefined, name: string): { code: string | null; name: string } {
  const n = (name ?? '').trim().replace(/\s+/g, ' ');
  const c = (code ?? '').trim();
  if (!n) throw new ValidationError('Course name is required.');
  if (n.length > 120) throw new ValidationError('Course name is too long.');
  if (c.length > 30) throw new ValidationError('Course code is too long.');
  return { code: c || null, name: n };
}

export async function addSubject(db: Db, code: string | null, name: string): Promise<number> {
  const c = clean(code, name);
  const t = nowIso();
  const dup = await db.first<{ n: number }>(
    'SELECT COUNT(*) AS n FROM subjects WHERE is_archived = 0 AND lower(course_name) = lower(?) AND COALESCE(course_code,\'\') = ?',
    [c.name, c.code ?? ''],
  );
  if (dup && dup.n > 0) throw new ValidationError('This subject already exists.');
  const r = await db.run(
    'INSERT INTO subjects (course_code, course_name, created_at, updated_at, is_archived) VALUES (?,?,?,?,0)',
    [c.code, c.name, t, t],
  );
  return r.lastInsertRowId;
}

export async function updateSubject(db: Db, id: number, code: string | null, name: string): Promise<void> {
  const c = clean(code, name);
  const r = await db.run('UPDATE subjects SET course_code = ?, course_name = ?, updated_at = ? WHERE subject_id = ?', [
    c.code,
    c.name,
    nowIso(),
    id,
  ]);
  if (r.changes === 0) throw new ValidationError('Subject not found.');
}

export async function sessionCountForSubject(db: Db, subjectId: number): Promise<number> {
  const r = await db.first<{ c: number }>(
    'SELECT COUNT(*) AS c FROM attendance_sessions WHERE subject_id = ? AND is_cancelled = 0',
    [subjectId],
  );
  return r?.c ?? 0;
}

export type DeleteSubjectOutcome = 'deleted' | 'archived';

/**
 * A subject with no attendance history is removed. A subject with history is archived instead:
 * hidden from new attendance, but its sessions and PDFs stay available. History is never silently destroyed.
 */
export async function deleteOrArchiveSubject(db: Db, id: number): Promise<DeleteSubjectOutcome> {
  const row = await db.first<{ c: number }>('SELECT COUNT(*) AS c FROM attendance_sessions WHERE subject_id = ?', [id]);
  if ((row?.c ?? 0) > 0) {
    await db.run('UPDATE subjects SET is_archived = 1, updated_at = ? WHERE subject_id = ?', [nowIso(), id]);
    return 'archived';
  }
  await db.run('DELETE FROM subjects WHERE subject_id = ?', [id]);
  return 'deleted';
}

export async function unarchiveSubject(db: Db, id: number): Promise<void> {
  await db.run('UPDATE subjects SET is_archived = 0, updated_at = ? WHERE subject_id = ?', [nowIso(), id]);
}

export async function listSubjects(db: Db, opts: { search?: string; includeArchived?: boolean } = {}): Promise<Subject[]> {
  const rows = await db.all<Subject>(
    `SELECT subject_id, course_code, course_name, is_archived FROM subjects ${
      opts.includeArchived ? '' : 'WHERE is_archived = 0'
    } ORDER BY lower(course_name)`,
  );
  const q = (opts.search ?? '').trim().toLowerCase();
  return rows.filter((s) => !q || s.course_name.toLowerCase().includes(q) || (s.course_code ?? '').toLowerCase().includes(q));
}

export async function getSubject(db: Db, id: number): Promise<Subject | null> {
  return db.first<Subject>('SELECT subject_id, course_code, course_name, is_archived FROM subjects WHERE subject_id = ?', [id]);
}

export async function countSubjects(db: Db): Promise<number> {
  const r = await db.first<{ c: number }>('SELECT COUNT(*) AS c FROM subjects WHERE is_archived = 0');
  return r?.c ?? 0;
}
