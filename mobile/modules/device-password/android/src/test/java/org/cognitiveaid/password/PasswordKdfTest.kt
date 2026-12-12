package org.cognitiveaid.password
import org.junit.Assert.assertEquals
import org.junit.Test
class PasswordKdfTest {
 @Test fun matchesNodePbkdf2AndLegacyAccounts() {
  assertEquals("65d8afd75301308fd32a716e7397d3b22422ac090ba85249c39e5b0d08b14e5f", PasswordKdf.derive("password123", "000102030405060708090a0b0c0d0e0f", 600000))
  assertEquals("4a09a1595d86cbe7a5418b94e001cf775bf9585a1d8d41d2bb67c46dc8697cef", PasswordKdf.derive("päss🔑密码123", "000102030405060708090a0b0c0d0e0f", 4096))
  assertEquals("3ce200cee369148a8ca7f6794a435bd6b5a6d1ac689055137ed4ba2e0e65c2c6", PasswordKdf.derive("space \u0000 end123", "000102030405060708090a0b0c0d0e0f", 2))
  assertEquals("f5d2e61f3822e297fa3e91c93a329b83a8a36a241eb6906f5a741dee46a87a04", PasswordKdf.derive("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "000102030405060708090a0b0c0d0e0f", 3))
 }
 @Test fun androidSevenFallbackMatchesStandardProvider() {
  assertEquals("65d8afd75301308fd32a716e7397d3b22422ac090ba85249c39e5b0d08b14e5f", PasswordKdf.derive("password123", "000102030405060708090a0b0c0d0e0f", 600000, true))
  assertEquals("4a09a1595d86cbe7a5418b94e001cf775bf9585a1d8d41d2bb67c46dc8697cef", PasswordKdf.derive("päss🔑密码123", "000102030405060708090a0b0c0d0e0f", 4096, true))
  assertEquals("3ce200cee369148a8ca7f6794a435bd6b5a6d1ac689055137ed4ba2e0e65c2c6", PasswordKdf.derive("space \u0000 end123", "000102030405060708090a0b0c0d0e0f", 2, true))
  assertEquals("f5d2e61f3822e297fa3e91c93a329b83a8a36a241eb6906f5a741dee46a87a04", PasswordKdf.derive("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "000102030405060708090a0b0c0d0e0f", 3, true))
 }
 @Test(expected = IllegalArgumentException::class) fun rejectsInvalidWorkFactor() {
  PasswordKdf.derive("password123", "000102030405060708090a0b0c0d0e0f", 0)
 }
}
