import React, { useState } from 'react';
import { Alert, FlatList, Modal, Text, View } from 'react-native';
import { Screen, Card, Button, Field, Empty, Badge, ErrorText, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useNav } from '../nav/nav';
import { useLoad } from '../ui/useLoad';
import {
  Subject, addSubject, updateSubject, deleteOrArchiveSubject, listSubjects, sessionCountForSubject, unarchiveSubject,
} from '../database/repositories/subjects';
import { useColors } from '../theme/theme';

export function SubjectsScreen() {
  const { db, toast } = useApp();
  const nav = useNav();
  const s = useStyles();
  const c = useColors();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Subject | 'new' | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(() => listSubjects(db, { search, includeArchived: true }), [search]);

  function open(sub: Subject | 'new') {
    setEditing(sub);
    setCode(sub === 'new' ? '' : sub.course_code ?? '');
    setName(sub === 'new' ? '' : sub.course_name);
    setErr(null);
  }
  async function save() {
    try {
      if (editing === 'new') await addSubject(db, code, name);
      else if (editing) await updateSubject(db, editing.subject_id, code, name);
      setEditing(null);
      toast('Subject saved');
      reload();
    } catch (e) { setErr((e as Error).message); }
  }
  async function remove(sub: Subject) {
    const n = await sessionCountForSubject(db, sub.subject_id);
    const msg = n > 0
      ? `"${sub.course_name}" has ${n} saved attendance session${n === 1 ? '' : 's'}. It will be archived: hidden from new attendance, but its history and PDFs stay available.`
      : `Delete "${sub.course_name}"? It has no attendance history.`;
    Alert.alert(n > 0 ? 'Archive subject?' : 'Delete subject?', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: n > 0 ? 'Archive' : 'Delete', style: 'destructive', onPress: async () => {
        try { const r = await deleteOrArchiveSubject(db, sub.subject_id); toast(r === 'archived' ? 'Subject archived' : 'Subject deleted'); reload(); }
        catch (e) { toast((e as Error).message, 'error'); }
      } },
    ]);
  }

  return (
    <Screen title="Subjects" onBack={nav.pop} right={<Button label="+ Add" small onPress={() => open('new')} />}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Field placeholder="Search subjects" value={search} onChangeText={setSearch} />
      </View>
      {loading && !data ? <Loading /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(i) => String(i.subject_id)}
          ListEmptyComponent={<Empty title={search ? 'No matches' : 'No subjects yet'} hint="Add the subjects you take attendance for." action={!search ? <Button label="Add subject" onPress={() => open('new')} /> : undefined} />}
          renderItem={({ item }) => (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{item.course_name}</Text>
                  {item.course_code ? <Text style={s.sub}>{item.course_code}</Text> : null}
                </View>
                {item.is_archived ? <Badge label="ARCHIVED" tone="info" /> : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Button label="History" kind="secondary" small onPress={() => nav.push({ name: 'subjectHistory', subjectId: item.subject_id })} />
                <Button label="Edit" kind="secondary" small onPress={() => open(item)} />
                {item.is_archived ? (
                  <Button label="Restore" kind="secondary" small onPress={async () => { await unarchiveSubject(db, item.subject_id); reload(); }} />
                ) : (
                  <Button label="Delete" kind="ghost" small onPress={() => remove(item)} />
                )}
              </View>
            </Card>
          )}
        />
      )}
      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: c.card, borderRadius: 18, padding: 20 }}>
            <Text style={s.title}>{editing === 'new' ? 'Add subject' : 'Edit subject'}</Text>
            <Field label="Course name" value={name} onChangeText={setName} placeholder="e.g. Database Management Systems" autoFocus />
            <Field label="Course code (optional)" value={code} onChangeText={setCode} placeholder="e.g. CS23402" autoCapitalize="characters" />
            <ErrorText message={err} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Button label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={() => setEditing(null)} />
              <Button label="Save" style={{ flex: 1 }} onPress={save} />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
