import {test,expect} from '@jest/globals';
import {DatabaseSync} from 'node:sqlite';
import {Repository,type Sql} from '../src/data/Repository';
import {YoungerEngine} from '../src/younger/YoungerEngine';
import {initialAdaptive} from '../src/younger/policy';
import {harness} from './helpers';
import {accountOwner} from '../src/data/AccountManager';
function setup(){
 const db=new DatabaseSync(':memory:');const adapter:Sql={execSync:s=>db.exec(s),runSync:(s,...p)=>db.prepare(s).run(...p),getAllSync:<T,>(s:string,...p:(string|number|null)[])=>db.prepare(s).all(...p) as T[],withTransactionSync(fn){db.exec('BEGIN');try{fn();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}};
 return {db,adapter,a:new Repository(adapter,'a'),b:new Repository(adapter,'b')};
}
test('same-name players, results, settings and deletion stay separated across account switches',()=>{
 const {a,b}=setup();const pa=a.createPlayer('Sam','8'),pb=b.createPlayer('Sam','8');expect(pa.key).not.toBe(pb.key);
 const h=harness({playerKey:pa.key,development:false});h.answer();a.save(h.engine.finish('exited'));
 expect(b.profiles()).toHaveLength(1);expect(b.profiles()[0].progress).toEqual({});expect(b.sessions()).toEqual([]);
 a.setting('muted','true');expect(b.setting('muted')).toBeUndefined();expect(b.setting('lastPlayer')).toBe(pb.key);
 expect(()=>b.save(h.engine.session)).toThrow('unavailable');b.deletePlayer(pa.key);expect(a.sessions()).toHaveLength(1);
 expect(JSON.parse(b.backup()).profiles.map((r:{key:string})=>r.key)).toEqual([pb.key]);expect(b.backup()).not.toContain(pa.key);
});
test('another account backup and forged raw player/session fields are rejected atomically',()=>{
 const {a,b,db}=setup();const pa=a.createPlayer('Sam','8');b.createPlayer('Lee','10');
 const h=harness({playerKey:pa.key});a.save(h.engine.finish('exited'));
 expect(()=>b.restore(a.backup())).toThrow('different account');expect(b.sessions()).toHaveLength(0);
 const forged=JSON.parse(b.backup());forged.profiles=JSON.parse(a.backup()).profiles;expect(()=>b.restore(JSON.stringify(forged))).toThrow('another account');
 db.prepare('UPDATE sessions SET body=?').run(JSON.stringify({...h.engine.session,playerKey:'b::lee__10'}));expect(a.sessions()).toHaveLength(0);expect(a.warnings).toHaveLength(1);expect(b.sessions()).toHaveLength(0);
});
test('legacy migration preserves unclaimed profiles without exposing them to signed-in accounts; explicit v1 import remaps ownership',()=>{
 const {a,b,adapter}=setup(),legacy=new Repository(adapter);const p=legacy.createPlayer('Old','8');const h=harness({playerKey:p.key});legacy.save(h.engine.finish('exited'));
 expect(a.profiles()).toEqual([]);expect(b.profiles()).toEqual([]);expect(legacy.sessions()).toHaveLength(1);
 const v1=JSON.parse(legacy.backup());v1.version=1;delete v1.owner;a.restore(JSON.stringify(v1));a.restore(JSON.stringify(v1));
 expect(a.profiles()[0].key).toBe('a::old__8');expect(a.sessions()).toHaveLength(1);expect(a.sessions()[0].playerKey).toBe('a::old__8');expect(b.sessions()).toEqual([]);expect(legacy.sessions()).toHaveLength(1);
});
test('adaptive progress survives account-scoped database reopen and records active policy, independently from full progression',()=>{
 const {a,adapter}=setup(),p=a.createPlayer('Sam','8');const progress={...initialAdaptive(),length:3,mode:'reverse' as const,unlocked:1};
 const e=new YoungerEngine({id:'young',playerKey:p.key,clock:{now:()=>0,wall:()=>1700000000000},progress});a.save(e.finish('exited'));
 const reopened=new Repository(adapter,'a');expect(reopened.profiles()[0].adaptive).toEqual(progress);expect(reopened.profiles()[0].progress).toEqual({});
 expect(reopened.sessions()[0]).toMatchObject({category:'pyramid',adaptive_policy_version:'younger-v1',starting_level:3});
});
test('changing account-service origin changes the storage owner, even with the same server user identifier',()=>{expect(accountOwner('https://a.test','same-id')).not.toBe(accountOwner('https://b.test','same-id'));});

test('completed adaptive rounds advance saved evidence across separate sessions and database reopen',()=>{
 const {a,adapter}=setup(),player=a.createPlayer('Sam','8');let now=0;
 function play(e:YoungerEngine,count:number){
  e.start();
  for(let i=0;i<count;i++){
   let guard=0;while(e.view.phase!=='input'){const request=e.view.audioRequest;if(request)e.audioDone(request.id);now+=20;e.tick();if(++guard>3000)throw new Error('No input');}
   now+=100;e.tick();for(const id of e.expected)e.tap(id);
  }
  a.save(e.finish('exited'));
 }
 const clock={now:()=>now,wall:()=>1700000000000+now};
 play(new YoungerEngine({id:'adaptive-one',playerKey:player.key,clock}),2);
 const reopened=new Repository(adapter,'a'),progress=reopened.profiles()[0].adaptive;
 expect(progress).toMatchObject({rounds:2,recent:[true,true],length:1});
 play(new YoungerEngine({id:'adaptive-two',playerKey:player.key,clock,progress}),1);
 expect(new Repository(adapter,'a').profiles()[0].adaptive).toMatchObject({rounds:3,length:2});
 expect(reopened.sessions()).toHaveLength(2);
});

test('malformed adaptive policy is rejected before import and preserved with a warning during database recovery',()=>{
 const {a,adapter,db}=setup(),p=a.createPlayer('Sam','8');const e=new YoungerEngine({id:'bad-policy',playerKey:p.key,clock:{now:()=>0,wall:()=>1700000000000}});a.save(e.finish('exited'));
 const broken={...e.session,status:'running',adaptive_policy:{...e.session.adaptive_policy,window:1}};
 const backup=JSON.parse(a.backup());backup.sessions[0].body=JSON.stringify(broken);
 expect(()=>a.restore(JSON.stringify(backup))).toThrow('Malformed backup session');
 db.prepare('UPDATE sessions SET body=? WHERE id=?').run(JSON.stringify(broken),'bad-policy');
 const reopened=new Repository(adapter,'a');expect(reopened.recoverInterrupted()).toBe(0);expect(reopened.warnings).toHaveLength(1);
 expect(reopened.backup()).toContain('bad-policy');expect(db.prepare('SELECT * FROM sessions').all()).toHaveLength(1);
});
