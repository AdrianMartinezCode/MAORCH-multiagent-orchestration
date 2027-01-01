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
import { FsSweepReportRepository } from "../src/adapters/out/fs/fs-sweep-report.repository.ts";
import { applySweep } from "../src/adapters/out/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/out/git/sweep-exec.ts";
import { planSweep } from "../src/adapters/out/git/sweep-plan.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { fsProject } from "./support/agents.ts";
import { sweepPorts } from "./support/worktrees.ts";
import { noProcesses } from "./sweep-processes.ts";

// The first sweep of a repo removes only a few items.

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let repo: string;
let agents: string;
let reportPath: string;
let base: string;
let store: SqliteDatabase;
let marker: string;
let oldPath: string | undefined;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, stdio: "pipe", encoding: "utf8" }).trim();

function write(cwd: string, path: string, text: string) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

function agent(name: string, extra = "") {
  write(
    agents,
    join(name, "agent.md"),
    `---\nroute: claude-code\nworkspace: repo\n${extra}---\nRead.\n`,
  );
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sweep-first-")));
  const origin = join(root, "origin.git");
  repo = join(root, "repo");
  agents = join(root, "agents");
  reportPath = join(root, "worktree-sweeps.jsonl");
  // No test may reach the real `gh`.
  marker = join(root, "real-gh-called");
  const guard = join(root, "guard");
  write(guard, "gh", `#!/bin/sh\necho x >> "${marker}"\nexit 1\n`);
  chmodSync(join(guard, "gh"), 0o755);
  oldPath = process.env.PATH;
  process.env.PATH = `${guard}:${oldPath}`;
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  git(repo, "config", "user.name", "t");
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "commit.gpgsign", "false");
  git(repo, "checkout", "-q", "-b", "main");
  git(repo, "commit", "-qm", "init", "--allow-empty");
  base = git(repo, "rev-parse", "HEAD");
  git(repo, "push", "-q", "origin", "main");
  agent("res", "kind: instantiated\n");
  store = new SqliteDatabase(join(root, "agents.db"));
});
afterEach(() => {
  process.env.PATH = oldPath;
  const called = existsSync(marker);
  store.close();
  rmSync(root, { recursive: true, force: true });
  expect(called).toBe(false);
});

const gh: Gh = async (args) =>
  args[0] === "repo" ? JSON.stringify({ isPrivate: true }) : "[]";

const now = () => Date.now() + 30 * DAY;

/** Plans and applies over `count` loose merged branches. */
async function sweep(count: number) {
  for (let i = 0; i < count; i++) {
    git(repo, "branch", `agent/res@t${i}`, base);
  }
  const planned = await planSweep({
    ...sweepPorts(store),
    specs: () => fsProject(agents).agents.all(),
    worktreesDir: join(root, "worktrees"),
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });
  return applySweep(
    {
      ...sweepPorts(store),
      gh,
      filesDir: join(root, "files"),
      report: new FsSweepReportRepository(root),
      now,
      readProcesses: noProcesses,
    },
    planned,
  );
}

/** The report of earlier sweeps, one line for each set of fields. */
const earlier = (...lines: object[]) =>
  writeFileSync(
    reportPath,
    lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
  );

describe("the first sweep of a repo", () => {
  it("removes at most 10 items in a repo the report does not name", async () => {
    const { entries, totals } = await sweep(12);
    expect(totals.removed).toBe(10);
    const waiting = entries.filter((e) => e.action === "waiting");
    expect(waiting).toHaveLength(2);
    for (const e of waiting) expect(e.reason).toContain("first sweep");
  });

  it("removes more than 10 once the report has a removal of the repo", async () => {
    earlier({ repo: join(repo, ".git"), action: "removed" });
    expect((await sweep(12)).totals.removed).toBe(12);
  });

  it("does not count a report line of another repo", async () => {
    earlier({ repo: join(root, "other", ".git"), action: "removed" });
    expect((await sweep(11)).totals.removed).toBe(10);
  });

  it.each([
    ["a kept item", { action: "kept", reason: "held" }],
    [
      "a half-removed item",
      {
        action: "kept",
        reason: "half removed: the folder is no longer a worktree",
        movedTo: "/files/res@task@t1",
        saved: ["refs/agentbus/swept/1"],
      },
    ],
    [
      "a push with no pull request",
      { action: "kept", reason: "pushed", pushed: "agentbus/x", noPr: true },
    ],
    ["a waiting item", { action: "waiting", reason: "waits" }],
    ["an opened pull request", { action: "pr-opened", reason: "opened" }],
    ["a line with no action", {}],
  ])("keeps the limit when the report only has %s", async (_, line) => {
    earlier({ repo: join(repo, ".git"), ...line });
    expect((await sweep(11)).totals.removed).toBe(10);
  });

  it("keeps the limit when only another repo has a removal", async () => {
    earlier(
      { repo: join(root, "other", ".git"), action: "removed" },
      { repo: join(repo, ".git"), action: "kept" },
    );
    expect((await sweep(11)).totals.removed).toBe(10);
  });
});
