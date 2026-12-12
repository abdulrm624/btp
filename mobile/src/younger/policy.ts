export type YoungMode = 'normal' | 'reverse' | 'pyramid_rotation';
export const YOUNG_MODES: YoungMode[] = ['normal','reverse','pyramid_rotation'];
export interface AdaptivePolicy { version:string; window:number; accuracy:number; modeStreak:number; minModeRounds:number; minPromotionLength:number; lengthStreak:number; maxLength:number; reduceAfter:number; fallbackAfter:number; recoverAfter:number }
export const DEFAULT_POLICY: AdaptivePolicy = { version:'younger-v1',window:8,accuracy:.875,modeStreak:5,minModeRounds:8,minPromotionLength:3,lengthStreak:3,maxLength:4,reduceAfter:2,fallbackAfter:3,recoverAfter:4 };
export interface AdaptiveProgress { version:string; mode:YoungMode; unlocked:number; length:number; recent:boolean[]; streak:number; lengthStreak:number; errors:number; modeRounds:number; recovery:boolean; recoveryStreak:number; rounds:number }
export function validatePolicy(p:AdaptivePolicy) {
  if (!['window','modeStreak','minModeRounds','minPromotionLength','lengthStreak','maxLength','reduceAfter','fallbackAfter','recoverAfter'].every(key=>Number.isInteger(p[key as keyof AdaptivePolicy])) || !Number.isFinite(p.accuracy) || typeof p.version!=='string' || !p.version || !Number.isInteger(p.window) || p.window<3 || p.minModeRounds<p.window || p.accuracy<.5 || p.accuracy>1 || p.modeStreak<2 || p.minPromotionLength<2 || p.minPromotionLength>p.maxLength || p.maxLength>6 || p.lengthStreak<2 || p.reduceAfter<2 || p.fallbackAfter<=p.reduceAfter || p.recoverAfter<2) throw new Error('Invalid adaptive progression policy');
}
export function initialAdaptive(p:AdaptivePolicy=DEFAULT_POLICY):AdaptiveProgress { validatePolicy(p); return {version:p.version,mode:'normal',unlocked:0,length:1,recent:[],streak:0,lengthStreak:0,errors:0,modeRounds:0,recovery:false,recoveryStreak:0,rounds:0}; }
export function normalizeAdaptive(raw:unknown,p:AdaptivePolicy=DEFAULT_POLICY):AdaptiveProgress {
  const fresh=initialAdaptive(p);
  if (!raw || typeof raw!=='object') return fresh;
  const r=raw as Partial<AdaptiveProgress>;
  if (r.version!==p.version) return fresh; // A policy change requires fresh readiness evidence.
  const integer=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,Math.floor(v))):fallback;
  const unlocked=integer(r.unlocked,0,2,0), mode=YOUNG_MODES.includes(r.mode as YoungMode)&&YOUNG_MODES.indexOf(r.mode!)<=unlocked?r.mode!:'normal';
  return {...fresh,mode,unlocked,length:integer(r.length,1,p.maxLength,1),recent:Array.isArray(r.recent)?r.recent.filter(v=>typeof v==='boolean').slice(-p.window):[],streak:integer(r.streak,0,10000,0),lengthStreak:integer(r.lengthStreak,0,p.lengthStreak-1,0),errors:integer(r.errors,0,10000,0),modeRounds:integer(r.modeRounds,0,100000,0),recovery:r.recovery===true,recoveryStreak:integer(r.recoveryStreak,0,p.recoverAfter-1,0),rounds:integer(r.rounds,0,1000000,0)};
}
export function advanceAdaptive(raw:AdaptiveProgress,correct:boolean,p:AdaptivePolicy=DEFAULT_POLICY) {
  const s=normalizeAdaptive(raw,p); const before={...s};
  s.rounds++; s.modeRounds++; s.recent=[...s.recent,correct].slice(-p.window);
  let reason='continue';
  if (correct) {
    s.streak++;s.lengthStreak++;s.errors=0;
    if (s.recovery && ++s.recoveryStreak>=p.recoverAfter) {s.recovery=false;s.recoveryStreak=0;reason='recovered';}
    const index=YOUNG_MODES.indexOf(s.mode);
    if (!s.recovery && index<2 && s.modeRounds>=p.minModeRounds && s.recent.length===p.window && s.recent.filter(Boolean).length/p.window>=p.accuracy && s.streak>=p.modeStreak && s.length>=p.minPromotionLength) {
      s.mode=YOUNG_MODES[index+1];s.unlocked=Math.max(s.unlocked,index+1);s.length=1;s.recent=[];s.streak=0;s.lengthStreak=0;s.modeRounds=0;reason='mode-promotion';
    } else if (!s.recovery && s.lengthStreak>=p.lengthStreak && s.length<p.maxLength) {s.length++;s.lengthStreak=0;reason='length-promotion';}
    else if(s.lengthStreak>=p.lengthStreak) s.lengthStreak=0;
  } else {
    s.streak=0;s.lengthStreak=0;s.recoveryStreak=0;s.errors++;
    if(s.errors>=p.fallbackAfter && s.mode!=='normal') {s.mode=YOUNG_MODES[YOUNG_MODES.indexOf(s.mode)-1];s.length=1;s.recent=[];s.modeRounds=0;s.errors=0;s.recovery=true;reason='mode-recovery';}
    else if(s.errors>=p.reduceAfter) {s.length=Math.max(1,s.length-1);s.recovery=true;reason='length-recovery';}
  }
  return {state:s,reason,modeChanged:before.mode!==s.mode,before};
}