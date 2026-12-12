import { allowedModes, type Category, type Mode } from '../engine/rules';
import { normalizeProgress } from '../engine/GameEngine';
import { normalizeAdaptive, validatePolicy, type AdaptivePolicy } from '../younger/policy';
import type { Profile, Session } from '../engine/types';
export interface Sql {
 execSync(sql:string):unknown; runSync(sql:string,...params:(string|number|null)[]):unknown;
 getAllSync<T>(sql:string,...params:(string|number|null)[]):T[];withTransactionSync(task:()=>void):void;
}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nonnegative=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export const playerKey=(name:string,age:string)=>`${name.trim().toLowerCase()}__${age.trim()}`;
export function validProfile(v:unknown):v is Profile{return object(v)&&typeof v.key==='string'&&typeof v.name==='string'&&v.name.trim().length>0&&typeof v.age==='string'&&typeof v.created_at==='string'&&object(v.progress);}
export function validSession(v:unknown):v is Session{
 if(!object(v)||typeof v.id!=='string'||typeof v.playerKey!=='string'||!['numbers','objects','pyramid'].includes(v.category as string)||!allowedModes(v.category as Category).includes(v.mode as Mode))return false;
 if(!['running','completed','lives','exited','reset','interrupted','imported'].includes(v.status as string)||typeof v.started_at!=='string'||typeof v.ended_at!=='string')return false;
 if(!['score','stars','lives','starting_level','highest_level_reached','stopped_level','stopped_grid_size','game_duration_ms','wall_duration_ms','rounds_played','rounds_correct'].every(k=>nonnegative(v[k])))return false;
 if(!object(v.progress)||!['levelIndex','tier','completed'].every(k=>nonnegative((v.progress as Record<string,unknown>)[k])))return false;
 if(v.category==='pyramid'){
  if(v.mode!=='adaptive'||v.experience!=='younger'||!object(v.adaptive_policy)||!object(v.adaptive_progress)||typeof v.adaptive_policy_version!=='string')return false;
  try{validatePolicy(v.adaptive_policy as unknown as AdaptivePolicy);}catch{return false;}
  if(v.adaptive_policy.version!==v.adaptive_policy_version||v.adaptive_progress.version!==v.adaptive_policy_version)return false;
 }
 if(!Array.isArray(v.level_history)||!Array.isArray(v.lapses))return false;
 if(!v.level_history.every(r=>object(r)&&nonnegative(r.level)&&typeof r.correct==='boolean'&&nonnegative(r.response_time_ms)&&typeof r.effective_mode==='string'&&['expected_sequence','shown_sequence','player_sequence'].every(k=>Array.isArray(r[k]))))return false;
 if(!v.lapses.every(l=>object(l)&&nonnegative(l.duration_ms)&&typeof l.started_at==='string'))return false;
 return v.rounds_played===v.level_history.length&&v.rounds_correct===v.level_history.filter(r=>r.correct).length;
}
export class Repository{
 warnings:string[]=[];
 constructor(readonly db:Sql,readonly owner='legacy-unclaimed'){
  if(!owner||owner.includes('::'))throw new Error('Invalid account identifier.');
  db.execSync('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  const version=db.getAllSync<{user_version:number}>('PRAGMA user_version')[0].user_version;
  if(version>2)throw new Error('This database was created by a newer app. Update the app; data has been preserved.');
  db.withTransactionSync(()=>{
   db.execSync("CREATE TABLE IF NOT EXISTS profiles(key TEXT PRIMARY KEY,body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,player TEXT NOT NULL REFERENCES profiles(key) ON DELETE CASCADE,body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);");
   if(!db.getAllSync<{name:string}>('PRAGMA table_info(profiles)').some(c=>c.name==='owner'))db.execSync("ALTER TABLE profiles ADD COLUMN owner TEXT NOT NULL DEFAULT 'legacy-unclaimed';");
   db.execSync('CREATE INDEX IF NOT EXISTS profiles_owner ON profiles(owner);PRAGMA user_version=2;');
  });
 }
 private key(raw:string){return this.owner==='legacy-unclaimed'?raw:this.owner+'::'+raw;}
 profiles(){
  const result:Profile[]=[];
  for(const r of this.db.getAllSync<{key:string;body:string}>('SELECT key,body FROM profiles WHERE owner=? ORDER BY rowid',this.owner)){
   try{const p:unknown=JSON.parse(r.body);if(!validProfile(p)||p.key!==r.key)throw new Error();result.push(p);}catch{this.warn('profiles');}
  }return result;
 }
 private warn(table:string){const m=`An unreadable ${table} record was preserved in the database and omitted. Export a raw backup before repair.`;if(!this.warnings.includes(m))this.warnings.push(m);}
 sessions(key?:string){
  const result:Session[]=[];
  for(const r of this.db.getAllSync<{id:string;player:string;body:string}>('SELECT s.id,s.player,s.body FROM sessions s JOIN profiles p ON p.key=s.player WHERE p.owner=? ORDER BY s.rowid',this.owner)){
   try{const s:unknown=JSON.parse(r.body);if(!validSession(s)||s.id!==r.id||s.playerKey!==r.player)throw new Error();if(!key||s.playerKey===key)result.push(s);}catch{this.warn('sessions');}
  }return result;
 }
 createPlayer(name:string,age:string,allowUnknownAge=false){
  if(!name.trim()||name.trim().length>80||(!(allowUnknownAge && age === '') && (!/^\d{1,3}$/.test(age)||+age<1||+age>120)))throw new Error('Enter a name and an age from 1 to 120.');
  const key=this.key(playerKey(name,age)),existing=this.profiles().find(p=>p.key===key);
  if(!existing&&this.db.getAllSync('SELECT body FROM profiles WHERE key=?',key).length)throw new Error('This player record is unavailable and has been preserved. Use a different name.');
  const profile:Profile=existing?{...existing,name:name.trim()}:{key,name:name.trim(),age,created_at:new Date().toISOString(),progress:{}};
  this.db.runSync('INSERT INTO profiles(key,body,owner) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body',key,JSON.stringify(profile),this.owner);
  this.setting('lastPlayer',key);return profile;
 }
 setting(key:string,value?:string):string|undefined{
  const scoped=this.key(key);
  if(value!==undefined)this.db.runSync('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',scoped,value);
  return this.db.getAllSync<{value:string}>('SELECT value FROM settings WHERE key=?',scoped)[0]?.value;
 }
 save(session:Session){
  if(!validSession(session))throw new Error('Session validation failed; existing records were preserved.');
  const profile=this.profiles().find(p=>p.key===session.playerKey);if(!profile)throw new Error('Player record is unavailable; session could not be saved.');
  const existing=this.db.getAllSync<{body:string;player:string}>('SELECT body,player FROM sessions WHERE id=?',session.id)[0];
  if(existing){if(existing.player!==session.playerKey)throw new Error('Session belongs to another player.');const old=JSON.parse(existing.body) as Session;if(old.status!=='running')return;}
  if(session.category==='pyramid'){if(!session.development)profile.adaptive=normalizeAdaptive(session.adaptive_progress,session.adaptive_policy);}
  else profile.progress[`${session.category}:${session.mode}${session.development?':development':''}`]=normalizeProgress(session.progress,session.category);
  this.db.withTransactionSync(()=>{
   this.db.runSync('INSERT INTO sessions(id,player,body) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',session.id,session.playerKey,JSON.stringify(session));
   this.db.runSync('UPDATE profiles SET body=? WHERE key=? AND owner=?',JSON.stringify(profile),profile.key,this.owner);
  });
 }
 recoverInterrupted(){let count=0;for(const s of this.sessions())if(s.status==='running'){this.save({...s,status:'interrupted'});count++;}return count;}
 deletePlayer(key:string){this.db.withTransactionSync(()=>{this.db.runSync('DELETE FROM profiles WHERE key=? AND owner=?',key,this.owner);if(this.setting('lastPlayer')===key)this.setting('lastPlayer','');});}
 backup(){return JSON.stringify({format:'cognitiveaid-mobile',version:2,owner:this.owner,exported_at:new Date().toISOString(),profiles:this.db.getAllSync('SELECT key,body FROM profiles WHERE owner=?',this.owner),sessions:this.db.getAllSync('SELECT s.id,s.player,s.body FROM sessions s JOIN profiles p ON p.key=s.player WHERE p.owner=?',this.owner)},null,2);}
 restore(text:string){
  const data:unknown=JSON.parse(text);
  if(!object(data)||data.format!=='cognitiveaid-mobile'||![1,2].includes(data.version as number)||!Array.isArray(data.profiles)||!Array.isArray(data.sessions))throw new Error('Choose a version 1 or 2 Cognitive Aid mobile backup.');
  if(data.version===2&&data.owner!==this.owner)throw new Error('This backup belongs to a different account.');
  const remap=new Map<string,string>();
  const profiles=data.profiles.map(r=>{
   if(!object(r)||typeof r.body!=='string')throw new Error('Malformed backup profile.');const p:unknown=JSON.parse(r.body);
   if(!validProfile(p)||p.key!==r.key)throw new Error('Malformed backup profile.');
   if(data.version===2&&this.owner!=='legacy-unclaimed'&&!p.key.startsWith(this.owner+'::'))throw new Error('Backup contains another account’s player.');
   const key=data.version===1?this.key(playerKey(p.name,p.age)):p.key;remap.set(p.key,key);return {...p,key};
  });
  const sessions=data.sessions.map(r=>{
   if(!object(r)||typeof r.body!=='string')throw new Error('Malformed backup session.');const s:unknown=JSON.parse(r.body);
   if(!validSession(s)||s.id!==r.id||s.playerKey!==r.player)throw new Error('Malformed backup session.');
   const player=remap.get(s.playerKey);if(!player)throw new Error('Backup contains a session with no player.');
   return {...s,playerKey:player,id:data.version===1&&this.owner!=='legacy-unclaimed'?this.key(s.id):s.id,status:s.status==='running'?'interrupted' as const:s.status};
  });
  this.db.withTransactionSync(()=>{
   for(const p of profiles){const old=this.db.getAllSync<{owner:string}>('SELECT owner FROM profiles WHERE key=?',p.key)[0];if(old&&old.owner!==this.owner)throw new Error('Player belongs to another account.');this.db.runSync('INSERT OR IGNORE INTO profiles(key,body,owner) VALUES (?,?,?)',p.key,JSON.stringify(p),this.owner);}
   for(const s of sessions){const old=this.db.getAllSync<{player:string}>('SELECT player FROM sessions WHERE id=?',s.id)[0];if(old&&old.player!==s.playerKey)throw new Error('Session belongs to another account.');this.db.runSync('INSERT OR IGNORE INTO sessions(id,player,body) VALUES (?,?,?)',s.id,s.playerKey,JSON.stringify(s));}
  });
 }
}
