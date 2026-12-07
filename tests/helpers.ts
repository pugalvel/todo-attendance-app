import { openNodeDb } from '../src/database/nodeAdapter';
import { migrate } from '../src/database/migrations';
import { addStudent } from '../src/database/repositories/students';
import { addSubject } from '../src/database/repositories/subjects';
import type { Db } from '../src/database/types';

export async function freshDb(path?: string): Promise<Db> {
  const db = openNodeDb(path);
  await migrate(db);
  return db;
}

const FIRST = ['Aarav','Bala','Charan','Deepak','Elango','Farhan','Gokul','Hari','Imran','Jagan','Karthik','Lokesh','Manoj','Naveen','Omkar','Pranav','Qadir','Ravi','Surya','Tarun'];
const LAST = ['Kumar','Raj','S','M','Krishnan','Prasad','Nathan','Babu','Selvam','Murugan'];

export function studentName(i: number): string {
  return `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
}

/** 90 students, roll numbers 1..90 inserted in shuffled order to test sorting. */
export async function seed90(db: Db): Promise<number[]> {
  const order = Array.from({ length: 90 }, (_, i) => i + 1).sort((a, b) => ((a * 37) % 91) - ((b * 37) % 91));
  const ids: number[] = [];
  for (const n of order) ids.push(await addStudent(db, String(n), studentName(n)));
  return ids;
}

export async function seedSubjects(db: Db): Promise<{ dbms: number; fst: number }> {
  return {
    dbms: await addSubject(db, 'CS23401', 'Database Management Systems'),
    fst: await addSubject(db, 'CS23403', 'Full Stack Technologies'),
  };
}
