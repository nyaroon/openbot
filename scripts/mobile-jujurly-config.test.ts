import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const mobileRoot = fileURLToPath(new URL("../apps/mobile/", import.meta.url));
const require = createRequire(import.meta.url);
const { APP_ID, jujurlyConfig } = require(join(mobileRoot, "jujurly.config.js"));
const openBotConfig = {
  ...require(join(mobileRoot, "app.json")).expo,
  android: { ...require(join(mobileRoot, "app.json")).expo.android, googleServicesFile: "./google-services.json" },
};
// A build for an iPhone or with EAS sets these. The test reads the config of a build without them.
delete process.env.JUJURLY_APPLE_TEAM_ID;
delete process.env.JUJURLY_EAS_PROJECT_ID;
const config = jujurlyConfig(openBotConfig, mobileRoot);
const text = JSON.stringify(config);

describe("the app config of Jujurly", () => {
  it("has the name and the app identifier of Jujurly", () => {
    expect(config.name).toBe("Jujurly");
    expect(config.ios.bundleIdentifier).toBe(APP_ID);
    expect(config.android.package).toBe(APP_ID);
    expect(text).not.toMatch(/\bOpenBot\b/u);
  });

  it("keeps the app identifier of OpenBot only in the background task, which the Swift code names too", () => {
    expect(text.replaceAll("run.openbot.mobile.refresh", "")).not.toContain("run.openbot.mobile");
    expect(config.ios.infoPlist.BGTaskSchedulerPermittedIdentifiers).toEqual(["run.openbot.mobile.refresh"]);
  });

  it("names no account, server or team of the OpenBot project", () => {
    expect(text).not.toContain("openbot.run");
    expect(config.owner).toBeUndefined();
    expect(config.extra.eas).toEqual({});
    expect(config.ios.appleTeamId).toBeUndefined();
    expect(config.ios.associatedDomains).toEqual(["applinks:jujurly.id"]);
    expect(config.updates).toEqual({ enabled: false });
  });

  it("does not use the Firebase file of another app", () => {
    const firebase = JSON.parse(readFileSync(join(mobileRoot, "google-services.json"), "utf8"));
    const packages = firebase.client.map(
      (client: { client_info: { android_client_info: { package_name: string } } }) =>
        client.client_info.android_client_info.package_name,
    );
    expect(config.android.googleServicesFile).toBe(packages.includes(APP_ID) ? "./google-services.json" : undefined);
  });

  it("has the app group that the files outside the config name", () => {
    const group = `group.${APP_ID}`;
    expect(text).toContain(group);
    expect(readFileSync(join(mobileRoot, "src/shared/lib/app-group.ts"), "utf8")).toContain(`"${group}"`);
    expect(readFileSync(join(mobileRoot, "plugins/shortcuts/ShortcutData.swift"), "utf8")).toContain(`"${group}"`);
  });
});
