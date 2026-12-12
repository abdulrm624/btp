import { isYounger } from '../config/experience';
import { YoungMenu } from '../younger/YoungMenu';
import { objectCount } from '../engine/floating';
import { normalizeProgress } from '../engine/GameEngine';
import React, { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { allowedModes, MODES, type Category, type Mode } from '../engine/rules';
import { Action, Body, Page, Panel, s, Title } from '../ui/common';
import { useModel } from '../ui/Model';
export default function Choose() {
  const m = useModel(); const [category, setCategory] = useState<Category>('numbers'), [mode, setMode] = useState<Mode>('normal'), [development, setDevelopment] = useState(false);
  if (!m.player) return <Page><Title>Choose a player first</Title><Action title="Player setup" onPress={() => router.replace('/')} /></Page>;
  if(isYounger(m.player.age))return <YoungMenu />;
  const progress = normalizeProgress(m.player.progress[`${category}:${mode}`], category);
  return <Page><Action secondary title="← Players" onPress={() => router.replace('/')} /><Title playful subtitle={`Ready, ${m.player.name}? Each session lasts four minutes, finishing the current round.`}>Choose your game</Title>
    {!m.player.age && <Panel>
      <Text style={s.subtitle}>Younger players</Text>
      <Body>Choose the pyramid for a child under 10, or set the player’s age in Player settings.</Body>
      <Action title="Pyramid game" secondary onPress={() => router.push('/pyramid')} />
    </Panel>}
    <Panel><Text style={s.subtitle}>Category</Text>{(['numbers', 'objects'] as Category[]).map(c => <Action key={c} secondary={category !== c} title={c === 'numbers' ? 'Grid' : 'Objects'} onPress={() => { setCategory(c); if (!allowedModes(c).includes(mode)) setMode('normal'); }} />)}<Body>{category === 'numbers' ? 'Remember locations on a blank grid.' : 'Remember the original abstract shapes as they float.'}</Body></Panel>
    <Panel><Text style={s.subtitle}>Game rule</Text>{allowedModes(category).map(key => <Action key={key} title={MODES[key]} secondary={mode !== key} onPress={() => setMode(key)} />)}</Panel>
    {category === 'numbers' && <Panel>
      <View style={s.row}><Body>Reduced distractions</Body>
        <Switch accessibilityLabel="Reduced distractions" value={m.reduced} onValueChange={m.setReduced} />
      </View>
      <Body>Uses plain white grid cells.</Body>
    </Panel>}
    <Body>Saved start: level {(progress?.levelIndex ?? 1) + 1}, {category === 'objects' ? objectCount(progress.levelIndex + 1) + ' moving shapes' : `${[3, 4, 5][progress?.tier ?? 0]} × ${[3, 4, 5][progress?.tier ?? 0]} grid`}.</Body>
    {__DEV__ && <Panel><View style={s.row}><Body>Development scenario · 30 seconds, fast timing, fixed sequence</Body><Switch accessibilityLabel="Development scenario" value={development} onValueChange={setDevelopment} /></View><Body>Test records are labelled and excluded from analytics by default.</Body></Panel>}
    <Action title="How to play" onPress={() => router.push({ pathname: '/instructions', params: { category, mode, development: development ? '1' : '0' } })} />
  </Page>;
}

