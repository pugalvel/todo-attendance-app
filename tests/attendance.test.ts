import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, seed90, seedSubjects } from './helpers';
import { addStudent } from '../src/database/repositories/students';
import { deleteOrArchiveSubject, listSubjects, addSubject } from '../src/database/repositories/subjects';
import {
  createSession, createSessions, findSession, getSession, getSessionRecords, updateSessionAttendance, listAudit,
  listSessionsForSubject, cancelSession, countSessions,
} from '../src/database/repositories/attendance';
import { DuplicateError, ValidationError } from '../src/database/types';

test('all students default to present; marking absentees gives correct counts', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: ids.slice(0, 5) });
  const s = (await getSession(db, sid))!;
  assert.equal(s.total, 90);
  assert.equal(s.present, 85);
  assert.equal(s.absent, 5);
  const none = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 2, absentIds: [] });
  assert.equal((await getSession(db, none))!.present, 90);
});

test('saved attendance loads back sorted by roll number', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [ids[3], ids[10]] });
  const recs = await getSessionRecords(db, sid);
  assert.deepEqual(recs.map((r) => Number(r.roll_number)), Array.from({ length: 90 }, (_, i) => i + 1));
  assert.deepEqual(recs.filter((r) => r.status === 'ABSENT').map((r) => r.student_id).sort(), [ids[3], ids[10]].sort());
});

test('multiple periods same date allowed; duplicate subject+date+period blocked', async () => {
  const db = await freshDb();
  await seed90(db);
  const { dbms, fst } = await seedSubjects(db);
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] });
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 2, absentIds: [] });
  await createSession(db, { subjectId: fst, date: '2026-12-07', period: 1, absentIds: [] });
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] }), DuplicateError);
  assert.equal(await countSessions(db), 3);
  assert.ok(await findSession(db, dbms, '2026-12-07', 2));
  const s = (await findSession(db, dbms, '2026-12-07', 1))!;
  await cancelSession(db, s.session_id);
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] });
});

test('validation: bad date, bad period, no students, unknown absentee', async () => {
  const db = await freshDb();
  const { dbms } = await seedSubjects(db);
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] }), /Add students/);
  const id = await addStudent(db, '1', 'A');
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-13-40', period: 1, absentIds: [] }), ValidationError);
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-12-07', period: 0, absentIds: [] }), ValidationError);
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [9999] }), ValidationError);
  assert.equal(await countSessions(db), 0, 'failed saves leave nothing behind');
  assert.ok(id);
});

test('editing attendance changes statuses and writes an audit log', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [ids[0]] });
  const n = await updateSessionAttendance(db, sid, { [ids[0]]: 'PRESENT', [ids[1]]: 'ABSENT', [ids[2]]: 'PRESENT' });
  assert.equal(n, 2);
  const s = (await getSession(db, sid))!;
  assert.equal(s.absent, 1);
  const audit = await listAudit(db, sid);
  assert.equal(audit.length, 2);
  assert.ok(audit.some((a) => a.previous_status === 'ABSENT' && a.new_status === 'PRESENT'));
  assert.ok(audit.some((a) => a.previous_status === 'PRESENT' && a.new_status === 'ABSENT'));
  assert.equal(await updateSessionAttendance(db, sid, {}), 0);
});

test('history is per subject, ordered by date then period', async () => {
  const db = await freshDb();
  await seed90(db);
  const { dbms, fst } = await seedSubjects(db);
  await createSession(db, { subjectId: dbms, date: '2026-12-09', period: 1, absentIds: [] });
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 3, absentIds: [] });
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] });
  await createSession(db, { subjectId: fst, date: '2026-12-08', period: 1, absentIds: [] });
  const h = await listSessionsForSubject(db, dbms);
  assert.deepEqual(h.map((s) => `${s.attendance_date}/${s.period_number}`), ['2026-12-07/1', '2026-12-07/3', '2026-12-09/1']);
  assert.equal((await listSessionsForSubject(db, fst)).length, 1);
});

test('subject with history is archived, not deleted; unused subject is deleted', async () => {
  const db = await freshDb();
  await seed90(db);
  const { dbms } = await seedSubjects(db);
  const empty = await addSubject(db, null, 'Spare');
  await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] });
  assert.equal(await deleteOrArchiveSubject(db, dbms), 'archived');
  assert.equal(await deleteOrArchiveSubject(db, empty), 'deleted');
  assert.equal((await listSubjects(db)).some((s) => s.subject_id === dbms), false);
  assert.equal((await listSubjects(db, { includeArchived: true })).some((s) => s.subject_id === dbms), true);
  assert.equal((await listSessionsForSubject(db, dbms)).length, 1, 'history preserved');
});

test('multiple periods at once: one session per period, same absentees, all-or-nothing', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sids = await createSessions(db, { subjectId: dbms, date: '2026-12-08', periods: [3, 1, 2, 2], absentIds: [ids[0], ids[7]] });
  assert.equal(sids.length, 3, 'duplicate period numbers are merged');
  const sessions = await listSessionsForSubject(db, dbms);
  assert.deepEqual(sessions.map((s) => s.period_number), [1, 2, 3]);
  for (const sid of sids) {
    const recs = await getSessionRecords(db, sid);
    assert.equal(recs.length, 90);
    assert.equal(recs.filter((r) => r.status === 'ABSENT').length, 2);
  }
  // period 2 exists, so asking for 2 and 4 saves nothing, not even 4
  await assert.rejects(() => createSessions(db, { subjectId: dbms, date: '2026-12-08', periods: [2, 4], absentIds: [] }), DuplicateError);
  assert.equal(await findSession(db, dbms, '2026-12-08', 4), null);
  await assert.rejects(() => createSessions(db, { subjectId: dbms, date: '2026-12-08', periods: [], absentIds: [] }), ValidationError);
  assert.equal((await listSessionsForSubject(db, dbms)).length, 3);
});
