import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshDb, seed90, seedSubjects } from './helpers';
import { openNodeDb } from '../src/database/nodeAdapter';
import { migrate, getSchemaVersion, SCHEMA_VERSION } from '../src/database/migrations';
import { addStudent, listStudents } from '../src/database/repositories/students';
import { createSession, getSessionRecords, countSessions, updateSessionAttendance, listAudit } from '../src/database/repositories/attendance';
import { setSetting, getSetting } from '../src/database/repositories/settings';
import { createBackup, parseAndValidateBackup, restoreBackup, backupFileName } from '../src/services/backup/backup';

test('data persists after the database is closed and reopened; migrate is idempotent', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'dodo-')), 'a.db');
  const db1 = await freshDb(path);
  await seed90(db1);
  const { dbms } = await seedSubjects(db1);
  const sid = await createSession(db1, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] });
  const db2 = openNodeDb(path);
  await migrate(db2);
  await migrate(db2);
  assert.equal(await getSchemaVersion(db2), SCHEMA_VERSION);
  assert.equal((await listStudents(db2)).length, 90);
  assert.equal((await getSessionRecords(db2, sid)).length, 90);
});

test('transaction rolls back everything when a step fails', async () => {
  const db = await freshDb();
  await addStudent(db, '1', 'A');
  await assert.rejects(() =>
    db.transaction(async (tx) => {
      await addStudent(tx, '2', 'B');
      await addStudent(tx, '3', 'C');
      throw new Error('boom');
    }),
  );
  assert.equal((await listStudents(db)).length, 1);
  const { dbms } = await seedSubjects(db);
  await db.exec('CREATE TRIGGER fail_rec BEFORE INSERT ON attendance_records BEGIN SELECT RAISE(ABORT, \'disk error\'); END');
  await assert.rejects(() => createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [] }), /disk error/);
  assert.equal(await countSessions(db), 0);
});

test('foreign keys are enforced', async () => {
  const db = await freshDb();
  await assert.rejects(() => db.run("INSERT INTO attendance_sessions (subject_id, attendance_date, period_number, created_at, updated_at) VALUES (999,'2026-12-07',1,'x','x')"));
});

test('backup and restore round trip preserves everything, incl. audit log', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms, fst } = await seedSubjects(db);
  const s1 = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: ids.slice(0, 4) });
  await createSession(db, { subjectId: fst, date: '2026-12-08', period: 2, absentIds: [] });
  await updateSessionAttendance(db, s1, { [ids[0]]: 'PRESENT' });
  await setSetting(db, 'theme', 'dark');
  await setSetting(db, 'app_lock', '1');
  const backup = await createBackup(db);
  const text = JSON.stringify(backup);
  assert.match(backupFileName(new Date(2026, 11, 7, 19, 5, 9)), /^DODO-backup-20261207-190509\.json$/);

  const other = await freshDb();
  await addStudent(other, '999', 'Will Be Replaced');
  await setSetting(other, 'app_lock', '0');
  const summary = await restoreBackup(other, parseAndValidateBackup(text));
  assert.deepEqual(summary, { students: 90, subjects: 2, sessions: 2 });
  const recs = await getSessionRecords(other, s1);
  assert.equal(recs.length, 90);
  assert.equal(recs.filter((r) => r.status === 'ABSENT').length, 3);
  assert.equal((await listAudit(other, s1)).length, 1);
  assert.equal(await getSetting(other, 'theme'), 'dark');
  assert.equal(await getSetting(other, 'app_lock'), '0', 'app lock stays device-specific');
  assert.equal((await listStudents(other, '999')).length, 0);
  assert.equal(JSON.stringify((await createBackup(other)).tables), JSON.stringify(backup.tables));
});

test('corrupted or incompatible backups are rejected and current data is untouched', async () => {
  const db = await freshDb();
  await seed90(db);
  const good = JSON.stringify(await createBackup(db));
  for (const bad of ['not json', '{}', JSON.stringify({ app: 'Other' }), good.slice(0, good.length - 40)]) {
    assert.throws(() => parseAndValidateBackup(bad), /cannot be used/);
  }
  const obj = JSON.parse(good);
  obj.format = 99;
  assert.throws(() => parseAndValidateBackup(JSON.stringify(obj)), /incompatible/);
  const o2 = JSON.parse(good);
  o2.tables.students.pop();
  assert.throws(() => parseAndValidateBackup(JSON.stringify(o2)), /incomplete/);
  const o3 = JSON.parse(good);
  o3.tables.attendance_records.push({ record_id: 1, session_id: 5, student_id: 5, attendance_status: 'PRESENT' });
  o3.counts.attendance_records += 1;
  assert.throws(() => parseAndValidateBackup(JSON.stringify(o3)), /missing/);
  assert.equal((await listStudents(db)).length, 90);
});

test('a restore that fails midway rolls back and keeps current data', async () => {
  const db = await freshDb();
  await addStudent(db, '1', 'Keep Me');
  const src = await freshDb();
  await addStudent(src, '7', 'X');
  const backup = await createBackup(src);
  backup.tables.students.push({ ...backup.tables.students[0] });
  await assert.rejects(() => restoreBackup(db, backup));
  const list = await listStudents(db);
  assert.deepEqual(list.map((s) => s.name), ['Keep Me']);
});
