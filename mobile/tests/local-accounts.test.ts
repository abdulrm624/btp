import {test,expect,jest} from '@jest/globals';
import {LocalAccountManager,DEVICE_ORIGIN} from '../src/data/LocalAccountManager';
import {AccountAccess} from '../src/data/AccountAccess';
import type {AccountStore,AccountManager} from '../src/data/AccountManager';
jest.setTimeout(120000);
function harness(){
 const values=new Map<string,string>();let tick=0,now=1700000000000;
 const store:AccountStore={get:async key=>values.get(key)??null,set:async(key,value)=>{values.set(key,value);},remove:async key=>{values.delete(key);}};
 const random=async(n:number)=>new Uint8Array(n).fill(++tick),uuid=()=> 'local-'+(++tick);
 const create=()=>new LocalAccountManager(store,random,uuid,()=>now);
 return {values,store,create,manager:create(),advance:(ms:number)=>{now+=ms;}};
}
const profile={name:'Sam',age:8,guardian:true};
const password='private local password';
test('create account and log in without fetch or any server; only salted verifiers are stored',async()=>{
 const h=harness(),created=await h.manager.register(' Parent@Example.Test ',password,profile);
 expect(created.origin).toBe(DEVICE_ORIGIN);expect(created.user.email).toBe('parent@example.test');
 const stored=[...h.values.values()].join('');
 expect(stored).not.toContain(password);expect(stored).not.toContain(created.recoveryCode);expect(stored).toContain('"iterations":600000');
 const reopened=h.create();expect((await reopened.restore())?.user.id).toBe(created.user.id);
 await reopened.logout();expect(await h.create().restore()).toBeNull();
 await expect(reopened.login('parent@example.test','wrong password')).rejects.toThrow('incorrect');
 expect((await reopened.login('parent@example.test',password)).user.id).toBe(created.user.id);
 await expect(reopened.register('parent@example.test',password,profile)).rejects.toThrow('already');
});
test('accounts have separate IDs, salts and sessions even with the same password',async()=>{
 const h=harness(),a=await h.manager.register('a@example.test',password,profile);await h.manager.logout();
 const b=await h.manager.register('b@example.test',password,{name:'Lee',age:12,guardian:false});
 expect(a.user.id).not.toBe(b.user.id);expect(h.manager.session?.user.email).toBe('b@example.test');
 const records=[...h.values.entries()].filter(([k])=>k.includes('.account.v1.')).map(([,v])=>JSON.parse(v));
 expect(records[0].salt).not.toBe(records[1].salt);expect(records[0].hash).not.toBe(records[1].hash);
 await h.manager.logout();expect((await h.manager.login('a@example.test',password)).user.id).toBe(a.user.id);
});
test('recovery changes the password and key, retains account identity and rejects stale cached sessions',async()=>{
 const h=harness(),a=await h.manager.register('a@example.test',password,profile),oldSession=h.values.get('cognitiveaid.local.session.v1')!;
 const changed=await h.manager.recover('a@example.test',a.recoveryCode,'new private password');
 expect(changed.user.id).toBe(a.user.id);expect(changed.recoveryCode).not.toBe(a.recoveryCode);
 await expect(h.manager.login('a@example.test',password)).rejects.toThrow('incorrect');
 await expect(h.manager.recover('a@example.test',a.recoveryCode,'third private password')).rejects.toThrow('incorrect');
 h.values.set('cognitiveaid.local.session.v1',oldSession);expect(await h.create().restore()).toBeNull();
 expect((await h.manager.login('a@example.test','new private password')).user.id).toBe(a.user.id);
});
test('invalid registration and damaged records do not create or replace an account',async()=>{
 const h=harness();
 for(const bad of [{name:''},{age:0},{age:121},{guardian:false}])await expect(h.manager.register('a@example.test',password,{...profile,...bad})).rejects.toThrow();
 await expect(h.manager.register('invalid',password,profile)).rejects.toThrow('valid email');
 await expect(h.manager.register('a@example.test','short',profile)).rejects.toThrow('8 to 128');
 expect(h.values.size).toBe(0);
 await h.manager.register('a@example.test',password,profile);await h.manager.logout();
 const key=[...h.values.keys()].find(k=>k.includes('.account.v1.'))!;h.values.set(key,'{damaged');
 await expect(h.manager.login('a@example.test',password)).rejects.toThrow('preserved');expect(h.values.get(key)).toBe('{damaged');
 expect(await h.create().restore()).toBeNull();
});
test('bad guesses have a persisted cooldown and expired remembered login can be unlocked offline',async()=>{
 const h=harness();await h.manager.register('a@example.test',password,profile);await h.manager.logout();
 for(let i=0;i<5;i++)await expect(h.manager.login('a@example.test','wrong password')).rejects.toThrow('incorrect');
 await expect(h.create().login('a@example.test',password)).rejects.toThrow('Too many attempts');
 h.advance(32001);await h.manager.login('a@example.test',password);h.advance(30*86400000);
 expect(await h.create().restore()).toBeNull();expect((await h.manager.login('a@example.test',password)).user.email).toBe('a@example.test');
});
test('failed session writes never expose an authenticated user',async()=>{
 const h=harness(),original=h.store.set;h.store.set=async(key,value)=>{if(key==='cognitiveaid.local.session.v1')throw new Error('storage unavailable');await original(key,value);};
 await expect(h.manager.register('a@example.test',password,profile)).rejects.toThrow('storage unavailable');expect(h.manager.session).toBeNull();
 h.store.set=original;expect((await h.manager.login('a@example.test',password)).user.email).toBe('a@example.test');
});
test('new installations choose phone-local accounts despite an old service-address setting',async()=>{
 const h=harness();h.values.set('cognitiveaid.origin.v1','https://unreachable.example.test');
 const remote={origin:'https://unreachable.example.test',session:null,restore:jest.fn()} as unknown as AccountManager;
 const access=new AccountAccess(h.store,h.manager,remote);
 expect(await access.restore()).toBeNull();expect(access.isLocal).toBe(true);expect(access.origin).toBe(DEVICE_ORIGIN);expect(remote.restore).not.toHaveBeenCalled();
});
test('an existing online session retains its original account and result namespace',async()=>{
 const h=harness();h.values.set('cognitiveaid.account.v1','existing-session');
 const restore=jest.fn<()=>Promise<null>>().mockResolvedValue(null),remote={origin:'https://old.example.test',session:null,restore} as unknown as AccountManager;
 const access=new AccountAccess(h.store,h.manager,remote);await access.restore();expect(access.isLocal).toBe(false);expect(access.origin).toBe('https://old.example.test');expect(restore).toHaveBeenCalled();
 await access.configure(DEVICE_ORIGIN);expect(access.isLocal).toBe(true);expect(h.values.get('cognitiveaid.account.v1')).toBe('existing-session');
});
