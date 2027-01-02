import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { AgentSpec } from "../src/core/agent/domain/model/agent-spec.ts";
import { FsTopicRepository } from "../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import type { Topic } from "../src/features/memory/domain/model/topic.ts";
import {
  applyImport,
  knownKeys,
  memoryDir,
  planImport,
  readTopic,
  writeTopic,
} from "./support/memory.ts";
import { seedTask } from "./support/seed-task.ts";

/** A disk that keeps only the first notes of each topic it writes. */
class LossyTopicRepository extends FsTopicRepository {
  constructor(private readonly kept = 1) {
    super();
  }

  override writeTopic(dir: string, topic: Topic, at: Date) {
    super.writeTopic(
      dir,
      { ...topic, notes: topic.notes.slice(0, this.kept) },
      at,
    );
  }
}

let root: string;
let agentDir: string;
let mem: string;
let store: SqliteDatabase;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "memory-import-"));
  agentDir = join(root, "agents", "coder");
  mkdirSync(join(agentDir, "memory"), { recursive: true });
  mem = memoryDir(join(root, "data", "memory"), "coder");
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const task = (workspace: string) =>
  seedTask(store.tasks, {
    agent: "coder",
    requestedBy: "human",
    input: "x",
    workspace,
  });
const legacy = (text: string) =>
  writeFileSync(join(agentDir, "memory", "MEMORY.md"), text);
const notes = (dir: string) => readTopic(dir, "imported")?.notes;

describe("knownKeys", () => {
  it("maps task and spec workspaces by basename, leaving out ambiguous keys", () => {
    task("/r/text-to-audio");
    task("/r/one/app");
    task("/r/two/app");
    const spec = { id: "coder", workspace: "/r/spec-repo" } as AgentSpec;
    const keys = knownKeys(store, [spec]);
    expect(keys.get("text-to-audio")).toBe("/r/text-to-audio");
    expect(keys.get("spec-repo")).toBe("/r/spec-repo");
    expect(keys.has("app")).toBe(false);
  });
});

describe("planImport and applyImport", () => {
  it("carries headings, * bullets and duplicates that differ only in their msg tag", () => {
    legacy(
      "# Old notes\n\n* star bullet\n- same note <!-- msg:a -->\n- same note <!-- msg:b -->\nplain prose\n",
    );
    applyImport(mem, agentDir, store);
    expect(notes(join(mem, "role"))).toEqual([
      "# Old notes",
      "star bullet",
      "same note <!-- msg:a -->",
      "same note <!-- msg:b -->",
      "plain prose",
    ]);
    expect(existsSync(join(agentDir, "memory", "MEMORY.md"))).toBe(false);
  });

  it("keeps the legacy file when fewer lines were written than read", () => {
    legacy("- one\n- two\n");
    expect(() =>
      applyImport(mem, agentDir, store, new LossyTopicRepository()),
    ).toThrow(/wrote 1 of its 2 lines/);
    expect(existsSync(join(agentDir, "memory", "MEMORY.md"))).toBe(true);
  });

  it("keeps a heading that is only a project key in that project's topic", () => {
    task("/r/my-app");
    legacy("my-app:\n- other\n");
    applyImport(mem, agentDir, store);
    expect(notes(join(mem, "projects", "my-app"))).toEqual(["my-app:"]);
    expect(notes(join(mem, "role"))).toEqual(["other"]);
  });

  it("leaves the imported topics as they were when it fails, so a retry duplicates nothing", () => {
    writeTopic(join(mem, "role"), {
      name: "imported",
      description: "Earlier notes",
      always: false,
      modified: null,
      notes: ["old"],
    });
    legacy("- dup\n- dup\n- other\n");
    expect(() =>
      applyImport(mem, agentDir, store, new LossyTopicRepository(2)),
    ).toThrow(/wrote 1 of its 3 lines/);
    expect(notes(join(mem, "role"))).toEqual(["old"]);
    applyImport(mem, agentDir, store);
    expect(notes(join(mem, "role"))).toEqual(["old", "dup", "dup", "other"]);
  });

  it("keeps the imported notes when the legacy folder cannot be removed", () => {
    // A symlinked folder: MEMORY.md can be deleted, rmdir on the link throws.
    const elsewhere = join(root, "elsewhere");
    mkdirSync(elsewhere);
    rmSync(join(agentDir, "memory"), { recursive: true });
    symlinkSync(elsewhere, join(agentDir, "memory"));
    task("/r/my-app");
    legacy("- my-app: X\n- Y\n");
    expect(() => applyImport(mem, agentDir, store)).not.toThrow();
    expect(notes(join(mem, "role"))).toEqual(["Y"]);
    expect(notes(join(mem, "projects", "my-app"))).toEqual(["X"]);
    expect(existsSync(join(elsewhere, "MEMORY.md"))).toBe(false);
  });

  it("is null without a legacy file", () => {
    rmSync(join(agentDir, "memory"), { recursive: true });
    expect(planImport(agentDir, new Map())).toBeNull();
  });

  it("routes notes naming a project to it, the rest to role, then deletes MEMORY.md", () => {
    task("/r/text-to-audio");
    task("/r/ml-test-repo");
    legacy(
      [
        "- text-to-audio: X <!-- msg:a -->",
        "- In ml-test-repo, Y <!-- msg:b -->",
        "- IN ML-TEST-REPO: W <!-- msg:d -->",
        "- Z <!-- msg:c -->",
        "",
      ].join("\n"),
    );
    const plan = planImport(agentDir, knownKeys(store, []));
    expect(plan?.file).toBe(join(agentDir, "memory", "MEMORY.md"));
    applyImport(mem, agentDir, store);

    const tta = join(mem, "projects", "text-to-audio");
    const ml = join(mem, "projects", "ml-test-repo");
    expect(notes(tta)).toEqual(["X <!-- msg:a -->"]);
    expect(notes(ml)).toEqual(["Y <!-- msg:b -->", "W <!-- msg:d -->"]);
    expect(readFileSync(join(tta, ".path"), "utf8").trim()).toBe(
      "/r/text-to-audio",
    );
    expect(readFileSync(join(ml, ".path"), "utf8").trim()).toBe(
      "/r/ml-test-repo",
    );
    expect(notes(join(mem, "role"))).toEqual(["Z <!-- msg:c -->"]);
    expect(readTopic(join(mem, "role"), "imported")?.description).toBe(
      "Notes moved from the old MEMORY.md; sort them into topics.",
    );
    expect(existsSync(join(agentDir, "memory"))).toBe(false);
  });

  it("keeps a note naming an ambiguous key in role", () => {
    task("/r/one/app");
    task("/r/two/app");
    legacy("- app: Q\n");
    const plan = planImport(agentDir, knownKeys(store, []));
    expect(plan?.projects).toEqual([]);
    expect(plan?.role).toEqual(["app: Q"]);
  });
});
