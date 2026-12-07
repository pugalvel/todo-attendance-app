// Test-only adapter over node:sqlite so the real repositories and SQL run in automated tests.
import { DatabaseSync } from 'node:sqlite';
import type { Db, RunResult, SqlParam } from './types';

class NodeDb implements Db {
  constructor(private d: DatabaseSync, private depth = 0) {}
  async exec(sql: string) { this.d.exec(sql); }
  async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
    const r = this.d.prepare(sql).run(...params);
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
  }
  async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return this.d.prepare(sql).all(...params).map((r) => ({ ...(r as object) })) as T[];
  }
  async first<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const r = this.d.prepare(sql).get(...params);
    return r ? ({ ...(r as object) } as T) : null;
  }
  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    if (this.depth > 0) return fn(this); // nested: join outer transaction
    this.d.exec('BEGIN');
    try {
      const out = await fn(new NodeDb(this.d, 1));
      this.d.exec('COMMIT');
      return out;
    } catch (e) {
      this.d.exec('ROLLBACK');
      throw e;
    }
  }
}

export function openNodeDb(path = ':memory:'): Db {
  const d = new DatabaseSync(path);
  d.exec('PRAGMA foreign_keys = ON');
  return new NodeDb(d);
}
