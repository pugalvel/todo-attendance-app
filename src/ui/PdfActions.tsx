import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, ErrorText } from './components';
import { useApp } from '../app/context';
import { createPdf, exportToFolder, previewHtml, shareFile } from '../services/files/storage';

type Built = { html: string; label: string; subjectId: number };

export function PdfActions({ kind, build, onSaved }: { kind: 'DAILY' | 'HISTORY'; build: () => Promise<Built>; onSaved?: () => void }) {
  const { db, toast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(name: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    setErr(null);
    try { await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      toast(m, 'error');
    } finally { setBusy(null); }
  }

  const preview = () => run('preview', async () => { const b = await build(); await previewHtml(b.html); });
  const share = () => run('share', async () => {
    const b = await build();
    const f = await createPdf(db, { kind, subjectId: b.subjectId, html: b.html, label: b.label });
    onSaved?.();
    await shareFile(f.uri, 'application/pdf', 'Share attendance PDF');
  });
  const save = () => run('save', async () => {
    const b = await build();
    const f = await createPdf(db, { kind, subjectId: b.subjectId, html: b.html, label: b.label });
    onSaved?.();
    const ok = await exportToFolder(f.uri, f.fileName, 'application/pdf');
    toast(ok ? `Saved ${f.fileName}` : `Kept inside Zebra (Reports list): ${f.fileName}`);
  });

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={busy === 'preview' ? 'Opening…' : 'Preview'} kind="secondary" small onPress={preview} disabled={!!busy} style={{ flex: 1 }} />
        <Button label={busy === 'save' ? 'Saving…' : 'Save PDF'} kind="secondary" small onPress={save} disabled={!!busy} style={{ flex: 1 }} />
        <Button label={busy === 'share' ? 'Preparing…' : 'Share'} small onPress={share} disabled={!!busy} style={{ flex: 1 }} />
      </View>
      <ErrorText message={err} />
    </View>
  );
}
