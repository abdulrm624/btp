import {AccountManager,type AccountStore} from './AccountManager';
import {LocalAccountManager,DEVICE_ORIGIN} from './LocalAccountManager';
const MODE='cognitiveaid.account.mode.v2';
export class AccountAccess{
 private mode:'local'|'remote'='local';
 constructor(private store:AccountStore,private local:LocalAccountManager,private remote:AccountManager){}
 get isLocal(){return this.mode==='local';}
 get origin(){return this.current.origin;}
 get session(){return this.current.session;}
 private get current(){return this.isLocal?this.local:this.remote;}
 async restore(defaultOrigin=''){
  const saved=await this.store.get(MODE);
  // Preserve access to existing online accounts and their result namespaces.
  this.mode=saved==='remote'||(!saved&&await this.store.get('cognitiveaid.account.v1'))?'remote':'local';
  return this.current.restore(defaultOrigin);
 }
 async configure(origin:string){
  const local=!origin||origin===DEVICE_ORIGIN;
  if(this.session&&origin!==this.origin)throw new Error('Sign out before switching accounts.');
  if(local)await this.local.configure(DEVICE_ORIGIN);else await this.remote.configure(origin);
  await this.store.set(MODE,local?'local':'remote');this.mode=local?'local':'remote';
 }
 register(email:string,password:string,registration:{name:string;age:number;guardian:boolean}){return this.current.register(email,password,registration);}
 login(email:string,password:string){return this.current.login(email,password);}
 recover(email:string,recoveryCode:string,password:string){return this.current.recover(email,recoveryCode,password);}
 setPassword(password:string){return this.current.setPassword(password);}
 renew(){return this.current.renew();}
 clear(){return this.current.clear();}
 logout(){return this.current.logout();}
}
