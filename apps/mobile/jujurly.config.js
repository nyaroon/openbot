const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

// The app config of Jujurly. `app.json` stays as the OpenBot project wrote it, so its changes apply
// without a conflict. This file replaces the values that belong to that project: its name, its app
// identifier, its Apple team, its link domain, its Expo project, its update server and its icons.
//
// The identifiers below are also in files that cannot read this config. Change them together:
// - `APP_GROUP`: `src/shared/lib/app-group.ts` and `plugins/shortcuts/ShortcutData.swift`.
// - `APP_ID` and `LINK_DOMAIN`: the Apple app site association of the account service
//   (`apps/auth-api/src/routes/[.]well-known/apple-app-site-association.ts`).

const NAME = "Jujurly";
const SLUG = "jujurly";
const APP_ID = "id.jujurly.bot.mobile";
const UPSTREAM_APP_ID = "run.openbot.mobile";
const LINK_DOMAIN = "jujurly.id";
const UPSTREAM_NAME = /\bOpenBot\b/gu;

/** The same text with the name and the app identifier of this product. */
function ownText(text) {
  return text.replaceAll(UPSTREAM_APP_ID, APP_ID).replace(UPSTREAM_NAME, NAME);
}

/** A copy of a JSON value with each text in it changed by `ownText`. Object keys stay. */
function ownValue(value) {
  if (typeof value === "string") return ownText(value);
  if (Array.isArray(value)) return value.map(ownValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, ownValue(item)]));
  }
  return value;
}

/**
 * Whether the Firebase file of Android is for this app. The file of another app stops the build
 * ("No matching client found for package name"), so it is not used, and the build has no notifications.
 *
 * @param {string} path
 */
function isOwnFirebaseFile(path) {
  if (!existsSync(path)) return false;
  try {
    const clients = JSON.parse(readFileSync(path, "utf8")).client ?? [];
    return clients.some((client) => client?.client_info?.android_client_info?.package_name === APP_ID);
  } catch {
    return false;
  }
}

/**
 * @param {import('expo/config').ExpoConfig} config The config of the OpenBot project.
 * @param {string} projectRoot
 * @returns {import('expo/config').ExpoConfig}
 */
function jujurlyConfig(config, projectRoot) {
  const { owner: _owner, updates: _updates, ...rest } = config;
  const { appleTeamId: _appleTeamId, ...ios } = config.ios ?? {};
  // The Apple team that signs a build for an iPhone. A simulator build needs none. Without the
  // variable, Expo asks for the team at the first build for a device.
  const appleTeamId = process.env.JUJURLY_APPLE_TEAM_ID?.trim();
  // An Expo project is needed only for a cloud build with EAS. A local build needs none.
  const easProjectId = process.env.JUJURLY_EAS_PROJECT_ID?.trim();
  const { googleServicesFile, ...android } = config.android ?? {};
  const ownFirebaseFile = googleServicesFile && isOwnFirebaseFile(join(projectRoot, googleServicesFile));

  return {
    ...rest,
    name: NAME,
    slug: SLUG,
    icon: "./assets/icons/jujurly-app-icon.png",
    ios: {
      ...ios,
      bundleIdentifier: APP_ID,
      ...(appleTeamId ? { appleTeamId } : {}),
      associatedDomains: [`applinks:${LINK_DOMAIN}`],
      icon: "./assets/icons/jujurly-app-icon.icon",
      infoPlist: {
        ...ios.infoPlist,
        // Only the texts that people read. The background task identifier stays, because
        // `modules/background-refresh/ios/BackgroundRefreshModule.swift` has the same text.
        ...Object.fromEntries(
          Object.entries(ios.infoPlist ?? {}).flatMap(([key, value]) =>
            typeof value === "string" ? [[key, ownText(value)]] : [],
          ),
        ),
      },
    },
    android: {
      ...android,
      package: APP_ID,
      icon: "./assets/icons/jujurly-app-icon.png",
      adaptiveIcon: {
        foregroundImage: "./assets/icons/jujurly-adaptive-foreground.png",
        backgroundImage: "./assets/icons/jujurly-adaptive-background.png",
        monochromeImage: "./assets/icons/jujurly-adaptive-monochrome.png",
      },
      ...(ownFirebaseFile ? { googleServicesFile } : {}),
    },
    plugins: [
      ...ownValue(config.plugins ?? []),
      // The settings that only a build on a Windows computer needs.
      ...(process.platform === "win32" ? ["./plugins/with-windows-build"] : []),
    ],
    extra: {
      ...config.extra,
      eas: easProjectId ? { projectId: easProjectId } : {},
    },
    // The update server and the signing certificate of `app.json` belong to the OpenBot project. Jujurly
    // has no update server yet, so the app asks no server for updates: a new version is a new build.
    updates: { enabled: false },
  };
}

module.exports = { APP_ID, jujurlyConfig };
