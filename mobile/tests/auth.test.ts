import { jest, test, expect } from '@jest/globals';
import { AnalyticsAuth } from '../src/data/AnalyticsAuth';
jest.setTimeout(30000);
function authHarness() {
  let value: string | null = null, tick = 0, now = 100000;
  const auth = new AnalyticsAuth({ get: async () => value, set: async (_, next) => { value = next; } }, count => new Uint8Array(count).fill(++tick), () => now);
  return { auth, stored: () => value, advance: (ms: number) => { now += ms; } };
}
test('no embedded password, salted verifier only, lock, wrong password and correct unlock', async () => {
  const h = authHarness(); expect(await h.auth.configured()).toBe(false); await expect(h.auth.setup('short')).rejects.toThrow('10');
  await h.auth.setup('private test passphrase'); expect(h.stored()).not.toContain('private test passphrase'); h.auth.lock(); expect(h.auth.unlocked).toBe(false);
  await expect(h.auth.unlock('wrong')).rejects.toThrow('did not match'); await h.auth.unlock('private test passphrase'); expect(h.auth.unlocked).toBe(true);
  await expect(h.auth.setup('replacement')).rejects.toThrow('already');
});
test('recovery rotates both password verifier and recovery code', async () => {
  const h = authHarness(); const recovery = await h.auth.setup('old passphrase'); const next = await h.auth.reset(recovery, 'new passphrase'); expect(next).not.toBe(recovery);
  h.auth.lock(); await expect(h.auth.unlock('old passphrase')).rejects.toThrow(); await h.auth.unlock('new passphrase'); await expect(h.auth.reset(recovery, 'other passphrase')).rejects.toThrow();
});
test('persisted failures impose a cooldown after repeated guesses', async () => {
  const h = authHarness(); await h.auth.setup('local test passphrase'); h.auth.lock(); for (let i = 0; i < 5; i++) await expect(h.auth.unlock('wrong')).rejects.toThrow();
  await expect(h.auth.unlock('local test passphrase')).rejects.toThrow('Try again'); h.advance(32001); await h.auth.unlock('local test passphrase'); expect(h.auth.unlocked).toBe(true);
});

