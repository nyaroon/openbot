### Changed

- The phone app is named Jujurly, has the Jujurly icon and its own app identifier (`id.jujurly.bot.mobile`), so it installs next to OpenBot. `docs/HANDOFF-MOBILE-BUILD.md` says how to build it for Android and for iPhone.
- The phone app no longer asks the update server of OpenBot for updates. A new version is a new build.
- The links in the phone app open jujurly.id: the website, the privacy policy, the changelog and the download link.
- The update button opens the Jujurly download page, not the store page of OpenBot. The app no longer asks for a rating.

### Fixed

- An invitation link that opened the phone app as a path was read as an openbot.run link and refused.
- The Android build stopped on a Windows computer.
