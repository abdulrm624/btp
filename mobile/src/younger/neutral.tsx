import React from 'react';
import { ScrollView,StyleSheet,View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, colors, s } from '../ui/common';

export const n = StyleSheet.create({
  safe: s.safe,
  page: { padding: 18, gap: 16, paddingBottom: 30, maxWidth: 600, alignSelf: 'center', width: '100%' },
  title: s.title,
  body: { ...s.body, color: colors.ink, fontSize: 17 },
  caption: { ...s.body, fontSize: 14, lineHeight: 21 },
  panel: s.panel,
});
export function NPage({children}:{children:React.ReactNode}){return <SafeAreaView style={n.safe}><ScrollView contentContainerStyle={n.page}>{children}</ScrollView></SafeAreaView>;}
export function NButton(props: { title: string; onPress(): void; disabled?: boolean; secondary?: boolean }) {
  return <Action {...props} />;
}
export const NPanel=({children}:{children:React.ReactNode})=><View style={n.panel}>{children}</View>;
