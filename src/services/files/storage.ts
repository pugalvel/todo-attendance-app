import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Db } from '../../database/types';
import { addReport } from '../../database/repositories/reports';
import { safeFileName } from '../pdf/html';

function dir(name: string): Directory {
  const d = new Directory(Paths.document, 'DODO', name);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

export const reportsDir = () => dir('reports');
export const backupsDir = () => dir('backups');

function stamp(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Renders HTML to an A4 PDF, stores it in app storage and records it in the reports list. */
export async function createPdf(
  db: Db,
  o: { kind: 'DAILY' | 'HISTORY'; subjectId: number; html: string; label: string },
): Promise<{ uri: string; fileName: string; pages: number }> {
  const res = await Print.printToFileAsync({ html: o.html, width: 595, height: 842 });
  const fileName = `${safeFileName(o.label)}-${stamp()}.pdf`;
  const target = new File(reportsDir(), fileName);
  await new File(res.uri).copy(target, { overwrite: true });
  await addReport(db, { kind: o.kind, subjectId: o.subjectId, fileName, fileUri: target.uri });
  return { uri: target.uri, fileName, pages: res.numberOfPages };
}

/** Opens the system print preview (it can also save as PDF) for the given HTML. */
export async function previewHtml(html: string): Promise<void> {
  await Print.printAsync({ html, width: 595, height: 842 });
}

export async function shareFile(uri: string, mimeType: string, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: title });
}

/** Lets the user pick a folder (e.g. Downloads) and writes a copy of the file there. Returns false if cancelled. */
export async function exportToFolder(uri: string, fileName: string, mimeType: string): Promise<boolean> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return false; // cancelled
  }
  const bytes = await new File(uri).bytes();
  const out = folder.createFile(fileName, mimeType);
  await out.write(bytes);
  return true;
}

export async function readTextFile(uri: string): Promise<string> {
  return new File(uri).text();
}

export async function writeBackupFile(name: string, text: string): Promise<string> {
  const f = new File(backupsDir(), name);
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  return f.uri;
}
