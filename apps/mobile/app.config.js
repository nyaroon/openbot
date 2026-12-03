const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { jujurlyConfig } = require("./jujurly.config");

// Android notifications come through Firebase Cloud Messaging, which needs the Firebase file of the
// app. The file is optional, so the app builds before the Firebase project exists, and such a build
// gets no notifications on Android. The file has public identifiers only; the account service has the
// key that sends.
const GOOGLE_SERVICES_FILE = "./google-services.json";

/** @param {{ config: import('expo/config').ExpoConfig }} context */
const openBotConfig = ({ config }) =>
  existsSync(join(__dirname, GOOGLE_SERVICES_FILE))
    ? { ...config, android: { ...config.android, googleServicesFile: GOOGLE_SERVICES_FILE } }
    : config;

// `jujurly.config.js` replaces the values that belong to the OpenBot project.
/** @param {{ config: import('expo/config').ExpoConfig }} context */
module.exports = (context) => jujurlyConfig(openBotConfig(context), __dirname);
