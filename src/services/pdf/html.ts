import { escapeHtml, formatDate } from '../../utils/format';
import type { RecordRow } from '../../database/repositories/attendance';

export interface PdfSession {
  date: string; // YYYY-MM-DD
  records: RecordRow[]; // already sorted by roll number
}

const CSS = `
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Helvetica, Arial, sans-serif; color: #111; font-size: 11pt; margin: 0; }
  h1 { font-size: 18pt; letter-spacing: 1px; text-align: center; margin: 0 0 14px 0; }
  h2 { font-size: 13pt; margin: 0 0 6px 0; }
  p.meta { margin: 3px 0; font-size: 11.5pt; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 8px 0; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  th, td { border: 1px solid #444; padding: 4px 8px; text-align: left; font-size: 10.5pt; }
  th { background: #e8e8e8; }
  td.roll, th.roll { width: 22%; }
  td.status, th.status { width: 22%; }
  .absent { font-weight: bold; }
  .totals { margin-top: 6px; font-size: 11.5pt; page-break-inside: avoid; break-inside: avoid; }
  .totals p { margin: 3px 0; font-weight: bold; }
  .absentees { margin-top: 14px; page-break-inside: auto; }
  .absentees h3 { font-size: 12pt; margin: 0 0 4px 0; }
  table.abs { width: 60%; }
  .session { }
  .session + .session { page-break-before: always; break-before: page; }
`;

export function countStatuses(records: RecordRow[]): { present: number; absent: number } {
  let present = 0;
  let absent = 0;
  for (const r of records) (r.status === 'PRESENT' ? present++ : absent++);
  return { present, absent };
}

function table(records: RecordRow[]): string {
  const rows = records
    .map(
      (r) =>
        `<tr><td class="roll">${escapeHtml(r.roll_number)}</td><td>${escapeHtml(r.name)}</td>` +
        `<td class="status${r.status === 'ABSENT' ? ' absent' : ''}">${r.status === 'PRESENT' ? 'Present' : 'Absent'}</td></tr>`,
    )
    .join('');
  return (
    `<table><thead><tr><th class="roll">Roll No.</th><th>Student Name</th><th class="status">Status</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`
  );
}

function totals(records: RecordRow[]): string {
  const c = countStatuses(records);
  return `<div class="totals"><p>Total Present: ${c.present}</p><p>Total Absent: ${c.absent}</p></div>`;
}

/** Separate list at the bottom: only the absent students, roll number and name in their own columns. */
function absenteeList(records: RecordRow[]): string {
  const abs = records.filter((r) => r.status === 'ABSENT');
  if (abs.length === 0) return `<div class="absentees"><h3>Absentees</h3><p class="meta">No absentees.</p></div>`;
  const rows = abs.map((r) => `<tr><td class="roll">${escapeHtml(r.roll_number)}</td><td>${escapeHtml(r.name)}</td></tr>`).join('');
  return (
    `<div class="absentees"><h3>Absentees</h3>` +
    `<table class="abs"><thead><tr><th class="roll">Roll No.</th><th>Name</th></tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

function wrap(body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`;
}

/** Daily PDF: date, course name, roll no, name, status, total present, total absent. Nothing else. */
export function buildDailyHtml(courseName: string, session: PdfSession): string {
  return wrap(
    `<h1>ATTENDANCE REPORT</h1>` +
      `<p class="meta"><b>Course Name:</b> ${escapeHtml(courseName)}</p>` +
      `<p class="meta"><b>Date:</b> ${formatDate(session.date)}</p>` +
      table(session.records) +
      totals(session.records) +
      absenteeList(session.records),
  );
}

/** Complete history PDF: one table per session, in the order given (oldest first). */
export function buildHistoryHtml(courseName: string, sessions: PdfSession[]): string {
  const parts = sessions.map(
    (s, i) =>
      `<div class="session"><h2>Session ${i + 1}</h2>` +
      `<p class="meta"><b>Date:</b> ${formatDate(s.date)}</p>` +
      table(s.records) +
      totals(s.records) +
      absenteeList(s.records) +
      `</div>`,
  );
  const body =
    `<h1>ATTENDANCE HISTORY REPORT</h1><p class="meta"><b>Course Name:</b> ${escapeHtml(courseName)}</p>` +
    (parts.length ? parts.join('') : '<p class="meta">No attendance sessions recorded.</p>');
  return wrap(body);
}

export function safeFileName(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'report';
}
