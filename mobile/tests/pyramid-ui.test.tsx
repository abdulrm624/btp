import React from 'react';
import {test,expect} from '@jest/globals';
import {render,fireEvent} from '@testing-library/react-native';
import {Pyramid} from '../src/younger/Pyramid';
import {YoungerEngine} from '../src/younger/YoungerEngine';
test('native polygon fills only during colour, becomes neutral before recall and blocks presentation taps',async()=>{
 let now=0;const e=new YoungerEngine({id:'p',playerKey:'p',clock:{now:()=>now,wall:()=>0},development:true,sequence:()=>[1]});e.start();e.audioDone(e.view.audioRequest!.id);e.audioDone(e.view.audioRequest!.id);now=120;e.tick();
 const ui=await render(<Pyramid size={296} engine={e} view={{...e.view}}/>);
 expect(ui.getByLabelText('Triangle 1').props.fill.payload).toBe(0xffffffff);await fireEvent.press(ui.getByLabelText('Triangle 1'));expect(e.view.selected).toEqual([]);
 now+=350;e.tick();await ui.rerender(<Pyramid size={296} engine={e} view={{...e.view}}/>);expect(ui.getByLabelText('Triangle 1').props.fill.payload).toBe(0xff87b7d7);
 now+=920;e.tick();await ui.rerender(<Pyramid size={296} engine={e} view={{...e.view}}/>);expect(ui.getByLabelText('Triangle 1').props.fill.payload).toBe(0xffffffff);
 now+=430;e.tick();e.audioDone(e.view.audioRequest!.id);now+=120;e.tick();expect(e.view.phase).toBe('input');await ui.rerender(<Pyramid size={296} engine={e} view={{...e.view}}/>);
 await fireEvent.press(ui.getByLabelText('Triangle 1'));expect(e.session.rounds_correct).toBe(1);
});
