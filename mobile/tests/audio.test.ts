import {test,expect,jest,afterEach} from '@jest/globals';
import {AudioDirector,type ClipPlayer} from '../src/younger/AudioDirector';
afterEach(()=>{jest.useRealTimers();});
test('audio is serialized, generic, cancelled on replay/unmount; stale callbacks cannot advance play',()=>{
 jest.useFakeTimers();const callbacks:((s:{didJustFinish?:boolean})=>void)[]=[],players:ClipPlayer[]=[];
 const create=jest.fn((clip:string)=>{const p={volume:0,play:jest.fn(),remove:jest.fn(),addListener:(_e:string,callback:(s:{didJustFinish?:boolean})=>void)=>{callbacks.push(callback);return {remove:jest.fn()};}};players.push(p);return p;});
 const director=new AudioDirector(create),done=jest.fn(),failed=jest.fn();director.play(['change','normal'],.7,done,failed);expect(create).toHaveBeenCalledTimes(1);expect(players[0].volume).toBe(.7);
 callbacks[0]({didJustFinish:true});expect(create).toHaveBeenLastCalledWith('normal');expect(done).not.toHaveBeenCalled();
 director.cancel();callbacks[1]({didJustFinish:true});expect(done).not.toHaveBeenCalled();expect(players[1].remove).toHaveBeenCalled();jest.runAllTimers();expect(failed).not.toHaveBeenCalled();
 director.play(['turn'],.5,done,failed);callbacks[2]({didJustFinish:true});expect(done).toHaveBeenCalledTimes(1);
});
test('audio errors do not call completion and require explicit silent continuation',()=>{jest.useFakeTimers();const failed=jest.fn(),done=jest.fn();const d=new AudioDirector(()=>{throw new Error('decoder');});d.play(['normal'],1,done,failed);expect(failed).toHaveBeenCalled();expect(done).not.toHaveBeenCalled();});
