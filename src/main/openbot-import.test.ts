import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import {
  importOpenBotData,
  inspectOpenBotData,
  requestOpenBotImport,
  runRequestedOpenBotImport,
  shouldOfferOpenBotImport,
  takeOpenBotImportReport,
} from "./openbot-import";

const roots: string[] = [];

function folders(schemaVersion: number): { source: string; target: string } {
  const root = mkdtempSync(join(tmpdir(), "openbot-import-"));
  roots.push(root);
  const source = join(root, "OpenBot");
  const target = join(root, "Jujurly");
  mkdirSync(join(source, "local-skills"), { recursive: true });
  mkdirSync(join(source, "Cache"), { recursive: true });
  mkdirSync(target, { recursive: true });
  const db = new DatabaseSync(join(source, "openbot.db"));
  db.exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  db.prepare("INSERT INTO schema_migrations VALUES (?, 'now')").run(schemaVersion);
  db.close();
  writeFileSync(join(source, "local-skills", "skill.md"), "skill");
  writeFileSync(join(source, "Cache", "junk"), "junk");
  writeFileSync(join(source, "Local State"), "key");
  writeFileSync(join(source, "openbot-vault-v1.json"), "vault");
  writeFileSync(join(source, "openbot-central-auth-v1.bin"), "openbot sign-in");
  writeFileSync(join(target, "openbot-central-auth-v1.bin"), "own sign-in");
  writeFileSync(join(target, "openbot-setup-v2.json"), "own setup");
  return { source, target };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("OpenBot import", () => {
  it("copies the data, leaves the OpenBot sign-in and caches, and backs up the old data", () => {
    const { source, target } = folders(70);
    const result = importOpenBotData(source, target, new Date("2026-11-27T10:00:00.000Z"));
    expect(result.ok).toBe(true);
    expect(readFileSync(join(target, "local-skills", "skill.md"), "utf8")).toBe("skill");
    expect(readFileSync(join(target, "Local State"), "utf8")).toBe("key");
    expect(existsSync(join(target, "openbot.db"))).toBe(true);
    expect(existsSync(join(target, "Cache"))).toBe(false);
    expect(existsSync(join(target, "openbot-central-auth-v1.bin"))).toBe(false);
    expect(readFileSync(join(result.backup ?? "", "openbot-central-auth-v1.bin"), "utf8")).toBe("own sign-in");
    expect(readFileSync(join(source, "openbot-vault-v1.json"), "utf8")).toBe("vault");
  });

  it("makes a database of OpenBot 73 run the migrations from 70 again and drops the sync table", () => {
    const { source, target } = folders(73);
    const db = new DatabaseSync(join(source, "openbot.db"));
    db.exec("DELETE FROM schema_migrations");
    for (const version of [68, 69, 70, 71, 72, 73]) {
      db.prepare("INSERT INTO schema_migrations VALUES (?, 'now')").run(version);
    }
    db.exec("CREATE TABLE sync_message_changes (sequence INTEGER PRIMARY KEY, owner_id TEXT)");
    db.exec("CREATE TABLE projection_channels (channel_id TEXT)");
    db.exec(
      "CREATE TRIGGER sync_channel_changes_forget AFTER DELETE ON projection_channels BEGIN DELETE FROM sync_message_changes; END",
    );
    db.close();

    expect(importOpenBotData(source, target, new Date("2026-12-03T10:00:00.000Z")).ok).toBe(true);
    const copy = new DatabaseSync(join(target, "openbot.db"));
    const names = copy.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'sync_%'").all();
    const versions = copy.prepare("SELECT version FROM schema_migrations ORDER BY version").all();
    copy.close();
    expect(names).toEqual([]);
    expect(versions).toEqual([{ version: 68 }, { version: 69 }]);
  });

  it("refuses data that a newer OpenBot saved", () => {
    const { source } = folders(74);
    expect(inspectOpenBotData(source)).toBe("newer_data");
  });

  it("reports a folder without a database as no data", () => {
    const { target } = folders(70);
    expect(inspectOpenBotData(target)).toBe("no_data");
  });

  it("runs a requested import one time and reports it one time", () => {
    const { source, target } = folders(70);
    expect(runRequestedOpenBotImport(target, new Date())).toBeNull();
    requestOpenBotImport(target, source);
    expect(runRequestedOpenBotImport(target, new Date("2026-11-27T10:00:00.000Z"))?.ok).toBe(true);
    expect(runRequestedOpenBotImport(target, new Date())).toBeNull();
    expect(takeOpenBotImportReport(target)?.ok).toBe(true);
    expect(takeOpenBotImportReport(target)).toBeNull();
    expect(readdirSync(target).filter((name) => name.startsWith("before-openbot-import-"))).toHaveLength(1);
  });

  it("keeps the old data when the requested source is gone", () => {
    const { source, target } = folders(70);
    requestOpenBotImport(target, join(source, "missing"));
    expect(runRequestedOpenBotImport(target, new Date())?.error).toBe("no_data");
    expect(readFileSync(join(target, "openbot-setup-v2.json"), "utf8")).toBe("own setup");
  });

  it("offers the import only to an app without data, unless forced", () => {
    const { source, target } = folders(70);
    expect(shouldOfferOpenBotImport(target, false)).toBe(true);
    expect(shouldOfferOpenBotImport(source, false)).toBe(false);
    expect(shouldOfferOpenBotImport(source, true)).toBe(true);
  });
});
