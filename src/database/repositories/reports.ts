import type { Db } from '../types';
import { nowIso } from '../../utils/format';

export interface ReportRow {
  report_id: number;
  kind: 'DAILY' | 'HISTORY';
  subject_id: number | null;
  file_name: string;
  file_uri: string;
  created_at: string;
}

export async function addReport(db: Db, r: { kind: 'DAILY' | 'HISTORY'; subjectId: number | null; fileName: string; fileUri: string }): Promise<void> {
  await db.run('INSERT INTO reports (kind, subject_id, file_name, file_uri, created_at) VALUES (?,?,?,?,?)', [
    r.kind,
    r.subjectId,
    r.fileName,
    r.fileUri,
    nowIso(),
  ]);
}

export async function listReports(db: Db, limit = 20): Promise<ReportRow[]> {
  return db.all<ReportRow>('SELECT report_id, kind, subject_id, file_name, file_uri, created_at FROM reports ORDER BY report_id DESC LIMIT ?', [limit]);
}
