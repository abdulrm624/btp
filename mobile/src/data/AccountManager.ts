import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils.js';
export const accountOwner=(origin:string,id:string)=>bytesToHex(sha256(utf8ToBytes(origin+'|'+id)));
export interface Account { id:string; email:string; name:string; age:number; guardian:boolean; hasPassword?:boolean }
export interface LoginSession { user:Account; accessToken:string; refreshToken:string; accessExpiresAt:number; offlineUntil:number; origin:string }
export interface AccountStore {get(key:string):Promise<string|null>;set(key:string,value:string):Promise<void>;remove(key:string):Promise<void>}
export class OnlineError extends Error {}
const KEY='cognitiveaid.account.v1', ORIGIN='cognitiveaid.origin.v1';
export function authOrigin(value:string,development=false) {
  const url=new URL(value.trim());
  if(url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname))throw new Error('Use the service origin only, for example https://accounts.example.org.');
  if(url.protocol!=='https:'&&!(development&&url.protocol==='http:'&&['localhost','127.0.0.1','10.0.2.2'].includes(url.hostname)))throw new Error('The account service requires HTTPS.');
  return url.origin;
}
export class AccountManager {
  session:LoginSession|null=null; origin='';
  constructor(private store:AccountStore,private request:typeof fetch=fetch,private now=Date.now,private development=false){}
  async configure(value:string){if(this.session)throw new Error('Sign out before changing services.');this.origin=authOrigin(value,this.development);await this.store.set(ORIGIN,this.origin);}
  private async api(path:string,body?:unknown,token?:string){
    if(!this.origin)throw new Error('Enter your self-hosted account service address.');
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
    try {
      const res=await this.request(this.origin+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:abort.signal});
      const data=await res.json();
      if(!res.ok){if(res.status>=500)throw new OnlineError('The account service is temporarily unavailable.');const e=new Error(data.error||'Account request failed.') as Error&{status?:number};e.status=res.status;throw e;}return data;
    }catch(e){if(e instanceof OnlineError||e instanceof Error&&'status' in e)throw e;throw new OnlineError('Unable to reach the account service. Check your connection and service address.');}
    finally{clearTimeout(timer);}
  }
  async restore(defaultOrigin=''){
    this.origin=await this.store.get(ORIGIN)||defaultOrigin;
    if(this.origin)this.origin=authOrigin(this.origin,this.development);
    const raw=await this.store.get(KEY);if(!raw)return null;
    try{
      const s=JSON.parse(raw) as LoginSession;
      if(s.origin!==this.origin||!s.user?.id||!s.user.email||!s.refreshToken||!s.accessToken||!Number.isFinite(s.offlineUntil)||s.offlineUntil<=this.now())throw new Error();
      this.session=s;
    }catch{await this.store.remove(KEY);return null;}
    try{await this.renew();}catch(e){if(!(e instanceof OnlineError)){await this.clear();return null;}}
    return this.session;
  }
  async register(email:string,password:string,registration:{name:string;age:number;guardian:boolean}){
    this.validatePassword(password);
    return this.withRecovery(await this.api('/v1/register',{email,password,...registration}));
  }
  async login(email:string,password:string){
    this.validatePassword(password);
    return this.accept(await this.api('/v1/login',{email,password}));
  }
  async recover(email:string,recoveryCode:string,password:string){
    this.validatePassword(password);
    if(!/^[a-fA-F0-9]{64}$/.test(recoveryCode.trim()))throw new Error('Enter your saved 64-character recovery key.');
    return this.withRecovery(await this.api('/v1/recover',{email,recoveryCode:recoveryCode.trim(),password}));
  }
  async setPassword(password:string){
    this.validatePassword(password);
    if(!this.session)throw new Error('Sign in first.');
    return this.withRecovery(await this.api('/v1/password',{password},this.session.accessToken));
  }
  private validatePassword(password:string){if(password.length<8||password.length>128)throw new Error('Use a password of 8 to 128 characters.');}
  private async withRecovery(data:Omit<LoginSession,'origin'>&{recoveryCode:string}){
    const session=await this.accept(data);
    return {...session,recoveryCode:data.recoveryCode};
  }  private async accept(data:Omit<LoginSession,'origin'>){
    if(!data.user?.id||!data.accessToken||!data.refreshToken||!Number.isFinite(data.accessExpiresAt)||!Number.isFinite(data.offlineUntil)||data.offlineUntil<=this.now())throw new Error('Invalid account service response.');
    const session:LoginSession={user:data.user,accessToken:data.accessToken,refreshToken:data.refreshToken,accessExpiresAt:data.accessExpiresAt,offlineUntil:data.offlineUntil,origin:this.origin};
    await this.store.set(KEY,JSON.stringify(session));this.session=session;return session;
  }
  async renew(){if(!this.session)return null;return this.accept(await this.api('/v1/refresh',{refreshToken:this.session.refreshToken}));}
  async clear(){this.session=null;await this.store.remove(KEY);}
  async logout(){const token=this.session?.refreshToken;await this.clear();if(token)try{await this.api('/v1/logout',{refreshToken:token});}catch{/* Local sign-out succeeds offline; remote token expires or recovery revokes it. */}}
}
