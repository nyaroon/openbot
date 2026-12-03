/**
 * Releases the desktop app of this computer's system (Windows or macOS) to the update feed, so that
 * installed apps update themselves.
 *
 *   bun scripts/release-desktop.ts              raise the patch version, build, upload
 *   bun scripts/release-desktop.ts --no-bump    build and upload the version in package.json
 *   bun scripts/release-desktop.ts --no-build   upload what is in dist/ already
 *   bun scripts/release-desktop.ts --feed       on macOS, upload the feed file of an unsigned build too
 *
 * On Windows, run it from PowerShell: the Windows build needs it. On macOS it builds for the
 * processor of this Mac. With the signing variables of electron-builder (CSC_LINK or CSC_NAME, and
 * APPLE_TEAM_ID) it builds a signed app. Without them the app has no signature, and its feed file is
 * not uploaded, because the macOS updater accepts only a signed app (see docs/HANDOFF-MAC-BUILD.md).
 * The upload token is read from the
 * JUJURLY_RELEASE_TOKEN variable, or from apps/auth-api/.env.release-token, which git ignores.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const origin = (process.env.JUJURLY_UPDATE_ORIGIN ?? "https://jujurly.id").replace(/\/+$/u, "");
const flags = new Set(process.argv.slice(2));
const mac = process.platform === "darwin";
if (!mac && process.platform !== "win32") {
  process.stderr.write(`This script releases the Windows and the macOS app only.
`);
  process.exit(1);
}
/** electron-builder writes one feed file per system. */
const feedFile = mac ? "latest-mac.yml" : "latest.yml";
/** electron-builder signs the Mac app when it has a certificate file or the name of one in the keychain. */
const signedMac = mac && Boolean(process.env.CSC_LINK?.trim() || process.env.CSC_NAME?.trim());

function say(message: string): void {
  process.stdout.write(`${message}
`);
}

function fail(message: string): never {
  process.stderr.write(`${message}
`);
  process.exit(1);
}

function releaseToken(): string {
  const file = join(root, "apps", "auth-api", ".env.release-token");
  const token =
    process.env.JUJURLY_RELEASE_TOKEN?.trim() || (existsSync(file) ? readFileSync(file, "utf8").trim() : "");
  return token || fail("No upload token. Set JUJURLY_RELEASE_TOKEN or write apps/auth-api/.env.release-token.");
}

function raiseVersion(): string {
  const file = join(root, "package.json");
  const text = readFileSync(file, "utf8");
  const match = /"version":\s*"(\d+)\.(\d+)\.(\d+)"/u.exec(text);
  if (!match) fail("package.json has no version of the form 1.2.3.");
  const next = `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
  writeFileSync(file, text.replace(match[0], `"version": "${next}"`));
  return next;
}

async function build(): Promise<void> {
  if (signedMac && !process.env.APPLE_TEAM_ID?.trim()) {
    fail("A signed Mac build needs APPLE_TEAM_ID, the team of the certificate.");
  }
  const child = Bun.spawn(["bun", "run", mac ? (signedMac ? "dist:mac:signed" : "dist:mac") : "dist:win"], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) fail("The build failed. Nothing was uploaded.");
}

async function upload(token: string, name: string): Promise<void> {
  const file = Bun.file(join(root, "dist", name));
  if (!(await file.exists())) fail(`dist/${name} is missing.`);
  const asked = await fetch(`${origin}/v1/admin/updates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ file: name }),
  });
  if (!asked.ok) fail(`The account service refused the upload of ${name} (${asked.status}).`);
  const answer = await asked.json();
  const url = typeof answer === "object" && answer !== null && "url" in answer ? answer.url : null;
  if (typeof url !== "string") fail(`The account service gave no upload link for ${name}.`);
  const sent = await fetch(url, { method: "PUT", body: file });
  if (!sent.ok) {
    const code = /<Code>([^<]+)<\/Code>/u.exec(await sent.text())?.[1];
    fail(`The storage refused ${name} (${sent.status}${code ? `, ${code}` : ""}).`);
  }
  say(`Uploaded ${name} (${Math.round(file.size / 1_048_576)} MB).`);
}

const token = releaseToken();
if (!flags.has("--no-build")) {
  if (!flags.has("--no-bump")) say(`Version ${raiseVersion()}.`);
  await build();
}
const manifest = readFileSync(join(root, "dist", feedFile), "utf8");
const files = [...manifest.matchAll(/^\s*-\s*url:\s*(\S+)\s*$/gmu)].flatMap((match) => (match[1] ? [match[1]] : []));
if (files.length === 0) fail(`dist/${feedFile} names no release file.`);
const version = /^version:\s*(\S+)\s*$/mu.exec(manifest)?.[1] ?? "?";
// The feed file goes last: an app that reads it must find the files that it names.
for (const name of files) {
  await upload(token, name);
  if (existsSync(join(root, "dist", `${name}.blockmap`))) await upload(token, `${name}.blockmap`);
}
// The disk image is what a person downloads for the first install. The feed lists it only sometimes.
if (mac) {
  for (const name of files.map((file) => file.replace(/\.zip$/u, ".dmg"))) {
    if (!files.includes(name) && existsSync(join(root, "dist", name))) await upload(token, name);
  }
}
// An installed Mac app with no signature downloads each version that the feed names and then cannot
// install it. So the feed names only signed versions, unless `--feed` asks for it.
if (mac && !signedMac && !flags.has("--feed")) {
  say(`Uploaded ${version} without ${feedFile}: this build has no signature, so installed apps cannot update to it.`);
  say("Give people the .dmg for the first install.");
} else {
  await upload(token, feedFile);
  say(`Released ${version}. Installed apps find it at ${origin}/updates/${feedFile}.`);
}
