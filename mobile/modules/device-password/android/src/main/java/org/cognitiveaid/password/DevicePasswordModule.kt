package org.cognitiveaid.password

import android.os.Build
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class DevicePasswordModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DevicePassword")
    AsyncFunction("derive") Coroutine { password: String, salt: String, iterations: Int ->
      withContext(Dispatchers.Default) {
        PasswordKdf.derive(password, salt, iterations, Build.VERSION.SDK_INT < 26)
      }
    }
  }
}
