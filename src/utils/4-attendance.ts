export interface SerialNumbered<T> extends T { serialNo: number; }

/** Assign a visible zero-based index while retaining the source row order. */
export function withSerialNumbers<T>(rows: T[]): SerialNumbered<T>[] {
  return rows.map((row, serialNo) => ({ ...row, serialNo }));
}
