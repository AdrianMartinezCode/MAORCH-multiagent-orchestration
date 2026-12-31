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
import { fsDefinitions } from "../src/adapters/definitions/definitions.ts";
import { applySweep } from "../src/adapters/git/sweep-apply.ts";
import type { Gh } from "../src/adapters/git/sweep-facts.ts";
import { planSweep } from "../src/adapters/git/sweep-plan.ts";
import { SqliteStore } from "../src/adapters/sqlite/sqlite-store.ts";
import { noProcesses } from "./sweep-processes.ts";

// The first sweep of a repo removes only a few items.

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let repo: string;
let agents: string;
let reportPath: string;
let base: string;
let store: SqliteStore;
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
  reportPath = join(root, "sweeps.jsonl");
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
  store = new SqliteStore(join(root, "agents.db"));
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
    store,
    definitions: fsDefinitions(agents),
    worktreesDir: join(root, "worktrees"),
    gh,
    fetch: true,
    now,
    readProcesses: noProcesses,
  });
  return applySweep(
    {
      store,
      gh,
      filesDir: join(root, "files"),
      reportPath,
      now,
      readProcesses: noProcesses,
    },
    planned,
  );
}

/** A report line of an earlier sweep in the repo of common dir `commonDir`. */
const earlier = (commonDir: string) =>
  writeFileSync(reportPath, `${JSON.stringify({ repo: commonDir })}\n`);

describe("the first sweep of a repo", () => {
  it("removes at most 10 items in a repo the report does not name", async () => {
    const { entries, totals } = await sweep(12);
    expect(totals.removed).toBe(10);
    const waiting = entries.filter((e) => e.action === "waiting");
    expect(waiting).toHaveLength(2);
    for (const e of waiting) expect(e.reason).toContain("first sweep");
  });

  it("removes more than 10 once the report has a line of the repo", async () => {
    earlier(join(repo, ".git"));
    expect((await sweep(12)).totals.removed).toBe(12);
  });

  it("does not count a report line of another repo", async () => {
    earlier(join(root, "other", ".git"));
    expect((await sweep(11)).totals.removed).toBe(10);
  });
});
