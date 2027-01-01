import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { ensureWorktree } from "../src/adapters/out/git/worktree.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { folderBlockers } from "../src/core/worktree/domain/model/folder-blockers.ts";
import { fsProject } from "./support/agents.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// Files inside a tool cache that ignores itself do not keep a worktree.

const DAY = 24 * 60 * 60 * 1000;

const blockersFor = (path: string) =>
  folderBlockers(
    {
      head: null,
      branch: null,
      changed: [],
      untracked: [],
      ignored: [path],
      own: [],
    },
    false,
  );

describe("folderBlockers and tool caches", () => {
  it.each([
    ".pytest_cache/README.md",
    "a/.ruff_cache/0.1/x",
    "pkg/__pycache__/m.pyc",
    ".mypy_cache/.gitignore",
  ])("does not block on %s, which lies inside a tool cache", (path) => {
    expect(blockersFor(path)).toEqual([]);
  });

  it.each([
    "build/.env",
    "dist/.env",
    "coverage/notes.txt",
    ".pytest_cache.bak",
  ])("still blocks on %s", (path) => {
    expect(blockersFor(path)).toEqual([`ignored files ${path}`]);
  });
});

describe("planSweep and tool caches", () => {
  let root: string;
  let store: SqliteDatabase;
  let marker: string;
  let oldPath: string | undefined;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      stdio: "pipe",
      encoding: "utf8",
    }).trim();

  function write(cwd: string, path: string, text: string) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-caches-")));
    // No test may reach the real `gh`.
    marker = join(root, "real-gh-called");
    const guard = join(root, "guard");
    write(guard, "gh", `#!/bin/sh\necho x >> "${marker}"\nexit 1\n`);
    chmodSync(join(guard, "gh"), 0o755);
    oldPath = process.env.PATH;
    process.env.PATH = `${guard}:${oldPath}`;
    store = new SqliteDatabase(join(root, "agents.db"));
  });
  afterEach(() => {
    process.env.PATH = oldPath;
    const called = existsSync(marker);
    store.close();
    rmSync(root, { recursive: true, force: true });
    expect(called).toBe(false);
  });

  it("removes a worktree whose .pytest_cache ignores itself", async () => {
    const origin = join(root, "origin.git");
    const repo = join(root, "repo");
    const agents = join(root, "agents");
    const trees = join(root, "worktrees");
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    git(root, "clone", "-q", origin, repo);
    git(repo, "config", "user.name", "t");
    git(repo, "config", "user.email", "t@t");
    git(repo, "config", "commit.gpgsign", "false");
    git(repo, "checkout", "-q", "-b", "main");
    write(repo, "a.txt", "hello\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "init");
    git(repo, "push", "-q", "origin", "main");
    write(
      agents,
      "res/agent.md",
      "---\nroute: claude-code\nworkspace: repo\nkind: instantiated\n---\nRead.\n",
    );
    const id = seedTask(store.tasks, {
      agent: "res",
      requestedBy: "human",
      input: "do it",
      workspace: repo,
    }).id;
    moveTask(store.tasks, id, "working");
    moveTask(store.tasks, id, "completed");
    const wt = ensureWorktree("res", repo, trees, `task:${id}`);
    write(wt, ".pytest_cache/.gitignore", "*\n");
    write(wt, ".pytest_cache/README.md", "cache\n");
    const gh: Gh = async (args) =>
      JSON.stringify(args[0] === "repo" ? { isPrivate: true } : []);

    const planned = await planSweep({
      ...sweepPorts(store),
      specs: () => fsProject(agents).agents.all(),
      worktreesDir: trees,
      gh,
      fetch: true,
      now: () => Date.now() + 30 * DAY,
      readProcesses: noProcesses,
    });

    expect(
      planned.items.find((i) => i.folder === `res@task@${id}`),
    ).toMatchObject({ action: "remove" });
  });
});
