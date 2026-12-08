import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, seed90, seedSubjects, studentName } from './helpers';
import { createSession, getSessionRecords, listSessionsForSubject } from '../src/database/repositories/attendance';
import { buildDailyHtml, buildHistoryHtml } from '../src/services/pdf/html';

function rowsOf(html: string): { roll: string; name: string; status: string }[] {
  return [...html.matchAll(/<tr><td class="roll">(.*?)<\/td><td>(.*?)<\/td><td class="status[^"]*">(.*?)<\/td><\/tr>/g)].map((m) => ({
    roll: m[1], name: m[2], status: m[3],
  }));
}

test('daily PDF: all students, sorted, correct totals, only required fields', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 2, absentIds: [ids[0], ids[1], ids[2], ids[3], ids[4]] });
  const html = buildDailyHtml('Database Management Systems', { date: '2026-12-07', records: await getSessionRecords(db, sid) });
  const rows = rowsOf(html);
  assert.equal(rows.length, 90);
  assert.deepEqual(rows.map((r) => Number(r.roll)), Array.from({ length: 90 }, (_, i) => i + 1));
  assert.equal(rows.filter((r) => r.status === 'Absent').length, 5);
  assert.match(html, /Total Present: 85/);
  assert.match(html, /Total Absent: 5/);
  assert.match(html, /Course Name:<\/b> Database Management Systems/);
  assert.match(html, /Date:<\/b> 07 December 2026/);
  assert.match(html, /ATTENDANCE REPORT/);
  assert.equal(rows[0].name, studentName(1));
  const text = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');
  for (const banned of ['%', 'percent', 'Period', 'CS23401', '@', 'Phone', 'Email', 'Remarks']) {
    assert.equal(text.includes(banned), false, `banned content: ${banned}`);
  }
  const main = html.slice(0, html.indexOf('class="absentees"'));
  assert.equal((main.match(/<th[ >]/g) ?? []).length, 3, 'main table has exactly three columns');
});

test('daily PDF: separate absentees list at the bottom with roll no and name', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  const sid = await createSession(db, { subjectId: dbms, date: '2026-12-07', period: 1, absentIds: [ids[4], ids[1], ids[89]] });
  const html = buildDailyHtml('DBMS', { date: '2026-12-07', records: await getSessionRecords(db, sid) });
  const at = html.indexOf('class="absentees"');
  assert.ok(at > html.indexOf('Total Absent: 3'), 'absentees list comes after the totals');
  const list = html.slice(at);
  const rows = [...list.matchAll(/<tr><td class="roll">(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
  const recs = await getSessionRecords(db, sid);
  const expected = recs.filter((r) => r.status === 'ABSENT').map((r) => [r.roll_number, r.name]);
  assert.equal(expected.length, 3);
  assert.deepEqual(rows, expected, 'absentees listed in roll order with their own roll number and name');
  assert.deepEqual(rows.map((r) => r[0]), [...rows.map((r) => r[0])].sort((a, b) => Number(a) - Number(b)));
  assert.match(list, /<th class="roll">Roll No\.<\/th><th>Name<\/th>/);
  const none = buildDailyHtml('DBMS', { date: '2026-12-07', records: (await getSessionRecords(db, sid)).map((r) => ({ ...r, status: 'PRESENT' as const })) });
  assert.match(none, /No absentees\./);
});

test('history PDF: every session present, in order, each with own totals', async () => {
  const db = await freshDb();
  const ids = await seed90(db);
  const { dbms } = await seedSubjects(db);
  for (let d = 0; d < 20; d++) {
    await createSession(db, { subjectId: dbms, date: `2026-11-${String(d + 1).padStart(2, '0')}`, period: 1, absentIds: ids.slice(0, d) });
  }
  const sessions = await listSessionsForSubject(db, dbms);
  const model = await Promise.all(sessions.map(async (s) => ({ date: s.attendance_date, records: await getSessionRecords(db, s.session_id) })));
  const html = buildHistoryHtml('Database Management Systems', model);
  assert.match(html, /ATTENDANCE HISTORY REPORT/);
  assert.equal((html.match(/<h2>Session \d+<\/h2>/g) ?? []).length, 20);
  assert.equal(rowsOf(html).length, 20 * 90);
  const pres = [...html.matchAll(/Total Present: (\d+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(pres, Array.from({ length: 20 }, (_, d) => 90 - d));
  assert.ok(html.indexOf('01 November 2026') < html.indexOf('20 November 2026'));
});

test('page break rules are in the HTML: repeating header, no split rows, new page per session', async () => {
  const html = buildHistoryHtml('X', [{ date: '2026-12-07', records: [] }, { date: '2026-12-08', records: [] }]);
  assert.match(html, /thead \{ display: table-header-group/);
  assert.match(html, /tr \{ page-break-inside: avoid/);
  assert.match(html, /\.session \+ \.session \{ page-break-before: always/);
  assert.match(html, /size: A4/);
});

test('HTML in names is escaped', () => {
  const html = buildDailyHtml('A <b>&', { date: '2026-12-07', records: [{ student_id: 1, roll_number: '1', name: '<script>x</script>', status: 'PRESENT' }] });
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /&lt;script&gt;/);
});
