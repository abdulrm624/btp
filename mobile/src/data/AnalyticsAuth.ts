import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
export interface SecretStore { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }
const KEY = 'cognitiveaid.analytics.v1';
interface Credential { version: 1; salt: string; hash: string; recoveryHash: string; failures: number; blockedUntil: number }
const equal = (a: string, b: string) => { let diff = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return diff === 0; };
export class AnalyticsAuth {
  unlocked = false;
  constructor(private store: SecretStore, private randomBytes: (n: number) => Uint8Array, private now = Date.now, private key = KEY) {}
  async configured() { return (await this.store.get(this.key)) !== null; }
  private async derive(password: string, salt: string) { return bytesToHex(await pbkdf2Async(sha256, password, hexToBytes(salt), { c: 210000, dkLen: 32, asyncTick: 10 })); }
  async setup(password: string) {
    if (await this.configured()) throw new Error('Analytics is already configured. Unlock or use the recovery code.');
    if (password.length < 10 || password.length > 256) throw new Error('Use a password of 10 to 256 characters.');
    const salt = bytesToHex(this.randomBytes(16)), recovery = bytesToHex(this.randomBytes(16));
    const credential: Credential = { version: 1, salt, hash: await this.derive(password, salt), recoveryHash: bytesToHex(sha256(utf8ToBytes(recovery))), failures: 0, blockedUntil: 0 };
    await this.store.set(this.key, JSON.stringify(credential)); this.unlocked = true; return recovery;
  }
  private async credential(): Promise<Credential> {
    const raw = await this.store.get(this.key); if (!raw) throw new Error('Set up analytics first.');
    const data = JSON.parse(raw) as Credential;
    if (data.version !== 1 || !/^[a-f0-9]{32}$/.test(data.salt) || !/^[a-f0-9]{64}$/.test(data.hash) || !/^[a-f0-9]{64}$/.test(data.recoveryHash)) throw new Error('Credential is unreadable. Restore the device credential or reset app storage after backing up data.');
    if (data.blockedUntil > this.now()) throw new Error(`Try again in ${Math.ceil((data.blockedUntil - this.now()) / 1000)} seconds.`);
    return data;
  }
  private async failure(c: Credential): Promise<never> {
    c.failures++; c.blockedUntil = this.now() + (c.failures >= 5 ? Math.min(300000, 1000 * 2 ** Math.min(c.failures, 18)) : 0);
    await this.store.set(this.key, JSON.stringify(c)); throw new Error('The password or recovery code did not match.');
  }
  async unlock(password: string) {
    const c = await this.credential();
    if (!equal(await this.derive(password, c.salt), c.hash)) return this.failure(c);
    c.failures = 0; c.blockedUntil = 0; await this.store.set(this.key, JSON.stringify(c)); this.unlocked = true;
  }
  async reset(recovery: string, password: string) {
    if (password.length < 10 || password.length > 256) throw new Error('Use a password of 10 to 256 characters.');
    const c = await this.credential();
    if (!equal(bytesToHex(sha256(utf8ToBytes(recovery.trim().toLowerCase()))), c.recoveryHash)) return this.failure(c);
    const salt = bytesToHex(this.randomBytes(16)), nextRecovery = bytesToHex(this.randomBytes(16));
    await this.store.set(this.key, JSON.stringify({ version: 1, salt, hash: await this.derive(password, salt), recoveryHash: bytesToHex(sha256(utf8ToBytes(nextRecovery))), failures: 0, blockedUntil: 0 }));
    this.unlocked = true; return nextRecovery;
  }
  lock() { this.unlocked = false; }
}

