import { isYounger } from '../config/experience';
import { YoungMenu } from '../younger/YoungMenu';
import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { allowedModes, isLetter, isReverse, MODES, rotation, type Category, type Mode } from '../engine/rules';
import { Action, Body, Metric, Page, Panel, Title } from '../ui/common';
import { useModel } from '../ui/Model';
export default function Instructions() {
  const params = useLocalSearchParams<{ category: string; mode: string; development?: string }>();
  const category: Category = params.category === 'objects' ? 'objects' : 'numbers';
  const mode = allowedModes(category).includes(params.mode as Mode) ? params.mode as Mode : 'normal';
  const m = useModel();
  if(m.player && isYounger(m.player.age))return <YoungMenu />;
  return <Page><Title playful subtitle={category === 'objects' ? 'Objects' : 'Grid'}>{MODES[mode]}</Title><Panel>
    <Body>Watch the highlights one at a time. Wait until the game says it is your turn.</Body>
    <Body>{mode === 'mixed' ? 'A rule is picked again every round. Read the current rule above the board. If a round shows letters, tap a cell and type its letter or choose it from the alphabet strip.' : `Tap the same ${category === 'objects' ? 'shape identities' : 'cells'} ${isReverse(mode) ? 'in reverse order' : 'in the original order'}.`}</Body>
    {!!rotation(mode) && <Body>The grid turns {rotation(mode)}° clockwise, then pauses. Recall the same cells in their new positions.</Body>}
    {isLetter(mode) && <Body>Watch the letter in each highlighted cell. On your turn, tap a cell, then type its letter or choose it from the alphabet strip. The letter you enter appears in the cell.</Body>}
    <Body>Five correct rounds in a row move you forward. After an early mistake, four correct rounds at the practice level bring you back. Three mistakes finish the session.</Body>
    <Body>If you leave the app or lock the screen, this session is saved as interrupted. You can start again at your saved difficulty.</Body>
  </Panel>
    <Panel>
      <Title>Game legend</Title>
      <Metric label="★ Stars" value="One per correct round" />
      <Metric label="♥ Hearts" value="Lives remaining" />
      <Body>You start with three hearts. Each incorrect round costs one heart.</Body>
      <Metric label="L" value="Current level" />
      <Metric label="Timer" value="Time remaining" />
    </Panel>
    <Action title="Start game" disabled={!m.player} onPress={() => { m.start(category, mode, params.development === '1'); router.replace('/game'); }} /><Action secondary title="Back to game selection" onPress={() => router.back()} /></Page>;
}
