import {test,expect,describe} from '@jest/globals';
import {pyramidLayout,rotatedSlot,hitPyramid,pointInTriangle} from '../src/younger/geometry';
import {DEFAULT_POLICY as P,initialAdaptive,advanceAdaptive,normalizeAdaptive,type YoungMode} from '../src/younger/policy';
import {YoungerEngine} from '../src/younger/YoungerEngine';
import {EXPERIENCE as T,isYounger} from '../src/config/experience';
function harness(mode:YoungMode='normal',length=2){
 let now=0;const p={...initialAdaptive(),mode,unlocked:2,length};
 const e=new YoungerEngine({id:'young',playerKey:'p',clock:{now:()=>now,wall:()=>1700000000000+now},progress:p,development:true,sequence:n=>Array.from({length:n},(_,i)=>i+1)});
 const advance=(ms:number)=>{now+=ms;e.tick();};
 const audio=()=>{const id=e.view.audioRequest?.id;if(id)e.audioDone(id);};
 const input=()=>{let guard=0;while(e.view.phase!=='input'&&e.view.phase!=='finished'){audio();advance(20);if(++guard>10000)throw new Error('No input');}};
 return {e,advance,audio,input};
}
describe('true pyramid geometry',()=>{
 test.each([260,296,336,390])('%s logical units: large separated targets; every rotation stays visible and maps touch identities',size=>{
  for(let turn=0;turn<3;turn++){
   const layout=pyramidLayout(size,turn);
   expect(new Set(layout.map(t=>[t.x,t.y].join(','))).size).toBe(6);
   for(const t of layout){expect(t.width).toBeGreaterThanOrEqual(44);expect(t.height).toBeGreaterThanOrEqual(44);expect(hitPyramid(t.x,t.y,size,turn)).toBe(t.id);for(const [x,y]of t.points){expect(x).toBeGreaterThan(0);expect(y).toBeGreaterThan(0);expect(x).toBeLessThan(size);expect(y).toBeLessThan(size);}}
   let maxHits=0;for(let y=0;y<size;y+=2)for(let x=0;x<size;x+=2){maxHits=Math.max(maxHits,layout.filter(t=>pointInTriangle(x,y,t.points)).length);}expect(maxHits).toBeLessThanOrEqual(1);
  }
 });
 test('clockwise 120 degree permutation and full-turn identity',()=>{expect([1,2,3,4,5,6].map(id=>rotatedSlot(id,1))).toEqual([6,3,5,1,2,4]);for(let id=1;id<=6;id++)expect(rotatedSlot(id,3)).toBe(id);expect(()=>pyramidLayout(259)).toThrow();expect(()=>rotatedSlot(0)).toThrow();});
 test('age cutoff is a configurable product default',()=>{expect(isYounger('9')).toBe(true);expect(isYounger('10')).toBe(false);});
});
describe('adaptive evidence and recovery',()=>{
 test('needs eight rounds, longer sequences and sustained success before mode promotion',()=>{
  let p=initialAdaptive();p=advanceAdaptive(p,true).state;expect(p.mode).toBe('normal');expect(p.length).toBe(1);
  for(let i=1;i<7;i++)p=advanceAdaptive(p,true).state;expect(p.mode).toBe('normal');expect(p.length).toBe(3);
  p=advanceAdaptive(p,true).state;expect(p).toMatchObject({mode:'reverse',length:1,unlocked:1,modeRounds:0,recent:[]});
  for(let i=0;i<8;i++)p=advanceAdaptive(p,true).state;expect(p.mode).toBe('pyramid_rotation');
 });
 test('accuracy and current-mode evidence independently prevent premature promotion',()=>{
  const ready={...initialAdaptive(),length:3,modeRounds:7,streak:6,recent:[false,false,true,true,true,true,true]};
  expect(advanceAdaptive(ready,true).state.mode).toBe('normal');
  expect(advanceAdaptive({...ready,recent:Array(7).fill(true),streak:0},true).state.mode).toBe('normal');
  expect(advanceAdaptive({...ready,recent:Array(7).fill(true),modeRounds:1},true).state.mode).toBe('normal');
 });
 test('two errors reduce difficulty, three fall back; four successes recover before promotion',()=>{
  let p={...initialAdaptive(),mode:'reverse' as const,unlocked:1,length:4};
  p=advanceAdaptive(p,false).state as typeof p;p=advanceAdaptive(p,false).state as typeof p;expect(p).toMatchObject({length:3,recovery:true,mode:'reverse'});
  p=advanceAdaptive(p,false).state as typeof p;expect(p).toMatchObject({length:1,recovery:true,mode:'normal',unlocked:1});
  for(let i=0;i<3;i++)p=advanceAdaptive(p,true).state as typeof p;expect(p.recovery).toBe(true);expect(p.length).toBe(1);
  p=advanceAdaptive(p,true).state as typeof p;expect(p.recovery).toBe(false);
 });
 test('normalization handles untrusted backup state and policy version changes',()=>{expect(normalizeAdaptive({version:'old',mode:'reverse'})).toEqual(initialAdaptive());expect(normalizeAdaptive({...initialAdaptive(),length:99,recent:[true,3,false]})).toMatchObject({length:4,recent:[true,false]});expect(()=>initialAdaptive({...P,window:1})).toThrow();});
});
describe('younger engine timing and correctness',()=>{
 test('narration handshake blocks stimuli; ring precedes fill and disappears before recall',()=>{
  const h=harness();h.e.start();expect(h.e.view.phase).toBe('guidance');h.advance(5000);expect(h.e.view.phase).toBe('guidance');expect(h.e.session.game_duration_ms).toBe(0);
  h.audio();h.advance(120);expect(h.e.view.phase).toBe('cue_start');h.audio();expect(h.e.view.phase).toBe('indicator');expect(h.e.view.highlight).toBe(1);
  h.e.tap(1);expect(h.e.view.selected).toEqual([]);h.advance(T.indicatorMs-1);expect(h.e.view.phase).toBe('indicator');h.advance(1);expect(h.e.view.phase).toBe('colour');
  h.advance(T.colorMs);expect(h.e.view.phase).toBe('gap');expect(h.e.view.highlight).toBeNull();h.advance(T.gapMs);expect(h.e.view.phase).toBe('indicator');expect(h.e.view.highlight).toBe(2);
  h.input();expect(h.e.view.highlight).toBeNull();expect(h.e.view.selected).toEqual([]);
 });
 test.each(['normal','reverse','pyramid_rotation'] as const)('%s response starts only after turn cue; scores identities and records policy',mode=>{
  const h=harness(mode);h.e.start();h.input();h.advance(600);for(const id of h.e.expected)h.e.tap(id);
  expect(h.e.session.level_history[0]).toMatchObject({correct:true,response_time_ms:600,effective_mode:mode,policy_version:P.version,difficulty:2,expected_sequence:mode==='reverse'?[2,1]:[1,2],grid_rotation_degrees:mode==='pyramid_rotation'?120:0});
  expect(h.e.session.adaptive_policy).toEqual(P);expect(h.e.session.starting_level).toBe(2);
 });
 test('turn audio waiting time is excluded from RT and assessed duration',()=>{
  const h=harness();h.e.start();let guard=0;while(h.e.view.phase!=='cue_turn'){h.audio();h.advance(20);if(++guard>2000)throw new Error();}
  const before=h.e.session.game_duration_ms;h.advance(1000);expect(h.e.view.phase).toBe('cue_turn');expect(h.e.session.game_duration_ms).toBe(before);
  h.audio();expect(h.e.view.phase).toBe('input');h.advance(123);for(const id of h.e.expected)h.e.tap(id);expect(h.e.session.level_history[0].response_time_ms).toBe(123);
 });
 test.each([true, false])('feedback remains visible for 2.5 seconds (correct: %s)', correct => {
  const h = harness('normal', 1);
  h.e.start();
  h.input();
  h.e.tap(correct ? h.e.expected[0] : 6);
  h.audio();
  h.advance(2499);
  expect(h.e.view.phase).toBe('result');
  expect(h.e.view.message).toBe(correct ? 'Good remembering!' : 'Good try. Let’s practise again.');
  h.advance(1);
  expect(h.e.view.phase).toBe('cue_start');
 });
 test('rotation has an unscored demo; all target identities preserved',()=>{const h=harness('pyramid_rotation');h.e.start();expect(h.e.view.phase).toBe('demo');h.audio();expect(h.e.view.phase).toBe('demo_rotate');h.advance(T.rotationMs);expect(h.e.view.rotation).toBe(120);h.advance(700);expect(h.e.view.phase).toBe('guidance');expect(h.e.session.rounds_played).toBe(0);h.input();expect(h.e.view.rotation).toBe(120);});
 test('replay abandons a partial trial, rejects stale audio and taps, and does not score it',()=>{const h=harness();h.e.start();h.input();const oldTrial=h.e.view.trial;h.e.tap(1);h.e.replayInstructions();const request=h.e.view.audioRequest!.id;h.e.audioDone(request-1);expect(h.e.view.phase).toBe('guidance');h.input();h.e.tap(2,oldTrial);expect(h.e.view.selected).toEqual([]);expect(h.e.session.unscored_trials).toBe(1);expect(h.e.session.rounds_played).toBe(0);});
 test('errors are gentle; terminal data and idle timing are stable',()=>{const h=harness();h.e.start();h.input();h.advance(8000);h.e.tap(6);expect(h.e.view.lives).toBe(3);expect(h.e.session.lapses[0].duration_ms).toBe(8000);const final=h.e.finish('interrupted');h.advance(600000);h.e.tap(1);h.audio();expect(h.e.session).toBe(final);expect(h.e.session.rounds_played).toBe(1);});
});

test('session deadline completes the current response and its gentle feedback before stopping',()=>{
 const h=harness('normal',1);h.e.start();h.input();h.advance(240000);expect(h.e.view.phase).toBe('input');h.e.tap(h.e.expected[0]);
 expect(h.e.view.phase).toBe('result');h.advance(T.feedbackMs);expect(h.e.view.phase).toBe('result');h.audio();h.advance(20);expect(h.e.session.status).toBe('completed');
});
test('every target remains within the playing area throughout the native 120 degree animation',()=>{
 const size=260,points=pyramidLayout(size).flatMap(t=>t.points);
 for(let angle=0;angle<=120;angle+=2)for(const [x,y]of points){
  const radians=angle*Math.PI/180,dx=x-size/2,dy=y-size/2,rx=size/2+dx*Math.cos(radians)-dy*Math.sin(radians),ry=size/2+dx*Math.sin(radians)+dy*Math.cos(radians);
  expect(rx).toBeGreaterThan(0);expect(rx).toBeLessThan(size);expect(ry).toBeGreaterThan(0);expect(ry).toBeLessThan(size);
 }
});

test('pyramid proceeds when every audio completion is missing', () => {
 const h = harness('normal', 1);
 h.e.start();
 const expired = h.e.view.audioRequest!.id;
 h.advance(11000);
 expect(h.e.session.game_duration_ms).toBe(0);
 h.e.audioDone(expired);
 h.advance(3000);
 expect(h.e.view.phase).toBe('cue_start');
 h.advance(2200);
 h.advance(20);
 h.advance(T.indicatorMs);
 h.advance(T.colorMs);
 h.advance(T.gapMs);
 expect(h.e.view.phase).toBe('cue_turn');
 h.advance(2200);
 expect(h.e.view.phase).toBe('input');
 h.advance(650);
 h.e.tap(1);
 expect(h.e.session.level_history[0].response_time_ms).toBe(650);
});
