import React, { useState } from 'react';
import { Alert, FlatList, Modal, Text, View, Pressable } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Screen, Card, Button, Field, Empty, ErrorText, Loading, useStyles } from '../ui/components';
import { useApp } from '../app/context';
import { useLoad } from '../ui/useLoad';
import {
  Student, addStudent, updateStudent, deleteStudent, listStudents, parseStudentCsv, importStudents,
} from '../database/repositories/students';
import { readTextFile } from '../services/files/storage';
import { useColors } from '../theme/theme';

export function StudentsScreen() {
  const { db, toast } = useApp();
  const s = useStyles();
  const c = useColors();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Student | 'new' | null>(null);
  const [roll, setRoll] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(() => listStudents(db, search), [search]);

  function open(st: Student | 'new') {
    setEditing(st);
    setRoll(st === 'new' ? '' : st.roll_number);
    setName(st === 'new' ? '' : st.name);
    setErr(null);
  }
  async function save(another: boolean) {
    try {
      if (editing === 'new') await addStudent(db, roll, name);
      else if (editing) await updateStudent(db, editing.student_id, roll, name);
      toast('Student saved');
      reload();
      if (another && editing === 'new') { setRoll(''); setName(''); setErr(null); } else setEditing(null);
    } catch (e) { setErr((e as Error).message); }
  }
  function remove(st: Student) {
    Alert.alert('Delete student?', `${st.roll_number} · ${st.name}\n\nThey will no longer appear in new attendance. Past attendance records stay in History and PDFs.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await deleteStudent(db, st.student_id); toast('Student deleted'); reload(); } catch (e) { toast((e as Error).message, 'error'); }
      } },
    ]);
  }
  async function importCsv() {
    try {
      const pick = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', '*/*'], copyToCacheDirectory: true });
      if (pick.canceled || !pick.assets?.length) return;
      const text = await readTextFile(pick.assets[0].uri);
      const parsed = parseStudentCsv(text);
      if (parsed.rows.length === 0 && parsed.errors.length === 0) { toast('The file has no student rows.', 'error'); return; }
      const res = await importStudents(db, parsed);
      const lines = res.skipped.slice(0, 12).map((x) => `Line ${x.line}: ${x.reason}`);
      setReport(`Imported ${res.added} student${res.added === 1 ? '' : 's'}.` + (res.skipped.length ? `\n\nSkipped ${res.skipped.length}:\n${lines.join('\n')}${res.skipped.length > 12 ? '\n…' : ''}` : ''));
      reload();
    } catch (e) { toast(`Import failed: ${(e as Error).message}`, 'error'); }
  }

  return (
    <Screen title="Students" right={<View style={{ flexDirection: 'row', gap: 6 }}>
      <Button label="CSV" kind="secondary" small onPress={importCsv} />
      <Button label="+ Add" small onPress={() => open('new')} />
    </View>}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
        <Field placeholder="Search by roll number or name" value={search} onChangeText={setSearch} />
        <Text style={[s.sub, { marginTop: 6 }]}>{data ? `${data.length} student${data.length === 1 ? '' : 's'}` : ' '} · CSV format: roll number, name</Text>
      </View>
      {loading && !data ? <Loading /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(i) => String(i.student_id)}
          initialNumToRender={20}
          ListEmptyComponent={<Empty title={search ? 'No matches' : 'No students yet'} hint="Add students one by one, or import a CSV with roll number and name." action={!search ? <Button label="Add student" onPress={() => open('new')} /> : undefined} />}
          renderItem={({ item }) => (
            <Card style={{ paddingVertical: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[s.title, { width: 70 }]}>{item.roll_number}</Text>
                <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{item.name}</Text>
                <Pressable onPress={() => open(item)} hitSlop={8} style={{ padding: 8 }}><Text style={{ color: c.primary, fontWeight: '600' }}>Edit</Text></Pressable>
                <Pressable onPress={() => remove(item)} hitSlop={8} style={{ padding: 8 }}><Text style={{ color: c.danger, fontWeight: '600' }}>Delete</Text></Pressable>
              </View>
            </Card>
          )}
        />
      )}
      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: c.card, borderRadius: 18, padding: 20 }}>
            <Text style={s.title}>{editing === 'new' ? 'Add student' : 'Edit student'}</Text>
            <Field label="Roll number" value={roll} onChangeText={setRoll} autoFocus autoCapitalize="characters" />
            <Field label="Student name" value={name} onChangeText={setName} autoCapitalize="words" />
            <ErrorText message={err} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Button label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={() => setEditing(null)} />
              {editing === 'new' ? <Button label="Save + next" kind="secondary" style={{ flex: 1 }} onPress={() => save(true)} /> : null}
              <Button label="Save" style={{ flex: 1 }} onPress={() => save(false)} />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={report !== null} transparent animationType="fade" onRequestClose={() => setReport(null)}>
        <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: c.card, borderRadius: 18, padding: 20 }}>
            <Text style={s.title}>CSV import</Text>
            <Text style={[s.body, { marginTop: 8 }]}>{report}</Text>
            <Button label="OK" style={{ marginTop: 16 }} onPress={() => setReport(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
