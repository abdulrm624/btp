# CognitiveAid Android

Version 2.0.7 uses Firebase Authentication and Cloud Firestore. The default CognitiveAid organisation is configured on first launch. **Change organisation** lets a player connect to another project using its HTTPS setup link. Registration uses a name, age, unique User ID and password. A parent or guardian confirms accounts for children under 10.

Gameplay and local persistence run on the device. The app saves each session in SQLite and queues it for upload. After syncing, a player can use the same account on another device to retrieve their results and saved difficulty. **My Results** shows the signed-in player's history. **Student Analytics** requires an Admin or Specialist role and supports a student directory, six charts and CSV export.

See [Firebase setup](../firebase-backend/README.md) for organisation provisioning and the [semester report](../docs/semester-report/CognitiveAid-Semester-Report-LaTeX.pdf) for gameplay rules and verification scope.

## Prerequisites

- Node.js 24 LTS (at least 24.3; this project was authored with 24.12) and npm. Node 22.13+ also satisfies React Native's declared engines, but persistence tests here use Node 24's `node:sqlite`.
- Android Studio, Android SDK Platform 37.0 (package `platforms;android-37.0`), SDK Build Tools 37.0.0, Platform Tools, NDK 27.1.12297006, CMake 3.22.1, and a Java 21 JDK. The Android Gradle plugin resolves API 37 from that package. Install packages through Android Studio's SDK Manager and accept its licenses.
- Android 7.0/API 24 or newer. Choose arm64-v8a for an ARM64 phone or x86_64 for a matching emulator.
- iOS builds require macOS, Xcode, and CocoaPods. Installing on a physical iPhone requires an Apple development signing team. Windows/WSL cannot build iOS locally.

Install dependencies in **one environment**, and never share `node_modules` between Windows and WSL:

```bash
# WSL bash
cd /path/to/CognitiveAid/mobile
npm ci
npm run typecheck
npm run lint
npm test
npx expo install --check
npx expo-doctor
```

Do not run two npm installers in the same directory concurrently. Dependencies are locked; `npm ci` is the reproducible installation path.

## Android development on Windows (recommended for Windows emulator/USB)

Build in a short Windows filesystem path. Windows Gradle, Node, and CMake should not run in the WSL UNC checkout. Copy the source without Linux dependencies/generated native output:

```powershell
# PowerShell
New-Item -ItemType Directory -Force C:\dev\CognitiveAid-mobile | Out-Null
robocopy '\\wsl.localhost\Ubuntu\home\blozerx\CognitiveAid\mobile' C:\dev\CognitiveAid-mobile /E /XD node_modules android ios .expo dist coverage
# robocopy exit codes 0..7 mean success; 8+ indicate an error.
Set-Location C:\dev\CognitiveAid-mobile
npm ci
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio1\jbr'
# If Android Studio is installed elsewhere, use its real jbr directory or your Java 21 installation.
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
```

Emulator: Android Studio > Device Manager > Create Device > choose a phone and a supported x86_64 image > start it. Hardware virtualization must be enabled; enable Windows Hypervisor Platform if Android Studio requests it. Then:

```powershell
# PowerShell, C:\dev\CognitiveAid-mobile
adb devices
npm run android
```

Physical phone: enable Developer Options (tap Build number seven times), enable USB debugging, connect a data-capable USB cable, and accept the phone's RSA authorization prompt. Install the OEM USB driver if Windows does not recognize the device.

```powershell
adb devices
# Must show a device with state 'device', not 'unauthorized'.
adb reverse tcp:8081 tcp:8081
npx expo run:android --device
# Subsequent JavaScript-only development:
npx expo start --localhost
```

The development app needs Metro on port 8081. USB reverse avoids Wi-Fi and firewall issues. If multiple devices are listed, use `adb -s SERIAL ...` and Expo's device picker.

For local-network development, keep the phone and PC on the same private network, disable client isolation/VPN interference, start `npx expo start --lan`, and permit Node/port 8081 on Windows Firewall **for the private network**. Use the development app's server URL. Do not expose Metro publicly. Expo Go is only a development preview when it supports this exact SDK and native modules; it is not a standalone installation.

## WSL development and builds

Keep Linux source, Node, JDK, and Android SDK on the Linux filesystem. A Windows SDK contains Windows executables and is not a Linux build SDK. Install Android's Linux command-line tools, then:

```bash
# WSL bash; set these to your persistent installations
export JAVA_HOME="$HOME/tools/jdk-21"
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sdkmanager 'platform-tools' 'platforms;android-37.0' 'build-tools;37.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'
sdkmanager --licenses
cd /path/to/CognitiveAid/mobile
npm ci
npx expo prebuild --platform android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --max-workers=2
```

The authoring session used temporary tools under `/tmp/cognitive-tools`; those are not portable prerequisites and may disappear after a reboot. Install your own persistent SDK/JDK as above.

For a Windows emulator with Metro in WSL, prefer USB reverse through Windows ADB and Windows-to-WSL localhost forwarding, or use WSL mirrored networking if already configured. For NAT networking, test `http://localhost:8081/status` in PowerShell; it should respond `packager-status:running`. If unreachable, use the Windows-native workflow above. Do not mix Windows and Linux ADB servers without deliberately configuring their server connection. USB passthrough to Linux is optional and requires `usbipd-win`; it is unnecessary for the Windows-native workflow.

## Standalone Android test APK

```powershell
# PowerShell in the Windows source copy
npx expo prebuild --platform android
Set-Location android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --max-workers=2
adb install -r .\app\build\outputs\apk\release\app-release.apk
```

Or use the WSL Gradle command above, then install through Windows ADB:

```powershell
# PowerShell; ADB accepts a UNC path as the APK input
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r '\\wsl.localhost\Ubuntu\home\blozerx\CognitiveAid\mobile\android\app\build\outputs\apk\release\app-release.apk'
```

Expo's generated local release configuration uses a development signing key unless you configure your own release credentials. This is an installable **test APK**, not a Play Store release. Do not publish that key/build as a production release. Release bundles include JavaScript and assets; stop Metro and enable airplane mode to verify independence. Native directories are generated from `app.json`, not edited by hand or committed.

Optional cloud build (requires an Expo account and network, not needed for gameplay): `npx eas-cli@latest build --platform android --profile preview`. `eas.json` supplies APK/internal-distribution settings. No cloud build was submitted automatically.

## iOS

On a Mac, copy/clone the project and run:

```bash
npm ci
npx expo run:ios                       # simulator
npx expo run:ios --device              # physical iPhone; choose signing team in Xcode if prompted
npx expo run:ios --configuration Release
```

A signed release or TestFlight build is required for independent distribution. An optional `npx eas-cli@latest build --platform ios --profile preview` requires Expo/Apple accounts and suitable provisioning. Native iOS validation has not been completed.

## Source layout

- `src/app/` contains Expo Router screens.
- `src/engine/` contains full-game rules, motion, scoring and performance metrics.
- `src/younger/` contains pyramid geometry, audio guidance and adaptive progression.
- `src/cloud/` contains Firebase sign-in, access checks and the sync queue.
- `src/data/` contains SQLite persistence and export.
- `tests/` contains gameplay, persistence and interface checks.

The `android/` directory is generated from `app.json`, the Expo config plugin and local native modules. The Kotlin source in `modules/device-password/` is tracked.
