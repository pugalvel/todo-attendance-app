export type SqlParam = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

/** Minimal async database interface. Implemented by expo-sqlite (app) and node:sqlite (tests). */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  /** Runs fn inside one transaction. Any thrown error rolls everything back and is rethrown. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class DuplicateError extends ValidationError {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateError';
  }
}
