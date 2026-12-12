import {test,expect,jest} from '@jest/globals';
import {AccountManager,OnlineError,authOrigin} from '../src/data/AccountManager';
const now=1700000000000;
const session={user:{id:'account-a',email:'a@example.test',name:'Sam',age:8,guardian:true,hasPassword:true},accessToken:'a',refreshToken:'r',accessExpiresAt:now+900000,offlineUntil:now+30*86400000};
function setup(){
 const data=new Map<string,string>();const store={get:async(k:string)=>data.get(k)??null,set:async(k:string,v:string)=>{data.set(k,v);},remove:async(k:string)=>{data.delete(k);}};
 const request=jest.fn<typeof fetch>(),manager=new AccountManager(store,request,()=>now);return {manager,data,request,store};
}
const ok=(body:unknown,status=200)=>({ok:status<400,status,json:async()=>body} as Response);
test('production requires HTTPS and development permits only explicit local hosts',()=>{expect(authOrigin('https://a.test/')).toBe('https://a.test');for(const url of ['http://a.test','https://u:p@a.test','https://a.test/path'])expect(()=>authOrigin(url)).toThrow();expect(authOrigin('http://127.0.0.1:4000',true)).toBe('http://127.0.0.1:4000');});
test('registration and login use password endpoints and never store the password or recovery key',async()=>{
 const h=setup();await h.manager.configure('https://a.test');h.request.mockResolvedValueOnce(ok({...session,recoveryCode:'f'.repeat(64)}));
 const result=await h.manager.register('a@example.test','secret password',{name:'Sam',age:8,guardian:true});
 expect(JSON.parse(h.request.mock.calls[0][1]!.body as string)).toEqual({email:'a@example.test',password:'secret password',name:'Sam',age:8,guardian:true});
 expect(h.request.mock.calls[0][0]).toBe('https://a.test/v1/register');expect(result.recoveryCode).toHaveLength(64);
 const saved=h.data.get('cognitiveaid.account.v1')!;expect(saved).not.toContain('secret password');expect(saved).not.toContain('recoveryCode');
 await h.manager.logout();h.request.mockResolvedValueOnce(ok(session));await h.manager.login('a@example.test','secret password');expect(h.request.mock.calls.at(-1)?.[0]).toBe('https://a.test/v1/login');
});
test('previous login supports offline restart, expiration and explicit sign-out',async()=>{
 const h=setup();await h.manager.configure('https://a.test');h.request.mockResolvedValueOnce(ok(session));await h.manager.login('a@example.test','secret password');h.request.mockRejectedValue(new TypeError('offline'));
 const reopened=new AccountManager(h.store,h.request,()=>now);expect((await reopened.restore())?.user.id).toBe('account-a');
 await reopened.logout();expect(reopened.session).toBeNull();expect(h.data.has('cognitiveaid.account.v1')).toBe(false);
 h.data.set('cognitiveaid.account.v1',JSON.stringify({...session,origin:'https://a.test',offlineUntil:now}));expect(await h.manager.restore()).toBeNull();
});
test('wrong credentials never authenticate; revoked tokens and origin changes lock cached data',async()=>{
 const h=setup();await h.manager.configure('https://a.test');h.request.mockResolvedValueOnce(ok({error:'Email or password is incorrect.'},401));
 await expect(h.manager.login('a@example.test','wrong password')).rejects.toThrow('incorrect');expect(h.manager.session).toBeNull();
 h.request.mockResolvedValueOnce(ok(session));await h.manager.login('a@example.test','secret password');h.request.mockResolvedValueOnce(ok({error:'Sign in again'},401));expect(await h.manager.restore()).toBeNull();
 h.data.set('cognitiveaid.account.v1',JSON.stringify({...session,origin:'https://evil.test'}));expect(await h.manager.restore()).toBeNull();
});
test('unavailable network does not create a fresh login and short passwords are rejected locally',async()=>{
 const h=setup();await h.manager.configure('https://a.test');await expect(h.manager.login('a@example.test','short')).rejects.toThrow('8 to 128');expect(h.request).not.toHaveBeenCalled();
 h.request.mockRejectedValue(new TypeError('offline'));await expect(h.manager.login('a@example.test','secret password')).rejects.toBeInstanceOf(OnlineError);expect(h.manager.session).toBeNull();
});
test('password recovery uses a saved key without email and does not persist that key',async()=>{
 const h=setup();await h.manager.configure('https://a.test');h.request.mockResolvedValueOnce(ok({...session,recoveryCode:'e'.repeat(64)}));await h.manager.recover('a@example.test','f'.repeat(64),'replacement password');
 expect(h.request.mock.calls[0][0]).toBe('https://a.test/v1/recover');expect(h.data.get('cognitiveaid.account.v1')).not.toContain('recoveryCode');
});
