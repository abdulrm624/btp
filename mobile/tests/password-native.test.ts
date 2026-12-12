import {beforeEach,expect,jest,test} from '@jest/globals';
import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {deriveDevicePassword} from '../src/data/passwordNative';
jest.mock('expo',()=>({requireOptionalNativeModule:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();jest.replaceProperty(Platform,'OS','android');});
test('Android uses the native worker with the existing PBKDF2 work factor',async()=>{
 const derive=jest.fn<(password:string,salt:string,iterations:number)=>Promise<string>>().mockResolvedValue('compatible verifier');
 jest.mocked(requireOptionalNativeModule).mockReturnValue({derive});
 await expect(deriveDevicePassword('private test password','00'.repeat(16),600000)).resolves.toBe('compatible verifier');
 expect(derive).toHaveBeenCalledWith('private test password','00'.repeat(16),600000);
});
test('a stale Android binary reports an actionable error instead of starting slow JS hashing',async()=>{
 jest.mocked(requireOptionalNativeModule).mockReturnValue(null);
 await expect(deriveDevicePassword('private test password','00'.repeat(16),600000)).rejects.toThrow('latest CognitiveAid APK');
});
test('native failures propagate so the account form can release its busy state',async()=>{
 jest.mocked(requireOptionalNativeModule).mockReturnValue({derive:async()=>{throw new Error('worker failed');}});
 await expect(deriveDevicePassword('private test password','00'.repeat(16),600000)).rejects.toThrow('worker failed');
});

