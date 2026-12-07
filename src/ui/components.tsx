import React, { useMemo } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, font, radius, space, useColors } from '../theme/theme';

export function useStyles() {
  const c = useColors();
  return useMemo(() => makeStyles(c), [c]);
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'center' },
    h1: { color: c.text, fontSize: font.h1, fontWeight: '700', flex: 1 },
    title: { color: c.text, fontSize: font.title, fontWeight: '600' },
    body: { color: c.text, fontSize: font.body },
    sub: { color: c.sub, fontSize: font.small },
    card: {
      backgroundColor: c.card, borderRadius: radius.md, padding: space.lg, marginHorizontal: space.lg, marginVertical: space.xs + 2,
      borderWidth: StyleSheet.hairlineWidth, borderColor: c.border,
      shadowColor: c.shadow, shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2,
    },
    input: {
      backgroundColor: c.card, color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm,
      paddingHorizontal: space.md, paddingVertical: Platform.OS === 'android' ? 8 : 12, fontSize: font.body, minHeight: 46,
    },
    label: { color: c.sub, fontSize: font.small, marginBottom: 4, marginTop: space.md },
    row: { flexDirection: 'row', alignItems: 'center' },
    section: { color: c.sub, fontSize: font.small, fontWeight: '700', letterSpacing: 0.6, marginHorizontal: space.lg, marginTop: space.lg, marginBottom: space.xs },
  });
}

export function Screen({ children, title, onBack, right, scroll = false, footer }: {
  children: React.ReactNode; title?: string; onBack?: () => void; right?: React.ReactNode; scroll?: boolean; footer?: React.ReactNode;
}) {
  const s = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      {title !== undefined && (
        <View style={s.header}>
          {onBack && (
            <Pressable onPress={onBack} accessibilityLabel="Back" hitSlop={10} style={{ paddingRight: space.md, minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: c.primary, fontSize: 26 }}>‹</Text>
            </Pressable>
          )}
          <Text style={s.h1} numberOfLines={1}>{title}</Text>
          {right}
        </View>
      )}
      {scroll ? <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.xl }}>{children}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
      {footer}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const s = useStyles();
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ label, onPress, kind = 'primary', disabled, small, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const bg = kind === 'primary' ? c.primary : kind === 'danger' ? c.danger : kind === 'secondary' ? c.primarySoft : 'transparent';
  const fg = kind === 'primary' ? c.onPrimary : kind === 'danger' ? '#FFFFFF' : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: radius.md, minHeight: small ? 40 : 50, paddingHorizontal: small ? 14 : 20, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      <Text style={{ color: fg, fontSize: small ? 14 : 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const s = useStyles();
  const c = useColors();
  const { label, style, ...rest } = props;
  return (
    <View>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={c.sub} style={[s.input, style]} {...rest} />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: 20, marginRight: 8, marginBottom: 8,
        backgroundColor: selected ? c.primary : c.card, borderWidth: 1, borderColor: selected ? c.primary : c.border,
      }}
    >
      <Text style={{ color: selected ? c.onPrimary : c.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone }: { label: string; tone: 'present' | 'absent' | 'info' }) {
  const c = useColors();
  const bg = tone === 'present' ? c.presentSoft : tone === 'absent' ? c.absentSoft : c.primarySoft;
  const fg = tone === 'present' ? c.present : tone === 'absent' ? c.absent : c.primary;
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={{ alignItems: 'center', padding: space.xl * 1.5 }}>
      <Text style={[s.title, { textAlign: 'center' }]}>{title}</Text>
      {hint ? <Text style={[s.sub, { textAlign: 'center', marginTop: 6 }]}>{hint}</Text> : null}
      {action ? <View style={{ marginTop: space.lg }}>{action}</View> : null}
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={c.primary} size="large" />
    </View>
  );
}

export function Section({ children }: { children: string }) {
  const s = useStyles();
  return <Text style={s.section}>{children.toUpperCase()}</Text>;
}

export function ErrorText({ message }: { message: string | null }) {
  const c = useColors();
  if (!message) return null;
  return <Text style={{ color: c.danger, marginTop: 8, fontSize: 14 }}>{message}</Text>;
}
