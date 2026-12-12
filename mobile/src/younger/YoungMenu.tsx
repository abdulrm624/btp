import React, { useRef, useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { Title } from '../ui/common';
import { useModel } from '../ui/Model';
import { normalizeAdaptive,YOUNG_MODES } from './policy';
import { NPage,NPanel,NButton,n } from './neutral';
export const RULES={
 normal:'Watch the triangles. When it is your turn, tap them in the same order.',
 reverse:'Watch the triangles. When it is your turn, start with the last triangle and go backwards.',
 pyramid_rotation:'Watch the triangles. The board will turn to the right. Tap the same triangles in their new places.',
};
export const NAMES={normal:'Same order',reverse:'Backwards',pyramid_rotation:'Turn the pyramid'};
export function YoungMenu(){
 const m=useModel(),p=normalizeAdaptive(m.player?.adaptive);
 const launching=useRef(false);
 const [starting,setStarting]=useState(false);
 return <NPage><NButton title="Home" secondary onPress={()=>router.replace('/')}/><Title playful>Ready, {m.player?.name}?</Title><Text style={n.body}>Watch, remember, then tap. We will practise one rule at a time.</Text>
 {YOUNG_MODES.map((mode,index)=><NPanel key={mode}><Text style={n.body}>{index+1}. {NAMES[mode]}{mode===p.mode?' · ready now':index>p.unlocked?' · coming later':' · practised'}</Text><Text style={n.caption}>{RULES[mode]}</Text></NPanel>)}
 <NPanel>
  <Text accessibilityRole="header" style={n.body}>What you’ll see</Text>
  <Text style={n.caption}>A ring points to the triangle before it lights up blue. Remember the order the triangles light up.</Text>
  <Text style={n.caption}>★ You earn a star for each correct round. You can keep trying after a mistake.</Text>
 </NPanel>
 <Text style={n.body}>Next: {p.length} {p.length===1?'triangle':'triangles'}. Take your time. It is okay to try again.</Text>
 <NButton title={starting?'Starting…':'Start remembering'} disabled={starting} onPress={()=>{
  if(launching.current)return;
  launching.current=true;setStarting(true);
  try{m.startYoung();router.replace('/young-game');}catch(error){launching.current=false;setStarting(false);throw error;}
 }}/>
 <Text style={n.caption}>Sound and instructions work offline. You can mute them or replay the rule. Replaying starts a fresh sequence. Your account saves your progress.</Text></NPage>;
}
