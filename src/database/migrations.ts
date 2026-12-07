import type { Db } from './types';

/** Each migration runs once, in order, inside a transaction. NEVER edit a released migration; append a new one. */
export const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE students (
    student_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    roll_number  TEXT NOT NULL,
    name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
  );
  CREATE UNIQUE INDEX ux_students_roll_active ON students(roll_number) WHERE is_active = 1;

  CREATE TABLE subjects (
    subject_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    course_code  TEXT,
    course_name  TEXT NOT NULL CHECK (length(trim(course_name)) > 0),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    is_archived  INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1))
  );

  CREATE TABLE attendance_sessions (
    session_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id      INTEGER NOT NULL REFERENCES subjects(subject_id),
    attendance_date TEXT NOT NULL,
    period_number   INTEGER NOT NULL CHECK (period_number >= 1),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    is_cancelled    INTEGER NOT NULL DEFAULT 0 CHECK (is_cancelled IN (0,1))
  );
  CREATE UNIQUE INDEX ux_sessions_identity
    ON attendance_sessions(subject_id, attendance_date, period_number) WHERE is_cancelled = 0;
  CREATE INDEX ix_sessions_subject_date ON attendance_sessions(subject_id, attendance_date);

  CREATE TABLE attendance_records (
    record_id         INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        INTEGER NOT NULL REFERENCES attendance_sessions(session_id),
    student_id        INTEGER NOT NULL REFERENCES students(student_id),
    attendance_status TEXT NOT NULL CHECK (attendance_status IN ('PRESENT','ABSENT')),
    UNIQUE (session_id, student_id)
  );
  CREATE INDEX ix_records_session ON attendance_records(session_id);

  CREATE TABLE audit_logs (
    log_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id      INTEGER NOT NULL REFERENCES attendance_sessions(session_id),
    student_id      INTEGER NOT NULL REFERENCES students(student_id),
    previous_status TEXT NOT NULL,
    new_status      TEXT NOT NULL,
    changed_at      TEXT NOT NULL
  );

  CREATE TABLE app_settings (
    setting_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    setting_key   TEXT NOT NULL UNIQUE,
    setting_value TEXT NOT NULL
  );

  CREATE TABLE reports (
    report_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT NOT NULL CHECK (kind IN ('DAILY','HISTORY')),
    subject_id INTEGER REFERENCES subjects(subject_id),
    file_name  TEXT NOT NULL,
    file_uri   TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  return row ? Number(row.user_version) : 0;
}

/** Applies pending migrations. Existing data is never reset. */
export async function migrate(db: Db): Promise<void> {
  await db.exec('PRAGMA foreign_keys = ON');
  const current = await getSchemaVersion(db);
  if (current > SCHEMA_VERSION) {
    throw new Error(`Database is newer (v${current}) than this app (v${SCHEMA_VERSION}). Update the app.`);
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[v]);
      await tx.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
