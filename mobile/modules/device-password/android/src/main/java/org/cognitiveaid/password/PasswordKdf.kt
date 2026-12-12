package org.cognitiveaid.password

import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Same UTF-8 PBKDF2-SHA256 verifier as the original on-device accounts. */
internal object PasswordKdf {
  fun derive(password: String, saltHex: String, iterations: Int, legacy: Boolean = false): String {
    require(password.length in 8..128) { "Invalid password length" }
    require(saltHex.matches(Regex("[a-f0-9]{32}"))) { "Invalid password salt" }
    require(iterations in 1..600000) { "Invalid password work factor" }
    val salt = ByteArray(16) { saltHex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    val output = if (legacy) legacyDerive(password, salt, iterations) else {
      val chars = password.toCharArray()
      val spec = PBEKeySpec(chars, salt, iterations, 256)
      try {
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
      } finally {
        spec.clearPassword()
        chars.fill('\u0000')
      }
    }
    return try {
      output.joinToString("") { "%02x".format(it.toInt() and 255) }
    } finally { output.fill(0) }
  }

  // Android 7 (API 24/25) lacks PBKDF2WithHmacSHA256 but supports native HmacSHA256.
  // RFC 8018, one 32-byte block. Runs on the same native worker as the API 26+ path.
  private fun legacyDerive(password: String, salt: ByteArray, iterations: Int): ByteArray {
    val bytes = password.toByteArray(Charsets.UTF_8)
    val mac = Mac.getInstance("HmacSHA256")
    try {
      mac.init(SecretKeySpec(bytes, "HmacSHA256"))
      var u = mac.doFinal(salt + byteArrayOf(0, 0, 0, 1))
      val result = u.copyOf()
      repeat(iterations - 1) {
        val previous = u
        u = mac.doFinal(previous)
        previous.fill(0)
        for (i in result.indices) result[i] = (result[i].toInt() xor u[i].toInt()).toByte()
      }
      u.fill(0)
      return result
    } finally { bytes.fill(0) }
  }
}
