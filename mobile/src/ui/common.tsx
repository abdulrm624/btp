import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space, typeface } from './theme';
export { colors, typeface } from './theme';

export function Page({ children }: { children: React.ReactNode }) { return <SafeAreaView style={s.safe}><ScrollView automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>{children}</ScrollView></SafeAreaView>; }
export function Title({ children, subtitle, playful }: { children: React.ReactNode; subtitle?: string; playful?: boolean }) {
  return <View style={[s.heading, playful && s.playfulHeading]}>
    {playful && <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.headingDots}>
      <View style={[s.headingDot, { backgroundColor: colors.orange }]} />
      <View style={[s.headingDot, { backgroundColor: colors.rose }]} />
      <View style={[s.headingDot, { backgroundColor: '#a9c9f7' }]} />
    </View>}
    <Text accessibilityRole="header" style={s.title}>{children}</Text>
    {subtitle && <Text style={s.body}>{subtitle}</Text>}
  </View>;
}
export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) { return <View style={[s.panel, style]}>{children}</View>; }
export function Body({ children }: { children: React.ReactNode }) { return <Text style={s.body}>{children}</Text>; }
export function Action({ title, onPress, disabled, secondary, testID }: { title: string; onPress(): void; disabled?: boolean; secondary?: boolean; testID?: string }) { return <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.action, secondary && s.secondary, (disabled || pressed) && { opacity: 0.55 }]}><Text style={[s.actionText, secondary && { color: colors.ink }]}>{title}</Text></Pressable>; }
export function Metric({ label, value }: { label: string; value: string | number }) { return <View style={s.metric}><Text style={s.body}>{label}</Text><Text style={s.value}>{value}</Text></View>; }
export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg }, page: { padding: space.lg, gap: space.lg, maxWidth: 680, width: '100%', alignSelf: 'center', paddingBottom: 36 },
  heading: { gap: space.sm, paddingVertical: space.md, borderLeftWidth: 4, borderLeftColor: colors.teal, paddingLeft: space.md },
  playfulHeading: {
    backgroundColor: colors.pale, borderWidth: 1, borderLeftWidth: 1, borderColor: colors.border,
    borderBottomWidth: 3, borderRadius: 12, paddingHorizontal: space.lg, paddingVertical: space.md,
  },
  headingDots: { flexDirection: 'row', gap: 5, paddingBottom: 2 },
  headingDot: { width: 8, height: 8, borderRadius: 3 },
  title: { fontSize: 31, fontFamily: typeface.title, color: colors.ink },
  subtitle: { fontFamily: typeface.strong, fontSize: 19, color: colors.ink, marginBottom: 8 }, body: { fontFamily: typeface.body, fontSize: 16, lineHeight: 24, color: colors.muted, flexShrink: 1 },
  panel: { backgroundColor: colors.surface, padding: space.lg, borderRadius: 20, gap: space.md, borderWidth: 1, borderColor: colors.border },
  action: { minHeight: 50, borderRadius: 14, backgroundColor: colors.teal, justifyContent: 'center', alignItems: 'center', padding: 12, marginVertical: 3 },
  secondary: { backgroundColor: colors.pale, borderWidth: 1, borderColor: colors.border }, actionText: { fontFamily: typeface.strong, fontSize: 16, color: '#ffffff', textAlign: 'center' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, minHeight: 52, padding: 13, fontFamily: typeface.body, fontSize: 18, color: colors.ink, backgroundColor: colors.surface },
  label: { fontFamily: typeface.strong, fontSize: 15, color: colors.ink, marginTop: 5 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  metric: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  value: { fontSize: 17, fontFamily: typeface.strong, color: colors.ink, flexShrink: 1, textAlign: 'right' },
  error: { color: colors.error, fontFamily: typeface.body, fontSize: 15, lineHeight: 22 }, selected: { borderColor: colors.teal, borderWidth: 2, backgroundColor: colors.pale },
});

