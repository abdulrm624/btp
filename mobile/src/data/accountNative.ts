import {deriveDevicePassword} from './passwordNative';
import * as SecureStore from 'expo-secure-store';
import {getRandomBytesAsync,randomUUID} from 'expo-crypto';
import {AccountManager} from './AccountManager';
import {LocalAccountManager} from './LocalAccountManager';
import {AccountAccess} from './AccountAccess';
const store={get:SecureStore.getItemAsync,set:(key:string,value:string)=>SecureStore.setItemAsync(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),remove:SecureStore.deleteItemAsync};
export const accounts=new AccountAccess(store,new LocalAccountManager(store,getRandomBytesAsync,randomUUID,Date.now,deriveDevicePassword),new AccountManager(store,fetch,Date.now,__DEV__));
