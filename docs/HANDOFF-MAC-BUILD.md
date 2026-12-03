# Handoff: build Jujurly on a Mac

Written on 2026-11-27, after release 0.78.3 for Windows. Updated on 2026-12-03, after release 0.78.5:
the signed build, the feed rule for an unsigned build, and the list of what still belongs to the
OpenBot project. Nothing in this document was run on a Mac. Each step that is a guess says so.

The phone apps (Android and iPhone) have their own document: [HANDOFF-MOBILE-BUILD.md](HANDOFF-MOBILE-BUILD.md).

## Where the project stands

- Repository: `https://github.com/nyaroon/openbot` (private fork of OpenBot, product name "Jujurly").
  `main` is release 0.78.5 with the changes of 2026-12-03 for the Mac and the phone apps: it has
  `dist:mac:signed` in `package.json`.
- Account service: Cloudflare Worker `openbot-auth-api` on `https://jujurly.id`. Sign-in is by
  WhatsApp number.
- Update feed: `https://jujurly.id/updates/<file>`. Windows reads `latest.yml`, macOS reads
  `latest-mac.yml`. The files are in the private bucket `wahyu-39oiud`; the feed gives a
  short-lived download link.
- Windows: 0.78.3 is in the feed and was tried on the Windows host. 0.78.5 is committed; this document
  does not know whether its installer is in the feed.
- macOS: no build exists yet.

## What the Mac needs

1. macOS 13 or newer, and the Xcode command line tools: `xcode-select --install`. The desktop build
   needs no full Xcode, no Rust, no CMake and no Python.
2. Node 24 (see `.nvmrc`) and Bun 1.4.2 (see `packageManager` in `package.json`). Node must be on
   `PATH`: the install step of Electron runs it.
3. The repository:

   ```sh
   git clone https://github.com/nyaroon/openbot.git
   cd openbot
   bun install --frozen-lockfile
   ```

   The build downloads these parts, so the Mac needs the internet. None needs an account. A
   `GITHUB_TOKEN` variable only raises the request limit of GitHub.

   | Part | From |
   | --- | --- |
   | Voice runtime (sherpa-onnx) | npm and the `k2-fsa/sherpa-onnx` releases |
   | Remote desktop runtime | a prerelease of `nightly-labs/openbot`, named in `native-runtime.lock.json` |
   | Computer use driver | the `trycua/cua` releases |
   | Electron and the disk image tools | GitHub |

   The remote desktop runtime is a file of the OpenBot project. If that project removes the
   prerelease, the build stops at `prepare:remote-desktop-runtime`.

4. The upload token. It is not in git. Copy `apps/auth-api/.env.release-token` from the Windows
   computer to the same path on the Mac by hand, or set the `JUJURLY_RELEASE_TOKEN` variable. Do not
   commit it and do not paste it into a chat.

## Build and release

```sh
bun run release:mac
```

The script (`scripts/release-desktop.ts`) does this on a Mac:

1. Raises the patch version in `package.json`.
2. Runs `bun run dist:mac`, which builds for the processor of this Mac. With the signing variables
   (see "Signature and notarization") it runs `bun run dist:mac:signed`.
3. Uploads each file that `dist/latest-mac.yml` names (the `.zip`), its `.blockmap` if there is one,
   and the `.dmg`.
4. Uploads `latest-mac.yml` last, but only for a signed build. An installed app with no signature
   downloads each version that the feed names and then cannot install it, every few minutes. So an
   unsigned build is uploaded without the feed file, and you give people the `.dmg`.

Flags: `--no-bump` keeps the version, `--no-build` uploads what is in `dist/` already, `--feed`
uploads `latest-mac.yml` for an unsigned build too.

One build is for one processor: Apple silicon on an Apple silicon Mac, Intel on an Intel Mac. The
voice runtime is prepared only for the processor of the Mac that builds. Both builds write a file
named `latest-mac.yml`, and the second upload replaces the first. If the team has both kinds of Mac,
merge the two files with `scripts/merge-mac-update-manifests.ts` before the upload of the feed file.
That step is not in `release-desktop.ts`.

To build without a release, run `bun run dist:mac`. The `.dmg` in `dist/` is the file for a first
install.

### Keep one version number for both systems

Windows and macOS share the version in `package.json`. The version in `package.json` is the one that
Windows has, so build the same version for the Mac first:

```sh
bun run release:mac --no-bump
```

For a new version, release on one system, commit and push `package.json` and `CHANGELOG.md`, pull on
the other system, and release there with `--no-bump`.

### The changelog rule

The commit hook refuses a new version in `package.json` unless `CHANGELOG.md` has a section
`## [<version>]`. Add the section, then commit. Notes for unreleased changes go in
`changelog.d/kirimi-whatsapp-signin.md`.

## Signature and notarization

`dist:mac` builds without a signature: it passes `--config.mac.identity=null` and
`--config.mac.notarize=false`. Expect this from such a build (not tested):

- macOS blocks the first start. Open the app with a right-click and "Open", or remove the quarantine
  mark: `xattr -dr com.apple.quarantine /Applications/Jujurly.app`.
- On a Mac with Apple silicon, an app with no signature at all does not start. If that happens, sign
  it for this computer only: `codesign --force --deep --sign - /Applications/Jujurly.app`.
- Automatic updates do not work. The macOS updater accepts only a signed app.

For a build that other Macs accept and that updates itself, you need an Apple Developer account
(paid membership):

1. A "Developer ID Application" certificate, exported as a `.p12` file.
2. These variables in the shell:
   - Signature: `CSC_LINK` (the path of the `.p12` file) and `CSC_KEY_PASSWORD`. Or `CSC_NAME`, the
     name of a certificate that is in the keychain already.
   - `APPLE_TEAM_ID`, the team of the certificate. The build writes it into the app as
     `ElectronTeamID`, in place of the team of the OpenBot project in `electron-builder.yml`.
   - Notarization, one of: `APPLE_ID` with `APPLE_APP_SPECIFIC_PASSWORD`; or `APPLE_API_KEY` with
     `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`; or `APPLE_KEYCHAIN_PROFILE`. With none of them,
     electron-builder skips notarization with only a warning, and other Macs block the app.
3. Then `bun run dist:mac:signed` builds, and `bun run release:mac` builds and uploads with the feed
   file. `release:mac` chooses the signed build when `CSC_LINK` or `CSC_NAME` is set.

`build/entitlements.mac.plist` no longer asks for the link domain and the team of the OpenBot project
(`applinks:openbot.run`, `ZTRDTUL87R`). Those two entries need a provisioning profile of that team,
and a signed app that has them without the profile does not start. The effect: an invitation link
`https://jujurly.id/join` opens the browser, not the app. `openbot://` links still open the app.

Written on 2026-12-03 and not run: `dist:mac:signed` and the signed path of `release-desktop.ts`.

## What happens at the first start on the Mac

1. Jujurly starts with an empty data folder (`~/Library/Application Support/Jujurly`).
2. If the Mac has OpenBot data (`~/Library/Application Support/OpenBot/openbot.db`), Jujurly asks,
   before the sign-in screen: "Import and restart", "Not now" or "Do not ask again". This is a system
   dialog, not a page in the app.
3. "Import and restart" copies the data and restarts. The old Jujurly data moves to
   `before-openbot-import-<time>` inside the Jujurly data folder.
4. Then sign in with the WhatsApp number. The OpenBot account sign-in does not carry over.

To get the question again later, start the app with `--import-openbot`:

```sh
open -a Jujurly --args --import-openbot
```

Rules of the import:

- Quit OpenBot first. The import refuses while OpenBot runs, and the two apps must not run at the
  same time afterwards, because both would host the same server.
- The import refuses OpenBot data that is newer than schema version 73 (OpenBot 0.82). From
  version 70 on, OpenBot and Jujurly number their migrations differently, so the import makes the
  copied database run the migrations from 70 again; they only add what is missing.
- If the Mac has no OpenBot data, there is no question. Jujurly starts as a new installation, and you
  create or join a server after the sign-in.

### Risk on macOS: encrypted items

On Windows the key that encrypts the vault, the provider tokens and the remote sessions is in the
file `Local State`, which the import copies. On macOS the key is in the Keychain, in an item named
after the app ("OpenBot Safe Storage"). Jujurly will ask the Keychain for "Jujurly Safe Storage",
which is another key. So on a Mac the agents, threads, skills and settings should arrive, but the
encrypted items may not open, and you may have to sign in to the providers and pair the remote
servers again. This is reasoning from how Electron stores the key. It is not tested.

The code is in `src/main/openbot-import.ts`, and the question is in `src/main/index.ts`
(`offerOpenBotImport`).

## What still belongs to the OpenBot project

- **The icon of macOS 26.** `build/macos/Assets.car` and `build/icon-production.icon` still have the
  OpenBot icon. `electron-builder.yml` no longer sets `CFBundleIconName`, so macOS should show
  `build/icon-production.icns`, which is the Jujurly icon. Look at the icon in Finder and in the Dock
  after the first build. `scripts/compile-macos-icon.ts` builds `Assets.car` from the `.icon` file with
  Xcode; it would also write the `.icns` and the Dock images again, from the OpenBot drawing.
- **The tray pictures** in `build/macos/tray`.
- **`bun run verify:package`** and the macOS job of `.github/workflows/release.yml`. They look for
  `OpenBot.app`, the app identifier `app.openbot.desktop` and the team `ZTRDTUL87R`, so they fail on a
  Jujurly build. Do not use them as a check.
- **`openbot://` links.** OpenBot and Jujurly both register them. On a Mac with both apps, such a
  link can open the wrong one.
- **`https://jujurly.id/.well-known/apple-app-site-association`** names the apps of the OpenBot
  project (`apps/auth-api/src/routes/[.]well-known/apple-app-site-association.ts`).

## Not verified

- Any build, start or release on macOS.
- That an unsigned build starts on Apple silicon without the `codesign` command above.
- That `dist:mac` writes `latest-mac.yml` when it does not publish.
- The automatic update from one installed version to the next, on Windows and on macOS.
- Hosting a server from Jujurly, and the links from Jujurly to the Mac servers.
- Provider sign-ins and the vault after an import.

## Open items

- The server on the VPS still takes its updates from the OpenBot releases.
- The prompts that ask users to star the repository or to post about the app are off
  (`PROMOTION_PROMPTS_ENABLED` in `src/renderer/src/features/conversation/github-star-prompt.tsx`).
  Their texts and links still name OpenBot. The plan is a setting in the owner dashboard.
- Other OpenBot names remain in the app, for example the web title in
  `apps/auth-api/src/routes/app.tsx`.
- The file `updates/probe-test.yml` in the bucket is a leftover of a test and can go.
