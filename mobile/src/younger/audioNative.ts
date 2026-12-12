import { createAudioPlayer } from 'expo-audio';
import { AudioDirector } from './AudioDirector';
const clips:Record<string,number>={
 normal:require('../../assets/audio/normal.wav'),reverse:require('../../assets/audio/reverse.wav'),
 pyramid_rotation:require('../../assets/audio/pyramid_rotation.wav'),demo:require('../../assets/audio/demo.wav'),
 start:require('../../assets/audio/start.wav'),turn:require('../../assets/audio/turn.wav'),
 correct:require('../../assets/audio/correct.wav'),retry:require('../../assets/audio/retry.wav'),change:require('../../assets/audio/change.wav')
};
export const createDirector=()=>new AudioDirector(clip=>{if(!clips[clip])throw new Error('Missing bundled audio.');return createAudioPlayer(clips[clip],{updateInterval:50});});
