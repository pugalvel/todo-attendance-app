import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, seed90, seedSubjects } from './helpers';
import {
  addStudent, updateStudent, deleteStudent, listStudents, countStudents, parseStudentCsv, importStudents,
} from '../src/database/repositories/students';
import { createSession, getSessionRecords } from '../src/database/repositories/attendance';
import { DuplicateError, ValidationError } from '../src/database/types';

test('add student and list', async () => {
  const db = await freshDb();
  const id = await addStudent(db, ' 101 ', '  Asha   Devi ');
  const list = await listStudents(db);
  assert.equal(list.length, 1);
  assert.equal(list[0].student_id, id);
  assert.equal(list[0].roll_number, '101');
  assert.equal(list[0].name, 'Asha Devi');
});

test('edit student', async () => {
  const db = await freshDb();
  const id = await addStudent(db, '1', 'A');
  await updateStudent(db, id, '2', 'B');
  const [s] = await listStudents(db);
  assert.equal(s.roll_number, '2');
  assert.equal(s.name, 'B');
});

test('duplicate roll number and empty name are rejected', async () => {
  const db = await freshDb();
  await addStudent(db, '5', 'Five');
  await assert.rejects(() => addStudent(db, '5', 'Other'), DuplicateError);
  await assert.rejects(() => addStudent(db, '6', '   '), ValidationError);
  await assert.rejects(() => addStudent(db, '', 'X'), ValidationError);
  const id6 = await addStudent(db, '6', 'Six');
  await assert.rejects(() => updateStudent(db, id6, '5', 'Six'), DuplicateError);
  assert.equal(await countStudents(db), 2);
});

test('students sort by roll number ascending (numeric aware), search by roll and name', async () => {
  const db = await freshDb();
  await seed90(db);
  const list = await listStudents(db);
  assert.equal(list.length, 90);
  assert.deepEqual(list.map((s) => Number(s.roll_number)), Array.from({ length: 90 }, (_, i) => i + 1));
  assert.equal((await listStudents(db, '45')).some((s) => s.roll_number === '45'), true);
  const byName = await listStudents(db, 'aarav');
  assert.ok(byName.length > 0 && byName.every((s) => s.name.toLowerCase().includes('aarav')));
});

test('deleting a student keeps historical attendance', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [ids[0]] });
  await deleteStudent(db, ids[0]);
  assert.equal(await countStudents(db), 89);
  const recs = await getSessionRecords(db, sid);
  assert.equal(recs.length, 90, 'past session still lists all 90 students');
  assert.equal(recs.filter((r) => r.status === 'ABSENT').length, 1);
  const old = recs.find((r) => r.student_id === ids[0])!;
  await addStudent(db, old.roll_number, 'New Student');
  const s2 = await createSession(db, { subjectId: dbms, date: '2026-12-08', period: 1, absentIds: [] });
  assert.equal((await getSessionRecords(db, s2)).length, 90);
});

test('CSV import validates, skips duplicates and bad lines', async () => {
  const db = await freshDb();
  await addStudent(db, '2', 'Existing');
  const csv = 'Roll No,Name\n1,Asha\n2,Clash\n3,"Das, Ravi"\n,NoRoll\n4\n3,Dup In File\n\n5,Eve';
  const parsed = parseStudentCsv(csv);
  assert.equal(parsed.rows.length, 4);
  const res = await importStudents(db, parsed);
  assert.equal(res.added, 3);
  assert.ok(res.skipped.length >= 4);
  const list = await listStudents(db);
  assert.deepEqual(list.map((s) => s.roll_number), ['1', '2', '3', '5']);
  assert.equal(list.find((s) => s.roll_number === '2')!.name, 'Existing');
  assert.equal(list.find((s) => s.roll_number === '3')!.name, 'Das, Ravi');
});
