import React, { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { objectArea, objectPositions } from '../engine/floating';
import { isLetter, position } from '../engine/rules';
import type { GameEngine } from '../engine/GameEngine';
import type { GameView } from '../engine/types';
import { colors } from './common';
const shapes = [require('../../assets/shapes/shape_1.png'), require('../../assets/shapes/shape_2.png'), require('../../assets/shapes/shape_3.png'), require('../../assets/shapes/shape_4.png'), require('../../assets/shapes/shape_5.png'), require('../../assets/shapes/shape_6.png'), require('../../assets/shapes/shape_7.png'), require('../../assets/shapes/shape_8.png'), require('../../assets/shapes/shape_9.png')];
export function LetterStrip({ enabled, answerKey, onLetter }: {
  enabled: boolean; answerKey?: string; onLetter(letter: string): void;
}) {
  function submit(letter: string) {
    if (!enabled || !/^[a-z]$/i.test(letter)) return;
    Keyboard.dismiss();
    onLetter(letter.toUpperCase());
  }

  return <View style={b.letters}>
    <Text maxFontSizeMultiplier={1.2} style={b.caption}>
      {enabled ? 'Type a letter or swipe A–Z' : 'Select a cell to enter its letter'}
    </Text>
    <View style={b.letterControls}>
      <TextInput key={answerKey} accessibilityLabel="Type a letter" accessibilityState={{ disabled: !enabled }}
        editable={enabled} value="" placeholder="Type" placeholderTextColor={colors.muted} maxLength={1}
        inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect={false} spellCheck={false}
        onChangeText={submit} style={[b.typeLetter, !enabled && { opacity: 0.35 }]} />
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator
        style={b.alphabet} contentContainerStyle={{ gap: 6 }}>
        {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letter => <Pressable accessibilityRole="button"
          accessibilityLabel={`Letter ${letter}`} accessibilityState={{ disabled: !enabled }} disabled={!enabled}
          key={letter} onPress={() => submit(letter)} style={[b.letter, !enabled && { opacity: 0.35 }]}>
          <Text maxFontSizeMultiplier={1.2} style={b.letterText}>{letter}</Text>
        </Pressable>)}
      </ScrollView>
    </View>
  </View>;
}
export function Board({ engine, view, reduced, onReady }: { onReady?(): void; engine: GameEngine; view: GameView; reduced: boolean }) {
  const [area, setArea] = useState({ width: 0, height: 0 });
  const objects = engine.options.category === 'objects';
  const active = view.phase !== 'finished';
  const [elapsed, setElapsed] = useState(0);
  const motionStart = useRef<number | undefined>(undefined);
  const level = (view.roundLevelIndex ?? view.levelIndex) + 1;
  useEffect(() => {
    if (!objects || !active) return;
    let frame: number;
    const move = (now: number) => {
      motionStart.current ??= now;
      setElapsed(now - motionStart.current);
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [objects, active]);
  const board = objects ? objectArea(level, area.width, area.height) : undefined;
  const width = board?.width ?? Math.max(0, Math.min(area.width, area.height));
  const height = board?.height ?? width;
  const moving = board ? objectPositions(level, width, height, elapsed) : undefined;
  const cell = width / engine.size;
  const angle = (view.turnAngle ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  // Fit the moving square inside the available area throughout the turn.
  const turnScale = 1 / (Math.abs(cos) + Math.abs(sin));
  return <View testID="board-container" style={b.area} onLayout={e => { setArea(e.nativeEvent.layout); if (e.nativeEvent.layout.width > 0 && e.nativeEvent.layout.height > 0) onReady?.(); }}><View testID="active-board" style={{ width, height }}>
    {moving ? moving.map(({ id, size, x, y }) => {
      const selected = view.selected.includes(id);
      const disabled = view.phase !== 'input' || selected;
      return <Pressable key={id} testID={'shape-' + id} accessibilityRole="button" accessibilityLabel={'Shape ' + id}
        accessibilityState={{ disabled, selected }} disabled={disabled} onPress={() => engine.tap(id, view.trial)}
        style={[b.shape, { left: x, top: y, width: size, height: size }]}>
        <Image source={shapes[id - 1]} resizeMode="contain"
          style={{ width: '100%', height: '100%', tintColor: view.highlight === id ? '#f5a800' : selected ? colors.orange : undefined }} />
      </Pressable>;
    }) : Array.from({ length: engine.size ** 2 }, (_, i) => i + 1).map(id => {
      const [r, c] = position(id, engine.size, view.rotation);
      const active = view.highlight === id, selected = view.selected.includes(id);
      const entered = view.enteredLetters?.[id];
      const letter = active && isLetter(view.effectiveMode) ? view.letters[id] : entered ?? '';
      const disabled = view.phase !== 'input' || selected;
      const x = (c + 0.5) * cell - width / 2, y = (r + 0.5) * cell - width / 2;
      const centerX = width / 2 + (x * cos - y * sin) * turnScale;
      const centerY = width / 2 + (x * sin + y * cos) * turnScale;
      const targetSize = Math.max(0, cell - 8) * turnScale;
      return <Pressable key={id} testID={`cell-${id}`} accessible accessibilityRole="button"
        accessibilityLabel={`Cell row ${r + 1}, column ${c + 1}${letter ? `, letter ${letter}` : ''}`}
        accessibilityState={{ disabled, selected }} disabled={disabled} onPress={() => engine.tap(id, view.trial)}
        style={[b.cell, { top: centerY - targetSize / 2, left: centerX - targetSize / 2, width: targetSize, height: targetSize,
          backgroundColor: active ? colors.yellow : selected ? colors.orange : reduced ? '#fff' : colors.pale }]}>
        <Text maxFontSizeMultiplier={1.4} style={b.letterText}>{letter}</Text>
      </Pressable>;
    })}
  </View></View>;
}
const b = StyleSheet.create({ shape: { position: 'absolute' }, area: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 }, cell: { position: 'absolute', borderRadius: 10, borderWidth: 1.5, borderColor: '#a7bdc6', alignItems: 'center', justifyContent: 'center' }, letters: { height: 68, paddingHorizontal: 4 }, caption: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  letterControls: { flexDirection: 'row', gap: 8 },
  typeLetter: { height: 48, width: 67, borderRadius: 9, borderWidth: 1, borderColor: colors.teal, backgroundColor: '#fff',
    color: colors.ink, textAlign: 'center', fontSize: 16, padding: 4 },
  alphabet: { flex: 1 }, letter: { width: 46, height: 48, borderRadius: 9, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }, letterText: { color: colors.ink, fontSize: 22, fontWeight: '600' } });




