import { EXPERIENCE as T } from '../config/experience';
import { sample, type Clock } from '../engine/GameEngine';
import type { GameView, Session, Status } from '../engine/types';
import { advanceAdaptive, DEFAULT_POLICY, normalizeAdaptive, type AdaptivePolicy, type AdaptiveProgress } from './policy';
import { rotatedSlot } from './geometry';
export class YoungerEngine {
  readonly options:{id:string;playerKey:string;category:'pyramid';mode:'adaptive';development:boolean};
  view:GameView;
  private progressState:AdaptiveProgress;
  private policy:AdaptivePolicy;
  private clock:Clock;
  private random:()=>number;
  private sequenceFactory?: (length:number)=>number[];
  private startWall=0;
  private startMono=0;
  private lastTick=0;
  private elapsed=0;
  private deadline=Infinity;
  private inputStarted=0;
  private lastInputActivity=0;
  private step=0;
  private requestId=0;
  private audioEnded=false;
  private audioDeadline=Infinity;
  private history:Session['level_history']=[];
  private lapses:Session['lapses']=[];
  private final:Session|null=null;
  private started=false;
  private demoSeen=false;
  private skipped=0; private startingLength=1;
  constructor(input:{id:string;playerKey:string;clock:Clock;progress?:unknown;policy?:AdaptivePolicy;random?:()=>number;sequence?:(length:number)=>number[];development?:boolean}) {
    this.options={id:input.id,playerKey:input.playerKey,category:'pyramid',mode:'adaptive',development:!!input.development};
    this.policy={...(input.policy??DEFAULT_POLICY)};this.progressState=normalizeAdaptive(input.progress,this.policy);this.clock=input.clock;this.random=input.random??Math.random;
    this.sequenceFactory=input.development?input.sequence:undefined;this.startingLength=this.progressState.length;
    this.view={phase:'ready',sequence:[],selected:[],letters:{},highlight:null,effectiveMode:this.progressState.mode,rotation:0,levelIndex:this.progressState.length-1,tier:0,completed:0,streak:this.progressState.streak,recovery:this.progressState.recovery,recoveryTarget:0,score:0,stars:0,lives:3,highest:this.progressState.length,remaining:T.sessionMs,message:'Ready when you are.',trial:0,revision:0};
  }
  get adaptiveProgress(){return {...this.progressState,recent:[...this.progressState.recent]};}
  get expected(){return this.view.effectiveMode==='reverse'?[...this.view.sequence].reverse():[...this.view.sequence];}
  get size(){return 3;}
  private changed(){this.view={...this.view,revision:this.view.revision+1};}
  private assessed(){return ['indicator','colour','gap','rotating','rotatePause','input','result'].includes(this.view.phase);}
  private accountTime(){if(!this.started)return;const now=this.clock.now();if(this.assessed())this.elapsed+=Math.max(0,now-this.lastTick);this.lastTick=now;}
  start(){if(this.started||this.final)return;this.started=true;this.startMono=this.clock.now();this.startWall=this.clock.wall();this.lastTick=this.startMono;this.guide(true);}
  private request(clips:string[]){
    this.view.audioRequest={id:++this.requestId,clips};
    this.audioEnded=false;
    this.audioDeadline=this.clock.now()+(clips.some(clip=>['normal','reverse','pyramid_rotation','demo'].includes(clip))?11000:2200);
  }
  private guide(modeChange=false){
    this.accountTime();const v=this.view;v.phase='guidance';v.selected=[];v.highlight=null;v.rotation=0;v.turnAngle=undefined;v.demo=false;v.effectiveMode=this.progressState.mode;v.message='Listen, or read the rule. A new sequence comes next.';
    if(v.effectiveMode==='pyramid_rotation'&&!this.demoSeen){v.phase='demo';v.demo=true;v.message='Practice: one third-turn to the right (120° clockwise).';this.request(['demo']);}
    else this.request(modeChange?['change',v.effectiveMode]:[v.effectiveMode]);
    this.deadline=Infinity;this.changed();
  }
  audioDone(id:number, silent=false){
    if(this.final||this.view.audioRequest?.id!==id)return;
    this.accountTime();this.audioEnded=true;this.view.audioRequest=undefined;this.audioDeadline=Infinity;
    if(silent&&(this.view.phase==='guidance'||this.view.phase==='demo')){
      this.deadline=this.clock.now()+3000;this.changed();return;
    }
    if(this.view.phase==='demo'){this.view.phase='demo_rotate';this.deadline=this.clock.now()+T.rotationMs;}
    else if(this.view.phase==='guidance')this.startCue();
    else if(this.view.phase==='cue_start'||this.view.phase==='cue_turn')this.tick();
    this.changed();
  }
  private startCue(){const v=this.view;v.phase='cue_start';v.demo=false;v.highlight=null;v.message='Watch now.';this.request(['start']);this.deadline=this.clock.now()+T.cueMs;}
  private beginRound(){
    const v=this.view;v.trial++;v.rotation=0;v.turnAngle=undefined;v.selected=[];v.effectiveMode=this.progressState.mode;v.levelIndex=this.progressState.length-1;v.streak=this.progressState.streak;v.recovery=this.progressState.recovery;
    v.sequence=this.sequenceFactory?this.sequenceFactory(this.progressState.length):sample([1,2,3,4,5,6],this.progressState.length,this.random);
    if(v.sequence.length!==this.progressState.length||new Set(v.sequence).size!==v.sequence.length||v.sequence.some(n=>n<1||n>6))throw new Error('Invalid development sequence.');
    this.step=0;v.phase='indicator';v.highlight=v.sequence[0];v.message='Watch which triangles light up.';this.deadline=this.clock.now()+T.indicatorMs;
  }
  tick(){
    if(this.final||!this.started)return;this.accountTime();const v=this.view,now=this.clock.now();v.remaining=Math.max(0,T.sessionMs-this.elapsed);
    if(v.audioRequest&&now>=this.audioDeadline){
      this.audioDone(v.audioRequest.id,true);
      return;
    }
    if(v.remaining===0&&(v.phase==='result'?this.audioEnded&&now>=this.deadline:['guidance','cue_start','demo','demo_rotate','demo_pause'].includes(v.phase))){this.finish('completed');return;}
    if(now<this.deadline){
      if(v.phase==='rotating'||v.phase==='demo_rotate'){
        v.turnAngle=120*(1-(this.deadline-now)/T.rotationMs);
        this.changed();
      }
      return;
    }
    switch(v.phase){
      case 'guidance':this.startCue();break;
      case 'demo':v.phase='demo_rotate';this.deadline=now+T.rotationMs;break;
      case 'cue_start':if(this.audioEnded)this.beginRound();else return;break;
      case 'indicator':v.phase='colour';this.deadline=now+T.colorMs;break;
      case 'colour':v.phase='gap';v.highlight=null;this.deadline=now+T.gapMs;break;
      case 'gap':
        if(++this.step<v.sequence.length){v.phase='indicator';v.highlight=v.sequence[this.step];this.deadline=now+T.indicatorMs;}
        else if(v.effectiveMode==='pyramid_rotation'){v.phase='rotating';v.message='The pyramid turns right: 120°.';this.deadline=now+T.rotationMs;}
        else this.turnCue();break;
      case 'rotating':v.rotation=120;v.turnAngle=undefined;v.phase='rotatePause';this.deadline=now+T.rotationPauseMs;break;
      case 'rotatePause':this.turnCue();break;
      case 'cue_turn':if(this.audioEnded){v.phase='input';v.highlight=null;this.inputStarted=now;this.lastInputActivity=now;v.message=v.effectiveMode==='reverse'?'Your turn. Start with the last triangle.':v.effectiveMode==='pyramid_rotation'?'Your turn. Tap the same triangles in their new places.':'Your turn. Tap the same order.';}else return;break;
      case 'result':if(!this.audioEnded)return;if(v.effectiveMode!==this.progressState.mode)this.guide(true);else this.startCue();break;
      case 'demo_rotate':v.rotation=120;v.turnAngle=undefined;v.phase='demo_pause';this.deadline=now+700;break;
      case 'demo_pause':this.demoSeen=true;v.demo=false;this.guide(false);break;
      default:return;
    }
    this.changed();
  }
  private turnCue(){this.view.phase='cue_turn';this.view.highlight=null;this.view.message='Get ready. Your turn is next.';this.request(['turn']);this.deadline=this.clock.now()+T.cueMs;}
  private closeIdle(){if(this.view.phase!=='input')return;const now=this.clock.now(),duration=now-this.lastInputActivity;if(duration>=8000)this.lapses.push({start_ms:this.startWall+this.lastInputActivity-this.startMono,started_at:new Date(this.startWall+this.lastInputActivity-this.startMono).toISOString(),duration_ms:duration,trigger:'no_input_idle'});this.lastInputActivity=now;}
  activity(){if(!this.final&&this.view.phase==='input')this.closeIdle();}
  tap(id:number,trial=this.view.trial){
    if(this.final)return;this.tick();const v=this.view;if(v.phase!=='input'||trial!==v.trial||!Number.isInteger(id)||id<1||id>6||v.selected.includes(id))return;
    this.closeIdle();v.selected=[...v.selected,id];const correct=id===this.expected[v.selected.length-1];
    if(!correct||v.selected.length===v.sequence.length)this.evaluate(correct);
    this.changed();
  }
  private evaluate(correct:boolean){
    this.accountTime();const v=this.view;const length=v.sequence.length;
    this.history.push({level:length,correct,response_time_ms:this.clock.now()-this.inputStarted,sequence_length:length,mode:'adaptive',effective_mode:v.effectiveMode,game_type_label:v.effectiveMode==='pyramid_rotation'?'Pyramid Rotation 120°':v.effectiveMode==='reverse'?'Reverse':'Normal',expected_sequence:this.expected,shown_sequence:[...v.sequence],player_sequence:[...v.selected],grid_rotation_degrees:v.rotation,grid_size:3,consecutive_correct_before:this.progressState.streak,experience:'younger',policy_version:this.policy.version,difficulty:length,rotation_mapping:Object.fromEntries([1,2,3,4,5,6].map(id=>[id,rotatedSlot(id,v.rotation?1:0)]))});
    if(correct){v.score+=length*10;v.stars++;}v.highest=Math.max(v.highest,length);
    this.progressState=advanceAdaptive(this.progressState,correct,this.policy).state;
    v.phase='result';v.highlight=null;v.message=correct?'Good remembering!':'Good try. Let’s practise again.';this.request([correct?'correct':'retry']);this.deadline=this.clock.now()+T.feedbackMs;

  }
  replayInstructions(){if(this.final||!this.started)return;this.accountTime();this.closeIdle();if(['indicator','colour','gap','rotating','rotatePause','input','cue_turn'].includes(this.view.phase))this.skipped++;this.view.trial++;this.guide(false);}
  finish(status:Exclude<Status,'running'>='exited'){if(this.final)return this.final;this.accountTime();this.closeIdle();this.final={...this.session,status};this.view.phase='finished';this.view.highlight=null;this.view.audioRequest=undefined;this.changed();return this.final;}
  get session():Session {
    if(this.final)return this.final;
    const now=this.clock.now(),duration=this.elapsed+(this.started&&this.assessed()?Math.max(0,now-this.lastTick):0),wall=this.started?Math.max(0,now-this.startMono):0;
    return {id:this.options.id,playerKey:this.options.playerKey,started_at:new Date(this.startWall||this.clock.wall()).toISOString(),ended_at:new Date(this.started?this.startWall+wall:this.clock.wall()).toISOString(),status:'running',mode:'adaptive',category:'pyramid',score:this.view.score,stars:this.view.stars,lives:3,starting_level:this.startingLength,highest_level_reached:this.view.highest,stopped_level:this.progressState.length,stopped_grid_size:3,game_duration_ms:duration,wall_duration_ms:wall,rounds_played:this.history.length,rounds_correct:this.history.filter(r=>r.correct).length,level_history:[...this.history],lapses:[...this.lapses],progress:{levelIndex:this.progressState.length-1,tier:0,completed:0},development:this.options.development,experience:'younger',adaptive_policy_version:this.policy.version,adaptive_policy:{...this.policy},adaptive_progress:this.adaptiveProgress,guidance_duration_ms:Math.max(0,wall-duration),unscored_trials:this.skipped};
  }
}