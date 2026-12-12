import {pbkdf2Async} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,hexToBytes,utf8ToBytes} from '@noble/hashes/utils.js';
import type {Account,AccountStore,LoginSession} from './AccountManager';
import {isYounger} from '../config/experience';

export const DEVICE_ORIGIN='device-local:v1';
const SESSION='cognitiveaid.local.session.v1';
const ITERATIONS=600000;
interface Credential{
 version:1;user:Account;salt:string;hash:string;iterations:number;recoveryHash:string;
 failures:number;blockedUntil:number;revision:number;
}
interface SavedSession{session:LoginSession;revision:number}
const keyFor=(email:string)=>'cognitiveaid.local.account.v1.'+bytesToHex(sha256(utf8ToBytes(email)));
const equal=(a:string,b:string)=>{let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;};
function emailAddress(value:string){
 const email=value.trim().toLowerCase();
 if(utf8ToBytes(email).length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Enter a valid email address.');
 return email;
}
function passwordInput(password:string){if(password.length<8||password.length>128)throw new Error('Use a password of 8 to 128 characters.');}
export class LocalAccountManager{
 readonly origin=DEVICE_ORIGIN;
 session:LoginSession|null=null;
 private busy=false;
 constructor(private store:AccountStore,private random:(n:number)=>Promise<Uint8Array>,private uuid:()=>string,private now=Date.now,private derivePassword?: (password:string,salt:string,iterations:number)=>Promise<string>){}
 async configure(origin:string){if(origin&&origin!==DEVICE_ORIGIN)throw new Error('Choose an online account to use a server.');}
 private async exclusive<T>(work:()=>Promise<T>){
  if(this.busy)throw new Error('Please wait for the current account operation.');
  this.busy=true;try{return await work();}finally{this.busy=false;}
 }
 private async credential(email:string){
  const raw=await this.store.get(keyFor(email));if(!raw)return null;
  let c:Credential;
  try{
   c=JSON.parse(raw);
   if(c.version!==1||c.user?.email!==email||!c.user.id||c.user.hasPassword!==true||c.iterations!==ITERATIONS||!/^[a-f0-9]{32}$/.test(c.salt)||!/^[a-f0-9]{64}$/.test(c.hash)||!/^[a-f0-9]{64}$/.test(c.recoveryHash)||!Number.isInteger(c.revision)||c.revision<1||!Number.isFinite(c.failures)||!Number.isFinite(c.blockedUntil))throw new Error();
  }catch{throw new Error('This saved account cannot be read. Its data has been preserved.');}
  return c;
 }
 private async derive(password:string,salt:string){
  if(this.derivePassword)return this.derivePassword(password,salt,ITERATIONS);
  return bytesToHex(await pbkdf2Async(sha256,password,hexToBytes(salt),{c:ITERATIONS,dkLen:32,asyncTick:8}));
 }
 private blocked(c:Credential){if(c.blockedUntil>this.now())throw new Error('Too many attempts. Try again in '+Math.ceil((c.blockedUntil-this.now())/1000)+' seconds.');}
 private async failure(c:Credential):Promise<never>{
  c.failures++;c.blockedUntil=this.now()+(c.failures>=5?Math.min(300000,1000*2**Math.min(c.failures,18)):0);
  await this.store.set(keyFor(c.user.email),JSON.stringify(c));
  throw new Error('Email, password or recovery key is incorrect.');
 }
 private async signIn(c:Credential){
  const now=this.now(),session:LoginSession={user:c.user,origin:this.origin,accessToken:bytesToHex(await this.random(32)),refreshToken:bytesToHex(await this.random(32)),accessExpiresAt:now+15*60000,offlineUntil:now+30*86400000};
  await this.store.set(SESSION,JSON.stringify({session,revision:c.revision} satisfies SavedSession));
  this.session=session;return session;
 }
 async restore(_defaultOrigin=''){
  this.session=null;
  const raw=await this.store.get(SESSION);if(!raw)return null;
  try{
   const saved=JSON.parse(raw) as SavedSession;
   if(saved.session.origin!==this.origin||!Number.isFinite(saved.session.offlineUntil)||saved.session.offlineUntil<=this.now())throw new Error();
   const email=emailAddress(saved.session.user.email),c=await this.credential(email);
   if(!c||c.user.id!==saved.session.user.id||c.revision!==saved.revision)throw new Error();
   this.session={...saved.session,user:c.user};
  }catch{await this.store.remove(SESSION);}
  return this.session;
 }
 async register(rawEmail:string,password:string,registration:{name:string;age:number;guardian:boolean}){
  const email=emailAddress(rawEmail);passwordInput(password);
  const name=registration.name.trim(),age=registration.age;
  if(!name||name.length>80||utf8ToBytes(name).length>240||!Number.isInteger(age)||age<1||age>120)throw new Error('Enter a name and an age from 1 to 120.');
  if(isYounger(age)&&!registration.guardian)throw new Error('A parent or guardian must manage this younger player using their email.');
  return this.exclusive(async()=>{
   if(await this.store.get(keyFor(email)))throw new Error('An account already uses this email on this phone. Log in or reset its password.');
   const salt=bytesToHex(await this.random(16)),recoveryCode=bytesToHex(await this.random(32));
   const c:Credential={version:1,user:{id:this.uuid(),email,name,age,guardian:registration.guardian,hasPassword:true},salt,hash:await this.derive(password,salt),iterations:ITERATIONS,recoveryHash:bytesToHex(sha256(utf8ToBytes(recoveryCode))),failures:0,blockedUntil:0,revision:1};
   await this.store.set(keyFor(email),JSON.stringify(c));
   return {...await this.signIn(c),recoveryCode};
  });
 }
 async login(rawEmail:string,password:string){return this.checkPassword(rawEmail,password,c=>this.signIn(c));}
 async verifyForImport(rawEmail:string,password:string){return this.checkPassword(rawEmail,password,async c=>c.user);}
 private async checkPassword<T>(rawEmail:string,password:string,accept:(c:Credential)=>Promise<T>){
  const email=emailAddress(rawEmail);passwordInput(password);
  return this.exclusive(async()=>{
   const c=await this.credential(email);
   if(!c)throw new Error('No account with this email is saved on this phone. Choose Create an account.');
   this.blocked(c);
   if(!equal(await this.derive(password,c.salt),c.hash))return this.failure(c);
   c.failures=0;c.blockedUntil=0;await this.store.set(keyFor(email),JSON.stringify(c));
   return accept(c);
  });
 }
 async recover(rawEmail:string,recoveryCode:string,password:string){
  const email=emailAddress(rawEmail);passwordInput(password);
  return this.exclusive(async()=>{
   const c=await this.credential(email);if(!c)throw new Error('Email, password or recovery key is incorrect.');
   this.blocked(c);
   if(!equal(bytesToHex(sha256(utf8ToBytes(recoveryCode.trim().toLowerCase()))),c.recoveryHash))return this.failure(c);
   const next=bytesToHex(await this.random(32));c.salt=bytesToHex(await this.random(16));c.hash=await this.derive(password,c.salt);c.recoveryHash=bytesToHex(sha256(utf8ToBytes(next)));c.revision++;c.failures=0;c.blockedUntil=0;
   await this.store.set(keyFor(email),JSON.stringify(c));
   return {...await this.signIn(c),recoveryCode:next};
  });
 }
 async setPassword(_password:string):Promise<LoginSession&{recoveryCode:string}>{throw new Error('This phone account already has a password. Use password recovery.');}
 async renew(){return this.restore();}
 async clear(){this.session=null;await this.store.remove(SESSION);}
 async logout(){await this.clear();}
}
