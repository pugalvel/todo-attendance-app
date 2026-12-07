import type { Db } from '../types';
import { DuplicateError, ValidationError } from '../types';
import { compareRoll, nowIso } from '../../utils/format';

export interface Student {
  student_id: number;
  roll_number: string;
  name: string;
  is_active: number;
}

export function cleanStudentInput(rollRaw: string, nameRaw: string): { roll: string; name: string } {
  const roll = (rollRaw ?? '').trim();
  const name = (nameRaw ?? '').trim().replace(/\s+/g, ' ');
  if (!roll) throw new ValidationError('Roll number is required.');
  if (roll.length > 30) throw new ValidationError('Roll number is too long.');
  if (!name) throw new ValidationError('Student name cannot be empty.');
  if (name.length > 100) throw new ValidationError('Student name is too long.');
  return { roll, name };
}

async function rollTaken(db: Db, roll: string, exceptId?: number): Promise<boolean> {
  const row = await db.first<{ c: number }>(
    'SELECT COUNT(*) AS c FROM students WHERE is_active = 1 AND roll_number = ? AND student_id != ?',
    [roll, exceptId ?? -1],
  );
  return !!row && row.c > 0;
}

export async function addStudent(db: Db, rollRaw: string, nameRaw: string): Promise<number> {
  const { roll, name } = cleanStudentInput(rollRaw, nameRaw);
  if (await rollTaken(db, roll)) throw new DuplicateError(`Roll number ${roll} already exists.`);
  const t = nowIso();
  const r = await db.run(
    'INSERT INTO students (roll_number, name, created_at, updated_at, is_active) VALUES (?,?,?,?,1)',
    [roll, name, t, t],
  );
  return r.lastInsertRowId;
}

export async function updateStudent(db: Db, id: number, rollRaw: string, nameRaw: string): Promise<void> {
  const { roll, name } = cleanStudentInput(rollRaw, nameRaw);
  if (await rollTaken(db, roll, id)) throw new DuplicateError(`Roll number ${roll} already exists.`);
  const r = await db.run(
    'UPDATE students SET roll_number = ?, name = ?, updated_at = ? WHERE student_id = ? AND is_active = 1',
    [roll, name, nowIso(), id],
  );
  if (r.changes === 0) throw new ValidationError('Student not found.');
}

/**
 * "Delete" = deactivate. The row stays so past attendance sessions still show this student.
 * The roll number becomes free for reuse.
 */
export async function deleteStudent(db: Db, id: number): Promise<void> {
  const r = await db.run('UPDATE students SET is_active = 0, updated_at = ? WHERE student_id = ? AND is_active = 1', [
    nowIso(),
    id,
  ]);
  if (r.changes === 0) throw new ValidationError('Student not found.');
}

export async function listStudents(db: Db, search = ''): Promise<Student[]> {
  const rows = await db.all<Student>('SELECT student_id, roll_number, name, is_active FROM students WHERE is_active = 1');
  const q = search.trim().toLowerCase();
  return rows
    .filter((s) => !q || s.roll_number.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
    .sort((a, b) => compareRoll(a.roll_number, b.roll_number));
}

export async function countStudents(db: Db): Promise<number> {
  const r = await db.first<{ c: number }>('SELECT COUNT(*) AS c FROM students WHERE is_active = 1');
  return r?.c ?? 0;
}

export interface CsvImportResult {
  added: number;
  skipped: { line: number; reason: string; text: string }[];
}

/** Parses one CSV line with optional double quotes. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export interface ParsedCsv {
  rows: { line: number; roll: string; name: string }[];
  errors: { line: number; reason: string; text: string }[];
}

/** Expected columns: roll number, name (an optional header row is detected and skipped). */
export function parseStudentCsv(text: string): ParsedCsv {
  const rows: ParsedCsv['rows'] = [];
  const errors: ParsedCsv['errors'] = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const seen = new Set<string>();
  lines.forEach((raw, idx) => {
    const line = idx + 1;
    if (!raw.trim()) return;
    const cols = parseCsvLine(raw);
    if (idx === 0 && /roll/i.test(cols[0] ?? '') && /name/i.test(cols[1] ?? '')) return;
    if (cols.length < 2) { errors.push({ line, reason: 'Needs two columns: roll number, name', text: raw }); return; }
    try {
      const { roll, name } = cleanStudentInput(cols[0], cols.slice(1).join(' '));
      if (seen.has(roll)) { errors.push({ line, reason: `Duplicate roll number ${roll} in file`, text: raw }); return; }
      seen.add(roll);
      rows.push({ line, roll, name });
    } catch (e) {
      errors.push({ line, reason: (e as Error).message, text: raw });
    }
  });
  return { rows, errors };
}

/** Imports valid rows in one transaction. Rows whose roll number already exists are skipped, not overwritten. */
export async function importStudents(db: Db, parsed: ParsedCsv): Promise<CsvImportResult> {
  const skipped = [...parsed.errors];
  let added = 0;
  await db.transaction(async (tx) => {
    for (const r of parsed.rows) {
      if (await rollTaken(tx, r.roll)) {
        skipped.push({ line: r.line, reason: `Roll number ${r.roll} already exists`, text: `${r.roll},${r.name}` });
        continue;
      }
      await addStudent(tx, r.roll, r.name);
      added++;
    }
  });
  skipped.sort((a, b) => a.line - b.line);
  return { added, skipped };
}
