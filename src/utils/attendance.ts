export type SerialNumbered<T extends object> = T & { serialNo: number };

/** Assign a visible zero-based index while retaining the source row order. */
export function withSerialNumbers<T extends object>(rows: T[]): SerialNumbered<T>[] {
  return rows.map((row, serialNo) => ({ ...row, serialNo }));
}
