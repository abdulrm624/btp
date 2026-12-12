import React, { useEffect, useState } from 'react';
import { AppState, BackHandler, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { setAudioModeAsync } from 'expo-audio';
import { useModel } from '../ui/Model';
import { colors, typeface } from '../ui/common';
import { Pyramid } from '../younger/Pyramid';
import { createDirector } from '../younger/audioNative';
import { NButton, n } from '../younger/neutral';
import { NAMES, RULES } from '../younger/YoungMenu';
import type { YoungMode } from '../younger/policy';

export default function YoungGame() {
  const m = useModel(), engine = m.young, view = m.view;
  const { width, height } = useWindowDimensions();
  const [director] = useState(createDirector);
  const [muted, setMuted] = useState(m.repo.setting('muted') === 'true');
  const [soundUnavailable, setSoundUnavailable] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const volume = Number(m.repo.setting('volume') ?? '.7');
  const sound = Number.isFinite(volume) && volume > 0 ? Math.min(1, volume) : .7;

  useEffect(() => {
    let mounted = true;
    const settle = (available: boolean) => {
      if (!mounted) return;
      setSoundUnavailable(!available);
      setPrepared(true);
    };
    const timeout = setTimeout(() => settle(false), 1200);
    void Promise.resolve().then(() => setAudioModeAsync({
      playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'doNotMix',
    })).then(() => { clearTimeout(timeout); settle(true); }, () => { clearTimeout(timeout); settle(false); });

    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      director.cancel();
      m.finish('exited');
      router.replace('/summary');
      return true;
    });
    const app = AppState.addEventListener('change', state => {
      if (state !== 'active') director.cancel();
    });
    m.activate();
    return () => {
      mounted = false;
      clearTimeout(timeout);
      back.remove();
      app.remove();
      director.cancel();
      if (engine && engine.view.phase !== 'finished') m.finish('interrupted');
    };
    // Each engine owns its own audio lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, director]);

  const request = view?.audioRequest;
  useEffect(() => {
    director.cancel();
    if (!request || !engine || engine.view.audioRequest?.id !== request.id || AppState.currentState === 'background') return;
    if (!muted && !soundUnavailable && !prepared) return;
    if (muted || soundUnavailable) {
      engine.audioDone(request.id, true);
      return;
    }
    director.play(request.clips, sound, () => engine.audioDone(request.id), () => {
      setSoundUnavailable(true);
      engine.audioDone(request.id, true);
    });
    return () => director.cancel();
  }, [request, engine, muted, soundUnavailable, prepared, sound, director]);

  useEffect(() => {
    if (view?.phase === 'finished') router.replace('/summary');
  }, [view?.phase]);

  if (!engine || !view) return <SafeAreaView style={n.safe}>
    <NButton title="Choose a game" onPress={() => router.replace('/choose')} />
  </SafeAreaView>;

  const mode = view.effectiveMode as YoungMode;
  const showRule = view.phase === 'guidance' || view.phase === 'demo';
  const size = Math.max(260, Math.min(width - 24, 390, height * .47));
  return <SafeAreaView style={[n.safe, { backgroundColor: colors.play }]}>
    <ScrollView contentContainerStyle={styles.page} onTouchStart={() => engine.activity()}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[n.body, styles.rule]}>{NAMES[mode]}</Text>
        <Text accessibilityLabel={view.stars + ' stars'} style={n.caption}>★ {view.stars}</Text>
      </View>
      <View style={styles.cues}>
        <Text style={view.phase === 'result' ? styles.feedback : styles.cue} accessibilityLiveRegion="polite">
          {showRule ? view.demo ? 'Follow the blue triangle as the board turns right.' : RULES[mode] : view.message}
        </Text>
      </View>
      <Pyramid size={size} engine={engine} view={view} />
      <View style={styles.controls}>
        <View style={styles.control}><NButton secondary title={muted ? 'Sound off · Unmute' : 'Sound on · Mute'}
          onPress={() => {
            director.cancel();
            setMuted(!muted);
            m.repo.setting('muted', String(!muted));
          }} /></View>
        <View style={styles.control}><NButton secondary title="Replay rule" onPress={() => {
          director.cancel();
          engine.replayInstructions();
        }} /></View>
        <View style={styles.control}><NButton title="Finish" secondary
          onPress={() => { director.cancel(); m.finish('exited'); }} /></View>
      </View>
      {soundUnavailable && !muted && <Text style={n.caption}>Sound is unavailable. Follow the instructions on screen.</Text>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignSelf: 'center', width: '100%', maxWidth: 540, padding: 14, gap: 10, paddingBottom: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rule: { fontFamily: typeface.strong, flexShrink: 1 },
  cues: { minHeight: 64, justifyContent: 'center' },
  cue: { ...n.body, textAlign: 'center' },
  feedback: { ...n.body, color: colors.ink, backgroundColor: colors.surface, textAlign: 'center',
    fontFamily: typeface.strong, fontSize: 23, lineHeight: 30, padding: 10, borderRadius: 12,
    borderWidth: 1, borderColor: colors.border },
  controls: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  control: { flexGrow: 1, flexBasis: 88 },
});

