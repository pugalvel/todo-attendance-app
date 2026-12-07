import React from 'react';
import { Text } from 'react-native';
import { Screen, Card, useStyles } from '../ui/components';
import { useNav } from '../nav/nav';

export function MoreScreen() {
  const nav = useNav();
  const s = useStyles();
  const items: { label: string; hint: string; go: () => void }[] = [
    { label: 'Subjects', hint: 'Add, edit and archive subjects', go: () => nav.push({ name: 'subjects' }) },
    { label: 'Reports', hint: 'Generate, preview, save and share PDFs', go: () => nav.push({ name: 'reports' }) },
    { label: 'Settings', hint: 'Backup, restore, theme, app lock', go: () => nav.push({ name: 'settings' }) },
  ];
  return (
    <Screen title="More">
      {items.map((i) => (
        <Card key={i.label} onPress={i.go}>
          <Text style={s.title}>{i.label}</Text>
          <Text style={s.sub}>{i.hint}</Text>
        </Card>
      ))}
    </Screen>
  );
}
