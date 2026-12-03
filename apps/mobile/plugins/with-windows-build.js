const { spawnSync } = require("node:child_process");
const { existsSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { withAppBuildGradle, withGradleProperties } = require("expo/config-plugins");

// The Android build on a Windows computer. `jujurly.config.js` adds this plugin only there. The
// generated `android/` folder is not in git, so these settings stay on the computer that builds.
//
// 1. The C++ build of the app makes files whose path is longer than 260 characters, because the path
//    of each source in `node_modules` is in it a second time. Ninja 1.10, which the Android SDK has
//    with CMake 3.22.1, cannot make them and stops with `ninja: error: mkdir(...)`. Ninja 1.12 can,
//    when Windows allows long paths (`LongPathsEnabled` in the registry). The SDK has it with CMake 4.
// 2. KSP stops with "this and base files have different roots" for a module that is built from source
//    (`expo.autolinking.android.buildFromSource`) when the Gradle cache and the checkout are on
//    different drives. Without incremental processing it does not compare the two paths.
// 3. The release build stops in R8 with "after running out of JVM Metaspace" under the memory limits
//    of the Expo template (2 GB heap, 512 MB Metaspace). Seen with JDK 25.

const MARKER = "// @generated with-windows-build";
const NINJA_WITH_LONG_PATHS = [1, 12];
const GRADLE_PROPERTIES = {
  "ksp.incremental": "false",
  "org.gradle.jvmargs": "-Xmx4096m -XX:MaxMetaspaceSize=1024m",
};

/** @param {string} file */
function ninjaVersion(file) {
  const result = spawnSync(file, ["--version"], { encoding: "utf8" });
  const match = result.status === 0 ? /^(\d+)\.(\d+)/u.exec(result.stdout.trim()) : null;
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** The newest Ninja of the Android SDK that can make long paths, with forward slashes. */
function ninjaWithLongPaths() {
  const sdk =
    process.env.ANDROID_HOME ??
    process.env.ANDROID_SDK_ROOT ??
    (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Android", "Sdk") : undefined);
  const cmakeRoot = sdk ? join(sdk, "cmake") : undefined;
  const found = (cmakeRoot && existsSync(cmakeRoot) ? readdirSync(cmakeRoot) : [])
    .map((version) => join(cmakeRoot, version, "bin", "ninja.exe"))
    .filter((file) => existsSync(file))
    .flatMap((file) => {
      const version = ninjaVersion(file);
      return version ? [{ file, version }] : [];
    })
    .filter(
      ({ version: [major, minor] }) =>
        major > NINJA_WITH_LONG_PATHS[0] || (major === NINJA_WITH_LONG_PATHS[0] && minor >= NINJA_WITH_LONG_PATHS[1]),
    )
    .sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1]);
  if (!found[0]) {
    throw new Error(
      `with-windows-build: the Android SDK has no Ninja ${NINJA_WITH_LONG_PATHS.join(".")} or newer. ` +
        'Install CMake 4 with the SDK manager ("cmake;4.1.2"), or set ANDROID_HOME to the SDK that has it.',
    );
  }
  return found[0].file.replaceAll("\\", "/");
}

/** @type {import('expo/config-plugins').ConfigPlugin} */
module.exports = (config) => {
  config = withGradleProperties(config, (config) => {
    config.modResults = [
      ...config.modResults.filter((item) => item.type !== "property" || !(item.key in GRADLE_PROPERTIES)),
      ...Object.entries(GRADLE_PROPERTIES).map(([key, value]) => ({ type: "property", key, value })),
    ];
    return config;
  });
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.contents.includes(MARKER)) return config;
    config.modResults.contents += `
${MARKER}
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_MAKE_PROGRAM=${ninjaWithLongPaths()}"
            }
        }
    }
}
`;
    return config;
  });
};
