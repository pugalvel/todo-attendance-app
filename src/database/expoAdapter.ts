import * as SQLite from 'expo-sqlite';
import type { Db, RunResult, SqlParam } from './types';

type Conn = SQLite.SQLiteDatabase;

class ExpoDb implements Db {
  constructor(private c: Conn, private inTx = false) {}
  async exec(sql: string) { await this.c.execAsync(sql); }
  async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
    const r = await this.c.runAsync(sql, params);
    return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
  }
  async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return (await this.c.getAllAsync(sql, params)) as T[];
  }
  async first<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    return ((await this.c.getFirstAsync(sql, params)) as T | null) ?? null;
  }
  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    if (this.inTx) return fn(this);
    let out: T | undefined;
    await this.c.withExclusiveTransactionAsync(async (txn) => {
      out = await fn(new ExpoDb(txn as unknown as Conn, true));
    });
    return out as T;
  }
}

let instance: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  if (!instance) {
    instance = (async () => {
      const conn = await SQLite.openDatabaseAsync('dodo.db');
      await conn.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      return new ExpoDb(conn);
    })();
    instance.catch(() => { instance = null; });
  }
  return instance;
}
