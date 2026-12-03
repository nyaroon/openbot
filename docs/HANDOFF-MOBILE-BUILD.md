# Handoff: build the Jujurly phone apps

Written on 2026-12-03, on the Windows computer. The changes are on `main`. The Android part was run
there, on an emulator. Nothing of the iPhone part was run: it needs a Mac. Each step
that is a guess says so.

The desktop app for the Mac has its own document: [HANDOFF-MAC-BUILD.md](HANDOFF-MAC-BUILD.md).

## What the phone app is

`apps/mobile` is the OpenBot phone app (Expo SDK 58, React Native 0.88). A person signs in with the
WhatsApp number, as on the desktop, and talks to the agents of a Jujurly desktop or server. The
native folders `apps/mobile/android` and `apps/mobile/ios` are not in git: `expo prebuild` writes
them from the app config.

## What changed for Jujurly

`apps/mobile/app.json` stays as the OpenBot project wrote it, so its changes apply without a
conflict. `apps/mobile/jujurly.config.js` replaces the values that belong to that project when Expo
reads the config (`app.config.js` calls it):

| Value | OpenBot | Jujurly |
| --- | --- | --- |
| Name | OpenBot | Jujurly |
| App identifier (Android package, iOS bundle) | `run.openbot.mobile` | `id.jujurly.bot.mobile` |
| iOS extensions | `run.openbot.mobile.ShareExtension`, `.ExpoWidgetsTarget`, `.NotificationService` | the same names under `id.jujurly.bot.mobile` |
| iOS app group | `group.run.openbot.mobile` | `group.id.jujurly.bot.mobile` |
| Apple team | `8A47NKRZSJ` | none; the `JUJURLY_APPLE_TEAM_ID` variable sets it |
| Link domain of iOS | `applinks:openbot.run` | `applinks:jujurly.id` |
| Expo project and owner | the project of OpenBot | none; `JUJURLY_EAS_PROJECT_ID` sets the project |
| Updates without a new build | `updates.openbot.run`, signed by OpenBot | off |
| Firebase file of Android | `google-services.json` of OpenBot | not used until the file is for `id.jujurly.bot.mobile` |
| Icon | the OpenBot eyes | the Jujurly owl (`assets/icons/jujurly-*`) |
| Texts of the permission questions | "Allow OpenBot to …" | "Allow Jujurly to …" |

Unchanged on purpose:

- The link scheme `openbot://`. The desktop app and the invitation links use it. A phone with both
  OpenBot and Jujurly asks which app opens such a link.
- The identifier of the iOS background task, `run.openbot.mobile.refresh`. It is only a name, and
  the Swift code has the same text.
- The splash screen, the logo in the app and the other icon colors in Settings. They are the OpenBot
  drawings, as in the desktop app.

Other changes in the code:

- The app group is also in `src/shared/lib/app-group.ts` and `plugins/shortcuts/ShortcutData.swift`.
  These two files cannot read the config. Change them together with `jujurly.config.js`.
- Links to `openbot.run` now go to `jujurly.id`: the website, the privacy policy, the changelog, the
  download link of "Share the app", the invitation example, and the base of the invitation links.
  Before, an invitation link that opened the app as a path was read as an `openbot.run` link and
  refused.
- "Update in the store" and "Rate the app" opened the store pages of OpenBot. The update button now
  opens `https://jujurly.id/download`, and the app does not ask for a rating.
- `plugins/with-workspace-bundle-inputs.js` wrote Windows paths into a Gradle file with backslashes,
  which stopped each Android build on Windows.
- `plugins/with-windows-build.js` is new. `jujurly.config.js` adds it only on a Windows computer. It
  gives the Android build a Ninja that can make long paths, turns incremental KSP off, and raises the
  memory of Gradle.

What the first builds do not have:

- **Notifications.** Android needs a Firebase project for `id.jujurly.bot.mobile`: put its
  `google-services.json` in `apps/mobile` and give the account service the `FCM_SERVICE_ACCOUNT`
  secret. iOS needs an APNs key of your Apple team: the secrets `APNS_PRIVATE_KEY`, `APNS_KEY_ID`,
  `APNS_TEAM_ID` and `APNS_TOPIC` (`id.jujurly.bot.mobile`).
- **Links that open the iPhone app from `https://jujurly.id/join`.** The file
  `apps/auth-api/src/routes/[.]well-known/apple-app-site-association.ts` names the apps of OpenBot. Add
  `<your team>.id.jujurly.bot.mobile` with the paths `/join` and `/agents/*`, and deploy the account
  service. `openbot://` links work without it.
- **Updates without a new build.** `apps/mobile-updates` is the update server of OpenBot
  (`updates.openbot.run`). Jujurly would need its own server, its own signing certificate in
  `apps/mobile/certs`, and the `updates` values in `jujurly.config.js`.
- **Analytics.** Off: the build sets no `EXPO_PUBLIC_OPENPANEL_CLIENT_ID`, and the host in the code is
  the one of OpenBot. Do not set that variable.

## Android, on Windows

Run on 2026-12-03 on this computer: Windows 11, JDK 25 (Temurin), Android SDK in
`%LOCALAPPDATA%\Android\Sdk` with NDK 27.1.12297006, CMake 3.22.1 and CMake 4.1.2, and the emulator
`responden_avd` (Android 15, x86_64). Windows allows long paths (`LongPathsEnabled` is 1).

The build needs CMake 4 in the SDK, for its Ninja 1.12: `plugins/with-windows-build.js` stops the
prebuild with a message when the SDK has none. `ANDROID_HOME` is not set on this computer, so each
command sets it.

From Git Bash, a release build for the emulator:

```sh
cd apps/mobile
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk" EXPO_PUBLIC_APP_ENV=production NODE_ENV=production
node ../../node_modules/expo/bin/cli prebuild --platform android --no-clean --no-install
cd android
./gradlew.bat :app:assembleRelease -PreactNativeArchitectures=x86_64 --max-workers=12
```

The file is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (149 MB). The build
that passed took 4 minutes 23 seconds with the caches of the attempts before it. A first build takes
longer; it was not timed.

Start the emulator and install:

```sh
"$ANDROID_HOME/emulator/emulator.exe" -avd responden_avd -no-snapshot-save &
"$ANDROID_HOME/platform-tools/adb" install -r android/app/build/outputs/apk/release/app-release.apk
```

Seen on the emulator:

- The app drawer shows the owl icon with the name Jujurly.
- The app starts without Metro and shows "Connect to Jujurly on your computer", with "Scan QR code"
  and "Continue with WhatsApp".
- "Continue with WhatsApp" opens "Sign in with WhatsApp" with the number field and "Send code".
- The installed package is `id.jujurly.bot.mobile`, version 1.4.13.

For a real phone, build `arm64-v8a` in place of `x86_64`, or both with a comma. Not run.

The release build is signed with the debug key of the Expo template (`android/app/debug.keystore`).
That key is public. It is enough for a test, but make a key of your own before the team installs the
app: a phone accepts an update only when it has the signature of the installed app, so the key of
the first shared build is the key for good. Not prepared.

`bun run mobile:android` builds the debug app and starts Metro. Not run here.

## iPhone, on a Mac

Not run. The steps follow `apps/mobile/README.md` and the release workflow of OpenBot
(`.github/workflows/release-ios.yml`).

### What the Mac needs

1. Xcode 26.4 or newer. Expo SDK 58 does not compile with an older one, and the icon file
   (`jujurly-app-icon.icon`) needs Xcode 26. OpenBot builds with Xcode 27.1.
2. CocoaPods (`pod --version`), Node 24 and Bun 1.4.2.
3. The repository, on `main`. Check that it has `apps/mobile/jujurly.config.js`:

   ```sh
   git clone https://github.com/nyaroon/openbot.git
   cd openbot
   bun install --frozen-lockfile
   ```

4. For an iPhone, not for the simulator: a paid Apple Developer membership. The app uses app groups,
   push notifications and associated domains, and a free team cannot sign an app with the last two.

### Step 1: the simulator (no Apple account)

```sh
bun run mobile:ios
```

This writes `apps/mobile/ios`, installs the pods, builds, starts the simulator and starts Metro. The
first build takes long. `pod install` downloads sherpa-onnx from GitHub for the speech module.

For an app that runs without Metro:

```sh
bun run mobile:ios -- --configuration Release
```

Check in the simulator:

- The name under the icon is Jujurly and the icon is the owl. The icon file was written by hand
  from the format of the OpenBot icon and never compiled. If Xcode refuses
  `jujurly-app-icon.icon`, open it in Icon Composer and save it again, or set `ios.icon` in
  `jujurly.config.js` to `./assets/icons/app-icon.icon` for the moment (the OpenBot icon).
- The sign-in screen asks for a WhatsApp number, and the code arrives on WhatsApp.
- After the sign-in, the servers of the account show.

### Step 2: an iPhone

```sh
export JUJURLY_APPLE_TEAM_ID=XXXXXXXXXX   # the team ID of the Apple Developer account
bun run mobile:ios -- --device --configuration Release
```

Sign in to that Apple account in Xcode first (Settings > Accounts). Xcode then registers these with
the team (a guess: automatic signing should do it; if not, make them in the developer portal):

- App identifiers: `id.jujurly.bot.mobile`, `id.jujurly.bot.mobile.ShareExtension`,
  `id.jujurly.bot.mobile.ExpoWidgetsTarget`, `id.jujurly.bot.mobile.NotificationService`.
- App group: `group.id.jujurly.bot.mobile`.
- Capabilities of the app: App Groups, Push Notifications, Associated Domains, Keychain Sharing.

If the config changed after a first build, run the command again: it applies the config without
clearing `apps/mobile/ios`. To start clean, delete `apps/mobile/ios`.

### Step 3: the phones of the team

Two ways, both with the paid membership:

- **TestFlight.** Open `apps/mobile/ios/Jujurly.xcworkspace` in Xcode, choose "Any iOS Device", then
  Product > Archive, then Distribute App > TestFlight. Make the app `id.jujurly.bot.mobile` in App
  Store Connect first. Internal testers need no review by Apple.
- **Ad hoc.** Register the device IDs of the phones in the developer portal, archive in the same
  way, and choose Distribute App > Ad Hoc. Send the `.ipa` to the phones.

The way of OpenBot is `bun run mobile:ios:build:local` (EAS Build on the Mac) and Fastlane. It needs
an Expo account with a project: make the project, set `JUJURLY_EAS_PROJECT_ID` to its ID, and
change the app identifier in `apps/mobile/fastlane/Fastfile`. Not prepared and not tried.

### Do not run on a Jujurly build

- `bun run mobile:ota:publish`, `mobile:ota:rollout`, `mobile:ota:rollback`, `mobile:release` and the
  GitHub workflows `release-ios.yml`, `release-android.yml`, `mobile-ota.yml`. They are for the
  stores, the update server and the accounts of OpenBot.

## Not verified

- Any iPhone build: the simulator, a device, an archive.
- The iOS icon file, the share extension, the widgets and the shortcuts under the new identifiers.
- Notifications on both systems (not set up).
- The Android app on a real phone. The APK of this document is for the emulator only (x86_64).
- A sign-in on the phone app. No code was sent: it goes to a real WhatsApp number.
- The app after the sign-in: the server list, a chat, the QR code scan.
- `bun run mobile:android` (the debug build with Metro), and an Android build on a Mac.
