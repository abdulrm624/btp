import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {pbkdf2Async} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,hexToBytes} from '@noble/hashes/utils.js';

interface NativePassword {derive(password:string,salt:string,iterations:number):Promise<string>}
export async function deriveDevicePassword(password:string,salt:string,iterations:number):Promise<string>{
 if(Platform.OS==='android'){
  const native=requireOptionalNativeModule<NativePassword>('DevicePassword');
  if(!native)throw new Error('Install the latest CognitiveAid APK to use accounts on this phone.');
  return native.derive(password,salt,iterations);
 }
 return bytesToHex(await pbkdf2Async(sha256,password,hexToBytes(salt),{c:iterations,dkLen:32,asyncTick:8}));
}
