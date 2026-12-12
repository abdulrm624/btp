const {pbkdf2Sync}=require('node:crypto');
const fs=require('node:fs');
const salt='000102030405060708090a0b0c0d0e0f';
const vectors=[['password123',600000],['päss🔑密码123',4096],['space \u0000 end123',2],['x'.repeat(128),3]].map(([p,c])=>({p,c,hash:pbkdf2Sync(p,Buffer.from(salt,'hex'),c,32,'sha256').toString('hex')}));
const source=`package org.cognitiveaid.password
import org.junit.Assert.assertEquals
import org.junit.Test
class PasswordKdfTest {
 @Test fun matchesNodePbkdf2AndLegacyAccounts() {
${vectors.map(({p,c,hash})=>`  assertEquals("${hash}", PasswordKdf.derive(${JSON.stringify(p)}, "${salt}", ${c}))`).join('\n')}
 }
 @Test fun androidSevenFallbackMatchesStandardProvider() {
${vectors.map(({p,c,hash})=>`  assertEquals("${hash}", PasswordKdf.derive(${JSON.stringify(p)}, "${salt}", ${c}, true))`).join('\n')}
 }
 @Test(expected = IllegalArgumentException::class) fun rejectsInvalidWorkFactor() {
  PasswordKdf.derive("password123", "${salt}", 0)
 }
}
`;
fs.writeFileSync('modules/device-password/android/src/test/java/org/cognitiveaid/password/PasswordKdfTest.kt',source);
