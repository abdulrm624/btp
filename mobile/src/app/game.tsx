import React, { useEffect, useMemo } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { isLetter, MODES } from '../engine/rules';
import { Board, LetterStrip } from '../ui/Board';
import { useModel } from '../ui/Model';
import { Action, colors, Page, Title, typeface } from '../ui/common';
export default function Game() {
  const m = useModel(), e = m.engine, v = m.view;
  const best = useMemo(() => e ? Math.max(0, ...m.repo.sessions(e.options.playerKey).filter(s => !s.development).map(s => s.score)) : 0, [e, m.repo]);
  const { height } = useWindowDimensions(); const compact = height < 640;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (e?.view.phase !== 'finished') m.finish('exited'); router.replace('/summary'); return true; });
    return () => { sub.remove(); if (e && e.view.phase !== 'finished') m.finish('interrupted'); };
    // The session object owns this screen's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e]);
  useEffect(() => { if (v?.phase === 'finished' && e?.session.status !== 'reset') router.replace('/summary'); }, [v?.phase, e]);
  if (!e || !v) return <Page><Title>No active game</Title><Action title="Choose a game" onPress={() => router.replace('/choose')} /></Page>;
  const time = Math.ceil(v.remaining / 1000);
  const letterMode = isLetter(v.effectiveMode);
  return <SafeAreaView style={g.safe} onTouchStart={() => e.activity()} onTouchMove={() => e.activity()}>
    <KeyboardAvoidingView enabled={letterMode && Platform.OS === 'ios'} behavior="padding" style={[g.game, compact && { gap: 2 }]}>
      <View style={[g.header, compact && { minHeight: 34 }]}><Text maxFontSizeMultiplier={1.15} numberOfLines={2} style={g.rule}>{e.options.mode === 'mixed' ? `Mixed · ${MODES[v.effectiveMode]}` : MODES[v.effectiveMode]}</Text><Text maxFontSizeMultiplier={1.2} style={g.time}>{Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}</Text></View>
      <View style={[g.stats, compact && { paddingVertical: 4 }]}>{[`L${v.levelIndex + 1}`, `Score ${v.score}`, `Best ${Math.max(v.score, best)}`, `★ ${v.stars}`, `♥ ${v.lives}`].map(text => <Text key={text} maxFontSizeMultiplier={1.2} style={g.stat}>{text}</Text>)}</View>
      <View accessibilityLabel={`Level progress ${Math.round((v.levelIndex + 1) / 9 * 100)} percent`} style={g.progress}><View style={[g.progressFill, { width: `${(v.levelIndex + 1) / 9 * 100}%` }]} /></View>
      <Text maxFontSizeMultiplier={1.3} style={[g.message, compact && { minHeight: 40, fontSize: 14, lineHeight: 18 }]} numberOfLines={compact ? 2 : 3}>{v.message}</Text>
      {v.remaining === 0 && <Text maxFontSizeMultiplier={1.2} style={g.caption}>Time is up. Finish this round when ready.</Text>}
      <Board key={e.options.id} engine={e} view={v} reduced={m.reduced} onReady={m.activate} />
      {letterMode && <LetterStrip enabled={v.phase === 'letter'} answerKey={v.trial + ':' + v.selected.length}
        onLetter={letter => {
          if (e.view.phase === 'letter' && e.view.selected.length === v.selected.length) e.letter(letter, v.trial);
        }} />}
      <View style={g.footer}><Text maxFontSizeMultiplier={1.1} style={g.caption}>{e.options.category === 'objects' ? 'Objects' : e.size + ' × ' + e.size} · {v.recovery ? 'Recovery' : 'Streak'} {v.streak}/{v.recovery ? 4 : 5}{e.options.development ? ' · DEV' : ''}</Text><Pressable accessibilityRole="button" onPress={() => { m.finish('reset'); router.replace('/choose'); }} style={g.control}><Text maxFontSizeMultiplier={1.2} style={g.controlText}>Reset</Text></Pressable><Pressable accessibilityRole="button" onPress={() => m.finish('exited')} style={g.control}><Text maxFontSizeMultiplier={1.2} style={g.controlText}>Finish</Text></Pressable></View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const g = StyleSheet.create({ safe: { flex: 1, backgroundColor: colors.play, paddingHorizontal: 12 }, game: { flex: 1, gap: 4 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 42, gap: 12 }, rule: { fontFamily: typeface.strong, color: colors.ink, fontSize: 17, flex: 1 }, time: { fontFamily: typeface.strong, color: colors.ink, fontSize: 21, fontVariant: ['tabular-nums'] }, stats: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }, stat: { fontFamily: typeface.strong, color: colors.ink, fontSize: 14 }, progress: { height: 4, backgroundColor: colors.border, borderRadius: 3 }, progressFill: { height: 4, backgroundColor: colors.teal }, message: { fontFamily: typeface.body, color: colors.ink, fontSize: 16, lineHeight: 21, textAlign: 'center', minHeight: 52, paddingTop: 5 }, caption: { color: colors.muted, fontSize: 12, flexShrink: 1 }, footer: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }, control: { minWidth: 56, minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: 8 }, controlText: { fontFamily: typeface.strong, color: colors.teal, fontSize: 15, fontWeight: '600' } });





