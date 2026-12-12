import {DEVICE_ORIGIN} from '../data/LocalAccountManager';
import React,{createContext,useContext,useEffect,useState} from 'react';
import {AppState,Text,TextInput,Switch,View} from 'react-native';
import {accounts} from '../data/accountNative';
import type {Account} from '../data/AccountManager';
import {isYounger} from '../config/experience';
import {Action,Body,Page,Panel,s,Title} from './common';
const Context=createContext<{user:Account;logout():Promise<void>}|null>(null);
export function useAccount(){const value=useContext(Context);if(!value)throw new Error('Sign in first.');return value;}
export function AccountGate({children}:{children:(user:Account)=>React.ReactNode}){
 const [loading,setLoading]=useState(true),[user,setUser]=useState<Account|null>(null),[error,setError]=useState('');
 const [origin,setOrigin]=useState(''),[serverSettings,setServerSettings]=useState(false),[purpose,setPurpose]=useState<'login'|'register'|'recover'>('login');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[age,setAge]=useState(''),[guardian,setGuardian]=useState(false),[recovery,setRecovery]=useState(''),[newRecovery,setNewRecovery]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const fallback=process.env.EXPO_PUBLIC_AUTH_API_URL||(__DEV__?'http://127.0.0.1:4000':'');
  accounts.restore(fallback).then(session=>{setUser(session?.user??null);setOrigin(accounts.origin);setServerSettings(!accounts.origin);}).catch(e=>setError(e.message)).finally(()=>setLoading(false));
 },[]);
 useEffect(()=>{
  const check=()=>{if(accounts.session&&accounts.session.offlineUntil<=Date.now()){void accounts.clear().finally(()=>setUser(null));}};
  const timer=setInterval(check,30000),sub=AppState.addEventListener('change',state=>{if(state==='active')check();});
  return()=>{clearInterval(timer);sub.remove();};
 },[]);
 function clearFields(){setEmail('');setPassword('');setName('');setAge('');setGuardian(false);setRecovery('');setNewRecovery('');setPurpose('login');}
 async function logout(){setLoading(true);setUser(null);setError('');try{await accounts.logout();}catch(e){setError(String(e));}finally{clearFields();setLoading(false);}}
 async function submit(){
  setBusy(true);setError('');
  try{
   let result;
   if(user?.hasPassword===false)result=await accounts.setPassword(password);
   else{
    await accounts.configure(origin);
    result=purpose==='register'?await accounts.register(email,password,{name,age:Number(age),guardian}):purpose==='recover'?await accounts.recover(email,recovery,password):await accounts.login(email,password);
   }
   setPassword('');setRecovery('');setUser(result.user);
   if('recoveryCode' in result&&typeof result.recoveryCode==='string')setNewRecovery(result.recoveryCode);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 if(loading)return <Page><Title>Opening Cognitive Aid…</Title></Page>;
 if(newRecovery)return <Page><Title>Account ready</Title><Panel><Body>Save this recovery key somewhere private. Use it to reset a forgotten password. No email verification is required.</Body><Text selectable accessibilityLabel="New account recovery key" style={s.value}>{newRecovery}</Text><Action title="Continue to app" onPress={()=>setNewRecovery('')}/></Panel></Page>;
 if(user&&user.hasPassword!==false)return <Context.Provider value={{user,logout}}>{children(user)}</Context.Provider>;
 const localOnly=accounts.isLocal===true;
 const migration=user?.hasPassword===false;
 const newPassword=purpose!=='login'||migration;
 return <Page><Title subtitle="Your results stay on this device">Cognitive Aid</Title>
 <Panel><Title>{migration?'Set your password':purpose==='register'?'Create an account':purpose==='recover'?'Reset password':'Sign in'}</Title>
 {migration?<Body>Your existing account and results are preserved. Choose a password to use the new sign-in.</Body>:<>
 {purpose==='register'&&<><Text style={s.label}>Player name</Text><TextInput accessibilityLabel="Registration name" style={s.input} value={name} onChangeText={setName} maxLength={80}/><Text style={s.label}>Player age</Text><TextInput accessibilityLabel="Registration age" style={s.input} value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3}/></>}
 <Text style={s.label}>{purpose==='register'&&isYounger(age)?'Parent / guardian email':'Email address'}</Text><TextInput accessibilityLabel="Account email" style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" maxLength={254}/>
 </>}
 {purpose==='recover'&&!migration&&<><Text style={s.label}>Saved recovery key</Text><TextInput accessibilityLabel="Account recovery key" style={s.input} value={recovery} onChangeText={setRecovery} autoCorrect={false} autoCapitalize="none" maxLength={64}/></>}
 <Text style={s.label}>{newPassword?'Password · at least 8 characters':'Password'}</Text><TextInput accessibilityLabel="Account password" style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={newPassword?'new-password':'current-password'} maxLength={128}/>
 {purpose==='register'&&isYounger(age)&&!migration&&<View style={s.row}><Body>I am the parent / guardian managing this player</Body><Switch accessibilityLabel="Guardian manages this account" value={guardian} onValueChange={setGuardian}/></View>}
 {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
 <Action title={busy?(purpose==='register'?'Creating account…':'Signing in…'):migration?'Save password':purpose==='register'?'Create account':purpose==='recover'?'Reset password':'Log in'} disabled={busy} onPress={submit}/>
 {!migration&&<><Action secondary title={purpose==='login'?'Create an account':'Back to sign in'} disabled={busy} onPress={()=>{setPurpose(purpose==='login'?'register':'login');setPassword('');setRecovery('');setError('');}}/>{purpose==='login'&&<Action secondary title="Forgot password?" disabled={busy} onPress={()=>{setPurpose('recover');setPassword('');setError('');}}/>}</>}
 {migration?<Action secondary title="Sign out" onPress={()=>void logout()}/>:<>
 <Action secondary title={localOnly?(serverSettings?'Use account on this phone':'Use an online account'):serverSettings?'Hide server settings':'Server settings'} disabled={busy} onPress={()=>{if(localOnly){setOrigin(serverSettings?DEVICE_ORIGIN:(process.env.EXPO_PUBLIC_AUTH_API_URL||''));}setServerSettings(!serverSettings);setError('');}}/>
 {serverSettings&&<><Text style={s.label}>Online account service address</Text><TextInput accessibilityLabel="Account service address" style={s.input} autoCapitalize="none" autoCorrect={false} value={origin===DEVICE_ORIGIN?'':origin} onChangeText={setOrigin} placeholder="https://accounts.example.org"/></>}
 {!localOnly&&<Action secondary title="Use account on this phone" disabled={busy} onPress={()=>{void accounts.configure(DEVICE_ORIGIN).then(()=>{setOrigin(DEVICE_ORIGIN);setServerSettings(false);setError('');setPassword('');}).catch(e=>setError(e.message));}}/>}
 </>}
 {busy&&localOnly&&<Body>Securing your account. This can take a few seconds.</Body>}
 </Panel><Body>{localOnly&&!serverSettings?'Create accounts, sign in and play without an internet connection. Accounts and results are saved only on this phone.':'Online accounts need a reachable account service for registration and fresh sign-in. Results stay on this device.'}</Body>
 {purpose==='recover'&&<Body>Resetting uses the recovery key saved when you created your account. It replaces the old password and gives you a new recovery key.</Body>}
 </Page>;
}
