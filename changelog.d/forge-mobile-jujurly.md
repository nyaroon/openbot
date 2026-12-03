### Changed

- The macOS release command builds a signed app when the signing variables are set (`bun run dist:mac:signed`). An unsigned Mac build is uploaded without its update file, because an installed app with no signature cannot install an update.
- A signed macOS app no longer asks for the link domain and the team of the OpenBot project. Without their profile, such an app did not start.
- macOS 26 shows the Jujurly icon in place of the OpenBot icon.
